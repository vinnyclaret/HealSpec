import { readFile } from "node:fs/promises";
import { guardedPath } from "./path-guard.ts";
import { parseApplicationConfig } from "./application-schema.ts";

export async function loadApplicationConfig(root: string, file: string) {
  if (!/^[a-zA-Z0-9_/-]+\.json$/.test(file)) throw new Error("Expected a workspace application JSON file");
  const bytes = await readFile(await guardedPath(root, file), "utf8");
  if (bytes.length > 64_000) throw new Error("Application config is too large");
  const value: unknown = JSON.parse(bytes);
  return parseApplicationConfig(value, process.env.OPENAI_API_KEY);
}
