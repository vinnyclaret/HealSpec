import { isRecord } from "../src/core/types.ts";
import { policyReplay } from "./policy-replay-data.js";
import { workflows } from "./workflows.ts";
import { citationLocation, renderTimeline, timelineFromFrame } from "./investigation-timeline.ts";
import type { Citation, Timeline } from "./investigation-timeline.ts";
import { jsonText } from "./json-export.ts";

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const replay = element("replay");
const frame = element<HTMLIFrameElement>("replay-frame");
const panels = ["policy", "reports", "tools"] as const;
const views = ["cart", "quote", ...panels] as const;
const links = [...element("views").querySelectorAll("a")];
type View = typeof views[number];
let active: View = "cart";
let bundle: ReturnType<typeof renderTimeline>;
const waiting = (source: string, detail: string): Timeline => ({
  source, status: "Pending", detection: detail, diagnosis: "No failure has been evaluated in this view.",
  ruleIds: [], citations: [], approval: "No approval recorded.", recovery: "No recovery evidence recorded.",
});

function updateTimeline() {
  let timeline: Timeline;
  switch (active) {
    case "cart": case "quote": {
      const doc = frame.contentDocument;
      const expected = new URL(active === "cart" ? "./tax-replay.html" : "./", location.href);
      const actual = doc ? new URL(doc.URL) : undefined;
      timeline = (doc && actual?.origin === expected.origin && actual.pathname === expected.pathname
        ? timelineFromFrame(doc) : undefined) ?? waiting("Synthetic replay", "Loading the selected replay.");
      break;
    }
    case "policy": timeline = policyTimeline(); break;
    case "reports": timeline = reportTimeline(); break;
    case "tools": {
      const [title, note, command] = workflows[commands.selectedIndex] ?? workflows[0];
      timeline = { ...waiting("Workflow guide", title), status: "Guide", diagnosis: note,
        approval: "Use the documented CLI approval when the workflow requires it.",
        recovery: "Run the documented check and review its output.", context: { title, command } };
      break;
    }
  }
  bundle = renderTimeline(active, timeline);
}
const frameObserver = new MutationObserver(updateTimeline);
frame.addEventListener("load", () => {
  frameObserver.disconnect();
  const root = frame.contentDocument?.documentElement;
  if (root) frameObserver.observe(root, { attributes: true, attributeFilter: ["data-investigation"] });
  updateTimeline();
});

