import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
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
const suite = await readFile("evals/regressions.jsonl", "utf8");
const approval = suite.trim().split(/\r?\n/u).map(line => JSON.parse(line))
  .find(entry => entry.case.app === "cart" && entry.case.check.id === "five-item-tax");
assert.ok(approval);
const channel = process.env.HEALSPEC_PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : "chromium");
const browser = await chromium.launch({ channel: channel === "chromium" ? undefined : channel,
  executablePath: process.env.HEALSPEC_PLAYWRIGHT_EXECUTABLE });
assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === "--live"));
const server = process.argv[2] === "--live" ? undefined : serveDashboard(0);
try {
  if (server) await once(server, "listening");
  const base = server ? "http://127.0.0.1:" + server.address().port + "/" : "https://vinnyclaret.github.io/HealSpec/";
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    assert.equal((await page.goto(base)).status(), 200);
    await page.getByRole("link", { name: /release investigation/iu }).click();
    await expect(page).toHaveURL(base + "investigate.html");
    const navigation = page.getByRole("navigation", { name: "Release workflows" });
    const view = name => navigation.getByRole("link", { name, exact: true }).click();
    const frame = page.frameLocator("#replay-frame");
    const status = page.locator("#timeline-status");
    const timeline = page.locator("#timeline-steps");
    async function bundle(view, expectedStatus) {
      await expect(status).toHaveAttribute("data-state", expectedStatus);
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download evidence JSON" }).click();
      const download = await pending;
      assert.equal(download.suggestedFilename(), "healspec-" + view + "-evidence.json");
      const data = JSON.parse(await readFile(await download.path(), "utf8"));
      assert.equal(data.schemaVersion, 1);
      assert.equal(data.view, view);
      assert.equal(data.status, expectedStatus);
      return data;
    }
    await expect(frame.locator("#tax-decision")).toHaveText("GO");
    await expect(timeline).toContainText("The baseline missed the defect.");
    await frame.getByRole("radio", { name: "After approval" }).check();
    await expect(frame.locator("#tax-decision")).toHaveText("NO-GO");
    const blocked = await bundle("cart", "NO-GO");
    assert.deepEqual(blocked.ruleIds, ["CONTRACT_DRIFT", "REGRESSION_FAILURE"]);
    assert.ok(blocked.citations.some(c => c.kind === "pdf" && c.page === 3));
    assert.ok(blocked.citations.some(c => c.kind === "xlsx" && c.sheet === "CartTax" && c.cell === "F9"));
    await expect(timeline).toContainText("Blocked. Restore tax");
    await frame.getByRole("radio", { name: "After the fix" }).check();
    await expect(frame.locator("#tax-decision")).toHaveText("GO");
    await expect(timeline).toContainText("Recovery verified");
    await view("Quote gate");
    await expect(frame.locator("#decision")).toHaveText("HEAL");
    await expect(timeline).toContainText("Explicit approval required");
    await frame.getByRole("checkbox", { name: /silent api discount/iu }).check();
    await expect(frame.locator("#decision")).toHaveText("NO-GO");
    const quote = await bundle("quote", "NO-GO");
    assert.ok(quote.ruleIds.includes("CONTRACT_DRIFT"));
    assert.ok(quote.citations.some(c => c.kind === "pdf" && c.page === 2));
    assert.ok(quote.citations.some(c => c.kind === "xlsx" && c.sheet === "Checkout" && c.cell === "D7"));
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
    await expect(status).toHaveAttribute("data-state", "Blocked");
    await expect(button("Issue policy")).toBeDisabled();
    await button("Confirm payment").click();
    await button("Issue policy").click();
    await expect(page.locator("#journey")).toContainText("Policy issued");
    assert.equal((await bundle("policy", "Issued")).context.stage, "issued");
    await view("Release reports");
    await page.getByLabel("Before report").setInputFiles(before);
    await page.getByLabel("After report").setInputFiles(after);
    await expect(page.locator("#before-report")).toContainText("Checkout!D7");
    await expect(page.locator("#before-report")).toContainText("page 2");
    await expect(page.locator("#comparison")).toContainText("NO-GO → GO");
    const reports = await bundle("reports", "GO");
    assert.equal(reports.context.before.decision, "NO-GO");
    assert.ok(reports.citations.some(c => c.kind === "xlsx" && c.cell === "D7"));
    const attack = '<img src=x onerror="window.syntheticXss=true">';
    const hostile = { command: "gate", release: { decision: "NO-GO", confidence: 20, failures: [attack], hardGates: [attack] } };
    await page.getByLabel("After report").setInputFiles({ name: "literal.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(hostile)) });
    await expect(timeline).toContainText(attack);
    await expect(timeline.locator("img")).toHaveCount(0);
    assert.equal(await page.evaluate(() => window.syntheticXss), undefined);
    assert.deepEqual((await bundle("reports", "NO-GO")).context.after.rules, [attack]);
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
    assert.equal((await bundle("tools", "Guide")).context.title, "Task receipts and CI");
    await view("Cart regression");
    await page.getByRole("link", { name: "Review the regression approval evidence" }).click();
    await expect(page).toHaveURL(base + "regression-approval.html");
    const brokenRun = page.getByRole("region", { name: "Broken run" });
    const fixedRun = page.getByRole("region", { name: "Fixed run" });
    await expect(brokenRun).toContainText(/NO-GO.*\$62\.50/su);
    await expect(brokenRun).toContainText("REGRESSION_FAILURE");
    await expect(brokenRun).toContainText("page 3");
    await expect(brokenRun).toContainText("CartTax!F9");
    await expect(fixedRun).toContainText(/GO.*\$67\.50/su);
    await expect(fixedRun).toContainText("CONTRACT_PASSED");
    const left = await brokenRun.boundingBox();
    const right = await fixedRun.boundingBox();
    assert.ok(width === 1280 ? left.y === right.y && left.x < right.x : left.y < right.y);
    await expect(page.getByLabel("Reviewed draft SHA-256")).toHaveValue(approval.draft);
    await expect(page.locator("#approve-command")).toContainText("npm run regression -- approve " + approval.draft);
    const draftDownload = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download the exact reviewed draft" }).click();
    const draftBytes = await readFile(await (await draftDownload).path());
    assert.equal(createHash("sha256").update(draftBytes).digest("hex"), approval.draft);
    const fileInput = page.getByLabel("Compare a local draft file");
    const chooseDraft = buffer => fileInput.setInputFiles({ name: "draft.json", mimeType: "application/json", buffer });
    const requests = [];
    page.on("request", request => requests.push(request.method()));
    await chooseDraft(draftBytes);
    await expect(page.locator("#draft-status")).toContainText("Matches the reviewed draft bytes");
    await expect(page.locator("#command-preview")).toBeVisible();
    await chooseDraft(Buffer.concat([draftBytes, Buffer.from("\n")]));
    await expect(page.locator("#draft-status")).toContainText("Fingerprint mismatch");
    await expect(page.locator("#command-preview")).toBeHidden();
    assert.deepEqual(requests, []);
    assert.equal(await readFile("evals/regressions.jsonl", "utf8"), suite);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + "px: all five views, timeline, drafts, fingerprint match and mismatch, and regression approval review passed");
  }
} finally {
  await browser.close();
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
