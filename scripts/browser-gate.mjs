import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { guardedPath } from "../src/core/path-guard.ts";

export function runCheck(root, executable, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: root, env, stdio: ["ignore", "pipe", "inherit"], windowsHide: true, timeout: 120000,
    });
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", chunk => {
      stdout += chunk;
      process.stdout.write(chunk);
    });
    child.once("error", reject);
    child.once("close", code => resolve({ code, stdout }));
  });
}

export async function verifyImportedGate(root, { scenario, file, report, expected, env, rule }) {
  const gate = await runCheck(root, process.execPath, [
    "src/cli/index.ts", "gate", "--offline", "--runner", report.runner, "--junit", file,
    ...(scenario === "BASELINE" ? [] : ["--scenario", scenario]),
  ], env);
  const path = /^Report: (artifacts\/reports\/[a-f0-9-]{36}\.json)$/m.exec(gate.stdout)?.[1];
  if (gate.code !== expected || !path) throw new Error(`Unexpected HealSpec gate exit for ${scenario}: ${gate.code}`);
  const audit = JSON.parse(await readFile(await guardedPath(root, path), "utf8"));
  if (audit.release.decision !== (expected ? "NO-GO" : "GO") || audit.externalReport?.sha256 !== report.sha256 ||
      audit.externalReport?.runner !== report.runner ||
      (expected && (!audit.release.failures.includes("EXTERNAL_TEST_FAILURE") || audit.applied || audit.runs.length)) ||
      (rule && !audit.release.failures.includes(rule))) {
    throw new Error(`HealSpec did not preserve the expected external evidence for ${scenario}`);
  }
  return { result: audit.release.decision, gateExit: gate.code, report: path };
}
