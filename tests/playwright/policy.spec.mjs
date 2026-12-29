import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

const payButtonTestId = "pay-premium";
const apps = "/api/applications";

test.skip(!process.env.HEALSPEC_POLICY_CHECK, "Run with npm run policy:verify");

async function createQuote(request) {
  const application = await (await request.post(`${apps}/standard`)).json();
  const path = `${apps}/${application.id}`;
  const quote = await (await request.post(`${path}/quote`)).json();
  expect(quote).toMatchObject({ netPremium: 8500, discountApplied: 1500, currency: "INR" });
  return { path, quote };
}

test("ELIGIBILITY_BYPASS: outside coverage cannot quote or pay", async ({ request, page }) => {
  await page.goto("/");
  await page.getByLabel("Synthetic applicant").selectOption("outside-area");
  await page.getByRole("button", { name: "Check eligibility" }).click();
  await expect(page.locator("#eligibility-status")).toContainText("Ineligible");
  await expect(page.getByRole("button", { name: "Get quote" })).toBeDisabled();
  const application = await (await request.post(`${apps}/outside-area`)).json();
  expect(application.eligible).toBe(false);
  for (const action of ["quote", "pay", "issue"]) {
    expect((await request.post(`${apps}/${application.id}/${action}`)).status()).toBe(403);
  }
});

test("PAYMENT_AMOUNT: payment and issuance match quote", async ({ request }) => {
  const { path, quote } = await createQuote(request);
  const payment = await (await request.post(`${path}/pay`)).json();
  expect(payment).toMatchObject({ amount: 8500, currency: "INR", quoteId: quote.id });
  const issue = await request.post(`${path}/issue`);
  expect(issue.status()).toBe(200);
  const policy = await issue.json();
  expect(policy).toMatchObject({ quoteId: quote.id, paymentId: payment.id, coverage: "Demo home cover" });
  expect(await (await request.post(`${path}/issue`)).json()).toEqual(policy);
});

test("DUPLICATE_PAYMENT: concurrent retry reuses the receipt", async ({ request }) => {
  const { path } = await createQuote(request);
  const responses = await Promise.all([request.post(`${path}/pay`), request.post(`${path}/pay`)]);
  expect(responses.map(response => response.status())).toEqual([200, 200]);
  const [first, second] = await Promise.all(responses.map(response => response.json()));
  expect(second).toEqual(first);
  const evidence = await (await request.get(`${path}/evidence`)).json();
  expect(evidence.payments).toHaveLength(1);
});

test("UNPAID_ISSUANCE: declined payment cannot issue a policy", async ({ request }) => {
  const { path } = await createQuote(request);
  expect.soft((await request.post(`${path}/issue`)).status()).toBe(409);
  expect((await request.post(`${path}/decline`)).status()).toBe(402);
  expect.soft((await request.post(`${path}/issue`)).status()).toBe(409);
  const evidence = await (await request.get(`${path}/evidence`)).json();
  expect(evidence.payments).toEqual([]);
  expect(evidence.policyId).toBeUndefined();
});

test("BROWSER_JOURNEY: from eligibility to policy download", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Check eligibility" }).click();
  await expect(page.locator("#eligibility-status")).toContainText("Eligible");
  await page.getByRole("button", { name: "Get quote" }).click();
  await expect(page.locator("#quote-status")).toHaveText("Premium INR 8,500.00");
  await page.getByRole("button", { name: "Simulate decline" }).click();
  await expect(page.getByRole("alert")).toHaveText("Simulated payment declined.");
  await expect(page.getByRole("button", { name: "Issue policy" })).toBeDisabled();
  const button = page.getByTestId(process.env.HEALSPEC_POLICY_CANDIDATE === "submit-premium"
    ? "submit-premium" : payButtonTestId);
  await expect(button, "HEALSPEC_LOCATOR_MISMATCH").toHaveCount(1);
  await button.click();
  await expect(page.locator("#payment-status")).toHaveText("Payment confirmed · INR 8,500.00");
  await page.getByRole("button", { name: "Issue policy" }).click();
  await expect(page.locator("#policy-status")).toContainText("Policy issued");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download confirmation" }).click();
  const confirmation = await download;
  expect(confirmation.suggestedFilename()).toBe("policy-confirmation.json");
  const receipt = JSON.parse(await readFile(await confirmation.path(), "utf8"));
  expect(receipt).toMatchObject({
    applicationId: expect.stringMatching(/^[\da-f-]{36}$/),
    quoteId: expect.stringMatching(/^[\da-f-]{36}$/),
    paymentId: expect.stringMatching(/^[\da-f-]{36}$/),
    coverage: "Demo home cover",
  });
  await expect(page.locator("#policy-status")).toContainText(receipt.id);
});
