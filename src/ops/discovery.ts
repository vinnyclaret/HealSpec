import { createHash } from "node:crypto";
import { parse } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";
import { checkoutCandidates } from "../../demo-app/scenarios.ts";
import { detectsInjection } from "../core/injection-detector.ts";
import { hasSecret } from "../core/redactor.ts";
import { writeAudit } from "../triage/audit-log.ts";

const pagePath = /^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/;
const bodyLimit = 256 * 1024;

function approvedPath(path: string): boolean {
  return path.length <= 160 && pagePath.test(path) && !hasSecret(path, process.env.OPENAI_API_KEY);
}

function links(html: string, current: URL, allowed: Set<string>): string[] {
  const result = new Set<string>();
  const nodes: DefaultTreeAdapterTypes.Node[] = [parse(html)];
  while (nodes.length) {
    const node = nodes.pop()!;
    if ("childNodes" in node) nodes.push(...node.childNodes);
    if (!("tagName" in node) || node.tagName !== "a") continue;
    const href = node.attrs.find(attribute => attribute.name === "href")?.value;
    if (!href || hasSecret(href, process.env.OPENAI_API_KEY)) continue;
    try {
      const url = new URL(href, current);
      if (url.origin === current.origin && !url.username && !url.password && !url.search && allowed.has(url.pathname)) {
        result.add(url.pathname);
      }
    } catch { /* Invalid links do not become requests. */ }
  }
  return [...result].sort();
}

async function readHtml(response: Response): Promise<string> {
  const stream = response.body?.getReader();
  if (!stream) throw new Error("Missing response body");
  const decoder = new TextDecoder();
  let size = 0;
  let html = "";
  try {
    while (true) {
      const { value, done } = await stream.read();
      if (done) return html + decoder.decode();
      size += value.byteLength;
      if (size > bodyLimit) throw new Error("Response exceeds the page size limit");
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    await stream.cancel().catch(() => undefined);
  }
}

export async function discover(root: string, origin: string, paths: string[], maxDepth: number, maxPages: number, start = "/") {
  const base = new URL(origin);
  if (base.origin !== origin || (base.protocol !== "https:" &&
      !(base.protocol === "http:" && base.hostname === "127.0.0.1"))) {
    throw new Error("Discovery requires a registered HTTPS or loopback HTTP origin");
  }
  if (paths.length > 20 || !paths.includes(start) || paths.some(path => !approvedPath(path)) ||
      !Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 3 ||
      !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 20) {
    throw new Error("Invalid approved paths or discovery limits");
  }
  const allowed = new Set(paths);
  const queue = [{ path: start, depth: 0 }];
  const queued = new Set([start]);
  const pages = [];
  while (queue.length && pages.length < maxPages) {
    const entry = queue.shift()!;
    const url = new URL(entry.path, base);
    try {
      const response = await fetch(url, {
        method: "GET", redirect: "manual", signal: AbortSignal.timeout(2500),
        headers: { Accept: "text/html" },
      });
      if (!response.ok || !/^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
        await response.body?.cancel();
        pages.push({ ...entry, status: response.status, outcome: "skipped" });
        continue;
      }
      const html = await readHtml(response);
      if (hasSecret(html, process.env.OPENAI_API_KEY) || detectsInjection(html)) {
        pages.push({ ...entry, status: response.status, outcome: "blocked" });
        continue;
      }
      const discovered = links(html, url, allowed);
      pages.push({
        ...entry, status: response.status, outcome: "observed",
        locatorIds: [...new Set(checkoutCandidates(html).map(candidate => candidate.id))],
        sha256: createHash("sha256").update(html).digest("hex"), approvedLinks: discovered,
      });
      if (entry.depth < maxDepth) for (const path of discovered) {
        if (queued.has(path)) continue;
        queued.add(path);
        queue.push({ path, depth: entry.depth + 1 });
      }
    } catch {
      pages.push({ ...entry, outcome: "unavailable" });
    }
  }
  const record = { command: "discover", start, approvedPaths: [...allowed], maxDepth, maxPages, pages };
  const audit = await writeAudit(root, record);
  return { ...record, report: audit.file };
}
