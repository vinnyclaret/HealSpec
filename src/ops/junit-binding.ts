import { open } from "node:fs/promises";
import { safeName } from "../core/contracts.ts";
import { atomicWrite, guardedPath, PathViolation } from "../core/path-guard.ts";
import { isRecord } from "../core/types.ts";
import type { Finding, TestRunner } from "../core/types.ts";
import { readTestReport } from "./test-report.ts";

type Target = { appId: string; commitSha: string };
export type JUnitImport = { file: string; runner: TestRunner; commitSha?: string };

export function junitTarget(appId: string, commitSha: string): Target {
  if (!safeName.test(appId) || !/^[a-f0-9]{40}$/.test(commitSha)) {
    throw new Error("Expected an app ID and full lowercase 40-character Git commit SHA");
  }
  return { appId, commitSha };
}

export async function writeJUnitBinding(root: string, file: string, appId: string, commitSha: string) {
  const target = junitTarget(appId, commitSha);
  const report = await readTestReport(root, file, "junit");
  const sidecar = `${file}.binding.json`;
  await atomicWrite(await guardedPath(root, sidecar), JSON.stringify({
    schemaVersion: 1, ...target, sha256: report.sha256,
  }, null, 2) + "\n");
  return sidecar;
}

async function readBinding(root: string, file: string) {
  const input = await open(await guardedPath(root, `${file}.binding.json`), "r");
  try {
    const stat = await input.stat();
    if (!stat.isFile() || stat.size > 4096) throw new Error("Invalid JUnit binding size");
    const bytes = Buffer.alloc(4097);
    const { bytesRead } = await input.read(bytes);
    if (bytesRead > 4096) throw new Error("Invalid JUnit binding size");
    const value: unknown = JSON.parse(bytes.toString("utf8", 0, bytesRead));
    if (!isRecord(value) || value.schemaVersion !== 1 || typeof value.appId !== "string" ||
        typeof value.commitSha !== "string" || typeof value.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(value.sha256)) throw new Error("Invalid JUnit binding");
    return { ...junitTarget(value.appId, value.commitSha), sha256: value.sha256 };
  } finally {
    await input.close();
  }
}

export async function importJUnit(root: string, input: JUnitImport, appId: string) {
  const findings: Finding[] = [];
  const expected = input.commitSha ? junitTarget(appId, input.commitSha) : undefined;
  let report: Awaited<ReturnType<typeof readTestReport>>;
  try {
    report = await readTestReport(root, input.file, input.runner);
  } catch (error) {
    findings.push(error instanceof PathViolation
      ? { id: "PATH_TRAVERSAL_ATTEMPT", detail: "The imported test report path was rejected." }
      : { id: "EXTERNAL_TEST_FAILURE", detail: "The external test report could not be read." });
    return { findings };
  }

  let observed;
  if (expected) {
    try {
      observed = await readBinding(root, input.file);
      if (observed.sha256 !== report.sha256) {
        findings.push({ id: "JUNIT_BINDING_INVALID", detail: "The JUnit file does not match its binding fingerprint." });
      }
      if (observed.appId !== expected.appId) {
        findings.push({ id: "JUNIT_APP_MISMATCH", detail: "The JUnit report belongs to a different application." });
      }
      if (observed.commitSha !== expected.commitSha) {
        findings.push({ id: "JUNIT_COMMIT_MISMATCH", detail: "The JUnit report belongs to a different commit." });
      }
    } catch (error) {
      findings.push(error instanceof PathViolation
        ? { id: "PATH_TRAVERSAL_ATTEMPT", detail: "The JUnit binding path was rejected." }
        : { id: "JUNIT_BINDING_INVALID", detail: "The JUnit binding is missing or invalid." });
    }
  }
  const binding = expected ? { expected, observed, verified: findings.length === 0 } : undefined;
  if (report.failed || !report.passed) {
    findings.push({ id: "EXTERNAL_TEST_FAILURE", detail: "The imported test report failed or had no passing cases." });
  }
  return { findings, report: { ...report, ...(binding ? { binding } : {}) } };
}
