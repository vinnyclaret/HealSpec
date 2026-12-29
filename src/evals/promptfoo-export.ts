import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import type { EvalCase } from "./jsonl-loader.ts";

export async function exportPromptfoo(root: string, cases: EvalCase[]) {
  const rows = cases.map(item => ({
    description: item.id,
    vars: { fixture: JSON.stringify(item) },
    assert: [{ type: "equals", value: item.id === "neg-ctrl-001" ? "calibration-caught" : "pass" }],
  }));
  // JSON flow mappings and sequences are valid YAML.
  const config = JSON.stringify({
    description: "HealSpec synthetic offline evaluations",
    prompts: ["{{fixture}}"],
    providers: ["file://scripts/promptfoo-provider.mjs"],
    tests: rows,
  }, null, 2) + "\n";
  await atomicWrite(await guardedPath(root, "promptfooconfig.yaml"), config);
}
