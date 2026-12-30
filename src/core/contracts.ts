import { isDeepStrictEqual } from "node:util";
import { hasSecret } from "./redactor.ts";
import { isRecord } from "./types.ts";
import type { Finding } from "./types.ts";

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

export function localOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || value !== url.origin ||
      hasSecret(value, process.env.OPENAI_API_KEY)) {
    throw new Error("Expected a local HTTP origin on 127.0.0.1");
  }
  return url.origin;
}

function isJson(value: unknown, depth = 0): value is Json {
  if (depth > 16) return false;
  if (value === null || typeof value === "boolean" || typeof value === "string") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(item => isJson(item, depth + 1));
  return isRecord(value) && Object.values(value).every(item => isJson(item, depth + 1));
}

export function contract(value: unknown): Contract {
  if (!isRecord(value) || Object.keys(value).sort().join(",") !== "id,json,path,status" ||
      typeof value.id !== "string" || !safeName.test(value.id) || !localPath(value.path) ||
      typeof value.status !== "number" || !Number.isInteger(value.status) ||
      value.status < 200 || value.status > 499 || !isJson(value.json) ||
      JSON.stringify(value).length > 8192 || hasSecret(JSON.stringify(value), process.env.OPENAI_API_KEY)) {
    throw new Error("Expected a small, synthetic GET contract with a relative route and exact JSON");
  }
  return { id: value.id, path: value.path, status: value.status, json: value.json };
}

export async function readLocal(url: string, path: string) {
  if (!localPath(path)) throw new Error("Expected a relative local route");
  const response = await fetch(new URL(path, new URL(url).origin), { redirect: "error", signal: AbortSignal.timeout(2500) });
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024 * 1024) {
          await reader.cancel();
          throw new Error("Response exceeded the size limit");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }
  return { status: response.status, text };
}

export async function checkContract(url: string, expected: Contract) {
  const start = performance.now();
  const finding = await (async (): Promise<Finding | undefined> => {
    try {
      const response = await readLocal(url, expected.path);
      if (hasSecret(response.text, process.env.OPENAI_API_KEY)) {
        return { id: "SECRET_LEAK", detail: `${expected.id} returned secret-shaped data.` };
      }
      if (response.status !== expected.status) {
        return { id: "CONTRACT_DRIFT", detail: `${expected.id} expected HTTP ${expected.status}, observed ${response.status}.` };
      }
      let json: unknown;
      try { json = JSON.parse(response.text); } catch { /* Invalid JSON fails the contract. */ }
      if (!isDeepStrictEqual(json, expected.json)) {
        return { id: "CONTRACT_DRIFT", detail: `${expected.id} returned JSON that differs from the expected contract.` };
      }
    } catch {
      return { id: "API_FAILURE", detail: `${expected.id} could not complete its HTTP request.` };
    }
  })();
  return { contract: expected, finding, elapsedMs: performance.now() - start };
}
