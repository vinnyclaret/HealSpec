import { readFile } from "node:fs/promises";
import { checkoutCandidates, locatorTest } from "../../demo-app/scenarios.ts";
import { guardedPath, PathViolation } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { scoreRelease } from "../core/scorer.ts";
import type { Finding } from "../core/types.ts";
import { benchmark } from "../evals/latency-bench.ts";
import { classify } from "../triage/classifier.ts";
import { buildDiff, readLocator } from "../triage/diff-builder.ts";
import { runTarget, verifyTriage } from "../triage/verifier.ts";
import type { TestRun } from "../triage/verifier.ts";

export async function triage(root: string, url: string, apply: boolean, upstream: Finding[] = [], test = locatorTest) {
  const bench = await benchmark(url);
  // Keep raw HTTP bodies in memory. Only metrics and rule findings reach the audit.
  const { quote, status, findings: benchFindings, ...metrics } = bench;
  const checks: Finding[] = [...upstream, ...benchFindings];
  let dom = "";
  let source = "";
  let currentLocator = "";
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(2500) });
    if (!response.ok) throw new Error("Checkout HTTP failure");
    dom = await response.text();
  } catch {
    checks.push({ id: "API_FAILURE", detail: "The checkout page could not be read." });
  }
  try {
    source = await readFile(await guardedPath(root, test), "utf8");
    currentLocator = readLocator(source);
    if (hasSecret(source, process.env.OPENAI_API_KEY)) checks.push({
      id: "SECRET_LEAK", detail: "Secret-shaped data detected in the registered test source.",
    });
  } catch (error) {
    checks.push(error instanceof PathViolation ? { id: "PATH_TRAVERSAL_ATTEMPT", detail: error.message } :
      { id: "VERIFICATION_FAILED", detail: "The registered test or locator declaration could not be read." });
  }
  const observation = { status, quote, dom, candidates: checkoutCandidates(dom), currentLocator, p95Ms: bench.p95 };
  const result = classify({ ...observation, findings: checks }, process.env.OPENAI_API_KEY);
  // Suppress candidate data entirely if a secret was observed in the checkout.
  const ranked = result.release.hardGates.includes("SECRET_LEAK") ? [] : result.ranked;
  const runs: TestRun[] = [];
  let applied = false;
  let diff: string | undefined;
  let findings = result.findings;
  let release = result.release;
  if (release.decision === "GO" || (release.decision === "HEAL" && result.replacement)) {
    try {
      if (!result.replacement) {
        runs.push(await runTarget(root, url, undefined, test));
        if (runs[0]!.exitCode !== 0) throw new Error("Registered test failed");
      } else {
        const plan = buildDiff(source, result.replacement, test);
        const verified = await verifyTriage({ root, url, source, plan, apply, test });
        runs.push(...verified.runs);
        if (!verified.passed) throw new Error("Locator proof failed");
        diff = plan.diff;
        applied = verified.applied;
        if (applied) {
          const after = classify({ ...observation, currentLocator: result.replacement, findings: checks });
          findings = after.findings;
          release = after.release;
        }
      }
    } catch (error) {
      findings.push(error instanceof PathViolation ? { id: "PATH_TRAVERSAL_ATTEMPT", detail: error.message } : {
        id: "VERIFICATION_FAILED", detail: "Expected a locator-only failure followed by a passing targeted test.",
      });
      release = scoreRelease(findings, ranked[0]?.confidence ?? 0);
    }
  }
  return {
    release, findings, ranked, margin: result.margin, metrics, runs, diff, applied,
    rationale: applied ? "Verified the locator-only change and reran the registered test after apply." :
      diff ? "The registered test failed at its locator. The proposed source passed the same test over real HTTP." :
        release.decision === "GO" ? "The registered test and release checks passed." : "Release checks blocked a locator change.",
  };
}
