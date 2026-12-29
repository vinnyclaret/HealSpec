import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { startDemo, envScenarios } from "../demo-app/server.ts";
import { atomicWrite, guardedPath } from "../src/core/path-guard.ts";
import { readTestReport } from "../src/ops/test-report.ts";
import { runCheck, verifyImportedGate } from "./browser-gate.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = `artifacts/imports/playwright/${randomUUID()}`;
const env = { ...process.env, NO_PROXY: "localhost,127.0.0.1" };
for (const flag of envScenarios(env)) delete env[flag];
delete env.OPENAI_API_KEY;
const cases = [
  { scenario: "BASELINE" },
  { scenario: "DRIFT_UI", failingTest: "registered quote button submits", locator: true },
  { scenario: "BUG_API", failingTest: "quote API returns the expected", rule: "CONTRACT_DRIFT" },
];

await mkdir(await guardedPath(root, directory), { recursive: true });
const results = [];
for (const { scenario, failingTest, locator, rule } of cases) {
  const stem = scenario.toLowerCase();
  const file = `${directory}/${stem}.xml`;
  const expected = failingTest ? 1 : 0;
  const demo = await startDemo(failingTest ? [scenario] : []);
  let exit;
  try {
    const run = await runCheck(root, process.execPath, [
      "node_modules/@playwright/test/cli.js", "test", "--config", "tests/playwright/playwright.config.mjs",
    ], {
      ...env,
      HEALSPEC_PLAYWRIGHT_URL: demo.url,
      HEALSPEC_PLAYWRIGHT_JUNIT: await guardedPath(root, file),
      HEALSPEC_PLAYWRIGHT_RUN_DIRECTORY: await guardedPath(root, `${directory}/${stem}-output`),
    });
    exit = run.code;
    if (exit !== expected) throw new Error(`Unexpected Playwright exit for ${scenario}: ${exit}`);
  } finally { await demo.close(); }
  const report = await readTestReport(root, file, "playwright");
  if (report.passed !== 3 - expected || report.failed !== expected || report.skipped ||
      (failingTest && !report.cases.some(item => item.outcome === "failed" &&
        item.label.includes(failingTest) && item.locatorSignal === Boolean(locator)))) {
    throw new Error(`Unexpected Playwright JUnit results for ${scenario}`);
  }
  const gate = await verifyImportedGate(root, { scenario, file, report, expected, env, rule });
  results.push({ scenario, junit: file, sha256: report.sha256, playwrightExit: exit, ...gate });
}
await atomicWrite(await guardedPath(root, `${directory}/verification.json`), JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify(results, null, 2));
