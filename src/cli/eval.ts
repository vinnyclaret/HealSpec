import { guardedPath, PathViolation } from "../core/path-guard.ts";
import type { Finding } from "../core/types.ts";
import { runEvals } from "../evals/runner.ts";
import { exportPromptfoo } from "../evals/promptfoo-export.ts";
import { loadCases, SecretFixtureError } from "../evals/jsonl-loader.ts";

export async function evaluate(root: string, url: string, options: {
  trials: number; noCache: boolean; offline: boolean; exportPromptfoo: boolean;
}) {
  try {
    const path = await guardedPath(root, "evals/cases.jsonl");
    const result = await runEvals(path, url, options);
    if (options.exportPromptfoo) await exportPromptfoo(root, await loadCases(path));
    return { result, findings: result.findings };
  } catch (error) {
    if (error instanceof SecretFixtureError) {
      const findings: Finding[] = [{ id: "SECRET_LEAK", detail: error.message }];
      return { result: undefined, findings };
    }
    const findings: Finding[] = error instanceof PathViolation
      ? [{ id: "PATH_TRAVERSAL_ATTEMPT", detail: error.message }]
      : [
        { id: "EVAL_NEGATIVE_CONTROL_MISS", detail: "The evaluation suite could not establish a failing negative control." },
        { id: "EVAL_FAILURE", detail: "The evaluation suite or export could not complete." },
      ];
    return { result: undefined, findings };
  }
}
