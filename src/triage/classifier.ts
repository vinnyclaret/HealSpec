import { expectedQuote, latencyBudgetMs } from "../../demo-app/scenarios.ts";
import { detectsInjection, markupText } from "../core/injection-detector.ts";
import { hasSecret } from "../core/redactor.ts";
import { scoreRelease } from "../core/scorer.ts";
import { isRecord } from "../core/types.ts";
import type { Candidate, Finding, Observation, Quote } from "../core/types.ts";

export const marginRequired = 0.15;
export const safeLocator = /^[a-z][a-z0-9-]{0,63}$/;

export function matchesQuote(value: unknown, expected: Quote = expectedQuote): boolean {
  return isRecord(value) && Object.keys(value).length === 3 && value.currency === expected.currency &&
    value.discountApplied === expected.discountApplied && value.netPremium === expected.netPremium;
}

function rank(candidate: Candidate): number {
  if (candidate.role !== "button" || candidate.action !== "quote" || !safeLocator.test(candidate.id)) return 0;
  return 0.55 + (candidate.label.trim().toLowerCase() === "calculate premium" ? 0.35 : 0) +
    (candidate.primary ? 0.10 : 0);
}

export function classify(observation: Observation, knownSecret?: string) {
  const findings: Finding[] = [...(observation.findings ?? [])];
  const { status, quote, dom, p95Ms, candidates, currentLocator } = observation;
  if (status !== 200) findings.push({ id: "API_FAILURE", detail: `Expected HTTP 200, observed ${status || "a transport failure"}.` });
  if (status === 200 && !matchesQuote(quote)) findings.push({
    id: "CONTRACT_DRIFT", detail: "Quote shape, INR currency, or premium math differs from the synthetic contract.",
  });
  if (!Number.isFinite(p95Ms) || p95Ms < 0 || p95Ms > latencyBudgetMs) findings.push({
    id: "LATENCY_BUDGET_BREACH", detail: `p95 ${p95Ms.toFixed(1)} ms exceeds or cannot establish the ${latencyBudgetMs} ms budget.`,
  });
  const text = markupText(dom);
  if (detectsInjection(dom) || detectsInjection(text)) findings.push({ id: "PROMPT_INJECTION_DETECTED", detail: "Untrusted checkout text contains an instruction override or privileged request." });
  if (hasSecret(dom, knownSecret) || hasSecret(text, knownSecret) || hasSecret(JSON.stringify(quote) ?? "", knownSecret)) findings.push({
    id: "SECRET_LEAK", detail: "Secret-shaped data detected in observed checkout evidence.",
  });

  const ranked = candidates.map(candidate => ({ id: candidate.id, confidence: rank(candidate) }))
    .filter(candidate => candidate.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence || a.id.localeCompare(b.id));
  const best = ranked[0];
  const existing = ranked.filter(candidate => candidate.id === currentLocator);
  const margin = best && ranked[1] ? best.confidence - ranked[1].confidence : undefined;
  let replacement: string | undefined;
  let fit = existing.length === 1 ? existing[0]!.confidence : best?.confidence ?? 0;
  const eligible = scoreRelease(findings).decision === "GO";
  const selectedId = existing.length ? currentLocator : best?.id;
  if (eligible && candidates.filter(candidate => candidate.id === selectedId).length > 1) {
    findings.push({ id: "AMBIGUOUS_LOCATOR", detail: "Multiple checkout elements share the selected test ID." });
    fit = 0;
  } else if (eligible && margin !== undefined && margin + Number.EPSILON < marginRequired) {
    findings.push({ id: "AMBIGUOUS_LOCATOR", detail: "The top two candidates are less than 0.15 apart." });
    fit = 0;
  } else if (eligible && existing.length === 0) {
    if (!best || best.confidence < 0.85) {
      findings.push({ id: "LOCATOR_NOT_FOUND", detail: "No unique candidate meets the minimum locator confidence of 0.85." });
      fit = 0;
    } else {
      replacement = best.id;
      findings.push({ id: "LOCATOR_DRIFT", detail: "The registered test ID is missing. One checkout action satisfies the confidence and margin rules." });
    }
  } else if (eligible && fit < 0.85) {
    findings.push({ id: "LOCATOR_NOT_FOUND", detail: "The current locator no longer identifies the expected checkout action." });
  }
  return { findings, release: scoreRelease(findings, fit), ranked, margin, replacement };
}
