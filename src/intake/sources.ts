import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { extname } from "node:path";
import { defaultTreeAdapter, parse } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";
import { isAlias, parseDocument, visit } from "yaml";
import { pdfEntries, workbookEntries } from "../alm/document-evidence.ts";
import { guardedPath } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { isRecord } from "../core/types.ts";

export const fingerprint = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const fields = ["title", "path", "testId", "expected", "citation", "alternate"];
type Entry = { location: string; text: string };

function openApi(text: string, extension: string): Entry[] {
  let value: unknown;
  if (extension === ".json") {
    value = JSON.parse(text);
  } else {
    const document = parseDocument(text, { version: "1.2", stringKeys: true, uniqueKeys: true, merge: false });
    if (document.errors.length || document.warnings.length || document.directives?.yaml.version !== "1.2") {
      throw new Error("Expected valid OpenAPI YAML 1.2 with unique mapping keys and standard values");
    }
    visit(document, {
      Node(_key, node, parents) {
        if (parents.length > 64 || isAlias(node) || node.tag) {
          throw new Error("OpenAPI YAML must use bounded nesting and contain no aliases or explicit tags");
        }
      },
    });
    value = document.toJS({ maxAliasCount: 0 });
  }
  if (!isRecord(value) || typeof value.openapi !== "string" || !isRecord(value.paths)) {
    throw new Error("Expected an OpenAPI " + (extension === ".json" ? "JSON" : "YAML") + " document");
  }
  return Object.entries(value.paths).flatMap(([route, methods]) => !isRecord(methods) ? [] :
    Object.entries(methods).filter(([method]) => ["get","post","put","patch","delete","head","options"].includes(method))
      .map(([method, operation]) => ({ location: method.toUpperCase() + " " + route, text: JSON.stringify(operation) })));
}

const hiddenTags = new Set(["script", "style", "template", "noscript", "iframe", "object", "embed", "svg", "math"]);
const blockTags = new Set(["address", "article", "aside", "blockquote", "br", "dd", "div", "dl", "dt", "fieldset",
  "figcaption", "figure", "footer", "header", "hr", "li", "main", "nav", "ol", "p", "pre", "section", "table",
  "td", "th", "tr", "ul"]);

function htmlEntries(text: string): Entry[] {
  const { isElementNode, isTextNode } = defaultTreeAdapter;
  const html = parse(text).childNodes.find(node => isElementNode(node) && node.tagName === "html");
  if (!html || !isElementNode(html)) return [];
  const body = html.childNodes.find(node => isElementNode(node) && node.tagName === "body");
  if (!body) return [];
  const entries: Entry[] = [];
  const words: string[] = [];
  const pending: (DefaultTreeAdapterTypes.Node | "space")[] = [body];
  function flush() {
    const section = words.join("").replace(/\s+/gu, " ").trim();
    if (section) entries.push({ location: "section-" + (entries.length + 1), text: section });
    if (entries.length > 5000) throw new Error("Intake source exceeds entry limits");
    words.length = 0;
  }
  while (pending.length) {
    const node = pending.pop()!;
    if (node === "space") words.push(" ");
    else if (isTextNode(node)) words.push(node.value);
    else if (isElementNode(node)) {
      const { tagName, attrs } = node;
      if (hiddenTags.has(tagName) || attrs.some(({ name, value }) => name === "hidden" ||
        (name === "style" && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!important\s*)?(?:;|$)/iu.test(value)))) continue;
      if (/^h[1-6]$/u.test(tagName)) {
        flush();
        pending.push("space");
      } else if (blockTags.has(tagName)) {
        words.push(" ");
        pending.push("space");
      }
      const children = tagName === "details" && !attrs.some(attr => attr.name === "open")
        ? node.childNodes.filter(child => isElementNode(child) && child.tagName === "summary").slice(0, 1)
        : node.childNodes;
      for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]!);
    }
  }
  flush();
  return entries;
}

export function csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i] ?? "\n";
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === "," || char === "\n" || (char === "\r" && text[i + 1] !== "\n")) {
      row.push(field.trim()); field = ""; closed = false;
      if (char !== ",") { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (char !== "\r") {
      if (char === '"' && !field && !closed) quoted = true;
      else {
        if (closed || char === '"') throw new Error("Malformed CSV field");
        field += char;
      }
    }
  }
  if (quoted) throw new Error("Unclosed CSV field");
  return rows;
}

function mapped(rows: string[][]) {
  const header = rows[0];
  if (!header?.includes("title")) throw new Error("Case table requires a title column");
  return rows.slice(1).map(row => fields.map(key => row[header.indexOf(key)] ?? ""));
}

export async function loadSource(root: string, path: string, role: "doc" | "cases") {
  const file = await guardedPath(root, path);
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error("Intake source must be a file under 1 MiB");
  const bytes = await readFile(file);
  const extension = extname(path).toLowerCase();
  const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
  if (hasSecret(text, process.env.OPENAI_API_KEY)) throw new Error("Secret-shaped data in Intake source");
  let entries: Entry[] = [];
  let cases: string[][] = [];
  if (extension === ".pdf" || extension === ".xlsx") {
    const extracted = await (extension === ".pdf" ? pdfEntries : workbookEntries)(bytes);
    entries = extracted.map(({location, text}) => ({
      location: location.kind === "pdf" ? "p" + location.page : location.sheet + "!" + location.cell, text,
    }));
    if (role === "cases") {
      if (extension !== ".xlsx") throw new Error("Manual cases support Excel, CSV, Markdown or text");
      const sheets = new Map<string, Map<number, Map<string, string>>>();
      for (const entry of extracted) if (entry.location.kind === "xlsx") {
        const {sheet, cell} = entry.location;
        const match = /^([A-Z]+)(\d+)$/.exec(cell)!;
        const rows = sheets.get(sheet) ?? new Map<number, Map<string, string>>();
        const row = rows.get(Number(match[2])) ?? new Map<string, string>();
        row.set(match[1]!, entry.text); rows.set(Number(match[2]), row); sheets.set(sheet, rows);
      }
      cases = [...sheets.values()].flatMap(rows => {
        const ordered = [...rows.values()];
        const columns = [...(ordered[0]?.keys() ?? [])];
        return mapped(ordered.map(row => columns.map(column => row.get(column) ?? "")));
      });
    }
  } else if ([".json", ".yaml", ".yml"].includes(extension) && role === "doc") {
    entries = openApi(text, extension);
  } else if ([".html", ".htm"].includes(extension) && role === "doc") {
    entries = htmlEntries(text);
  } else if ([".csv", ".md", ".txt"].includes(extension)) {
    const lines = text.split(/\r?\n/u);
    entries = lines.flatMap((line, index) => line.trim() ? [{location: "L" + (index + 1), text: line.trim()}] : []);
    if (role === "cases") {
      if (extension === ".csv") cases = mapped(csv(text));
      else if (lines.some(line => /^\|\s*title\s*\|/u.test(line))) {
        cases = mapped(lines.filter(line => line.startsWith("|") && !/^\|[\s:|-]+$/u.test(line))
          .map(line => line.split("|").slice(1,-1).map(cell => cell.trim())));
      } else cases = entries.map(entry => [entry.text.replace(/^[-*]\s+/u, "")]);
    }
  } else throw new Error("Unsupported Intake source format");
  if (entries.length > 5000 || entries.some(entry => hasSecret(entry.text) || hasSecret(entry.location))) {
    throw new Error("Intake source contains sensitive data or exceeds entry limits");
  }
  return { path, extension, role, bytes, sha256: fingerprint(bytes), entries, cases };
}
