import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";
import { serveDashboard } from "./serve-dashboard.mjs";

function gate(flags, exitCode) {
  const env = { ...process.env };
  for (const key of ["OPENAI_API_KEY", "OPENAI_BASE_URL", "BUG_API", "DRIFT_UI", "AMBIGUOUS_UI", "LATENCY_SPIKE", "INJECT_DOM"]) delete env[key];
  const result = spawnSync(process.execPath, ["src/cli/index.ts", "gate", "--offline", "--no-cache", ...flags],
    { encoding: "utf8", env });
  assert.equal(result.status, exitCode, result.stderr || result.stdout);
  const report = /^Report: (artifacts\/reports\/[a-f0-9-]+\.json)$/mu.exec(result.stdout)?.[1];
  assert.ok(report, "Gate did not publish a report");
  return report;
}

const before = gate(["--scenario", "BUG_API", "--evidence"], 1);
const after = gate([], 0);
const channel = process.env.HEALSPEC_PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : "chromium");
const browser = await chromium.launch({ channel: channel === "chromium" ? undefined : channel,
  executablePath: process.env.HEALSPEC_PLAYWRIGHT_EXECUTABLE });
const server = serveDashboard(0);
try {
  await once(server, "listening");
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:" + server.address().port + "/investigate.html");
    const navigation = page.getByRole("navigation", { name: "Release workflows" });
    const view = name => navigation.getByRole("link", { name, exact: true }).click();
    const frame = page.frameLocator("#replay-frame");
    await expect(frame.locator("#tax-decision")).toHaveText("GO");
    await frame.getByRole("radio", { name: "After approval" }).check();
    await expect(frame.locator("#tax-decision")).toHaveText("NO-GO");
    await frame.getByRole("radio", { name: "After the fix" }).check();
    await expect(frame.locator("#tax-decision")).toHaveText("GO");
    await view("Quote gate");
    await expect(frame.locator("#decision")).toHaveText("HEAL");
    await frame.getByRole("checkbox", { name: /silent api discount/iu }).check();
    await expect(frame.locator("#decision")).toHaveText("NO-GO");
    await view("Policy journey");
    const button = name => page.getByRole("button", { name, exact: true });
    await page.getByLabel("Applicant").selectOption("outside");
    await button("Check eligibility").click();
    await expect(page.locator("#journey")).toContainText("Ineligible");
    await expect(button("Get quote")).toBeDisabled();
    await page.getByLabel("Applicant").selectOption("standard");
    await button("Check eligibility").click();
    await button("Get quote").click();
    await button("Simulate decline").click();
    await expect(button("Issue policy")).toBeDisabled();
    await button("Confirm payment").click();
    await button("Issue policy").click();
    await expect(page.locator("#journey")).toContainText("Policy issued");
    await view("Release reports");
    await page.getByLabel("Before report").setInputFiles(before);
    await page.getByLabel("After report").setInputFiles(after);
    await expect(page.locator("#before-report")).toContainText("Checkout!D7");
    await expect(page.locator("#before-report")).toContainText("page 2");
    await expect(page.locator("#comparison")).toContainText("NO-GO → GO");
    await page.getByLabel("Before report").setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await expect(page.locator("#before-report")).toContainText("Could not read");
    await expect(page.locator("#comparison")).toBeEmpty();
    await view("Workflow guide");
    const options = page.locator("#workflow");
    await expect(options.locator("option")).toHaveCount(12);
    for (const option of await options.locator("option").all()) {
      await options.selectOption(await option.getAttribute("value"));
      await expect(page.locator("#workflow-command")).toContainText("npm run");
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + "px: cart, quote, policy, real gate report comparison and workflow guide passed");
  }
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
