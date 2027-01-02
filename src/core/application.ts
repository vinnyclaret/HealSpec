import { readFile, writeFile } from "node:fs/promises";
import { guardedPath } from "./path-guard.ts";
import { hasSecret } from "./redactor.ts";
import { readLocator } from "../triage/diff-builder.ts";

import { parseRegistration, registrationFile } from "./application-schema.ts";
import type { Application } from "./application-schema.ts";
export { registrationFile };
export type { Application };

export async function validateApplication(root: string, value: unknown): Promise<Application> {
  const application = parseRegistration(value, process.env.OPENAI_API_KEY);
  const source = await readFile(await guardedPath(root, application.test), "utf8");
  if (hasSecret(source, process.env.OPENAI_API_KEY)) throw new Error("Secret-shaped data in registered test");
  if (application.adapter === "quote-v1") readLocator(source);
  return application;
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
