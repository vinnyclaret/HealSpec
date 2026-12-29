import { randomUUID } from "node:crypto";
import { open, readFile, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { policyScenario, startPolicy } from "../demo-app/policy.ts";
import { atomicWrite, guardedPath } from "../src/core/path-guard.ts";
import { readTestReport } from "../src/ops/test-report.ts";
import { runCheck } from "./browser-gate.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = "tests/playwright/policy.spec.mjs";
const originalLocator = 'const payButtonTestId = "pay-premium";';
const proposedLocator = 'const payButtonTestId = "submit-premium";';
const rules = ["ELIGIBILITY_BYPASS", "PAYMENT_AMOUNT", "DUPLICATE_PAYMENT", "UNPAID_ISSUANCE", "BROWSER_JOURNEY"];
const env = { ...process.env, NO_PROXY: "localhost,127.0.0.1", HEALSPEC_POLICY_CHECK: "1" };
delete env.OPENAI_API_KEY;
delete env.HEALSPEC_POLICY_CANDIDATE;

async function gate(scenario, apply = false) {
  const directory = `artifacts/imports/policy/${randomUUID()}`;
  const demo = await startPolicy(scenario);
  const runs = [];
  const command = ["node_modules/@playwright/test/cli.js", "test", "--config", "tests/playwright/playwright.config.mjs"];
  const notes = [];
  let applied = false;
  let decision = "NO-GO";
  let failures = [];
  const sourcePath = await guardedPath(root, target);

  async function run(label, candidate) {
    const file = `${directory}/${label}.xml`;
    const { code } = await runCheck(root, process.execPath, command, {
      ...env,
      HEALSPEC_PLAYWRIGHT_URL: demo.url,
      HEALSPEC_PLAYWRIGHT_JUNIT: await guardedPath(root, file),
      HEALSPEC_PLAYWRIGHT_RUN_DIRECTORY: await guardedPath(root, `${directory}/${label}-output`),
      ...(candidate ? { HEALSPEC_POLICY_CANDIDATE: "submit-premium" } : {}),
    });
    const runRecord = { label, command: ["node", ...command], exitCode: code };
    runs.push(runRecord);
    const report = await readTestReport(root, file, "playwright");
    runRecord.report = report;
    if (report.cases.length !== rules.length || report.skipped ||
        code !== Number(report.failed > 0) ||
        rules.some(rule => report.cases.filter(item => item.label.includes(`${rule}:`)).length !== 1)) {
      throw new Error("Incomplete policy release evidence");
    }
    return report;
  }

  try {
    const original = await readFile(sourcePath, "utf8");
    const baseline = await run("registered");
    const failed = baseline.cases.filter(item => item.outcome === "failed");
    failures = failed.map(item => rules.find(rule => item.label.includes(`${rule}:`)));
    if (!failed.length) decision = "GO";
    else if (failures.length === 1 && failures[0] === "BROWSER_JOURNEY" && failed[0].locatorSignal &&
        scenario === "drift" && original.split(originalLocator).length === 2) {
      // The demo has one fixed candidate. The entire suite must pass with it before offering a patch.
      if (!(await run("proposed", true)).failed) {
        decision = "HEAL";
        failures = [];
        notes.push("Registered payment selector is missing. The alternate selector passed all policy checks.");
        if (apply) {
          const proposal = original.replace(originalLocator, proposedLocator);
          const lock = await guardedPath(root, "artifacts/imports/policy/apply.lock");
          const handle = await open(lock, "wx");
          try {
            if (await readFile(sourcePath, "utf8") !== original) throw new Error("Registered test changed during verification");
            await atomicWrite(sourcePath, proposal);
            try {
              if ((await run("applied")).failed) throw new Error("Applied selector failed verification");
              applied = true;
            } finally {
              if (!applied && await readFile(sourcePath, "utf8") === proposal) {
                await atomicWrite(sourcePath, original);
              }
            }
          } finally {
            await handle.close();
            await unlink(lock);
          }
        }
      }
    }
  } catch (error) {
    decision = "NO-GO";
    failures.push("POLICY_VERIFICATION_ERROR");
    console.error("The policy verification did not complete:", error.message);
  } finally {
    await demo.close();
  }
  const exitCode = decision === "GO" || applied ? 0 : 1;
  const audit = { scenario, adapter: "policy-v1", decision, failures, applied, exitCode, runs, notes,
    ...(decision === "HEAL" ? { proposal: { target, before: originalLocator, after: proposedLocator } } : {}) };
  const auditPath = `${directory}/verification.json`;
  await atomicWrite(await guardedPath(root, auditPath), JSON.stringify(audit, null, 2) + "\n");
  console.log(`${scenario}: ${decision}${failures.length ? " · " + failures.join(", ") : ""}`);
  if (audit.proposal) console.log(`${applied ? "Applied" : "Proposed"} ${target}\n-${originalLocator}\n+${proposedLocator}`);
  console.log(`Policy audit: ${auditPath}`);
  return audit;
}

const [scenario, option, ...extra] = process.argv.slice(2);
if (scenario === "--matrix" && !option) {
  const expected = [
    ["baseline", "GO"], ["drift", "HEAL"], ["wrong-amount", "NO-GO", "PAYMENT_AMOUNT"],
    ["eligibility-bypass", "NO-GO", "ELIGIBILITY_BYPASS"], ["duplicate-payment", "NO-GO", "DUPLICATE_PAYMENT"],
    ["unpaid-issuance", "NO-GO", "UNPAID_ISSUANCE"], ["drift-and-wrong-amount", "NO-GO", "PAYMENT_AMOUNT"],
  ];
  const source = await guardedPath(root, target);
  const before = await readFile(source, "utf8");
  for (const [name, decision, rule] of expected) {
    const audit = await gate(policyScenario(name));
    if (audit.decision !== decision || audit.exitCode !== Number(decision !== "GO") ||
        (rule && !audit.failures.includes(rule)) || audit.applied ||
        (decision === "NO-GO" && (audit.proposal || audit.runs.length !== 1))) {
      throw new Error(`Unexpected policy verdict or repair activity for ${name}`);
    }
  }
  if (before !== await readFile(source, "utf8")) throw new Error("The matrix changed the registered test");
} else {
  const selected = policyScenario(scenario);
  if (extra.length || (option !== undefined && (option !== "--apply" || selected !== "drift"))) {
    throw new Error("Use --apply only with the drift scenario");
  }
  process.exitCode = (await gate(selected, option === "--apply")).exitCode;
}
