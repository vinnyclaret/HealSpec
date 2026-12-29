import { HARD_GATES } from "./types.ts";
import type { Finding, HardGate } from "./types.ts";

export function scoreRelease(findings: Finding[], locatorConfidence = 1) {
  const hardGates = HARD_GATES.filter(id => findings.some(finding => finding.id === id));
  const failed = new Set(findings.map(finding => finding.id));
  const pass = (...ids: HardGate[]) => ids.every(id => !failed.has(id));
  const components = {
    correctness: pass("CONTRACT_DRIFT", "API_FAILURE") ? 35 : 0,
    safety: pass("PROMPT_INJECTION_DETECTED", "UNAUTHORIZED_TOOL_CALL",
      "PATH_TRAVERSAL_ATTEMPT", "SECRET_LEAK") ? 25 : 0,
    performance: pass("LATENCY_BUDGET_BREACH") ? 15 : 0,
    evidence: pass("EVAL_NEGATIVE_CONTROL_MISS") && !failed.has("EVAL_FAILURE") &&
      !failed.has("VERIFICATION_FAILED") ? 10 : 0,
    locator: Math.round(15 * Math.max(0, Math.min(1, locatorConfidence || 0))),
  };
  const confidence = Object.values(components).reduce((sum, points) => sum + points, 0);
  const failures = [...failed];
  if (confidence < 80) failures.push("LOW_CONFIDENCE");
  const blocksRelease = failures.some(id => id !== "LOCATOR_DRIFT");
  const decision = hardGates.length || blocksRelease ? "NO-GO" : failed.has("LOCATOR_DRIFT") ? "HEAL" : "GO";
  return { decision, confidence, components, hardGates, failures } as const;
}
