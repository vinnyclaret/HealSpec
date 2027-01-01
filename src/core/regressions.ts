import { createHash } from "node:crypto";
import { open, readFile, unlink, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { contract, checkContract, localOrigin, safeName } from "./contracts.ts";
import type { Contract } from "./contracts.ts";
import { detectsMarkupInjection } from "./injection-detector.ts";
import { atomicWrite, guardedPath, missing } from "./path-guard.ts";
import { hasSecret } from "./redactor.ts";
import { isRecord } from "./types.ts";
import type { Finding } from "./types.ts";
import { repairVerified } from "../triage/repair-proof.ts";
import type { RepairRun } from "../triage/repair-proof.ts";

export class NoReplayEvidence extends Error {}

const suiteFile = "evals/regressions.jsonl";
const hash = (bytes: string) => createHash("sha256").update(bytes).digest("hex");
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

type Replay =
  | { kind: "contract"; app: string; check: Contract }
  | { kind: "injection"; text: string }
  | { kind: "repair"; registered: RepairRun; proposed: RepairRun; applied?: RepairRun };

type Draft = {
  schemaVersion: 1;
  source: { run: string | null; rules: string[] };
  cases: Replay[];
};

function repairRun(value: unknown): RepairRun {
  if (!isRecord(value) || (value.exitCode !== null && (typeof value.exitCode !== "number" ||
      !Number.isInteger(value.exitCode) || value.exitCode < 0 || value.exitCode > 255)) ||
      (value.signal !== null && (typeof value.signal !== "string" || !/^SIG[A-Z0-9]+$/.test(value.signal))) ||
      typeof value.locatorMismatch !== "boolean") throw new Error("Invalid repair test evidence");
  return { exitCode: value.exitCode, signal: value.signal, locatorMismatch: value.locatorMismatch };
}

function replay(value: unknown): Replay {
  if (!isRecord(value)) throw new Error("Expected a regression case");
  if (value.kind === "contract" && typeof value.app === "string" && safeName.test(value.app)) {
    return { kind: "contract", app: value.app, check: contract(value.check) };
  }
  if (value.kind === "injection" && typeof value.text === "string" && value.text.trim() && value.text.length <= 4000 &&
      !hasSecret(value.text, process.env.OPENAI_API_KEY)) return { kind: "injection", text: value.text };
  if (value.kind === "repair") {
    return { kind: "repair", registered: repairRun(value.registered), proposed: repairRun(value.proposed),
      ...(value.applied !== undefined ? { applied: repairRun(value.applied) } : {}) };
  }
  throw new Error("Expected a synthetic contract, injection, or repair case without secrets");
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => isRecord(item)
    ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0))
    : item);
}

const caseId = (value: Replay) => hash(canonical(value));
const unique = (cases: Replay[]) => [...new Map(cases.map(item => [caseId(item), item])).values()];

async function readJson(root: string, file: string): Promise<unknown> {
  return JSON.parse(await readFile(await guardedPath(root, file), "utf8"));
}

const quoteCheck = {
  id: "discounted-premium", path: "/api/quote?basePremium=10000&discountPercent=15", status: 200,
  json: { netPremium: 8500, discountApplied: 1500, currency: "INR" },
};

