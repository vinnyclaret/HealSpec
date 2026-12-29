import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { startDemo, envScenarios } from "../demo-app/server.ts";
import { guardedPath } from "../src/core/path-guard.ts";
import { readTestReport } from "../src/ops/test-report.ts";
import { runCheck, verifyImportedGate } from "./browser-gate.mjs";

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

async function verify(scenario, file) {
  const drift = scenario === "DRIFT_UI";
  const expected = drift ? 1 : 0;
  const demo = await startDemo(drift ? [scenario] : []);
  try {
    const result = await runCheck(root, python, [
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
  const gate = await verifyImportedGate(root, { scenario, file, report: imported, expected, env });
  return {
    scenario, junit: file, sha256: imported.sha256, pytestExit: expected, ...gate,
  };
}

await mkdir(await guardedPath(root, directory), { recursive: true });
const baseline = await verify("BASELINE", `${directory}/baseline.xml`);
const drift = await verify("DRIFT_UI", `${directory}/drift.xml`);
console.log(JSON.stringify({ baseline, drift }, null, 2));
