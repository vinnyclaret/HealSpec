import { readAnalyticsRun, summarize } from "./analytics-model.ts";
import type { AnalyticsRun } from "./analytics-model.ts";
import { releaseReplays } from "./release-replays.js";

const select = document.querySelector<HTMLSelectElement>("#analytics-source")!;
const files = document.querySelector<HTMLInputElement>("#analytics-files")!;
const status = document.getElementById("history-status")!;
const chart = document.querySelector<SVGSVGElement>("#release-chart")!;
let history: AnalyticsRun[] = [];
let selection = 0;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>, text?: string) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}

function render() {
  const imported = select.value === "history";
  document.getElementById("history-input")!.hidden = !imported;
  const totals = summarize(imported ? history : releaseReplays);
  const bars = [
    ["Recurring app and rule pairs", totals.recurring.length, "#354da0", "recurring"],
    ["Release blocked · NO-GO", totals.blocked, "#a12544", "blocked"],
    ["Verified HEAL proposals", totals.verified, "#0d6b54", "verified"],
    ["Patch refused or ambiguous", totals.refused, "#835024", "refused"],
  ] as const;
  const maximum = Math.max(1, ...bars.map(([, count]) => count));
  chart.replaceChildren(
    svg("title", { id: "release-chart-title" }, "Release outcomes"),
    svg("desc", { id: "release-chart-desc" }, bars.map(([label, count]) => label + " " + count).join(". ")),
    ...bars.flatMap(([label, count, color, key], index) => {
      const y = index * 50 + 20;
      return [
        svg("text", { x: 2, y, "font-size": 13, fill: "#17223c" }, label),
        svg("text", { x: 355, y, "font-size": 13, "text-anchor": "end", fill: "#17223c", id: "count-" + key }, String(count)),
        svg("rect", { x: 2, y: y + 7, width: 353, height: 11, rx: 3, fill: "#e2e7f1" }),
        svg("rect", { x: 2, y: y + 7, width: 353 * count / maximum, height: 11, rx: 3, fill: color }),
      ];
    }),
  );
  document.getElementById("analytics-summary")!.textContent = (imported ? "Local report history" : "Synthetic quote replay")
    + " · " + totals.total + (imported ? " distinct runs" : " switch combinations");
  document.getElementById("analytics-note")!.textContent = totals.unverified
    + " HEAL outcome(s) without test-run proof. NO-GO counts a gate decision, regardless of whether a deployment was attempted. "
    + "Refusals count NO-GO runs with locator drift, ambiguity, a missing locator or failed verification.";
  document.getElementById("recurring-table")!.hidden = totals.recurring.length === 0;
  document.getElementById("analytics-empty")!.textContent = totals.recurring.length ? "" : "No recurring rules in this selection.";
  document.getElementById("recurring-rows")!.replaceChildren(...totals.recurring.map(entry => {
    const row = document.createElement("tr");
    for (const value of [entry.rule, entry.app, entry.count]) {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.append(cell);
    }
    return row;
  }));
}

select.addEventListener("change", render);
files.addEventListener("change", async () => {
  const current = ++selection;
  const input = [...(files.files ?? [])];
  history = [];
  render();
  if (input.length > 40) {
    status.textContent = "Choose at most 40 files.";
    return;
  }
  status.textContent = "Reading reports locally…";
  const runs: AnalyticsRun[] = [];
  let rejected = 0;
  for (const file of input) {
    if (current !== selection) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("Report too large");
      runs.push(readAnalyticsRun(JSON.parse(await file.text()) as unknown));
    } catch {
      rejected++;
    }
  }
  if (current !== selection) return;
  history = runs;
  const unique = new Set(runs.map(run => run.id)).size;
  status.textContent = `${unique} distinct report(s) · ${runs.length - unique} duplicate(s) · ${rejected} invalid or oversized file(s).`;
  render();
});
render();
