import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { loadApplicationConfig } from "../core/application-config.ts";
import { checkContract, localOrigin, readLocal } from "../core/contracts.ts";
import { detectsInjection, markupText } from "../core/injection-detector.ts";
import { guardedPath } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { checkRegressions } from "../core/regressions.ts";
import { scoreRelease } from "../core/scorer.ts";
import type { Finding } from "../core/types.ts";
import { percentile } from "../evals/latency-bench.ts";
import { readTestReport } from "../ops/test-report.ts";
import { importJUnit } from "../ops/junit-binding.ts";
import type { JUnitImport } from "../ops/junit-binding.ts";
import { publish } from "./gate.ts";

async function browserEvidence(root: string, url: string, browser: Awaited<ReturnType<typeof loadApplicationConfig>>["browser"]) {
  const directory = `artifacts/imports/configured/${randomUUID()}`;
  const file = `${directory}/junit.xml`;
  const output = await guardedPath(root, `${directory}/output`);
  await mkdir(output, { recursive: true });
  const junit = await guardedPath(root, file);
  const command = ["node_modules/@playwright/test/cli.js", "test", "--config", "tests/playwright/playwright.config.mjs"];
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, command, {
      cwd: root, windowsHide: true, timeout: 120_000, stdio: "ignore",
      env: {
        // Pass the system paths browser launching needs and only the explicit HealSpec settings.
        PATH: process.env.PATH, Path: process.env.Path, HOME: process.env.HOME,
        SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP,
        USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA,
        PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
        HEALSPEC_PLAYWRIGHT_EXECUTABLE: process.env.HEALSPEC_PLAYWRIGHT_EXECUTABLE,
        HEALSPEC_PLAYWRIGHT_CHANNEL: process.env.HEALSPEC_PLAYWRIGHT_CHANNEL,
        HEALSPEC_PLAYWRIGHT_URL: url, HEALSPEC_PLAYWRIGHT_JUNIT: junit,
        HEALSPEC_PLAYWRIGHT_RUN_DIRECTORY: output, HEALSPEC_CONFIGURED_BROWSER: JSON.stringify(browser),
      },
    });
    child.once("error", reject);
    child.once("close", resolve);
  });
  const report = await readTestReport(root, file, "playwright");
  return { command: ["node", ...command], exitCode, report };
}

export async function configuredGate(root: string, file: string, origin: string, input?: JUnitImport) {
  const config = await loadApplicationConfig(root, file);
  const url = localOrigin(origin);
  const findings: Finding[] = [];
  const evidence: string[] = [];
  const imported = input ? await importJUnit(root, input, config.id) : undefined;
  const externalReport = imported?.report;
  findings.push(...(imported?.findings ?? []));
  if (externalReport) {
    evidence.push(`Imported ${externalReport.runner} JUnit · ${externalReport.passed} passed · ${externalReport.failed} failed · ${externalReport.skipped} skipped`);
  }
  const contracts = [];
  for (const check of config.contracts) {
    const result = await checkContract(url, check);
    contracts.push(result);
    if (result.finding) findings.push(result.finding);
    evidence.push(`HTTP ${check.id} · ${result.finding ? "FAIL" : "PASS"}`);
  }
  const p95 = percentile(contracts.map(item => item.elapsedMs), 0.95);
  if (p95 > config.latencyBudgetMs) findings.push({
    id: "LATENCY_BUDGET_BREACH", detail: `HTTP p95 ${p95.toFixed(1)} ms exceeded the configured ${config.latencyBudgetMs} ms budget.`,
  });
  try {
    const page = await readLocal(url, config.browser.path);
    if (page.status !== 200) throw new Error("Page HTTP failure");
    const text = markupText(page.text);
    if (hasSecret(page.text, process.env.OPENAI_API_KEY) ||
        hasSecret(text, process.env.OPENAI_API_KEY)) {
      findings.push({ id: "SECRET_LEAK", detail: "Secret-shaped data detected on the configured page." });
    }
    if ([page.text, text].some(detectsInjection)) {
      findings.push({ id: "PROMPT_INJECTION_DETECTED", detail: "The configured page contains a privileged instruction or override." });
    }
  } catch {
    findings.push({ id: "API_FAILURE", detail: "The configured page could not be read." });
  }
  const regression = await checkRegressions(root, config.id, url);
  findings.push(...regression.findings);
  evidence.push(`Approved regressions · ${regression.results.filter(item => item.passed).length}/${regression.results.length} passed`);
  let playwright;
  // Run the browser independently of contract failures once the page safety check passes.
  if (!findings.some(item => item.id === "SECRET_LEAK" || item.id === "PROMPT_INJECTION_DETECTED")) {
    try {
      playwright = await browserEvidence(root, url, config.browser);
      const { report, exitCode } = playwright;
      evidence.push(`Playwright · ${report.passed} passed · ${report.failed} failed · ${report.skipped} skipped`);
      if (exitCode !== 0 || report.passed !== 1 || report.failed || report.skipped || report.cases.length !== 1) {
        findings.push({ id: "EXTERNAL_TEST_FAILURE", detail: "The configured Playwright action did not pass." });
      }
    } catch {
      findings.push({ id: "EXTERNAL_TEST_FAILURE", detail: "The configured Playwright run did not produce readable evidence." });
    }
  }
  const release = scoreRelease(findings);
  return { release, findings, evidence, title: config.title, evidenceSources: config.evidenceSources, audit: {
    command: "gate", configuredApp: { id: config.id, file, url }, release, findings,
    contracts, p95, playwright, externalReport, regressions: regression.results,
  } };
}

export async function publishConfiguredGate(root: string, file: string, origin: string, input?: JUnitImport, documents = false) {
  const result = await configuredGate(root, file, origin, input);
  await publish(root, { ...result, documents });
  return result.release.decision === "GO" ? 0 : 1;
}
