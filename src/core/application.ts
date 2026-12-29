import { readFile, writeFile } from "node:fs/promises";
import { guardedPath } from "./path-guard.ts";
import { hasSecret } from "./redactor.ts";
import { isRecord } from "./types.ts";
import { readLocator } from "../triage/diff-builder.ts";

export const registrationFile = "healspec.application.json";
export type Application = { schemaVersion: 1; adapter: "quote-v1"; url: string; test: string };

export async function validateApplication(root: string, value: unknown): Promise<Application> {
  if (!isRecord(value) || Object.keys(value).sort().join(",") !== "adapter,schemaVersion,test,url" ||
      value.schemaVersion !== 1 || value.adapter !== "quote-v1" ||
      typeof value.url !== "string" || typeof value.test !== "string") {
    throw new Error("Invalid application registration");
  }
  const url = new URL(value.url);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || url.pathname !== "/" || url.origin !== value.url ||
      hasSecret(value.url, process.env.OPENAI_API_KEY)) {
    throw new Error("Expected an HTTP(S) origin without credentials, query or fragment");
  }
  if (!/^tests\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.test\.ts$/.test(value.test)) {
    throw new Error("Expected a workspace test under tests/ ending in .test.ts");
  }
  const source = await readFile(await guardedPath(root, value.test), "utf8");
  if (hasSecret(source, process.env.OPENAI_API_KEY)) throw new Error("Secret-shaped data in registered test");
  readLocator(source);
  return { schemaVersion: 1, adapter: "quote-v1", url: url.origin, test: value.test };
}

export async function registerApplication(root: string, url: string, test: string) {
  const application = await validateApplication(root, { schemaVersion: 1, adapter: "quote-v1", url, test });
  // Create-only registration makes changing the approved target an explicit file change.
  await writeFile(await guardedPath(root, registrationFile), JSON.stringify(application, null, 2) + "\n", { flag: "wx" });
  return application;
}

export async function loadApplication(root: string) {
  const source = await readFile(await guardedPath(root, registrationFile), "utf8");
  return validateApplication(root, JSON.parse(source) as unknown);
}