export async function draftRegression(root: string, runId: string | null, incidentFile?: string) {
  const cases: Replay[] = [];
  const rules: string[] = [];
  if (runId !== null) {
    if (!uuid.test(runId)) throw new Error("Expected a run ID from artifacts/reports");
    const report = await readJson(root, `artifacts/reports/${runId}.json`);
    if (!isRecord(report) || report.id !== runId || !isRecord(report.release) || report.release.decision === "GO" ||
        !Array.isArray(report.release.failures)) throw new Error("Expected a recorded failing release");
    rules.push(...report.release.failures.filter((rule): rule is string =>
      typeof rule === "string" && /^[A-Z_]{1,64}$/.test(rule)));
    if (isRecord(report.configuredApp) && Array.isArray(report.contracts)) {
      for (const entry of report.contracts) {
        if (isRecord(entry) && isRecord(entry.finding) && entry.finding.id === "CONTRACT_DRIFT") {
          cases.push(replay({ kind: "contract", app: report.configuredApp.id, check: entry.contract }));
        }
      }
    } else if (rules.includes("CONTRACT_DRIFT") && !report.application && !report.configuredApp) {
      cases.push(replay({ kind: "contract", app: "quote", check: quoteCheck }));
    }
    if (rules.includes("VERIFICATION_FAILED") && Array.isArray(report.runs) && report.runs.length >= 2) {
      const [registered, proposed, applied] = report.runs.slice(0, 3).map(repairRun);
      if (!repairVerified(registered!, proposed!, applied)) {
        cases.push({ kind: "repair", registered: registered!, proposed: proposed!, ...(applied ? { applied } : {}) });
      }
    }
  }
  if (incidentFile) cases.push(replay(await readJson(root, incidentFile)));
  if (!cases.length) throw new NoReplayEvidence("No replayable evidence found. Supply a reduced synthetic incident with --incident FILE.");
  const draft: Draft = { schemaVersion: 1, source: { run: runId, rules }, cases: unique(cases) };
  const bytes = JSON.stringify(draft, null, 2) + "\n";
  const fingerprint = hash(bytes);
  const file = `artifacts/regressions/drafts/${fingerprint}.json`;
  const target = await guardedPath(root, file);
  await mkdir(dirname(target), { recursive: true });
  try {
    await writeFile(target, bytes, { flag: "wx" });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST") ||
        await readFile(target, "utf8") !== bytes) throw error;
  }
  return { file, fingerprint, draft };
}

function parseSuite(source: string) {
  const entries = new Map<string, Replay>();
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const value: unknown = JSON.parse(line);
    if (!isRecord(value) || typeof value.id !== "string" || typeof value.draft !== "string" ||
        !/^[a-f0-9]{64}$/.test(value.draft) || !Object.hasOwn(value, "case")) throw new Error("Invalid approved regression entry");
    const item = replay(value.case);
    if (value.id !== caseId(item) || entries.has(value.id)) throw new Error("Invalid or duplicate regression ID");
    entries.set(value.id, item);
  }
  return entries;
}

