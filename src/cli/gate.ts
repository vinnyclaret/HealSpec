import { appendFile } from "node:fs/promises";
import { localOutbox } from "../alm/local-outbox.ts";
import { renderDigest } from "../alm/digest-html.ts";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { draftRegression, NoReplayEvidence } from "../core/regressions.ts";
import { redact } from "../core/redactor.ts";
import type { Finding } from "../core/types.ts";
import type { scoreRelease } from "../core/scorer.ts";
import { writeAudit } from "../triage/audit-log.ts";

export async function publish(root: string, result: {
  release: ReturnType<typeof scoreRelease>; findings: Finding[]; evidence: string[];
  audit: object; appliedDiff?: string; documents?: boolean; evidenceSources?: readonly string[]; title?: string;
}) {
  const { release, findings, evidence, audit } = result;
  const documents = result.documents
    ? await (await import("../alm/document-evidence.ts")).retrieveDocumentEvidence(root, release.failures, result.evidenceSources)
    : undefined;
  const citations = documents ? [
    ...documents.citations.map(citation => {
      const location = citation.kind === "pdf" ? `page ${citation.page}` : `${citation.sheet}!${citation.cell}`;
      return `${citation.rule} · ${citation.file}, ${location} · ${citation.excerpt}`;
    }),
    ...documents.unavailableSources.map(file => `Document source unavailable · ${file}`),
    ...documents.unmatchedRules.map(rule => `No document evidence matched ${rule}.`),
    ...(release.failures.length === 0 ? ["Document evidence lookup found no failed rules."] : []),
  ] : [];
  const run = await writeAudit(root, { ...audit, documentEvidence: documents });
  const regressionEvidence: string[] = [];
  if (release.failures.some(rule => ["CONTRACT_DRIFT", "VERIFICATION_FAILED", "PROMPT_INJECTION_DETECTED"].includes(rule))) {
    try {
      const draft = await draftRegression(root, run.id);
      regressionEvidence.push(`Review regression draft ${draft.file} · approval fingerprint ${draft.fingerprint}`);
    } catch (error) {
      regressionEvidence.push(error instanceof NoReplayEvidence
        ? `Draft a reduced synthetic incident with npm run regression -- draft ${run.id} --incident FILE.`
        : "A regression draft could not be saved. The run report is available for manual review.");
    }
  }
  const alm = localOutbox(root);
  const story = result.title ? undefined : await alm.getStory("US-101");
  const defect = story && release.decision !== "GO" ? await alm.recordFailure(story.id, [...release.failures], {
    runId: run.id, reportPath: run.file, time: new Date().toISOString(),
  }) : undefined;
  const reportEvidence = [...evidence, ...regressionEvidence];
  const redactEvidence = (value: string) => redact(value, process.env.OPENAI_API_KEY);
  const digest = renderDigest({
    title: result.title ?? story?.title ?? "HealSpec release gate", release,
    findings: findings.map(finding => ({ ...finding, detail: redactEvidence(finding.detail) })),
    evidence: [...reportEvidence.map(redactEvidence), ...citations.map(redactEvidence), `Report ${run.file}`,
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
    ...reportEvidence.map(item => `- ${redactEvidence(item)}`), "",
    ...citations.map(item => `- ${redactEvidence(item).replace(/[&<>\[\]`]/g, character => `&#${character.charCodeAt(0)};`)}`),
    `Report: ${run.file}`, "",
  ].join("\n");
  if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  console.log(summary);
}
