import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { startDemo, envScenarios } from "../demo-app/server.ts";
import { guardedPath } from "../src/core/path-guard.ts";
import { readTestReport } from "../src/ops/test-report.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const python = process.env.HEALSPEC_SELENIUM_PYTHON || (process.platform === "win32" ? "python" : "python3");
const directory = `artifacts/imports/selenium/${randomUUID()}`;
const env = {
  ...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTEST_DISABLE_PLUGIN_AUTOLOAD: "1",
  SE_AVOID_STATS: "true", NO_PROXY: "localhost,127.0.0.1",
  HEALSPEC_SELENIUM_BROWSER: process.env.HEALSPEC_SELENIUM_BROWSER || (process.platform === "win32" ? "edge" : "chrome"),
};
for (const scenario of envScenarios(env)) delete env[scenario];
delete env.OPENAI_API_KEY;

function run(executable, args, environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: root, env: environment, stdio: ["ignore", "pipe", "inherit"], windowsHide: true, timeout: 120000 });
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", chunk => {
      stdout += chunk;
      process.stdout.write(chunk);
    });
    child.once("error", reject);
    child.once("close", code => resolve({ code, stdout }));
  });
}

async function verify(scenario, file) {
  const drift = scenario === "DRIFT_UI";
  const expected = drift ? 1 : 0;
  const demo = await startDemo(drift ? [scenario] : []);
  try {
    const result = await run(python, [
      "-m", "pytest", "-q", "-s", "--tb=short", "-p", "no:cacheprovider",
      "tests/selenium/test_checkout.py", `--junitxml=${file}`,
    ], { ...env, HEALSPEC_SELENIUM_URL: demo.url });
    if (result.code !== expected) throw new Error(`Unexpected pytest exit for ${scenario}: ${result.code}`);
  } finally { await demo.close(); }

  const imported = await readTestReport(root, file, "selenium");
  if (imported.passed !== (drift ? 1 : 2) || imported.failed !== expected || imported.skipped ||
      imported.cases.filter(item => item.locatorSignal).length !== expected) {
    throw new Error(`Unexpected browser test results for ${scenario}`);
  }
  const gate = await run(process.execPath, [
    "src/cli/index.ts", "gate", "--offline", "--runner", "selenium", "--junit", file,
    ...(drift ? ["--scenario", scenario] : []),
  ], env);
  const path = /^Report: (artifacts\/reports\/[a-f0-9-]{36}\.json)$/m.exec(gate.stdout)?.[1];
  if (gate.code !== expected || !path) throw new Error(`Unexpected HealSpec gate exit for ${scenario}: ${gate.code}`);
  const audit = JSON.parse(await readFile(await guardedPath(root, path), "utf8"));
  if (audit.release.decision !== (drift ? "NO-GO" : "GO") || audit.externalReport?.sha256 !== imported.sha256 ||
      (drift && (!audit.release.failures.includes("EXTERNAL_TEST_FAILURE") || audit.applied || audit.runs.length))) {
    throw new Error(`HealSpec did not preserve the expected external evidence for ${scenario}`);
  }
  return {
    scenario, junit: file, sha256: imported.sha256, result: audit.release.decision,
    pytestExit: expected, gateExit: gate.code, report: path,
  };
}

await mkdir(await guardedPath(root, directory), { recursive: true });
const baseline = await verify("BASELINE", `${directory}/baseline.xml`);
const drift = await verify("DRIFT_UI", `${directory}/drift.xml`);
console.log(JSON.stringify({ baseline, drift }, null, 2));
