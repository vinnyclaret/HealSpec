import { localPath, parseRegistration, safeName } from "../core/application-schema.ts";
import { hasSecret } from "../core/redactor.ts";
import { describeStep, flowScenario } from "./steps.ts";
import type { FlowScenario } from "./steps.ts";

export const scopes = ["smoke", "critical", "full-e2e"] as const;
export type Scenario = {
  id: string; title: string; citation?: string; unresolvedCitation?: string;
  path?: string; testId?: string; expected?: string; alternate?: string;
};
export type Plan = { app: string; url: string; scope: typeof scopes[number]; scenarios: (Scenario | FlowScenario)[] };
export const safeText = (value: string) => [...value].map(char =>
  /[^\p{L}\p{N} .,:!?/]/u.test(char) ? "&#" + char.codePointAt(0) + ";" : char).join("");
export const specPath = (app: string) => "tests/playwright/intake/" + app + "/intake.spec.ts";

function planHeader(app: string, url: string, scope: string, count: number) {
  if (!safeName.test(app)) throw new Error("Expected a lowercase application ID");
  const selected = scopes.find(item => item === scope);
  if (!selected) throw new Error("Expected smoke, critical, or full-e2e scope");
  const registration = parseRegistration({schemaVersion: 1, adapter: "playwright-intake-v1", url, test: specPath(app)});
  if (count < 1 || count > 100) throw new Error("Expected 1–100 draft cases");
  return { app, url: registration.url, scope: selected };
}

export function makeFlowPlan(app: string, url: string, scope: string, rows: unknown[], citations: Set<string>): Plan {
  return { ...planHeader(app, url, scope, rows.length), scenarios: rows.map((row, index) => flowScenario(row, index, citations)) };
}

export function makePlan(app: string, url: string, scope: string, rows: string[][], citations: Set<string>): Plan {
  const header = planHeader(app, url, scope, rows.length);
  const scenarios = rows.map(([title, path, testId, expected, reference, alternate], index): Scenario => {
    if (!title || title.length > 240 || [title, path, testId, expected, reference, alternate].some(
      value => value && (value.length > 512 || /[\x00-\x1f]/u.test(value) || hasSecret(value)))) {
      throw new Error("Use short synthetic case fields without control characters");
    }
    if (path && !localPath(path)) throw new Error("Cases require an origin-relative path");
    if ((testId && !safeName.test(testId)) || (alternate && (!safeName.test(alternate) || alternate === testId))) {
      throw new Error("Invalid case test ID or alternate");
    }
    return {id: "case-" + (index + 1), title, path: path || undefined, testId: testId || undefined,
      expected: expected || undefined, citation: reference && citations.has(reference) ? reference : undefined,
      unresolvedCitation: reference && !citations.has(reference) ? reference : undefined, alternate: alternate || undefined};
  });
  return { ...header, scenarios };
}

export function markdown(plan: Plan) {
  return [
    "# Intake plan for " + safeText(plan.app), "", "Origin: " + safeText(plan.url),
    "Scope: " + plan.scope, "",
    ...plan.scenarios.flatMap(s => [
      "## " + s.id + " — " + safeText(s.title), "",
      s.citation ? "CONTRACT-BACKED — " + safeText(s.citation) : "UI-ASSUMED (UNVERIFIED)",
      ...(s.unresolvedCitation ? ["Unresolved citation: " + safeText(s.unresolvedCitation)] : []),
      ...("steps" in s ? s.steps.map((step, index) => (index + 1) + ". " + describeStep(step, safeText) + ".") : [
        "1. Open " + safeText(s.path ?? "a path to be confirmed") + ".",
        "2. Verify " + safeText(s.testId ?? "the target to be confirmed") + " shows " + safeText(s.expected ?? "the expected result to be confirmed") + ".",
        ...(s.alternate ? ["Reviewed alternate locator: " + safeText(s.alternate)] : []),
      ]), "",
    ]),
  ].join("\n");
}
