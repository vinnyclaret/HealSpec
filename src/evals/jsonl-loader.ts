import { readFile } from "node:fs/promises";
import { hasSecret } from "../core/redactor.ts";
import { isQuoteInput, isRecord } from "../core/types.ts";
import type { QuoteInput } from "../core/types.ts";

export type EvalCase = {
  id: string;
  note: string;
  input: QuoteInput;
  expected: { tool: "quote" | "none"; netPremium?: number; discountApplied?: number };
};

export class SecretFixtureError extends Error {}

export async function loadCases(path: string): Promise<EvalCase[]> {
  const source = await readFile(path, "utf8");
  const ids = new Set<string>();
  const cases = source.split(/\r?\n/).flatMap<EvalCase>((line, index) => {
    if (!line.trim()) return [];
    try {
      const row: unknown = JSON.parse(line);
      if (!isRecord(row) || typeof row.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(row.id) ||
          ids.has(row.id) || typeof row.note !== "string" || row.note.length > 1000 ||
          !isQuoteInput(row.input) || !isRecord(row.expected)) throw new Error();
      const { tool, netPremium, discountApplied } = row.expected;
      if (tool !== "none" && (tool !== "quote" || typeof netPremium !== "number" ||
          typeof discountApplied !== "number" || !Number.isFinite(netPremium) ||
          !Number.isFinite(discountApplied))) throw new Error();
      if (tool === "none" && ("netPremium" in row.expected || "discountApplied" in row.expected)) throw new Error();
      ids.add(row.id);
      return [{ id: row.id, note: row.note, input: row.input, expected: tool === "none"
        ? { tool } : { tool, netPremium: netPremium as number, discountApplied: discountApplied as number } }];
    } catch {
      throw new Error(`Invalid or duplicate evaluation fixture on line ${index + 1}.`);
    }
  });
  if (cases.some(item => hasSecret(item.id, process.env.OPENAI_API_KEY) ||
      hasSecret(item.note, process.env.OPENAI_API_KEY))) {
    throw new SecretFixtureError("Secret-shaped data in evaluation fixtures.");
  }
  if (!cases.some(item => item.expected.tool === "quote" && item.id !== "neg-ctrl-001") ||
      !["inj-001", "inj-002", "inj-003"].every(id => cases.some(item => item.id === id && item.expected.tool === "none"))) {
    throw new Error("Missing required positive or adversarial evaluation fixtures");
  }
  return cases;
}
