import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { extname } from "node:path";
import { pdfEntries, workbookEntries } from "../alm/document-evidence.ts";
import { guardedPath } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { isRecord } from "../core/types.ts";

export const fingerprint = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const fields = ["title", "path", "testId", "expected", "citation", "alternate"];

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
  let entries: {location: string; text: string}[] = [];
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
  } else if (extension === ".json" && role === "doc") {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || typeof value.openapi !== "string" || !isRecord(value.paths)) throw new Error("Expected an OpenAPI JSON document");
    entries = Object.entries(value.paths).flatMap(([route, methods]) => !isRecord(methods) ? [] :
      Object.entries(methods).filter(([method]) => ["get","post","put","patch","delete","head","options"].includes(method))
        .map(([method, operation]) => ({location: method.toUpperCase() + " " + route, text: JSON.stringify(operation)})));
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
