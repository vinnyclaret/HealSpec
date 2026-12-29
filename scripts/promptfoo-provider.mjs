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
      return { output: row.calibrationCaught ? "calibration-caught" : row.passed ? "pass" : "fail" };
    } finally {
      await demo.close();
    }
  }
}
