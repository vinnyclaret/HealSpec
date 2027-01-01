import { spawn, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { guardedPath } from "../src/core/path-guard.ts";
import { hasSecret } from "../src/core/redactor.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const checks = {
  build: [["node_modules/typescript/bin/tsc"], ["scripts/build-dashboard.mjs"]],
  test: [["scripts/test.mjs"]],
  gate: [["src/cli/index.ts", "gate", "--offline", "--trials", "3", "--no-cache"]],
  "evidence-demo": [["src/cli/index.ts", "gate", "--offline", "--trials", "3", "--no-cache",
    "--scenario", "BUG_API", "--evidence"]],
  "selenium-demo": [["src/cli/index.ts", "gate", "--offline", "--runner", "selenium", "--junit", "fixtures/runners/selenium-junit.xml"]],
  "selenium-live": [["scripts/selenium-demo.mjs"]],
  "playwright-live": [["scripts/playwright-demo.mjs"]],
  "policy-live": [["scripts/policy-gate.mjs", "--matrix"]],
  "appium-import": [["src/cli/index.ts", "gate", "--offline", "--runner", "appium", "--junit", "fixtures/runners/appium-junit.xml"]],
  "appium-live": [["scripts/appium-demo.mjs"]],
  "junit-import": [["src/cli/index.ts", "gate", "--offline", "--runner", "junit", "--junit", "fixtures/runners/katalon-junit.xml"]],
  "katalon-demo": [["src/cli/index.ts", "gate", "--offline", "--runner", "katalon", "--junit", "fixtures/runners/katalon-junit.xml"]],
  "application-gate": [["src/cli/index.ts", "gate", "--application", "--offline", "--trials", "3", "--no-cache"]],
  harness: [["scripts/check-harness.mjs"]],
  typecheck: [["node_modules/typescript/bin/tsc", "--noEmit"]],
};
checks.submission = [
  ...checks.harness, ...checks.build, ...checks.test, ...checks.gate,
  ["scripts/configured-verify.mjs"], ["scripts/verify-replay.mjs"],
];

async function main() {
  const values = new Map();
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!["--task", "--model", "--reasoning", "--source", "--check"].includes(key) ||
        values.has(key) || !value || hasSecret(value, process.env.OPENAI_API_KEY)) throw new Error("Invalid task options");
    values.set(key, value);
  }
  const task = values.get("--task");
  const model = values.get("--model") ?? "unverified";
  const reasoning = values.get("--reasoning") ?? "unverified";
  const source = values.get("--source") ?? "unverified";
  const check = values.get("--check");
  if (!/^[a-z0-9-]{1,80}$/.test(task ?? "") || !Object.hasOwn(checks, check ?? "") ||
      !/^[a-z0-9.-]{1,80}$/.test(model) || !["low", "medium", "high", "unverified"].includes(reasoning) ||
      !/^(unverified|codex-turn:[a-f0-9-]{36})$/.test(source)) throw new Error("Invalid task metadata or check");

  const git = args => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const revision = git(["rev-parse", "HEAD"]).trim();
  const dirty = Boolean(git(["status", "--porcelain"]));
  const files = [...new Set(git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]).split("\0"))]
    .filter(file => file && !file.startsWith("harness/tasks/")).sort();
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(file + "\0");
    try { hash.update(await readFile(await guardedPath(root, file))); }
    catch (error) { if (error.code !== "ENOENT") throw error; hash.update("[deleted]"); }
    hash.update("\0");
  }
  const id = randomUUID();
  const metadata = {
    schemaVersion: 1, id, task, check, model, reasoning,
    provenance: { source, verification: "caller-supplied; verify against the cited Codex turn" },
    revision, dirty, sourceSha256: hash.digest("hex"), node: process.version,
  };
  const folder = await guardedPath(root, "harness/tasks");
  await mkdir(folder, { recursive: true });
  const append = async (event, data) => writeFile(
    await guardedPath(root, `harness/tasks/${id}-${event}.json`),
    JSON.stringify({ ...metadata, event, time: new Date().toISOString(), ...data }, null, 2) + "\n",
    { flag: "wx" },
  );
  const commands = checks[check];
  await append("start", { commands: commands.map(args => ["node", ...args]) });
  const runs = [];
  for (const args of commands) {
    const result = await new Promise(resolve => {
      const child = spawn(process.execPath, args, {
        cwd: root, stdio: "inherit", windowsHide: true,
        env: { ...process.env, HEALSPEC_TASK_MODEL: model, HEALSPEC_TASK_REASONING: reasoning, HEALSPEC_TASK_SOURCE: source },
      });
      child.once("error", () => resolve({ exitCode: 1, signal: null }));
      child.once("close", (exitCode, signal) => resolve({ exitCode, signal }));
    });
    runs.push({ command: ["node", ...args], ...result });
    if (result.exitCode !== 0) break;
  }
  const exitCode = runs.at(-1).exitCode ?? 1;
  await append("complete", { runs, exitCode, outcome: exitCode === 0 ? "passed" : "failed" });
  console.log(`Task evidence harness/tasks/${id}-complete.json`);
  process.exitCode = exitCode;
}

main().catch(() => { console.error("Task logging or execution failed. Check arguments and workspace access."); process.exitCode = 1; });
