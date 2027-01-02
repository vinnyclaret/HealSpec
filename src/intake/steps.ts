import { localPath, safeName } from "../core/application-schema.ts";
import { hasSecret } from "../core/redactor.ts";
import { isRecord } from "../core/types.ts";

const fillRoles = ["textbox", "searchbox", "spinbutton"] as const;
const clickRoles = ["button", "link"] as const;
const assertionRoles = [...fillRoles, ...clickRoles, "heading", "status", "alert", "paragraph", "main"] as const;
type Role = typeof assertionRoles[number];
export type Target = { by: "label"; label: string } | { by: "testid"; id: string } |
  { by: "role"; role: Role; name: string };

export type Step =
  | { action: "goto" | "assertUrl"; path: string }
  | { action: "click" | "assertVisible"; target: Target }
  | { action: "fill"; target: Target; value: string }
  | { action: "assertText"; target: Target; text: string };

export type FlowScenario = {
  id: string; title: string; citation?: string; unresolvedCitation?: string; steps: Step[];
};

function fields(value: Record<string, unknown>, ...keys: string[]) {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function text(value: unknown, allowEmpty = false): value is string {
  return typeof value === "string" && (allowEmpty || Boolean(value.trim())) && value.length <= 512 &&
    !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(value) && !hasSecret(value, process.env.OPENAI_API_KEY);
}

function target(value: unknown, roles: readonly Role[]): Target {
  if (isRecord(value)) {
    if (value.by === "label" && fields(value, "by", "label") && text(value.label)) {
      return { by: value.by, label: value.label };
    }
    if (value.by === "testid" && fields(value, "by", "id") && text(value.id) && safeName.test(value.id)) {
      return { by: value.by, id: value.id };
    }
    if (value.by === "role" && fields(value, "by", "role", "name") && text(value.name)) {
      const role = roles.find(allowed => allowed === value.role);
      if (role) return { by: value.by, role, name: value.name };
    }
  }
  throw new Error("Use an exact, allowlisted role, label or test ID target");
}

function step(value: unknown): Step {
  if (isRecord(value)) {
    switch (value.action) {
      case "goto":
      case "assertUrl":
        if (fields(value, "action", "path") && localPath(value.path) && text(value.path)) {
          return { action: value.action, path: value.path };
        }
        break;
      case "fill":
        if (fields(value, "action", "target", "value") && text(value.value, true)) {
          return { action: value.action, target: target(value.target, fillRoles), value: value.value };
        }
        break;
      case "click":
        if (fields(value, "action", "target")) return { action: value.action, target: target(value.target, clickRoles) };
        break;
      case "assertVisible":
        if (fields(value, "action", "target")) return { action: value.action, target: target(value.target, assertionRoles) };
        break;
      case "assertText":
        if (fields(value, "action", "target", "text") && text(value.text, true)) {
          return { action: value.action, target: target(value.target, assertionRoles), text: value.text };
        }
    }
  }
  throw new Error("Invalid Intake step or unsupported action");
}

export function flowScenario(value: unknown, index: number, citations: Set<string>): FlowScenario {
  if (!isRecord(value) || (!fields(value, "title", "steps") && !fields(value, "title", "steps", "citation")) ||
      !text(value.title) || value.title.length > 240 || (Object.hasOwn(value, "citation") && !text(value.citation)) ||
      !Array.isArray(value.steps) || value.steps.length < 2 || value.steps.length > 20) {
    throw new Error("Expected a flow title, 2–20 steps and an optional citation");
  }
  const steps = value.steps.map(step);
  if (steps[0]?.action !== "goto" || !steps.at(-1)?.action.startsWith("assert")) {
    throw new Error("Intake flows must begin with goto and end with an assertion");
  }
  const reference = typeof value.citation === "string" ? value.citation : undefined;
  return {
    id: "case-" + (index + 1), title: value.title,
    citation: reference && citations.has(reference) ? reference : undefined,
    unresolvedCitation: reference && !citations.has(reference) ? reference : undefined, steps,
  };
}

export function describeStep(step: Step, escape: (value: string) => string) {
  if ("path" in step) return step.action === "goto" ? "Open " + escape(step.path) : "Verify URL is " + escape(step.path);
  const show = (value: string) => escape(value.replaceAll("\\", "\\\\")
    .replace(/^ +| +$| {2,}|[^\S ]|\p{Cf}/gu, match =>
      match.split("").map(char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")).join("")));
  const { target } = step;
  const label = target.by === "role" ? "role " + target.role + " named “" + show(target.name) + "”"
    : target.by === "label" ? "label “" + show(target.label) + "”" : "test ID “" + show(target.id) + "”";
  switch (step.action) {
    case "fill": return "Fill " + label + " with “" + show(step.value) + "”";
    case "click": return "Click " + label;
    case "assertText": return "Verify " + label + " shows “" + show(step.text) + "”";
    case "assertVisible": return "Verify " + label + " is visible";
  }
}
