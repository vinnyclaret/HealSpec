import type { Finding } from "../core/types.ts";
import { scoreBreakdown, type scoreRelease } from "../core/scorer.ts";

const entities: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};
export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => entities[character]!);
}

export function renderDigest(input: {
  title: string; release: ReturnType<typeof scoreRelease>; findings: Finding[];
  evidence: string[];
}): string {
  const { title, release, findings, evidence } = input;
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>body{font:1rem/1.55 system-ui;margin:2rem;color:#20283d}code{overflow-wrap:anywhere}h2{font-size:1rem}ul{padding-left:1.4rem}</style>
<main><h1>${escapeHtml(title)}</h1><p>Story US-101 · <strong>${release.decision}</strong> · ${release.confidence}/100</p>
<p>Rule IDs · ${escapeHtml(release.failures.join(", ") || "none")}</p>
<h2>Score breakdown</h2><p>${scoreBreakdown(release.components).map(([name, points]) =>
    `${escapeHtml(name)} ${escapeHtml(points)}`).join(" · ")}</p>
<h2>Rule findings</h2>${findings.length ? `<ul>${findings.map(finding =>
    `<li><code>${escapeHtml(finding.id)}</code> · ${escapeHtml(finding.detail)}</li>`).join("")}</ul>` : "<p>All checks passed.</p>"}
<h2>Evidence</h2><ul>${evidence.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul></main></html>`;
}
