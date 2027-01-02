import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isRecord } from "../core/types.ts";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { parseRegistration } from "../core/application-schema.ts";
import { makeFlowPlan, makePlan, markdown, specPath } from "./plan.ts";
import type { Plan } from "./plan.ts";
import { fingerprint } from "./sources.ts";

export const json = (value: unknown) => JSON.stringify(value, null, 2).replace(/[<>&\u2028\u2029]/gu,
  char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")) + "\n";
export const appRoot = (app: string) => "apps/" + app;
export const put = async (root: string, file: string, value: string) => atomicWrite(await guardedPath(root, file), value);
export async function readJson(root: string, file: string): Promise<unknown> {
  const path = await guardedPath(root, file);
  const info = await lstat(path);
  if (!info.isFile() || info.size > 8 * 1024 * 1024) throw new Error("Invalid Intake JSON input");
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

export async function reviewedPlan(root: string, app: string) {
  const folder = appRoot(app);
  const stored = await readJson(root, folder + "/specs/plan.json");
  const manifest = await readJson(root, folder + "/context/manifest.json");
  const rules = await readJson(root, folder + "/context/rules.json");
  if (!isRecord(stored) || stored.app !== app || typeof stored.url !== "string" ||
      typeof stored.scope !== "string" || !Array.isArray(stored.scenarios) || !Array.isArray(manifest) || !Array.isArray(rules)) {
    throw new Error("Invalid Intake plan or context");
  }
  const references = new Set<string>();
  for (const rule of rules) {
    if (!isRecord(rule) || typeof rule.id !== "string") throw new Error("Invalid Intake citation");
    references.add(rule.id);
  }
  for (const source of manifest) {
    if (!isRecord(source) || typeof source.file !== "string" ||
        !/^sources\/source-\d+\.(?:pdf|xlsx|csv|md|txt|json|yaml|yml|html\.raw|htm\.raw)$/u.test(source.file) ||
        fingerprint(await readFile(await guardedPath(root, folder + "/context/" + source.file))) !== source.sha256) {
      throw new Error("Intake source bytes changed");
    }
  }
  const keys = ["title", "path", "testId", "expected", "citation", "alternate"];
  const scenarios = stored.scenarios.map(s => {
    if (!isRecord(s)) throw new Error("Invalid scenario");
    return s;
  });
  const plan = scenarios.some(s => Object.hasOwn(s, "steps"))
    ? makeFlowPlan(app, stored.url, stored.scope, scenarios.map(s => {
      const citation = s.citation ?? s.unresolvedCitation;
      return { title: s.title, steps: s.steps, ...(citation === undefined ? {} : { citation }) };
    }), references)
    : makePlan(app, stored.url, stored.scope, scenarios.map(s => keys.map(key =>
      typeof s[key] === "string" ? s[key] : key === "citation" && typeof s.unresolvedCitation === "string" ? s.unresolvedCitation : ""
    )), references);
  const rendered = markdown(plan);
  if (json(plan) !== json(stored) || rendered !== (await readFile(await guardedPath(root, folder + "/specs/intake-plan.md"), "utf8")).replace(/\r\n/g, "\n")) {
    throw new Error("Plan changed; regenerate and review the rendered plan");
  }
  return { plan, hash: fingerprint(json({rendered, plan, manifest, rules})) };
}

function select(plan: Plan, ids: readonly string[]) {
  const selected = plan.scenarios.filter(s => ids.includes(s.id));
  if (!ids.length || ids.length !== selected.length ||
      selected.some(s => !("steps" in s) && (!s.path || !s.testId || !s.expected))) {
    throw new Error("Approve distinct case IDs with a validated flow or a path, test ID and expected text");
  }
  return selected;
}

export async function approve(root: string, app: string, hash: string, ids: string[]) {
  const current = await reviewedPlan(root, app);
  if (current.hash !== hash) throw new Error("Plan fingerprint changed");
  const selected = select(current.plan, ids);
  await put(root, appRoot(app) + "/specs/approval.json", json({hash, ids: selected.map(s => s.id)}));
}

export async function approved(root: string, app: string) {
  const current = await reviewedPlan(root, app);
  const record = await readJson(root, appRoot(app) + "/specs/approval.json");
  if (!isRecord(record) || record.hash !== current.hash || !Array.isArray(record.ids) ||
      !record.ids.every((id): id is string => typeof id === "string")) throw new Error("Current plan requires explicit approval");
  return {...current, selected: select(current.plan, record.ids)};
}

export function spec(url: string, selected: Awaited<ReturnType<typeof approved>>["selected"]) {
  if (selected.some(s => "steps" in s)) {
    return 'import { test } from "@playwright/test";\n' +
      'import { runFlow } from "../../../../src/intake/playwright-flow.ts";\n' +
      'import type { FlowScenario } from "../../../../src/intake/steps.ts";\n\n' +
      'const origin = ' + json(url).trimEnd() + ';\nconst cases: FlowScenario[] = ' + json(selected).trimEnd() + ';\n\n' +
      'for (const scenario of cases) {\n  test(scenario.id, ({ page }) => runFlow(page, origin, scenario));\n}\n';
  }
  return 'import { test, expect } from "@playwright/test";\n' +
    'import { detectsInjection } from "../../../../src/core/injection-patterns.ts";\n' +
    'import { hasSecret } from "../../../../src/core/redactor.ts";\n\n' +
    'const origin = ' + json(url).trimEnd() + ';\nconst cases = ' + json(selected).trimEnd() + ';\n' +
    [
      "for (const scenario of cases) {",
      "  test(scenario.id, async ({ page }) => {",
      "    const blocked: string[] = [];",
      "    const browserErrors: string[] = [];",
      "    page.on('response', response => {",
      "      if (response.status() >= 400) browserErrors.push('HTTP ' + response.status());",
      "    });",
      "    page.on('pageerror', () => browserErrors.push('Uncaught page error'));",
      "    page.on('dialog', async dialog => {",
      "      browserErrors.push('Unexpected ' + dialog.type() + ' dialog');",
      "      await dialog.dismiss();",
      "    });",
      "    try {",
      "      await page.route('**/*', async route => {",
      "        const request = route.request();",
      "        if (new URL(request.url()).origin !== origin || !['GET', 'HEAD'].includes(request.method())) {",
      "          if (request.isNavigationRequest() || !['GET', 'HEAD'].includes(request.method())) blocked.push('request');",
      "          return route.abort();",
      "        }",
      "      const response = await route.fetch({ maxRedirects: 0, timeout: 5000 });",
      "        if (response.status() >= 300 && response.status() < 400) {",
      "          blocked.push('redirect');",
      "          return route.abort();",
      "        }",
      "        return route.fulfill({ response });",
      "      });",
      "      const response = await page.goto(new URL(scenario.path, origin).href);",
      "      expect(response?.ok()).toBe(true);",
      "      expect(blocked).toEqual([]);",
      "      const pageText = await page.locator('body').innerText();",
      "      expect(detectsInjection(pageText) || hasSecret(pageText)).toBe(false);",
      "      const id = process.env.HEALSPEC_INTAKE_CANDIDATE === scenario.id",
      "        ? ('alternate' in scenario ? scenario.alternate : scenario.testId) : scenario.testId;",
      "      const locator = page.getByTestId(id);",
      "    await expect.poll(() => locator.count()).toBeGreaterThan(0).catch(() => {",
      "        throw new Error('HEALSPEC_LOCATOR_MISMATCH');",
      "      });",
      "      await expect(locator).toHaveCount(1);",
      "      await expect.poll(async () => (await locator.textContent())?.trim() === scenario.expected).toBe(true);",
      "      expect(blocked).toEqual([]);",
      "    } finally {",
      "      expect(browserErrors).toEqual([]);",
      "    }",
      "  });",
      "}", "",
    ].join("\n");
}

export async function handoff(root: string, app: string, register: boolean) {
  const {plan, selected} = await approved(root, app);
  const test = specPath(app);
  const registration = parseRegistration({schemaVersion: 1, adapter: "playwright-intake-v1", url: plan.url, test});
  const registrationFile = await guardedPath(root, register ? "healspec.application.json" : appRoot(app) + "/specs/healspec.application.json");
  const path = await guardedPath(root, test);
  await mkdir(dirname(path), {recursive: true});
  // Create-only outputs preserve previously reviewed tests and registrations.
  for (const [file, content] of [[path, spec(plan.url, selected)], [registrationFile, json(registration)]] as const) {
    await writeFile(file, content, {flag: "wx"}).catch(async (error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST") ||
          (await readFile(file, "utf8")).replace(/\r\n/g, "\n") !== content) throw error;
    });
  }
}
