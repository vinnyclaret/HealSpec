import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { retrieveDocumentEvidence } from "../src/alm/document-evidence.ts";
import { markupText } from "../src/core/injection-detector.ts";
import { classifyEvidence } from "../src/triage/classifier-core.ts";
import { replay, scenarios } from "../demo-app/scenarios.ts";
import { loadApplicationConfig } from "../src/core/application-config.ts";
import { buildTaxReplay } from "./tax-replay-data.mjs";
import { buildPolicyReplay } from "./policy-replay-data.mjs";
import { buildRegressionReview } from "./regression-review-data.mjs";

const output = "dist/site";
await mkdir(join(output, "dashboard"), { recursive: true });
const modules = [
  "dashboard/app.js", "dashboard/tax-replay.js", "dashboard/investigate.js", "dashboard/workflows.js",
  "dashboard/investigation-timeline.js", "dashboard/regression-approval.js",
  "dashboard/onboarding.js", "dashboard/intake.js", "dashboard/json-export.js", "src/core/application-schema.js",
  "dashboard/analytics.js", "dashboard/analytics-model.js", "src/triage/repair-proof.js",
  "demo-app/scenarios.js", "src/alm/digest-html.js",
  "src/core/injection-patterns.js", "src/core/redactor.js", "src/core/scorer.js",
  "src/core/types.js", "src/triage/classifier-core.js", "src/triage/diff-builder.js",
];
await Promise.all(modules.map(file => cp(join("dist", file), join(output, file))));
await Promise.all(["index.html", "style.css", "favicon.svg", "tax-replay.html", "investigate.html", "investigate.css", "regression-approval.html", "onboarding.html", "analytics.html"]
  .map(file => cp(join("dashboard", file), join(output, file))));
const taxReplay = await buildTaxReplay();
await writeFile(join(output, "dashboard/tax-replay-data.js"), `export const taxReplay = ${JSON.stringify(taxReplay)};\n`);
await writeFile(join(output, "dashboard/policy-replay-data.js"),
  `export const policyReplay = ${JSON.stringify(await buildPolicyReplay())};\n`);
const root = fileURLToPath(new URL("../", import.meta.url));
const evidence = Object.fromEntries(await Promise.all(["cart", "quote"].map(async app => {
  const config = await loadApplicationConfig(root, `apps/${app}.json`);
  const { citations } = await retrieveDocumentEvidence(root, ["CONTRACT_DRIFT", "REGRESSION_FAILURE"], config.evidenceSources);
  return [app, citations];
})));
await writeFile(join(output, "dashboard/investigation-citations.js"),
  `export const citations = ${JSON.stringify(evidence)};\n`);
const { draft, ...review } = await buildRegressionReview();
await writeFile(join(output, "dashboard/regression-review-data.js"),
  `export const regressionReview = ${JSON.stringify(review)};\n`);
await writeFile(join(output, "five-item-tax-draft.json"), draft);
const switches = scenarios.filter(item => item !== "BASELINE");
const replays = Array.from({ length: 2 ** switches.length }, (_, mask) => {
  const flags = switches.filter((_, i) => mask & (1 << i));
  const observation = replay(flags);
  const { release } = classifyEvidence(observation, markupText(observation.dom));
  return { id: "replay-" + mask, app: "Quote replay", scope: "quote", flags, decision: release.decision,
    rules: release.failures, verified: false };
});
await writeFile(join(output, "dashboard/release-replays.js"), `export const releaseReplays = ${JSON.stringify(replays)};\n`);
const target = await readFile("tests/checkout.locator.test.ts", "utf8");
// Replay always starts from the original synthetic locator, even after a local --apply.
const fixture = target.replace(/^const quoteButtonTestId = "[a-z][a-z0-9-]*";$/m, 'const quoteButtonTestId = "quote-submit";');
await writeFile(join(output, "checkout.locator.txt"), fixture);
