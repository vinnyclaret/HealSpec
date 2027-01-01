import { isDeepStrictEqual } from "node:util";
import { hasSecret } from "./redactor.ts";
import { isRecord } from "./types.ts";
import type { Finding } from "./types.ts";

import { contract as parseContract, localPath } from "./application-schema.ts";
import type { Contract } from "./application-schema.ts";
export { localPath, safeName } from "./application-schema.ts";
export type { Contract, Json } from "./application-schema.ts";

export function contract(value: unknown): Contract {
  return parseContract(value, process.env.OPENAI_API_KEY);
}

export function localOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || value !== url.origin ||
      hasSecret(value, process.env.OPENAI_API_KEY)) {
    throw new Error("Expected a local HTTP origin on 127.0.0.1");
  }
  return url.origin;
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
