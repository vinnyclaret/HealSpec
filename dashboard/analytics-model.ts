import { isRecord, isRule } from "../src/core/types.ts";
import type { Rule } from "../src/core/types.ts";
import { repairVerified } from "../src/triage/repair-proof.ts";
import type { RepairRun } from "../src/triage/repair-proof.ts";

export type AnalyticsRun = {
  id: string; app: string; scope: string; flags: string[]; decision: "GO" | "NO-GO" | "HEAL"; rules: Rule[]; verified: boolean;
};

function proof(value: unknown): value is RepairRun {
  return isRecord(value) && (value.exitCode === null || Number.isInteger(value.exitCode)) &&
    (value.signal === null || typeof value.signal === "string") && typeof value.locatorMismatch === "boolean";
}

export function readAnalyticsRun(value: unknown): AnalyticsRun {
  if (!isRecord(value) || (value.command !== "gate" && value.command !== "triage") ||
      typeof value.id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value.id) ||
      !isRecord(value.release)) throw new Error("Expected a saved HealSpec release report.");
  const { decision, failures } = value.release;
  if ((decision !== "GO" && decision !== "HEAL" && decision !== "NO-GO") ||
      !Array.isArray(failures) || !failures.every(isRule)) throw new Error("Invalid saved release decision.");
  const configured = isRecord(value.configuredApp) ? value.configuredApp.id : undefined;
  const registered = isRecord(value.application) && typeof value.application.url === "string" &&
    typeof value.application.test === "string" ? value.application : undefined;
  const app = typeof configured === "string" && /^[a-z][a-z0-9-]{0,63}$/u.test(configured) ? configured
    : registered ? "Registered quote" : "Default quote";
  // Keep workstation URLs and test paths out of the rendered chart.
  const scope = registered ? JSON.stringify([registered.url, registered.test]) : app;
  const [baseline, candidate, applied] = Array.isArray(value.runs) ? value.runs as unknown[] : [];
  const verified = decision === "HEAL" && failures.includes("LOCATOR_DRIFT") && proof(baseline) &&
    proof(candidate) && (applied === undefined ? value.applied !== true && repairVerified(baseline, candidate)
      : proof(applied) && repairVerified(baseline, candidate, applied));
  const flags = Array.isArray(value.flags) ? value.flags.filter((flag): flag is string => typeof flag === "string") : [];
  return { id: value.id, app, scope, flags, decision, rules: [...new Set(failures)], verified };
}

export function summarize(runs: readonly AnalyticsRun[]) {
  const unique = [...new Map(runs.map(row => [row.id, row])).values()];
  const counts = new Map<string, { rule: Rule; app: string; count: number }>();
  const labels = new Map<string, string>();
  for (const row of unique) {
    if (row.app === "Registered quote" && !labels.has(row.scope)) labels.set(row.scope, row.app + " " + (labels.size + 1));
    for (const rule of new Set(row.rules)) {
      if (rule === "LOW_CONFIDENCE") continue;
      const key = JSON.stringify([row.scope, rule]);
      const entry = counts.get(key) ?? { rule, app: labels.get(row.scope) ?? row.app, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
  }
  const recurring = [...counts.values()].filter(entry => entry.count > 1)
    .sort((left, right) => right.count - left.count || left.rule.localeCompare(right.rule) || left.app.localeCompare(right.app));
  return {
    total: unique.length, recurring,
    blocked: unique.filter(row => row.decision === "NO-GO").length,
    verified: unique.filter(row => row.verified).length,
    unverified: unique.filter(row => row.decision === "HEAL" && !row.verified).length,
    refused: unique.filter(row => row.decision === "NO-GO" &&
      (row.flags.some(flag => flag === "DRIFT_UI" || flag === "AMBIGUOUS_UI") ||
        row.rules.some(rule => rule === "AMBIGUOUS_LOCATOR" || rule === "LOCATOR_NOT_FOUND" || rule === "VERIFICATION_FAILED"))).length,
  };
}