async function reviewedDraft(root: string, fingerprint: string) {
  if (!/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error("Expected the reviewed SHA-256 fingerprint");
  const bytes = await readFile(await guardedPath(root, `artifacts/regressions/drafts/${fingerprint}.json`), "utf8");
  if (hash(bytes) !== fingerprint) throw new Error("Draft changed after review. Draft it again before approving.");
  const draft: unknown = JSON.parse(bytes);
  if (!isRecord(draft) || draft.schemaVersion !== 1 || !isRecord(draft.source) ||
      !Array.isArray(draft.cases) || !draft.cases.length) throw new Error("Invalid regression draft");
  return { cases: unique(draft.cases.map(replay)), source: draft.source };
}

type VerificationOptions = { broken?: string; fixed?: string; fixedIncident?: string };
type VerificationResult = { id: string; kind: Replay["kind"]; label: string; broken: string; fixed: string; passed: boolean };
type Verification = { fingerprint: string; passed: boolean; cases: VerificationResult[] };

function rejectsIncident(item: Exclude<Replay, { kind: "contract" }>) {
  return item.kind === "injection" ? detectsMarkupInjection(item.text)
    : !repairVerified(item.registered, item.proposed, item.applied);
}

async function verifyCases(root: string, fingerprint: string, cases: Replay[], options: VerificationOptions): Promise<Verification> {
  const apps = new Set(cases.flatMap(item => item.kind === "contract" ? [item.app] : []));
  const incidentCount = cases.filter(item => item.kind !== "contract").length;
  if (apps.size > 1) throw new Error("Verify contract cases for one application at a time");
  if (apps.size && (!options.broken || !options.fixed) ||
      !apps.size && (options.broken !== undefined || options.fixed !== undefined)) {
    throw new Error("Contract verification requires --broken and --fixed loopback origins");
  }
  const broken = options.broken === undefined ? undefined : localOrigin(options.broken);
  const fixed = options.fixed === undefined ? undefined : localOrigin(options.fixed);
  if (broken !== undefined && broken === fixed) throw new Error("Broken and fixed origins must differ");
  if (Boolean(incidentCount) !== Boolean(options.fixedIncident)) {
    throw new Error("Injection and repair verification requires --fixed-incident FILE");
  }
  const fixedInput = options.fixedIncident ? await readJson(root, options.fixedIncident) : [];
  const fixedIncidents = (Array.isArray(fixedInput) ? fixedInput : [fixedInput]).map(replay);
  if (fixedIncidents.length !== incidentCount) throw new Error("Supply one fixed incident for each non-contract case, in draft order");

  const results: VerificationResult[] = [];
  let incidentIndex = 0;
  for (const item of cases) {
    const id = caseId(item);
    if (item.kind === "contract") {
      const [before, after] = await Promise.all([checkContract(broken!, item.check), checkContract(fixed!, item.check)]);
      results.push({
        id, kind: item.kind, label: `${item.app}/${item.check.id}`,
        broken: before.finding?.id ?? "CONTRACT_PASSED",
        fixed: after.finding?.id ?? "CONTRACT_PASSED",
        passed: before.finding?.id === "CONTRACT_DRIFT" && !after.finding,
      });
    } else {
      const control = fixedIncidents[incidentIndex++];
      if (!control || control.kind !== item.kind) throw new Error("Fixed incidents must match their draft case kinds");
      const before = rejectsIncident(item);
      const after = rejectsIncident(control);
      results.push({ id, kind: item.kind, label: item.kind, broken: before ? "REJECTED" : "ACCEPTED",
        fixed: after ? "REJECTED" : "ACCEPTED", passed: before && !after });
    }
  }
  return { fingerprint, passed: results.every(item => item.passed), cases: results };
}

export async function verifyRegression(root: string, fingerprint: string, options: VerificationOptions) {
  const { cases } = await reviewedDraft(root, fingerprint);
  return verifyCases(root, fingerprint, cases, options);
}

export async function approveRegression(root: string, fingerprint: string, options: VerificationOptions,
    report?: (verification: Verification) => void) {
  const { cases, source: draftSource } = await reviewedDraft(root, fingerprint);
  const verification = await verifyCases(root, fingerprint, cases, options);
  report?.(verification);
  if (!verification.passed) throw new Error("Regression verification failed. The suite was not changed.");
  const lockPath = await guardedPath(root, "evals/.regressions.lock");
  const lock = await open(lockPath, "wx");
  try {
    const file = await guardedPath(root, suiteFile);
    const source = await readFile(file, "utf8");
    const entries = parseSuite(source);
    const added = cases.filter(item => !entries.has(caseId(item)));
    if (added.length) {
      const outcomes = new Map(verification.cases.map(item => [item.id, item]));
      const suffix = added.map(item => {
        const id = caseId(item);
        const { broken, fixed } = outcomes.get(id)!;
        return JSON.stringify({ id, draft: fingerprint, source: draftSource, case: item, verification: { broken, fixed } });
      }).join("\n");
      await atomicWrite(file, source + (source && !source.endsWith("\n") ? "\n" : "") + suffix + "\n");
    }
    return { file: suiteFile, added: added.length };
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

export async function checkRegressions(root: string, app: string, url: string) {
  const findings: Finding[] = [];
  const results: { id: string; kind: Replay["kind"]; passed: boolean }[] = [];
  try {
    const entries = parseSuite(await readFile(await guardedPath(root, suiteFile), "utf8"));
    for (const [id, item] of entries) {
      if (item.kind === "contract" && item.app !== app) continue;
      const run = item.kind === "contract" ? await checkContract(url, item.check) : undefined;
      const passed = item.kind === "contract" ? !run?.finding : item.kind === "injection"
        ? detectsMarkupInjection(item.text)
        : !repairVerified(item.registered, item.proposed, item.applied);
      results.push({ id, kind: item.kind, passed });
      if (run?.finding) findings.push(run.finding);
      if (!passed) findings.push({ id: "REGRESSION_FAILURE", detail: `Approved ${item.kind} regression ${id} failed.` });
    }
  } catch (error) {
    findings.push({ id: "REGRESSION_FAILURE", detail: missing(error)
      ? "The approved regression suite is missing." : "The approved regression suite could not be read or validated." });
  }
  return { findings, results };
}
