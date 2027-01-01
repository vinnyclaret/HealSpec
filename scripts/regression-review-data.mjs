import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCart } from "../demo-app/cart.ts";
import { verifyRegression } from "../src/core/regressions.ts";

export async function buildRegressionReview() {
  const suite = await readFile(new URL("../evals/regressions.jsonl", import.meta.url), "utf8");
  const approved = suite.trim().split(/\r?\n/u).map(line => JSON.parse(line))
    .find(entry => entry.case.kind === "contract" && entry.case.app === "cart" && entry.case.check.id === "five-item-tax");
  assert.ok(approved && /^[a-f0-9]{64}$/u.test(approved.draft), "Expected the committed five-item regression");
  const draft = JSON.stringify({ schemaVersion: 1, source: approved.source, cases: [approved.case] }, null, 2) + "\n";
  const scratch = await mkdtemp(join(tmpdir(), "healspec-regression-review-"));
  try {
    const directory = join(scratch, "artifacts", "regressions", "drafts");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, approved.draft + ".json"), draft, { flag: "wx" });
    const broken = await startCart(0, "bulk-tax-bug");
    try {
      const fixed = await startCart();
      try {
        const result = await verifyRegression(scratch, approved.draft, { broken: broken.url, fixed: fixed.url });
        assert.ok(result.passed, "The review must reproduce the bug and verify the fix");
        const swapped = await verifyRegression(scratch, approved.draft, { broken: fixed.url, fixed: broken.url });
        assert.equal(swapped.passed, false, "Swapped origins must fail verification");
        return { draft, fingerprint: result.fingerprint, cases: result.cases };
      } finally { await fixed.close(); }
    } finally { await broken.close(); }
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
