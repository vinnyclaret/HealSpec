import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startDemo, envScenarios } from "../demo-app/server.ts";
import { atomicWrite, guardedPath } from "../src/core/path-guard.ts";
import { readTestReport } from "../src/ops/test-report.ts";
import { buildAndroidFixture } from "./android-fixture.mjs";
import { runCheck, verifyImportedGate } from "./browser-gate.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = `artifacts/imports/appium/${randomUUID()}`;
const serial = process.env.HEALSPEC_ANDROID_SERIAL;
const endpoint = process.env.HEALSPEC_APPIUM_URL || "http://127.0.0.1:4723";
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if (!/^emulator-\d+$/.test(serial ?? "") || !/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint)) {
  throw new Error("Select a dedicated local emulator with HEALSPEC_ANDROID_SERIAL and a loopback Appium URL");
}
if (!sdk || !process.env.JAVA_HOME) throw new Error("Set ANDROID_HOME and JAVA_HOME");

const env = {
  ...process.env, NO_PROXY: "localhost,127.0.0.1",
  PYTHONDONTWRITEBYTECODE: "1", PYTEST_DISABLE_PLUGIN_AUTOLOAD: "1",
};
for (const flag of envScenarios(env)) delete env[flag];
delete env.OPENAI_API_KEY;
const python = env.HEALSPEC_APPIUM_PYTHON || (process.platform === "win32" ? "python" : "python3");
const adb = join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb");
const check = await runCheck(root, adb, ["-s", serial, "shell", "getprop", "sys.boot_completed"], env);
if (check.code !== 0 || check.stdout.trim() !== "1") throw new Error("The selected Android emulator has not booted");
const status = await fetch(`${endpoint}/status`, { redirect: "error", signal: AbortSignal.timeout(2000) });
if (!status.ok || (await status.json()).value?.ready !== true) throw new Error("The local Appium server is not ready");

const workDir = await guardedPath(root, directory);
await mkdir(workDir, { recursive: true });
const apk = await buildAndroidFixture(root, workDir, env);
const results = [];
for (const scenario of ["BASELINE", "DRIFT_UI"]) {
  const expected = scenario === "BASELINE" ? 0 : 1;
  const file = `${directory}/${scenario.toLowerCase()}.xml`;
  const demo = await startDemo(expected ? [scenario] : []);
  let exit;
  try {
    const result = await runCheck(root, python, [
      "-m", "pytest", "-q", "-s", "--tb=short", "-p", "no:cacheprovider",
      "tests/appium/test_checkout.py", `--junitxml=${file}`,
    ], {
      ...env, HEALSPEC_APPIUM_URL: endpoint, HEALSPEC_ANDROID_SERIAL: serial,
      HEALSPEC_APPIUM_SCENARIO: scenario, HEALSPEC_APPIUM_APK: apk,
      HEALSPEC_APPIUM_QUOTE_PORT: new URL(demo.url).port,
    });
    exit = result.code;
    if (exit !== expected) throw new Error(`Unexpected Appium pytest exit for ${scenario}: ${exit}`);
  } finally {
    await demo.close();
  }
  const report = await readTestReport(root, file, "appium");
  if (report.passed !== 2 - expected || report.failed !== expected || report.skipped ||
      report.cases.filter(item => item.outcome === "failed" && item.locatorSignal).length !== expected) {
    throw new Error(`Unexpected Appium test results for ${scenario}`);
  }
  const gate = await verifyImportedGate(root, { scenario, file, report, expected, env });
  results.push({ scenario, junit: file, sha256: report.sha256, pytestExit: exit, ...gate });
}
await atomicWrite(await guardedPath(root, `${directory}/verification.json`), JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify(results, null, 2));
