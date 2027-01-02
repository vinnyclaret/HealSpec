import { hasSecret } from "./redactor.ts";
import { isRecord } from "./types.ts";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Contract = { id: string; path: string; status: number; json: Json };

export const safeName = /^[a-z][a-z0-9-]{0,63}$/;

export function localPath(value: unknown): value is string {
  if (typeof value !== "string" || !/^\/(?!\/)[a-zA-Z0-9/_?&=.%+-]{0,511}$/.test(value)) return false;
  try {
    const decoded = decodeURIComponent(value.split("?")[0]!);
    return decoded.startsWith("/") && !decoded.startsWith("//") &&
      !decoded.split("/").some(part => part === "." || part === "..") && !/[\\\x00-\x20%]/u.test(decoded);
  } catch {
    return false;
  }
}

function isJson(value: unknown, depth = 0): value is Json {
  if (depth > 16) return false;
  if (value === null || typeof value === "boolean" || typeof value === "string") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(item => isJson(item, depth + 1));
  return isRecord(value) && Object.values(value).every(item => isJson(item, depth + 1));
}

export function contract(value: unknown, knownSecret?: string): Contract {
  if (!isRecord(value) || Object.keys(value).sort().join(",") !== "id,json,path,status" ||
      typeof value.id !== "string" || !safeName.test(value.id) || !localPath(value.path) ||
      typeof value.status !== "number" || !Number.isInteger(value.status) ||
      value.status < 200 || value.status > 499 || !isJson(value.json) ||
      JSON.stringify(value).length > 8192 || hasSecret(JSON.stringify(value), knownSecret)) {
    throw new Error("Expected a small, synthetic GET contract with a relative route and exact JSON");
  }
  return { id: value.id, path: value.path, status: value.status, json: value.json };
}

export function hasTraversal(path: string): boolean {
  let decoded = path;
  try {
    for (let depth = 0; depth < 3; depth++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch {
    return true;
  }
  return decoded.startsWith("/") || decoded.startsWith("\\") || /[:\x00-\x1f]/u.test(decoded) ||
    decoded.split(/[\\/]/u).some(part => part === "" || /[. ]$/u.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part));
}

function shortText(value: unknown, knownSecret?: string): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 120 &&
    !/[\x00-\x1f]/u.test(value) && !hasSecret(value, knownSecret);
}

function testId(value: unknown): value is string {
  return typeof value === "string" && safeName.test(value);
}

export function parseApplicationConfig(value: unknown, knownSecret?: string) {
  if (!isRecord(value) || !testId(value.id) || !shortText(value.title, knownSecret) ||
      typeof value.latencyBudgetMs !== "number" || !Number.isInteger(value.latencyBudgetMs) ||
      value.latencyBudgetMs < 1 || value.latencyBudgetMs > 2500 ||
      !Array.isArray(value.contracts) || value.contracts.length < 1 || value.contracts.length > 20) {
    throw new Error("Invalid application config");
  }
  const contracts = value.contracts.map(item => contract(item, knownSecret));
  if (new Set(contracts.map(item => item.id)).size !== contracts.length) throw new Error("Duplicate contract ID");
  const browser = value.browser;
  if (!isRecord(browser) || !localPath(browser.path) || !testId(browser.testId) ||
      !shortText(browser.buttonName, knownSecret) || !isRecord(browser.after)) {
    throw new Error("Expected a configured browser page, button and post-click assertion");
  }
  const after = browser.after;
  const outcome = localPath(after.path) && Object.keys(after).length === 1 ? { path: after.path }
    : testId(after.testId) && shortText(after.text, knownSecret) && Object.keys(after).length === 2
      ? { testId: after.testId, text: after.text } : undefined;
  if (!outcome) throw new Error("Expected a post-click relative URL or a test ID and exact text");
  const evidenceSources: unknown = Object.hasOwn(value, "evidenceSources") ? value.evidenceSources : [];
  if (!Array.isArray(evidenceSources) || evidenceSources.length > 8 ||
      new Set(evidenceSources).size !== evidenceSources.length ||
      !evidenceSources.every((path): path is string => typeof path === "string" && path.length <= 240 &&
        /^[a-zA-Z0-9_ ./-]+\.(?:pdf|xlsx)$/.test(path) && !hasTraversal(path) &&
        !hasSecret(path, knownSecret))) {
    throw new Error("Expected up to eight unique workspace-relative PDF or XLSX evidence paths");
  }
  return {
    id: value.id, title: value.title, latencyBudgetMs: value.latencyBudgetMs, contracts, evidenceSources,
    browser: { path: browser.path, testId: browser.testId, buttonName: browser.buttonName, after: outcome },
  };
}

export const registrationFile = "healspec.application.json";
export type Application = { schemaVersion: 1; adapter: "quote-v1" | "playwright-intake-v1"; url: string; test: string };

export function parseRegistration(value: unknown, knownSecret?: string): Application {
  if (!isRecord(value) || Object.keys(value).sort().join(",") !== "adapter,schemaVersion,test,url" ||
      value.schemaVersion !== 1 || (value.adapter !== "quote-v1" && value.adapter !== "playwright-intake-v1") ||
      typeof value.url !== "string" || typeof value.test !== "string") {
    throw new Error("Invalid application registration");
  }
  const url = new URL(value.url);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || url.pathname !== "/" || url.origin !== value.url ||
      hasSecret(value.url, knownSecret)) {
    throw new Error("Expected an HTTP(S) origin without credentials, query or fragment");
  }
  const loopback = url.hostname === "localhost" || url.hostname === "localhost." ||
    url.hostname === "[::1]" || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/u.test(url.hostname);
  if (url.protocol === "http:" && !loopback) throw new Error("Use HTTPS for origins outside loopback");
  if (value.adapter === "playwright-intake-v1") {
    if (!/^tests\/playwright\/intake\/[a-z][a-z0-9-]{0,63}\/intake\.spec\.ts$/u.test(value.test)) {
      throw new Error("Expected an Intake Playwright spec under tests/playwright/intake/");
    }
    return { schemaVersion: 1, adapter: value.adapter, url: url.origin, test: value.test };
  }
  if (!/^tests\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.test\.ts$/.test(value.test)) {
    throw new Error("Expected a workspace test under tests/ ending in .test.ts");
  }
  return { schemaVersion: 1, adapter: "quote-v1", url: url.origin, test: value.test };
}
