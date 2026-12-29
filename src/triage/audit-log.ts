import { randomUUID } from "node:crypto";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { redact } from "../core/redactor.ts";

export async function writeAudit(root: string, report: object) {
  const id = randomUUID();
  const file = `artifacts/reports/${id}.json`;
  // Redact before encoding so escaped quotes and line breaks do not defeat exact-value matching.
  const provenance = {
    model: process.env.HEALSPEC_TASK_MODEL || "unverified",
    reasoning: process.env.HEALSPEC_TASK_REASONING || "unverified",
    source: process.env.HEALSPEC_TASK_SOURCE || "unverified",
    verification: "caller-supplied",
  };
  const clean = JSON.stringify({ id, time: new Date().toISOString(), ...report, provenance },
    (_key, value: unknown) => typeof value === "string" ? redact(value, process.env.OPENAI_API_KEY) : value, 2);
  await atomicWrite(await guardedPath(root, file), clean + "\n");
  return { id, file };
}
