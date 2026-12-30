import { expect, test } from "@playwright/test";

const flow = JSON.parse(process.env.HEALSPEC_CONFIGURED_BROWSER);

test("CONFIGURED_BROWSER: the registered action produces the expected result", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  await page.goto(flow.path);
  const button = page.getByTestId(flow.testId)
    .and(page.getByRole("button", { name: flow.buttonName, exact: true }));
  await expect(button, "HEALSPEC_LOCATOR_MISMATCH: configured action is missing or ambiguous").toHaveCount(1);
  await button.click();
  if (flow.after.path) {
    await expect(page).toHaveURL(new URL(flow.after.path, origin).href);
  } else {
    await expect(page.getByTestId(flow.after.testId)).toHaveText(flow.after.text);
  }
});
