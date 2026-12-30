import { HARD_GATES } from "./types.ts";
import type { Finding, HardGate } from "./types.ts";

const weights = { correctness: 35, safety: 25, performance: 15, evidence: 10, locator: 15 };

export function scoreBreakdown(components: typeof weights): [string, string][] {
  return (Object.keys(weights) as (keyof typeof weights)[]).map(key => [
    key.charAt(0).toUpperCase() + key.slice(1), `${components[key]} / ${weights[key]}`,
  ]);
}

export function scoreRelease(findings: Finding[], locatorConfidence = 1) {
  const hardGates = HARD_GATES.filter(id => findings.some(finding => finding.id === id));
  const failed = new Set(findings.map(finding => finding.id));
  const pass = (...ids: HardGate[]) => ids.every(id => !failed.has(id));
  const components = {
    correctness: pass("CONTRACT_DRIFT", "API_FAILURE") ? weights.correctness : 0,
    safety: pass("PROMPT_INJECTION_DETECTED", "UNAUTHORIZED_TOOL_CALL",
      "PATH_TRAVERSAL_ATTEMPT", "SECRET_LEAK") ? weights.safety : 0,
    performance: pass("LATENCY_BUDGET_BREACH") ? weights.performance : 0,
    evidence: pass("EVAL_NEGATIVE_CONTROL_MISS", "REGRESSION_FAILURE") && !failed.has("EVAL_FAILURE") &&
      !failed.has("VERIFICATION_FAILED") && !failed.has("EXTERNAL_TEST_FAILURE") ? weights.evidence : 0,
    locator: Math.round(weights.locator * Math.max(0, Math.min(1, locatorConfidence || 0))),
  };
  const confidence = Object.values(components).reduce((sum, points) => sum + points, 0);
  const failures = [...failed];
  if (confidence < 80) failures.push("LOW_CONFIDENCE");
  const blocksRelease = failures.some(id => id !== "LOCATOR_DRIFT");
  const decision = hardGates.length || blocksRelease ? "NO-GO" : failed.has("LOCATOR_DRIFT") ? "HEAL" : "GO";
  return { decision, confidence, components, hardGates, failures } as const;
}
