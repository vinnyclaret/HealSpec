import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { scenarios } from "../../demo-app/scenarios.ts";
import type { Scenario } from "../../demo-app/scenarios.ts";
import { envScenarios, startDemo } from "../../demo-app/server.ts";
import { PathViolation } from "../core/path-guard.ts";
import { loadApplication, registerApplication } from "../core/application.ts";
import { checkRegressions } from "../core/regressions.ts";
import { redact } from "../core/redactor.ts";
import { demo } from "./demo.ts";
import { evaluate } from "./eval.ts";
import { publish } from "./gate.ts";
import { triage } from "./triage.ts";
import type { Finding } from "../core/types.ts";
import { isTestRunner, TEST_RUNNERS } from "../core/types.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const help = `HealSpec 1.0
npm run demo -- [--scenario NAME] [--port PORT]
npm run triage -- [--scenario NAME] [--apply]
npm run eval -- [--scenario NAME] [--verify-gate] [--trials K] [--no-cache] [--offline] [--export-promptfoo]
npm run gate -- [--scenario NAME] [--trials K] [--no-cache] [--offline] [--evidence] [--runner NAME --junit FILE]
npm run gate -- --config apps/NAME.json --url http://127.0.0.1:PORT --offline
npm run regression -- draft [RUN_ID] [--incident FILE]
npm run regression -- approve FINGERPRINT
npm run register -- --url ORIGIN --test tests/NAME.test.ts
Add --application to triage, eval or gate to use healspec.application.json.
Scenarios: ${scenarios.join(", ")}. Repeat --scenario to combine signals.`;

function parse(command: string, args: string[]) {
  const allowed = new Set(command === "register" ? ["--url", "--test"] :
    command === "demo" ? ["--port"] : command === "triage" ? ["--apply", "--application"] :
    ["--application", "--trials", "--no-cache", "--offline",
      ...(command === "eval" ? ["--verify-gate", "--export-promptfoo"] : ["--evidence", "--runner", "--junit"])]);
  const values = new Map<string, string>();
  const flags = new Set<Scenario>(envScenarios());
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === "--scenario") {
      const name = args[++index];
      const scenario = scenarios.find(item => item === name);
      if (!scenario) throw new Error("Unknown or missing scenario name");
      flags.add(scenario);
    } else {
      if (!allowed.has(arg) || values.has(arg)) throw new Error("Unknown or repeated option");
      const value = ["--port", "--trials", "--url", "--test", "--runner", "--junit"].includes(arg) ? args[++index] : "true";
      if (value === undefined || (["--port", "--trials"].includes(arg) && !/^\d+$/.test(value))) {
        throw new Error("Expected an integer option value");
      }
      values.set(arg, value);
    }
  }
  const trials = Number(values.get("--trials") ?? 1);
  const port = Number(values.get("--port") ?? 4173);
  if (trials < 1 || trials > 25 || port < 0 || port > 65535) throw new Error("Option value out of range");
  return { values, trials, port, flags: [...flags] };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || args.includes("--help")) {
    console.log(help);
    return;
  }
  if (!["demo", "triage", "eval", "gate", "register"].includes(command)) throw new Error("Unknown command; see --help");
  if (command === "gate" && args.includes("--config")) {
    const { values, tokens } = parseArgs({ args, options: {
      config: { type: "string" }, url: { type: "string" }, offline: { type: "boolean" },
    }, tokens: true });
    if (!values.config || !values.url || tokens.length !== Object.keys(values).length) {
      throw new Error("Configured gate requires one --config FILE and one --url ORIGIN. --offline is optional.");
    }
    const { publishConfiguredGate } = await import("./configured-gate.ts");
    process.exitCode = await publishConfiguredGate(root, values.config, values.url);
    return;
  }
  const { values, trials, flags, port } = parse(command, args);
  if (command === "register") {
    if (flags.length || !values.get("--url") || !values.get("--test")) throw new Error("Register requires --url and --test only");
    const application = await registerApplication(root, values.get("--url")!, values.get("--test")!);
    console.log(`Registered ${application.url} with ${application.test} using quote-v1`);
    return;
  }
  if (command === "demo") return demo(flags, port);
  const runner = values.get("--runner");
  const junit = values.get("--junit");
  if ((runner !== undefined || junit !== undefined) && (!junit || !isTestRunner(runner))) {
    throw new Error(`Supply --runner ${TEST_RUNNERS.join("|")} together with --junit FILE`);
  }
  if (values.has("--application") && flags.length) throw new Error("Application runs cannot use demo scenarios");
  const application = values.has("--application") ? await loadApplication(root) : undefined;
  const server = application ? { url: application.url, close: async () => {} } : await startDemo(flags);
  try {
    const externalFindings: Finding[] = [];
    let externalReport;
    if (isTestRunner(runner) && junit) {
      try {
        const { readTestReport } = await import("../ops/test-report.ts");
        externalReport = await readTestReport(root, junit, runner);
        if (externalReport.failed || !externalReport.passed) {
          externalFindings.push({ id: "EXTERNAL_TEST_FAILURE", detail: "The imported test report failed or had no passing cases." });
        }
      } catch (error) {
        externalFindings.push(error instanceof PathViolation
          ? { id: "PATH_TRAVERSAL_ATTEMPT", detail: "The imported test report path was rejected." }
          : { id: "EXTERNAL_TEST_FAILURE", detail: "The external test report could not be read." });
      }
    }
    const evalResult = command !== "triage" || application ? await evaluate(root, server.url, {
      trials, noCache: values.has("--no-cache"), offline: command === "triage" || values.has("--offline"),
      exportPromptfoo: values.has("--export-promptfoo"),
    }) : undefined;
    const regressions = await checkRegressions(root, "quote", server.url);
    const result = await triage(root, server.url, values.has("--apply"), [
      ...externalFindings, ...(evalResult?.findings ?? []), ...regressions.findings,
    ], application?.test);
    const { release, findings, metrics, ranked, margin, runs, diff, applied, rationale } = result;
    const evaluation = evalResult?.result;
    const runInfo = runs.map(run =>
      `HEALSPEC_DEMO_URL=${run.environment.HEALSPEC_DEMO_URL} ${run.command.map(arg => JSON.stringify(arg)).join(" ")}${run.stdin ? " [proposed test source on stdin]" : ""} → exit ${run.exitCode ?? run.signal}`);
    const evidence = [
      rationale,
      `HTTP p50 ${metrics.p50.toFixed(1)} ms · p95 ${metrics.p95.toFixed(1)} ms · p99 ${metrics.p99.toFixed(1)} ms`,
      `HTTP error rate ${(metrics.errorRate * 100).toFixed(1)}% · cost per successful HTTP task ${metrics.displayCost}`,
      ...runInfo,
      ...(regressions.results.length ? [`Approved regressions · ${regressions.results.filter(item => item.passed).length}/${regressions.results.length} passed`] : []),
      ...(externalReport ? [`${externalReport.runner} JUnit · ${externalReport.passed} passed · ${externalReport.failed} failed · ${externalReport.skipped} skipped`] : []),
    ];
    if (evaluation) {
      const pct = (value: number | null) => value === null ? "n/a (one trial)" : `${(value * 100).toFixed(1)}%`;
      const cost = evaluation.costPerSuccessfulTask === null ? "Unavailable" :
        `$${evaluation.costPerSuccessfulTask.toFixed(evaluation.source === "offline" ? 2 : 6)}`;
      evidence.push(
        `Eval trials ${evaluation.trials} · repeat consistency ${pct(evaluation.repeatConsistency)} · tool selection ${pct(evaluation.toolSelectionAccuracy)} · tool input ${pct(evaluation.toolInputAccuracy)} · final outcome ${pct(evaluation.finalOutcomePassRate)}`,
        `Evaluation cost per successful task ${cost} (${evaluation.source})`,
      );
      if (values.has("--verify-gate") || command === "gate") {
        evidence.push(`neg-ctrl-001 expected FAIL · observed ${evaluation.negativeControl.observed}`);
      }
      if (values.has("--export-promptfoo")) evidence.push("Exported promptfooconfig.yaml");
    }

    await publish(root, {
      release, findings, evidence, appliedDiff: applied ? diff : undefined, documents: values.has("--evidence"),
      audit: { command, flags, application, release, findings, metrics, ranked, margin, runs, applied, rationale, evaluation, externalReport, regressions: regressions.results },
    });
    if (diff) console.log(redact(diff, process.env.OPENAI_API_KEY));
    process.exitCode = release.decision === "GO" || (command === "triage" && release.decision === "HEAL") ? 0 : 1;
  } finally {
    await server.close();
  }
}

main().catch(error => {
  const message = error instanceof Error ? error.message : "Unexpected execution failure";
  console.error(`${error instanceof PathViolation ? "NO-GO · PATH_TRAVERSAL_ATTEMPT" : "NO-GO"} · ${redact(message, process.env.OPENAI_API_KEY)}`);
  process.exitCode = 1;
});
