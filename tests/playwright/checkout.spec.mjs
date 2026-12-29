import { expect, test } from "@playwright/test";

test("registered quote button submits in the browser", async ({ page, browser }) => {
  console.log(`Playwright Chromium engine ${browser.version()}`);
  await page.goto("/");
  const quoteButton = page.getByTestId("quote-submit");
  await expect(quoteButton, "HEALSPEC_LOCATOR_MISMATCH: expected the registered quote button").toBeVisible();
  await quoteButton.click();
  await expect(page).toHaveURL(/basePremium=10000&discountPercent=15$/);
});

test("quote API returns the expected discount and premium", async ({ request }) => {
  const response = await request.get("/api/quote", { params: { basePremium: 10_000, discountPercent: 15 } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ netPremium: 8500, discountApplied: 1500, currency: "INR" });
});

test("quote API rejects an invalid input", async ({ request }) => {
  const response = await request.get("/api/quote", { params: { basePremium: -1, discountPercent: 15 } });
  expect(response.status()).toBe(400);
});
