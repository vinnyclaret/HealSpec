import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { detectsInjection } from "../core/injection-detector.ts";
import { guardedPath } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import type { Rule } from "../core/types.ts";

type Location = { kind: "pdf"; page: number } | { kind: "xlsx"; sheet: string; cell: string };
type Entry = { location: Location; text: string };
type Source = { file: string; sha256: string };
type Citation = Source & Location & { rule: Rule; excerpt: string };
export type DocumentEvidence = {
  citations: Citation[];
  unmatchedRules: Rule[];
  unavailableSources: string[];
};

export async function pdfEntries(data: Buffer): Promise<Entry[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const packageUrl = import.meta.resolve("pdfjs-dist/package.json");
  const loading = getDocument({
    data: Uint8Array.from(data),
    // PDF.js requires a trailing forward slash, including on Windows.
    standardFontDataUrl: fileURLToPath(new URL("standard_fonts/", packageUrl)).replaceAll("\\", "/"),
    useWasm: false, stopAtErrors: true,
  });
  try {
    const document = await loading.promise;
    if (document.numPages > 20) throw new Error("PDF exceeds the fixture page limit");
    const entries: Entry[] = [];
    for (let page = 1; page <= document.numPages; page++) {
      const contents = await (await document.getPage(page)).getTextContent();
      const text = contents.items.flatMap(item => "str" in item ? [item.str + (item.hasEOL ? "\n" : " ")] : []).join("");
      entries.push(...text.split("\n").map(line => ({ location: { kind: "pdf" as const, page }, text: line })));
    }
    if (!entries.some(entry => entry.text.trim())) throw new Error("PDF contains no extractable text");
    return entries;
  } finally {
    await loading.destroy();
  }
}

function columnName(index: number): string {
  let name = "";
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
    name = String.fromCharCode(65 + (number - 1) % 26) + name;
  }
  return name;
}

export async function workbookEntries(data: Buffer): Promise<Entry[]> {
  const { default: readWorkbook } = await import("read-excel-file/node");
  const sheets = await readWorkbook(data, { detailed: true, worker: false });
  const entries: Entry[] = [];
  for (const { sheet, cells } of sheets) {
    if (hasSecret(sheet, process.env.OPENAI_API_KEY) || detectsInjection(sheet)) continue;
    cells.forEach((row, rowIndex) => row.forEach((cell, columnIndex) => {
      if (typeof cell?.value !== "string" || cell.formula) return;
      entries.push({
        location: { kind: "xlsx", sheet, cell: `${columnName(columnIndex)}${rowIndex + 1}` },
        text: cell.value,
      });
    }));
  }
  return entries;
}

const defaultSources = [
  "fixtures/evidence/checkout-requirements.pdf",
  "fixtures/evidence/checkout-cases.xlsx",
];

export async function retrieveDocumentEvidence(root: string, rules: readonly Rule[],
    sources: readonly string[] = defaultSources): Promise<DocumentEvidence> {
  const citations: Citation[] = [];
  const unavailableSources: string[] = [];
  const uniqueRules = [...new Set(rules)];
  for (const file of uniqueRules.length ? sources : []) {
    try {
      const extract = file.endsWith(".pdf") ? pdfEntries : workbookEntries;
      const path = await guardedPath(root, file);
      const info = await lstat(path);
      if (!info.isFile() || info.size > 1024 * 1024) throw new Error("Invalid evidence fixture size or type");
      const data = await readFile(path);
      const sha256 = createHash("sha256").update(data).digest("hex");
      const entries = await extract(data);
      for (const rule of uniqueRules) {
        const prefix = `${rule}:`;
        const match = entries.find(entry => entry.text.trimStart().startsWith(prefix) &&
          entry.text.trimStart().slice(prefix.length).trim() &&
          !hasSecret(entry.text, process.env.OPENAI_API_KEY) && !detectsInjection(entry.text));
        if (match) citations.push({
          file, sha256, ...match.location, rule, excerpt: match.text.trimStart().slice(prefix.length).trim().slice(0, 400),
        });
      }
    } catch {
      unavailableSources.push(file);
    }
  }
  return { citations, unavailableSources, unmatchedRules: uniqueRules.filter(rule => !citations.some(item => item.rule === rule)) };
}
