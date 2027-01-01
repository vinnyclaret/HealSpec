import assert from "node:assert/strict";
import { startPolicy } from "../demo-app/policy.ts";

export async function buildPolicyReplay() {
  const service = await startPolicy("baseline");
  async function post(path, status) {
    const response = await fetch(service.url + "/api/applications/" + path, { method: "POST" });
    assert.equal(response.status, status, "Unexpected policy replay status");
    return response.json();
  }
  try {
    const standard = await post("standard", 201);
    const ineligible = await post("outside-area", 201);
    assert.equal(standard.eligible, true);
    assert.equal(ineligible.eligible, false);
    await post(ineligible.id + "/quote", 403);
    const quote = await post(standard.id + "/quote", 200);
    await post(standard.id + "/decline", 402);
    await post(standard.id + "/issue", 409);
    const payment = await post(standard.id + "/pay", 200);
    const retry = await post(standard.id + "/pay", 200);
    assert.equal(retry.id, payment.id);
    assert.equal(payment.amount, quote.netPremium);
    const policy = await post(standard.id + "/issue", 200);
    assert.equal(policy.paymentId, payment.id);
    return { premium: quote.netPremium, currency: payment.currency, coverage: policy.coverage };
  } finally {
    await service.close();
  }
}