function navigate() {
  const hash = location.hash.slice(1);
  const view = views.find(item => item === hash) ?? "cart";
  active = view;
  for (const link of links) {
    if (link.hash === "#" + view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const id of panels) element(id).hidden = id !== view;
  replay.hidden = view !== "cart" && view !== "quote";
  if (replay.hidden) {
    updateTimeline();
    return;
  }
  const cart = view === "cart";
  element("approval-link").hidden = !cart;
  const path = cart ? "./tax-replay.html" : "./";
  if (frame.getAttribute("src") !== path) frame.src = path;
  element<HTMLAnchorElement>("standalone").href = path;
  element("replay-title").textContent = cart ? "Cart regression" : "Quote gate";
  element("replay-note").textContent = cart
    ? "Follow the same HTTP 200 response before and after the approved regression, then restore tax."
    : "Combine hard-gate failures and locator drift. Inspect the proposed diff and download the release digest.";
  updateTimeline();
}
window.addEventListener("hashchange", navigate);

const commands = element<HTMLSelectElement>("workflow");
for (const [i, [title]] of workflows.entries()) commands.add(new Option(title, String(i)));
function showWorkflow() {
  const [title, note, command, anchor] = workflows[commands.selectedIndex] ?? workflows[0];
  element("workflow-title").textContent = title;
  element("workflow-note").textContent = note;
  element("workflow-command").textContent = command;
  element<HTMLAnchorElement>("workflow-doc").href =
    "https://github.com/vinnyclaret/HealSpec/blob/work/configured-gates-regression/README.md#" + anchor;
}
commands.addEventListener("change", () => { showWorkflow(); updateTimeline(); });
showWorkflow();

const applicant = element<HTMLSelectElement>("applicant");
const journey = element("journey");
const actions = [...element("policy").querySelectorAll("button")];
const premium = new Intl.NumberFormat("en-IN", { style: "currency", currency: policyReplay.currency })
  .format(policyReplay.premium);
type Stage = "new" | "rejected" | "eligible" | "quoted" | "paid" | "issued";
let stage: Stage = "new";
let declined = false;
function policyTimeline(): Timeline {
  const blocked = stage === "rejected" || declined;
  return {
    ...waiting("Synthetic policy replay", journey.lastElementChild?.textContent ?? "Select an applicant and check eligibility."),
    status: blocked ? "Blocked" : stage === "issued" ? "Issued" : "In progress",
    diagnosis: stage === "rejected" ? "The applicant is outside the coverage area."
      : declined ? "HTTP 402 left the application without a confirmed payment."
        : "Eligibility, quote and confirmed payment determine whether issuance can proceed.",
    approval: "No release approval is performed by the policy replay.",
    recovery: stage === "issued" ? "Policy issued after confirmed payment."
      : blocked ? "Issuance is blocked until eligibility and payment requirements are met." : "Issuance is pending.",
    context: { applicant: applicant.value, stage, journey: [...journey.children].map(entry => entry.textContent) },
  };
}
const allowed: Record<Stage, string[]> = {
  new: ["eligibility"], rejected: [], eligible: ["quote"], quoted: ["decline", "pay"], paid: ["issue"], issued: [],
};
function updateActions() {
  for (const button of actions) button.disabled = !allowed[stage].includes(button.dataset.step ?? "");
}
applicant.addEventListener("change", () => {
  stage = "new";
  declined = false;
  journey.replaceChildren();
  updateActions();
  updateTimeline();
});
for (const button of actions) button.addEventListener("click", () => {
  const action = button.dataset.step ?? "";
  if (!allowed[stage].includes(action)) return;
  const eligible = applicant.value === "standard";
  const next: Record<string, [Stage, string]> = {
    eligibility: eligible ? ["eligible", "Eligible · Application accepted"] : ["rejected", "Ineligible · Outside the coverage area"],
    quote: ["quoted", "Quote generated · " + premium],
    decline: ["quoted", "HTTP 402 · Payment declined. Issuance is unavailable."],
    pay: ["paid", "Simulated payment confirmed · " + premium],
    issue: ["issued", "Policy issued · " + policyReplay.coverage],
  };
  const transition = next[action];
  if (!transition) return;
  const entry = document.createElement("li");
  [stage, entry.textContent] = transition;
  declined = action === "decline";
  journey.append(entry);
  updateActions();
  updateTimeline();
});
updateActions();

type Report = { decision: string; score: number; app: string; rules: string[]; citations: Citation[]; id?: string };
const reports: Partial<Record<"before" | "after", Report>> = {};
const strings = (value: unknown) => Array.isArray(value)
  ? value.filter((entry): entry is string => typeof entry === "string").slice(0, 50) : [];

function readReport(value: unknown, target: HTMLElement): Report {
  if (!isRecord(value) || value.command !== "gate" || !isRecord(value.release)) throw new Error("Expected a HealSpec gate report.");
  const { decision, confidence, failures, hardGates } = value.release;
  if (typeof decision !== "string" || !["GO", "NO-GO", "HEAL"].includes(decision) ||
    typeof confidence !== "number" || confidence < 0 || confidence > 100) throw new Error("Invalid release decision.");
  const app = isRecord(value.configuredApp) && typeof value.configuredApp.id === "string"
    ? value.configuredApp.id : isRecord(value.application) && typeof value.application.url === "string"
      && typeof value.application.test === "string"
      ? "Registered quote · " + value.application.url + " · " + value.application.test
      : "Default quote";
  const rules = strings(failures);
  const citations: Citation[] = [];
  const rows = [app, decision + " · " + confidence + "/100",
    "Hard gates · " + (strings(hardGates).join(", ") || "None"),
    "Rules · " + (rules.join(", ") || "None")];
  const p95 = isRecord(value.metrics) ? value.metrics.p95 : value.p95;
  if (typeof p95 === "number") rows.push("HTTP p95 · " + p95.toFixed(1) + " ms");
  const documents = value.documentEvidence;
  if (isRecord(documents) && Array.isArray(documents.citations)) {
    for (const citation of documents.citations.slice(0, 20)) {
      if (!isRecord(citation) || typeof citation.file !== "string" || typeof citation.rule !== "string") continue;
      const source = { file: citation.file, rule: citation.rule,
        sha256: typeof citation.sha256 === "string" ? citation.sha256 : undefined };
      if (citation.kind === "pdf" && typeof citation.page === "number") citations.push({ ...source, kind: "pdf", page: citation.page });
      if (citation.kind === "xlsx" && typeof citation.sheet === "string" && typeof citation.cell === "string") {
        citations.push({ ...source, kind: "xlsx", sheet: citation.sheet, cell: citation.cell });
      }
    }
  }
  rows.push(...citations.map(citationLocation));
  for (const report of [value.playwright, value.externalReport]) {
    const junit = isRecord(report) && isRecord(report.report) ? report.report : report;
    if (isRecord(junit) && typeof junit.runner === "string" && typeof junit.passed === "number"
      && typeof junit.failed === "number" && typeof junit.skipped === "number") {
      rows.push(junit.runner + " JUnit · " + junit.passed + " passed · " + junit.failed + " failed · " + junit.skipped + " skipped");
    }
  }
  target.replaceChildren(...rows.map(text => {
    const row = document.createElement("p");
    row.textContent = text;
    return row;
  }));
  return { decision, score: confidence, app, rules, citations, id: typeof value.id === "string" ? value.id : undefined };
}

function reportTimeline(): Timeline {
  const { before, after } = reports;
  const current = after ?? before;
  if (!current) return waiting("Browser-local gate reports", "Choose a saved gate report to investigate.");
  const comparable = before && after && before.app === after.app;
  return {
    source: "Browser-local gate reports",
    status: current.decision,
    detection: current.app + " · " + (comparable ? before.decision + " → " + after.decision : current.decision),
    diagnosis: current.decision === "NO-GO" ? "The selected report blocked release."
      : current.decision === "HEAL" ? "The selected report recorded a locator repair proposal." : "The selected report passed.",
    ruleIds: [...new Set([...(comparable ? before.rules : []), ...current.rules])],
    citations: comparable ? [...before.citations, ...after.citations] : current.citations,
    approval: "The comparison does not establish repair or delivery approval.",
    recovery: current.decision === "NO-GO" ? "Blocked. Correct the failed checks and attach a new gate report."
      : comparable && before.decision === "NO-GO" && after.decision === "GO"
        ? "The After report recorded GO for the same application label. Review both reports before release."
        : "No NO-GO to GO recovery is established by this selection.",
    context: { before, after },
  };
}

function compare() {
  const { before, after } = reports;
  element("comparison").textContent = !before || !after ? "" : before.app !== after.app
    ? "Select reports with matching application labels to compare."
    : before.decision + " → " + after.decision + " · Score change " + (after.score - before.score)
      + " · Cleared rules " + (before.rules.filter(rule => !after.rules.includes(rule)).join(", ") || "None")
      + " · New rules " + (after.rules.filter(rule => !before.rules.includes(rule)).join(", ") || "None");
  updateTimeline();
}

element("bundle").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([jsonText(bundle)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "healspec-" + bundle.view + "-evidence.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
navigate();
for (const side of ["before", "after"] as const) {
  const input = element<HTMLInputElement>(side + "-file");
  const target = element(side + "-report");
  let selection = 0;
  input.addEventListener("change", async () => {
    const current = ++selection;
    const file = input.files?.[0];
    delete reports[side];
    compare();
    target.textContent = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      target.textContent = "Choose a report under 2 MiB.";
      return;
    }
    try {
      const value: unknown = JSON.parse(await file.text());
      if (current !== selection) return;
      reports[side] = readReport(value, target);
      compare();
    } catch {
      if (current === selection) target.textContent = "Could not read a HealSpec gate JSON report.";
    }
  });
}
