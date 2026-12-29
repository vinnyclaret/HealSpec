import { appendFile } from "node:fs/promises";
import { localOutbox } from "../alm/local-outbox.ts";
import { renderDigest } from "../alm/digest-html.ts";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { redact } from "../core/redactor.ts";
import type { Finding } from "../core/types.ts";
import type { scoreRelease } from "../core/scorer.ts";
import { writeAudit } from "../triage/audit-log.ts";

export async function publish(root: string, result: {
  release: ReturnType<typeof scoreRelease>; findings: Finding[]; evidence: string[];
  audit: object; appliedDiff?: string;
}) {
  const { release, findings, evidence, audit } = result;
  const run = await writeAudit(root, audit);
  const alm = localOutbox(root);
  const story = await alm.getStory("US-101");
  const defect = release.decision !== "GO" ? await alm.recordFailure(story.id, [...release.failures], {
    runId: run.id, reportPath: run.file, time: new Date().toISOString(),
  }) : undefined;
  const redactEvidence = (value: string) => redact(value, process.env.OPENAI_API_KEY);
  const digest = renderDigest({
    title: story.title, release,
    findings: findings.map(finding => ({ ...finding, detail: redactEvidence(finding.detail) })),
    evidence: [...evidence.map(redactEvidence), `Report ${run.file}`,
      ...(defect ? [`Defect ${defect.id} · ${defect.evidence.length} evidence attachment(s)`] : [])],
  });
  await atomicWrite(await guardedPath(root, "artifacts/release-digest.html"), digest);
  if (result.appliedDiff) {
    await atomicWrite(await guardedPath(root, `artifacts/reports/${run.id}.patch`), redactEvidence(result.appliedDiff));
  }

  const summary = [
    "## HealSpec release gate", "",
    `**${release.decision}** · ${release.confidence}/100`, "",
    `Hard gates: ${release.hardGates.join(", ") || "none"}`,
    `Rule IDs: ${release.failures.join(", ") || "none"}`, "",
    ...evidence.map(item => `- ${redactEvidence(item)}`), "",
    `Report: ${run.file}`, "",
  ].join("\n");
  if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  console.log(summary);
}
