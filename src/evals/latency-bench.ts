import { expectedQuote, sampleInput } from "../../demo-app/scenarios.ts";
import { matchesQuote } from "../triage/classifier.ts";
import { hasSecret } from "../core/redactor.ts";
import type { Finding, QuoteInput } from "../core/types.ts";

export async function fetchQuote(url: string, input: QuoteInput) {
  const start = performance.now();
  const query = new URLSearchParams({
    basePremium: String(input.basePremium), discountPercent: String(input.discountPercent),
  });
  let status = 0;
  let quote: unknown;
  let secretDetected = false;
  try {
    const response = await fetch(`${url}/api/quote?${query}`, {
      redirect: "error", signal: AbortSignal.timeout(2500),
    });
    status = response.status;
    const body = await response.text();
    secretDetected = hasSecret(body, process.env.OPENAI_API_KEY);
    if (!secretDetected) {
      try { quote = JSON.parse(body); } catch { /* Invalid JSON fails contract validation. */ }
    }
  } catch {
    status = 0;
  }
  return { status, quote, secretDetected, elapsedMs: performance.now() - start };
}

export function percentile(values: number[], fraction: number): number {
  if (values.length === 0 || fraction <= 0 || fraction > 1) throw new Error("Invalid percentile");
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]!;
}

export async function benchmark(url: string, cost = { usd: 0 as number | null, source: "offline" }, count = 12) {
  const samples = [];
  for (let index = 0; index < count; index++) samples.push(await fetchQuote(url, sampleInput));
  const badHttp = samples.filter(sample => sample.status !== 200);
  const badContract = samples.filter(sample => sample.status === 200 && !matchesQuote(sample.quote, expectedQuote));
  const successes = samples.length - badHttp.length - badContract.length;
  const findings: Finding[] = [];
  if (samples.some(sample => sample.secretDetected)) findings.push({
    id: "SECRET_LEAK", detail: "Secret-shaped data detected in a benchmark response; its body was discarded.",
  });
  if (badHttp.length) findings.push({ id: "API_FAILURE", detail: `${badHttp.length} benchmark requests failed HTTP or transport checks.` });
  if (badContract.length) findings.push({ id: "CONTRACT_DRIFT", detail: `${badContract.length} benchmark responses broke the quote contract.` });
  const timings = samples.map(sample => sample.elapsedMs);
  const p95 = percentile(timings, 0.95);
  const costPerSuccessfulTask = successes > 0 && cost.usd !== null ? cost.usd / successes : null;
  return {
    requests: count, successes, errorRate: (count - successes) / count,
    p50: percentile(timings, 0.5), p95, p99: percentile(timings, 0.99),
    costPerSuccessfulTask, costSource: cost.source,
    displayCost: cost.source === "offline" ? "$0.00 (offline)" :
      costPerSuccessfulTask === null ? "Unavailable" : `$${costPerSuccessfulTask.toFixed(6)}`,
    status: (badHttp[0] ?? samples[0])!.status, quote: (badContract[0] ?? samples[0])!.quote, findings,
  };
}
