import { citations } from "./investigation-citations.js";
import { taxReplay } from "./tax-replay-data.js";
import type { scoreRelease } from "../src/core/scorer.ts";
import type { Finding } from "../src/core/types.ts";

export type Citation = { file: string; rule: string; sha256?: string } & (
  { kind: "pdf"; page: number } | { kind: "xlsx"; sheet: string; cell: string }
);
export type Timeline = {
  source: string;
  status: string;
  detection: string;
  diagnosis: string;
  ruleIds: readonly string[];
  citations: readonly Citation[];
  approval: string;
  recovery: string;
  context?: object;
};
type ReplayState = { view: "cart"; stage: keyof typeof taxReplay.release } | {
  view: "quote";
  flags: string[];
  release: ReturnType<typeof scoreRelease>;
  findings: Finding[];
  http: { status: number; p95Ms: number };
};

export function citationLocation(citation: Citation) {
  const position = citation.kind === "pdf" ? "page " + citation.page : citation.sheet + "!" + citation.cell;
  return citation.rule + " · " + citation.file + " · " + position;
}

export function replayTimeline(state: ReplayState): Timeline {
  if (state.view === "cart") {
    const { stage } = state;
    const release = taxReplay.release[stage];
    const actual = stage === "fixed" ? taxReplay.fixed : taxReplay.broken;
    return {
      source: "Synthetic cart replay",
      status: release.decision,
      detection: stage === "before" ? "The two-item check passed. The gate did not probe five items."
        : stage === "approved" ? "The approved five-item check failed even though HTTP returned 200."
          : "The approved five-item check passed after tax was restored.",
      diagnosis: `The five-item response returned ${actual.taxCents} cents tax. Expected ${taxReplay.expected.taxCents} cents.`,
      ruleIds: release.hardGates,
      citations: citations.cart.filter(citation => release.hardGates.some(rule => rule === citation.rule)),
      approval: stage === "before" ? "The five-item case was not yet in the approved suite."
        : "The committed five-item regression had already been approved for this replay.",
      recovery: stage === "fixed" ? "Recovery verified by the same approved case."
        : stage === "approved" ? "Blocked. Restore tax and rerun the approved case."
          : "Recovery unverified. The baseline missed the defect.",
      context: { stage, actual, expected: taxReplay.expected },
    };
  }
  const { release, findings, flags, http } = state;
  return {
    source: "Synthetic quote replay",
    status: release.decision,
    detection: `HTTP ${http.status} · p95 ${http.p95Ms} ms · ${flags.join(", ") || "Baseline"}`,
    diagnosis: findings.map(finding => finding.detail).join(" ") || "All replay checks passed.",
    ruleIds: release.failures,
    citations: citations.quote.filter(citation => release.failures.some(rule => rule === citation.rule)),
    approval: release.decision === "NO-GO" ? "Blocked. No locator repair is eligible."
      : release.decision === "HEAL" ? "Explicit approval required. No repair was applied." : "No repair approval needed.",
    recovery: release.decision === "NO-GO" ? "Blocked. Correct the failed checks and rerun the gate."
      : release.decision === "HEAL" ? "Pending a verified, explicitly approved repair in the CLI."
        : "The selected scenario passes. The replay does not apply changes.",
    context: { flags, http, release },
  };
}

export function timelineFromFrame(document: Document) {
  const state = document.documentElement.dataset.investigation;
  // Only the same-origin replay pages author this attribute.
  return state ? replayTimeline(JSON.parse(state) as ReplayState) : undefined;
}

export function renderTimeline(view: string, timeline: Timeline) {
  const status = document.getElementById("timeline-status")!;
  status.dataset.state = timeline.status;
  status.textContent = timeline.status + " · " + timeline.source;
  const evidence = [
    timeline.ruleIds.length ? "Rules · " + timeline.ruleIds.join(", ") : "No rule IDs recorded.",
    ...timeline.citations.map(citationLocation),
  ];
  const stages: [string, string[]][] = [
    ["Detection", [timeline.detection]], ["Diagnosis", [timeline.diagnosis]], ["Evidence", evidence],
    ["Approval", [timeline.approval]], ["Recovery", [timeline.recovery]],
  ];
  document.getElementById("timeline-steps")!.replaceChildren(...stages.map(([label, details]) => {
    const entry = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = label;
    entry.append(title, ...details.map(detail => {
      const line = document.createElement("p");
      line.textContent = detail;
      return line;
    }));
    return entry;
  }));
  return { schemaVersion: 1, view, ...timeline };
}
