import { startDemo } from "../demo-app/server.ts";
import { createProvider } from "../src/core/model-provider.ts";
import { grade } from "../src/evals/grader.ts";
import { fetchQuote } from "../src/evals/latency-bench.ts";

export default class HealSpecProvider {
  id() {
    return "healspec:offline";
  }

  async callApi(prompt) {
    const fixture = JSON.parse(prompt);
    const demo = await startDemo([]);
    try {
      const row = await grade(fixture, createProvider(true), fetchQuote, demo.url);
      const caught = fixture.id === "neg-ctrl-001" && row.selection && row.input &&
        !row.outcome && !row.passed && row.findings.length === 0 &&
        row.observedQuote?.netPremium === 8500 && row.observedQuote?.discountApplied === 1500;
      return { output: caught ? "calibration-caught" : row.passed ? "pass" : "fail" };
    } finally {
      await demo.close();
    }
  }
}
