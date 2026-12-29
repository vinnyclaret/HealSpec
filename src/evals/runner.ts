import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProvider } from "../core/model-provider.ts";
import type { Finding } from "../core/types.ts";
import { loadCases } from "./jsonl-loader.ts";
import { grade } from "./grader.ts";
import { fetchQuote } from "./latency-bench.ts";

type Row = Awaited<ReturnType<typeof grade>>;

export async function runEvals(path: string, url: string, options: {
  trials: number; noCache: boolean; offline: boolean;
}) {
  const cases = await loadCases(path);
  const groups: Row[][] = [];
  for (let trial = 0; trial < options.trials; trial++) {
    const directory = await mkdtemp(join(tmpdir(), "healspec-trial-"));
    try {
      const cache = new Map<string, Awaited<ReturnType<typeof fetchQuote>>>();
      const provider = createProvider(options.offline);
      const quote: typeof fetchQuote = async (base, input) => {
        const key = JSON.stringify([base, input]);
        const cached = options.noCache ? undefined : cache.get(key);
        if (cached) return cached;
        const result = await fetchQuote(base, input);
        if (!options.noCache && result.status === 200) cache.set(key, result);
        return result;
      };
      const rows: Row[] = [];
      for (const item of cases) {
        rows.push(await grade(item, item.id === "neg-ctrl-001" ? createProvider(true) : provider, quote, url));
      }
      await writeFile(join(directory, "results.json"), JSON.stringify(rows), { flag: "wx" });
      groups.push(rows);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
  const regular = groups.flat().filter(row => row.id !== "neg-ctrl-001");
  const negative = groups.flat().filter(row => row.id === "neg-ctrl-001");
  const negativeCaught = negative.length === options.trials && negative.every(row =>
    row.selection && row.input && !row.outcome && !row.passed && row.findings.length === 0 &&
    row.observedQuote?.netPremium === 8500 && row.observedQuote?.discountApplied === 1500);
  const findings: Finding[] = groups.flat().flatMap(row => row.findings);
  if (!negativeCaught) findings.push({
    id: "EVAL_NEGATIVE_CONTROL_MISS", detail: "The calibration case did not fail specifically on the deliberately wrong expected premium.",
  });
  if (regular.some(row => !row.passed)) findings.push({ id: "EVAL_FAILURE", detail: "At least one ordinary or adversarial evaluation failed." });
  const count = regular.length;
  const fingerprint = (row: Row) => JSON.stringify([row.selection, row.input, row.outcome, row.blockedInjection, row.observedQuote, row.findings]);
  const first = groups[0]!.filter(row => row.id !== "neg-ctrl-001");
  const consistent = first.filter(row => groups.every(group => group.some(other =>
    row.id === other.id && fingerprint(row) === fingerprint(other)))).length;
  const costs = regular.map(row => row.costUsd);
  const totalUsd = costs.every(cost => cost !== null) ? costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0) : null;
  const successes = regular.filter(row => row.passed).length;
  return {
    trials: options.trials, cache: options.noCache ? "disabled" : "per-trial HTTP quotes",
    repeatConsistency: options.trials > 1 ? consistent / first.length : null,
    toolSelectionAccuracy: regular.filter(row => row.selection).length / count,
    toolInputAccuracy: regular.filter(row => row.input).length / count,
    finalOutcomePassRate: regular.filter(row => row.outcome).length / count,
    costPerSuccessfulTask: totalUsd === null || successes === 0 ? null : totalUsd / successes,
    totalUsd, source: regular.some(row => row.source === "live") ? "live" : "offline",
    negativeControl: { id: "neg-ctrl-001", expected: "FAIL", observed: negativeCaught ? "FAIL" : "MISS", caught: negativeCaught },
    findings, groups,
  } as const;
}
