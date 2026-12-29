import { lstat, readFile, readdir } from "node:fs/promises";
import { guardedPath, missing } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { isRecord, isRule } from "../core/types.ts";

export const runIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function sources(documents: unknown) {
  if (!isRecord(documents) || !Array.isArray(documents.citations)) return [];
  return documents.citations.flatMap((item: unknown) => {
    if (!isRecord(item) || !isRule(item.rule) || typeof item.file !== "string" ||
        !/^fixtures\/evidence\/[a-z0-9.-]+\.(?:pdf|xlsx)$/.test(item.file) || hasSecret(item.file, process.env.OPENAI_API_KEY)) return [];
    if (item.kind === "pdf" && typeof item.page === "number" && Number.isInteger(item.page) && item.page > 0) {
      return [{ rule: item.rule, source: `${item.file}#page=${item.page}` }];
    }
    if (item.kind === "xlsx" && typeof item.sheet === "string" && /^[\p{L}\p{N}_ -]{1,31}$/u.test(item.sheet) &&
        !hasSecret(item.sheet, process.env.OPENAI_API_KEY) && typeof item.cell === "string" && /^[A-Z]{1,3}[1-9]\d{0,6}$/.test(item.cell)) {
      return [{ rule: item.rule, source: `${item.file}#${item.sheet}!${item.cell}` }];
    }
    return [];
  });
}

export async function readReleaseReport(root: string, id: string) {
  if (!runIdPattern.test(id)) throw new Error("Expected a release run UUID");
  const file = `artifacts/reports/${id}.json`;
  const path = await guardedPath(root, file);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw new Error("Invalid release report size or type");
  const report: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isRecord(report) || report.id !== id || !isRecord(report.release)) throw new Error("Expected a release report");
  const { decision, confidence, failures } = report.release;
  if ((decision !== "GO" && decision !== "NO-GO" && decision !== "HEAL") ||
      typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 100 ||
      !Array.isArray(failures) || !failures.every(isRule)) throw new Error("Invalid release report");
  const application = isRecord(report.application) ? report.application : undefined;
  const p95 = isRecord(report.metrics) && typeof report.metrics.p95 === "number" &&
    Number.isFinite(report.metrics.p95) && report.metrics.p95 >= 0 ? report.metrics.p95 : null;
  const time = typeof report.time === "string" && Number.isFinite(Date.parse(report.time))
    ? new Date(report.time).toISOString() : null;
  return {
    id, file, time, decision, confidence, failures: [...new Set(failures)], p95,
    scope: application ? JSON.stringify([application.adapter, application.url, application.test]) : "demo",
    evidence: sources(report.documentEvidence),
  };
}

export async function releaseHistory(root: string, limit: number) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("History limit must be between 1 and 100");
  const names = await readdir(await guardedPath(root, "artifacts/reports")).catch(error => {
    if (!missing(error)) throw error;
    return [];
  });
  const runs = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const report = await readReleaseReport(root, name.slice(0, -5)).catch(() => undefined);
    if (report) {
      const { scope: _scope, evidence: _evidence, ...summary } = report;
      runs.push(summary);
    }
  }
  return runs.sort((a, b) => (b.time ?? "").localeCompare(a.time ?? "") || b.id.localeCompare(a.id)).slice(0, limit);
}

export async function compareRuns(root: string, before: string, after: string) {
  const [previous, current] = await Promise.all([readReleaseReport(root, before), readReleaseReport(root, after)]);
  if (previous.scope !== current.scope) throw new Error("Compare reports from the same application and test");
  const { scope: _previousScope, ...previousResult } = previous;
  const { scope: _currentScope, ...currentResult } = current;
  return {
    previous: previousResult, current: currentResult,
    startedFailing: current.failures.filter(rule => !previous.failures.includes(rule)),
    recovered: previous.failures.filter(rule => !current.failures.includes(rule)),
    stillFailing: current.failures.filter(rule => previous.failures.includes(rule)),
    confidenceDelta: current.confidence - previous.confidence,
    p95DeltaMs: current.p95 === null || previous.p95 === null ? null : current.p95 - previous.p95,
  };
}
