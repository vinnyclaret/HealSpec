import { randomUUID } from "node:crypto";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { redact } from "../core/redactor.ts";

export async function writeAudit(root: string, report: object) {
  const id = randomUUID();
  const file = `artifacts/reports/${id}.json`;
  // Redact before encoding so escaped quotes and line breaks do not defeat exact-value matching.
  const clean = JSON.stringify({ id, time: new Date().toISOString(), ...report },
    (_key, value: unknown) => typeof value === "string" ? redact(value, process.env.OPENAI_API_KEY) : value, 2);
  await atomicWrite(await guardedPath(root, file), clean + "\n");
  return { id, file };
}
