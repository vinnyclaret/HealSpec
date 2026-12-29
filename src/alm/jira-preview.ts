import { readFile, readdir } from "node:fs/promises";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { HARD_GATES, isRecord } from "../core/types.ts";
import { writeAudit } from "../triage/audit-log.ts";
import { failureSignature } from "./dedup.ts";

const rules = new Set<string>([...HARD_GATES, "AMBIGUOUS_LOCATOR", "LOCATOR_NOT_FOUND",
  "VERIFICATION_FAILED", "EVAL_FAILURE", "LOW_CONFIDENCE", "LOCATOR_DRIFT"]);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export async function previewJira(root: string, runId: string, project = "SYN") {
  if (!uuid.test(runId) || !/^[A-Z][A-Z0-9]{1,9}$/.test(project)) throw new Error("Invalid run ID or synthetic project key");
  const reportPath = `artifacts/reports/${runId}.json`;
  const report: unknown = JSON.parse(await readFile(await guardedPath(root, reportPath), "utf8"));
  if (!isRecord(report) || report.id !== runId || !isRecord(report.release) ||
      report.release.decision !== "NO-GO" || !Array.isArray(report.release.failures) ||
      report.release.failures.length === 0 || report.release.failures.some(rule => typeof rule !== "string" || !rules.has(rule))) {
    throw new Error("Expected a failed HealSpec release report with recognized rules");
  }
  let scope = "demo";
  if (report.application !== undefined) {
    const app = report.application;
    if (!isRecord(app) || app.adapter !== "quote-v1" || typeof app.url !== "string" || typeof app.test !== "string" ||
        hasSecret(app.url, process.env.OPENAI_API_KEY) || hasSecret(app.test, process.env.OPENAI_API_KEY)) {
      throw new Error("Invalid application scope in report");
    }
    scope = JSON.stringify([app.adapter, app.url, app.test]);
  }
  const failures = [...new Set(report.release.failures as string[])].sort();
  // Scope includes the project and application so unrelated failures stay separate.
  const signature = failureSignature(JSON.stringify([project, scope, "US-101"]), failures);
  const issueId = `JIRA-PREVIEW-${signature}`;
  const folder = `artifacts/jira/${issueId}`;
  const fields = {
    project: { key: project }, issuetype: { name: "Bug" },
    summary: `HealSpec synthetic checkout blocked: ${failures.join(", ")}`,
    labels: ["healspec", `healspec-${signature}`],
  };
  await atomicWrite(await guardedPath(root, `${folder}/issue.json`), JSON.stringify({
    schemaVersion: 1, issueId, signature, fields, requiresDeliveryApproval: true,
  }, null, 2) + "\n");
  // Atomic per-run receipts make retries idempotent and preserve concurrent runs.
  await atomicWrite(await guardedPath(root, `${folder}/evidence/${runId}.json`),
    JSON.stringify({ runId, reportPath }, null, 2) + "\n");
  const entries = (await readdir(await guardedPath(root, `${folder}/evidence`)))
    .filter(name => name.endsWith(".json") && uuid.test(name.slice(0, -5))).sort();
  const evidence = await Promise.all(entries.map(async name => {
    const receipt: unknown = JSON.parse(await readFile(await guardedPath(root, `${folder}/evidence/${name}`), "utf8"));
    const id = name.slice(0, -5);
    if (!isRecord(receipt) || receipt.runId !== id || receipt.reportPath !== `artifacts/reports/${id}.json`) {
      throw new Error("Invalid preview evidence receipt");
    }
    return { runId: id, reportPath: receipt.reportPath };
  }));
  const description = {
    type: "doc", version: 1,
    content: [
      "Synthetic story US-101",
      `Rules: ${failures.join(", ")}`,
      ...evidence.map(item => `Run ${item.runId} — ${item.reportPath}`),
    ].map(text => ({ type: "paragraph", content: [{ type: "text", text }] })),
  };
  const audit = await writeAudit(root, {
    command: "jira-preview", issueId, project, sourceRun: runId,
    evidenceCount: evidence.length, delivery: "preview-only", requiresDeliveryApproval: true,
  });
  const previewPath = `${folder}/previews/${audit.id}.json`;
  await atomicWrite(await guardedPath(root, previewPath), JSON.stringify({
    schemaVersion: 1, issueId, delivery: "preview-only", requiresDeliveryApproval: true,
    request: { fields: { ...fields, description } }, evidence, auditPath: audit.file,
  }, null, 2) + "\n");
  return { issueId, previewPath, auditPath: audit.file, evidenceCount: evidence.length, requiresDeliveryApproval: true };
}
