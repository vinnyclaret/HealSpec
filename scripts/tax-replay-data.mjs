import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { startCart } from "../demo-app/cart.ts";
import { loadApplicationConfig } from "../src/core/application-config.ts";
import { checkContract, readLocal } from "../src/core/contracts.ts";
import { checkRegressions } from "../src/core/regressions.ts";
import { scoreRelease } from "../src/core/scorer.ts";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export async function buildTaxReplay() {
  const cart = await loadApplicationConfig(root, "apps/cart.json");
  const suite = await readFile(new URL("../evals/regressions.jsonl", import.meta.url), "utf8");
  const approved = suite.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line))
    .find(({ case: item }) => item.kind === "contract" && item.app === cart.id && item.check.id === "five-item-tax");
  assert.ok(approved, "The public replay needs the approved five-item tax case");
  const { path, json: expected } = approved.case.check;

  async function snapshot(scenario) {
    const demo = await startCart(0, scenario);
    try {
      const checks = await Promise.all(cart.contracts.map(item => checkContract(demo.url, item)));
      const base = checks.flatMap(item => item.finding ? [item.finding] : []);
      const result = await checkContract(demo.url, approved.case.check);
      const findings = result.finding ? [result.finding, {
        id: "REGRESSION_FAILURE", detail: "The approved five-item tax case failed.",
      }] : [];
      const response = await readLocal(demo.url, path);
      const { taxCents, totalCents } = JSON.parse(response.text);
      assert.ok(Number.isInteger(taxCents) && Number.isInteger(totalCents));
      return {
        amounts: { taxCents, totalCents, status: response.status },
        defaultRelease: scoreRelease(base),
        approvedRelease: scoreRelease([...base, ...findings]),
        passed: !result.finding,
      };
    } finally {
      await demo.close();
    }
  }
  const broken = await snapshot("bulk-tax-bug");
  const fixed = await snapshot("baseline");
  assert.equal(broken.defaultRelease.decision, "GO");
  assert.equal(broken.approvedRelease.decision, "NO-GO");
  assert.equal(broken.passed, false);
  assert.equal(fixed.approvedRelease.decision, "GO");
  assert.equal(fixed.passed, true);
  const verdict = ({ decision, hardGates }) => ({ decision, hardGates });
  return {
    expected: { taxCents: expected.taxCents, totalCents: expected.totalCents },
    broken: broken.amounts, fixed: fixed.amounts,
    release: { before: verdict(broken.defaultRelease), approved: verdict(broken.approvedRelease), fixed: verdict(fixed.approvedRelease) },
  };
}
