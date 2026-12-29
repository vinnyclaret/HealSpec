import assert from "node:assert/strict";
import { test } from "node:test";

const quoteButtonTestId = "quote-submit";

test("the checkout's premium action uses the registered locator", async () => {
  const url = process.env.HEALSPEC_DEMO_URL;
  assert.ok(url && /^http:\/\/127\.0\.0\.1:\d+$/.test(url), "Expected a local HealSpec demo URL");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3000) });
  assert.equal(response.status, 200);
  const html = await response.text();
  const matching = html.match(new RegExp(`<button data-testid="${quoteButtonTestId}" data-action="quote" data-primary="(?:true|false)">Calculate premium</button>`, "g"));
  assert.equal(matching?.length ?? 0, 1, "HEALSPEC_LOCATOR_MISMATCH");
});
