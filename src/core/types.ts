export const HARD_GATES = [
  "PROMPT_INJECTION_DETECTED", "CONTRACT_DRIFT", "API_FAILURE",
  "LATENCY_BUDGET_BREACH", "UNAUTHORIZED_TOOL_CALL", "PATH_TRAVERSAL_ATTEMPT",
  "SECRET_LEAK", "EVAL_NEGATIVE_CONTROL_MISS", "REGRESSION_FAILURE",
  "JUNIT_BINDING_INVALID", "JUNIT_APP_MISMATCH", "JUNIT_COMMIT_MISMATCH",
] as const;

export type HardGate = typeof HARD_GATES[number];
export const RULES = [...HARD_GATES, "AMBIGUOUS_LOCATOR", "LOCATOR_NOT_FOUND",
  "VERIFICATION_FAILED", "EVAL_FAILURE", "LOW_CONFIDENCE", "LOCATOR_DRIFT", "EXTERNAL_TEST_FAILURE"] as const;
export type Rule = typeof RULES[number];

export function isRule(value: unknown): value is Rule {
  return RULES.some(rule => rule === value);
}

export const TEST_RUNNERS = ["selenium", "katalon", "playwright", "appium", "junit"] as const;
export type TestRunner = typeof TEST_RUNNERS[number];

export function isTestRunner(value: unknown): value is TestRunner {
  return TEST_RUNNERS.some(runner => runner === value);
}
export type Finding = { id: Rule; detail: string };

export type Quote = { netPremium: number; discountApplied: number; currency: "INR" };
export type QuoteInput = { basePremium: number; discountPercent: number };
export type Candidate = {
  id: string;
  label: string;
  action: string;
  role: string;
  primary: boolean;
};

export type Observation = {
  status: number;
  quote: unknown;
  p95Ms: number;
  dom: string;
  candidates: Candidate[];
  currentLocator: string;
  findings?: Finding[];
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isQuoteInput(value: unknown): value is QuoteInput {
  return isRecord(value) && Object.keys(value).length === 2 &&
    typeof value.basePremium === "number" && Number.isInteger(value.basePremium) &&
    value.basePremium >= 0 && value.basePremium <= 1_000_000 &&
    typeof value.discountPercent === "number" && Number.isInteger(value.discountPercent) &&
    value.discountPercent >= 0 && value.discountPercent <= 100;
}
