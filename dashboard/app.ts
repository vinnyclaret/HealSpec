import { originalLocator, replay, scenarios } from "../demo-app/scenarios.ts";
import type { Scenario } from "../demo-app/scenarios.ts";
import { renderDigest } from "../src/alm/digest-html.ts";
import { scoreBreakdown, scoreRelease } from "../src/core/scorer.ts";
import { isRecord } from "../src/core/types.ts";
import { classifyEvidence } from "../src/triage/classifier-core.ts";
import { buildDiff, readLocator } from "../src/triage/diff-builder.ts";

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const toggles = [...document.querySelectorAll<HTMLInputElement>("#scenarios input")];
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
let digestUrl: string | undefined;
let testSource: string | undefined;
let fixtureStatus = "Loading the registered locator test.";

const selectedScenarios = new URLSearchParams(location.search).get("scenarios");
if (selectedScenarios !== null) {
  const values = new Set(selectedScenarios.split(","));
  for (const toggle of toggles) toggle.checked = values.has(toggle.value);
}

function draw() {
  const flags = toggles.filter(toggle => toggle.checked).map(toggle => toggle.value)
    .filter((flag): flag is Scenario => scenarios.some(scenario => scenario === flag));
  const observation = replay(flags);
  const template = document.createElement("template");
  template.innerHTML = observation.dom;
  template.content.querySelectorAll("script, style, template").forEach(node => node.remove());
  template.content.querySelectorAll("p, br, div, section, aside, li, h1, h2, main").forEach(node => {
    node.before("\n");
    node.after("\n");
  });
  const result = classifyEvidence(observation, template.content.textContent ?? "");
  const fixtureBlocked = result.replacement !== undefined && testSource === undefined;
  const evidence = fixtureBlocked
    ? [...result.findings, { id: "VERIFICATION_FAILED", detail: fixtureStatus } as const]
    : result.findings;
  const release = fixtureBlocked ? scoreRelease(evidence, result.ranked[0]?.confidence) : result.release;
  const { decision, confidence, hardGates } = release;
  element("decision").textContent = decision;
  element("decision").dataset.state = decision;
  document.documentElement.dataset.investigation = JSON.stringify({
    view: "quote", flags, release, findings: evidence,
    http: { status: observation.status, p95Ms: observation.p95Ms },
  });
  element("decision-note").textContent = decision === "HEAL" ? "Locator proposal available" :
    decision === "NO-GO" ? "Release blocked" : "All replay checks passed";
  element("score").textContent = `${confidence} / 100`;
  element<HTMLProgressElement>("confidence").value = confidence;
  element("breakdown").replaceChildren(...scoreBreakdown(release.components).flatMap(([label, points]) => {
    const name = document.createElement("dt");
    const value = document.createElement("dd");
    name.textContent = label;
    value.textContent = points;
    return [name, value];
  }));
  element("gate-count").textContent = String(hardGates.length);
  element("margin").textContent = result.margin === undefined ? "No competing candidate" :
    `Margin ${result.margin.toFixed(2)} · minimum 0.15`;

  const findings = evidence.map(finding => {
    const item = document.createElement("li");
    const code = document.createElement("code");
    code.textContent = finding.id;
    item.append(code, document.createTextNode(finding.detail));
    return item;
  });
  if (!findings.length) {
    const item = document.createElement("li");
    item.textContent = "All replay rules passed.";
    findings.push(item);
  }
  element("findings").replaceChildren(...findings);

  const quote = isRecord(observation.quote) ? observation.quote : {};
  const details = [
    ["HTTP status", String(observation.status)],
    ["Net premium", money.format(Number(quote.netPremium))],
    ["Discount applied", money.format(Number(quote.discountApplied))],
    ["p95 latency · replay", `${observation.p95Ms} ms`],
    ["Registered test ID", originalLocator],
  ];
  element("premium").replaceChildren(...details.flatMap(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label!;
    const definition = document.createElement("dd");
    definition.textContent = value!;
    return [term, definition];
  }));

  const diff = result.replacement && testSource ? buildDiff(testSource, result.replacement).diff : "";
  const viewer = element("diff");
  viewer.replaceChildren();
  if (diff) {
    for (const line of diff.trimEnd().split("\n")) {
      const row = document.createElement("span");
      row.textContent = line;
      if (/^\+(?!\+\+)/.test(line)) row.className = "add";
      if (/^-(?!--)/.test(line)) row.className = "remove";
      viewer.append(row);
    }
  } else {
    viewer.textContent = fixtureBlocked ? fixtureStatus : "No locator change proposed.";
  }
  const digest = renderDigest({
    title: "Synthetic insurance checkout", release, findings: evidence,
    evidence: [`Browser replay · ${flags.join(", ") || "BASELINE"}`,
      `HTTP ${observation.status} · replay p95 ${observation.p95Ms} ms`,
      diff ? "Locator proposal generated. The CLI provides the real HTTP test run." : "No patch generated."],
  });
  element<HTMLIFrameElement>("digest").srcdoc = digest;
  if (digestUrl) URL.revokeObjectURL(digestUrl);
  digestUrl = URL.createObjectURL(new Blob([digest], { type: "text/html" }));
  element<HTMLAnchorElement>("download").href = digestUrl;
}

function updateSelection() {
  const link = element<HTMLInputElement>("share-link");
  link.hidden = true;
  element("share-status").textContent = "";
  draw();
}

element("scenarios").addEventListener("change", updateSelection);
element("reset").addEventListener("click", () => {
  for (const toggle of toggles) toggle.checked = false;
  updateSelection();
});
element("share").addEventListener("click", async () => {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set("scenarios", toggles.filter(toggle => toggle.checked).map(toggle => toggle.value).join(","));
  const link = element<HTMLInputElement>("share-link");
  const status = element("share-status");
  try {
    await navigator.clipboard.writeText(url.href);
    link.hidden = true;
    status.textContent = "Scenario link copied.";
  } catch {
    link.value = url.href;
    link.hidden = false;
    link.select();
    status.textContent = "Copy the selected link.";
  }
});
draw();
try {
  const response = await fetch(new URL("../checkout.locator.txt", import.meta.url));
  if (!response.ok) throw new Error("Missing test fixture");
  const source = await response.text();
  if (readLocator(source) !== originalLocator) throw new Error("Unexpected registered locator");
  testSource = source;
} catch {
  fixtureStatus = "The registered locator test could not be loaded or validated.";
}
draw();
