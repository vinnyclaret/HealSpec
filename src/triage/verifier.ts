import { spawn } from "node:child_process";
import { lstat, open, readFile, unlink } from "node:fs/promises";
import { locatorTest } from "../../demo-app/scenarios.ts";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { repairVerified } from "./repair-proof.ts";
import type { buildDiff } from "./diff-builder.ts";

export type TestRun = {
  command: string[];
  cwd: string;
  environment: { HEALSPEC_DEMO_URL: string };
  stdin: "proposed test source" | null;
  exitCode: number | null;
  signal: string | null;
  locatorMismatch: boolean;
};

export async function runTarget(root: string, url: string, candidate?: string, test = locatorTest): Promise<TestRun> {
  await guardedPath(root, test);
  const args = candidate === undefined ? ["--test", test] : ["--input-type=module", "-"];
  const environment = { HEALSPEC_DEMO_URL: url };
  const systemRoot = process.env.SystemRoot;
  return new Promise<TestRun>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: root, env: { ...environment, ...(systemRoot ? { SystemRoot: systemRoot } : {}) },
      stdio: [candidate === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      timeout: 10_000, windowsHide: true,
    });
    let output = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      if (output.length < 64_000) output += chunk;
    });
    child.stderr?.resume();
    child.stdin?.on("error", () => { /* The child exit code captures an early close. */ });
    if (candidate !== undefined) child.stdin?.end(candidate);
    child.once("error", reject);
    child.once("close", (exitCode, signal) => resolve({
      command: [process.execPath, ...args], cwd: root, environment,
      stdin: candidate === undefined ? null : "proposed test source",
      exitCode, signal, locatorMismatch: output.includes("HEALSPEC_LOCATOR_MISMATCH"),
    }));
  });
}

export async function verifyTriage(input: {
  root: string; url: string; source: string; plan: ReturnType<typeof buildDiff>; apply: boolean; test?: string;
}) {
  const { root, url, source, plan, apply, test = locatorTest } = input;
  const runs: TestRun[] = [];
  const lockPath = await guardedPath(root, "tests/.healspec-apply.lock");
  const lock = apply ? await open(lockPath, "wx") : undefined;
  try {
    const target = await guardedPath(root, test);
    if (await readFile(target, "utf8") !== source) return { runs, passed: false, applied: false };
    const baseline = await runTarget(root, url, undefined, test);
    runs.push(baseline);
    if (baseline.exitCode !== 1 || !baseline.locatorMismatch || baseline.signal) return { runs, passed: false, applied: false };
    const proposed = await runTarget(root, url, plan.modified, test);
    runs.push(proposed);
    if (!repairVerified(baseline, proposed)) return { runs, passed: false, applied: false };
    if (!apply) return { runs, passed: true, applied: false };

    if (await readFile(target, "utf8") !== source) return { runs, passed: false, applied: false };
    const mode = (await lstat(target)).mode & 0o777;
    await atomicWrite(target, plan.modified, mode);
    let passed = false;
    try {
      const applied = await runTarget(root, url, undefined, test);
      runs.push(applied);
      passed = repairVerified(baseline, proposed, applied) && await readFile(target, "utf8") === plan.modified;
      return { runs, passed, applied: passed };
    } finally {
      if (!passed && await readFile(target, "utf8") === plan.modified) await atomicWrite(target, source, mode);
    }
  } finally {
    if (lock) {
      await lock.close();
      await unlink(lockPath);
    }
  }
}
