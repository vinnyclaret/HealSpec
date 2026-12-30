import { readFile } from "node:fs/promises";
import { contract, localPath, safeName } from "./contracts.ts";
import { guardedPath } from "./path-guard.ts";
import { hasSecret } from "./redactor.ts";
import { isRecord } from "./types.ts";

function shortText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 120 &&
    !/[\x00-\x1f]/u.test(value) && !hasSecret(value, process.env.OPENAI_API_KEY);
}

function testId(value: unknown): value is string {
  return typeof value === "string" && safeName.test(value);
}

export async function loadApplicationConfig(root: string, file: string) {
  if (!/^[a-zA-Z0-9_/-]+\.json$/.test(file)) throw new Error("Expected a workspace application JSON file");
  const bytes = await readFile(await guardedPath(root, file), "utf8");
  if (bytes.length > 64_000) throw new Error("Application config is too large");
  const value: unknown = JSON.parse(bytes);
  if (!isRecord(value) || !testId(value.id) || !shortText(value.title) ||
      typeof value.latencyBudgetMs !== "number" || !Number.isInteger(value.latencyBudgetMs) ||
      value.latencyBudgetMs < 1 || value.latencyBudgetMs > 2500 ||
      !Array.isArray(value.contracts) || value.contracts.length < 1 || value.contracts.length > 20) {
    throw new Error("Invalid application config");
  }
  const contracts = value.contracts.map(contract);
  if (new Set(contracts.map(item => item.id)).size !== contracts.length) throw new Error("Duplicate contract ID");
  const browser = value.browser;
  if (!isRecord(browser) || !localPath(browser.path) || !testId(browser.testId) ||
      !shortText(browser.buttonName) || !isRecord(browser.after)) {
    throw new Error("Expected a configured browser page, button and post-click assertion");
  }
  const after = browser.after;
  const outcome = localPath(after.path) && Object.keys(after).length === 1 ? { path: after.path }
    : testId(after.testId) && shortText(after.text) && Object.keys(after).length === 2
      ? { testId: after.testId, text: after.text } : undefined;
  if (!outcome) throw new Error("Expected a post-click relative URL or a test ID and exact text");
  return {
    id: value.id, title: value.title, latencyBudgetMs: value.latencyBudgetMs, contracts,
    browser: { path: browser.path, testId: browser.testId, buttonName: browser.buttonName, after: outcome },
  };
}
