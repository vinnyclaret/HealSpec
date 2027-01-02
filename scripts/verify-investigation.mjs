import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { serveDashboard } from "./serve-dashboard.mjs";
import { validateApplication } from "../src/core/application.ts";
import { parseApplicationConfig } from "../src/core/application-schema.ts";
import { makePlan, markdown } from "../src/intake/plan.ts";
import { loadSource } from "../src/intake/sources.ts";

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
const historyInputs = [
  before, after, gate(["--scenario", "DRIFT_UI"], 1), gate(["--scenario", "DRIFT_UI", "--scenario", "BUG_API"], 1),
];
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
  if (server) {
    const root = await mkdtemp(join(tmpdir(), "healspec-txt-preview-"));
    const page = await browser.newPage();
    const dialogs = [];
    page.on("dialog", async dialog => { dialogs.push(dialog.type()); await dialog.dismiss(); });
    try {
      const title = '<img src=x onerror=alert(1)><script>alert(2)</script>';
      await writeFile(join(root, "cases.txt"), "- " + title + "\n");
      const { cases } = await loadSource(root, "cases.txt", "cases");
      const plan = markdown(makePlan("shop", "http://127.0.0.1:4173", "smoke", cases, new Set()));
      const heading = /^## (.+)$/mu.exec(plan)[1];
      await page.setContent("<h2>" + heading + "</h2>");
      await expect(page.getByRole("heading")).toHaveText("case-1 — " + title);
      await expect(page.locator("img, script")).toHaveCount(0);
      assert.deepEqual(dialogs, []);
    } finally {
      await page.close();
      await rm(root, { recursive: true, force: true });
    }
  }
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    assert.equal((await page.goto(base)).status(), 200);
    await page.getByRole("link", { name: /release investigation/iu }).click();
    await expect(page).toHaveURL(base + "investigate.html");
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "./favicon.svg");
    const icon = await page.request.get(base + "favicon.svg");
    assert.equal(icon.status(), 200);
    assert.match(icon.headers()["content-type"], /^image\/svg\+xml/u);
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
      const bytes = await readFile(await download.path(), "utf8");
      assert.ok(!/[<>&\u2028\u2029]/u.test(bytes), "JSON bundles escape HTML-sensitive text");
      const data = JSON.parse(bytes);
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
    if (server) {
      const fixture = base + "checkout.locator.txt";
      await page.route(fixture, route => route.abort("failed"));
      await page.reload();
      await expect(frame.locator("#decision")).toHaveText("NO-GO");
      await expect(frame.locator("#diff")).toContainText("could not be loaded or validated");
      await expect(timeline).toContainText("No locator repair is eligible");
      assert.ok((await bundle("quote", "NO-GO")).ruleIds.includes("VERIFICATION_FAILED"));
      await page.unroute(fixture);
      await page.reload();
      await expect(frame.locator("#decision")).toHaveText("HEAL");
      await expect(frame.locator("#diff .add")).toHaveCount(1);
    }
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
    await page.goto(base + "investigate.html");
    await page.getByRole("link", { name: "Application onboarding" }).click();
    await expect(page).toHaveURL(base + "onboarding.html");
    await page.waitForLoadState("load");
    const onboardingRequests = [];
    const onboardingDialogs = [];
    page.on("request", request => onboardingRequests.push(request.url()));
    page.on("dialog", async dialog => { onboardingDialogs.push(dialog.type()); await dialog.dismiss(); });
    const generate = page.getByRole("button", { name: "Validate and preview JSON" });
    await page.getByLabel("Application origin").fill("http://example.invalid");
    await generate.click();
    if (server) {
      await expect(page.locator("#onboard-status")).toHaveText("Use HTTPS for origins outside loopback");
      await expect(page.locator("#onboard-outputs")).toBeHidden();
    }
    await page.getByLabel("Application origin").fill("https://example.invalid");
    await generate.click();
    await expect(page.locator("#onboard-status")).toContainText("passed schema validation");
    await page.getByLabel("Application origin").fill("http://127.0.0.1:4173");
    const absolute = String.fromCharCode(67, 58, 92) + "example.test.ts";
    await page.getByLabel("Registered test path").fill(absolute);
    await generate.click();
    await expect(page.locator("#onboard-status")).toContainText("workspace test");
    await page.getByLabel("Registered test path").fill("tests/checkout.locator.test.ts");
    await page.getByLabel("GET route").fill("//example.invalid/");
    await generate.click();
    await expect(page.locator("#onboard-status")).toContainText("relative route");
    await page.getByLabel("GET route").fill("/api/quote?basePremium=10000&discountPercent=15");
    await page.getByLabel("Title", { exact: true }).fill(attack);
    await page.getByLabel("Expected response JSON").fill(JSON.stringify({ note: attack }));
    await generate.click();
    await expect(page.locator("#onboard-status")).toContainText("passed schema validation");
    await expect(page.locator("#profile-json")).toHaveValue(/\\u003cimg/u);
    await expect(page.locator("#onboard-outputs img")).toHaveCount(0);
    await page.getByRole("button", { name: "Copy registration" }).click();
    await expect(page.locator("#onboard-action")).toHaveText(/Copied JSON|JSON selected/u);
    async function onboardingJson(button, filename) {
      const waiting = page.waitForEvent("download");
      await page.getByRole("button", { name: button }).click();
      const downloaded = await waiting;
      assert.equal(downloaded.suggestedFilename(), filename);
      const bytes = await readFile(await downloaded.path(), "utf8");
      assert.ok(!/[<>]/u.test(bytes));
      return JSON.parse(bytes);
    }
    assert.equal((await validateApplication(process.cwd(), await onboardingJson("Download registration", "healspec.application.json"))).adapter, "quote-v1");
    const config = parseApplicationConfig(await onboardingJson("Download gate profile", "quote.json"));
    assert.equal(config.title, attack);
    assert.deepEqual(config.contracts[0].json, { note: attack });
    await page.getByLabel("After-click check").selectOption("text");
    await page.getByLabel("After-click test ID").fill("result");
    await page.getByLabel("After-click exact text").fill("Quote ready");
    await page.getByLabel("PDF or Excel sources").fill("fixtures/evidence/checkout-cases.xlsx");
    await generate.click();
    assert.deepEqual(JSON.parse(await page.locator("#profile-json").inputValue()).browser.after,
      { testId: "result", text: "Quote ready" });
    if (server) {
      await page.getByLabel("Intake application ID").fill("shop");
      await page.getByLabel("Intake origin").fill("http://127.0.0.1:4173");
      await page.getByRole("button", { name: "Preview Intake request" }).click();
      assert.equal(JSON.parse(await page.locator("#intake-request").inputValue()).cases, undefined);
      await page.getByLabel("Intake mode").selectOption("cases");
      const casePath = "fixtures/" + attack + ".txt";
      await page.getByLabel("Manual case file path").fill(casePath);
      await page.getByRole("button", { name: "Preview Intake request" }).click();
      await expect(page.locator("#intake-request")).toHaveValue(/\\u003cimg/u);
      await expect(page.getByRole("region", { name: "Intake test planning" }).locator("img, script")).toHaveCount(0);
      assert.equal((await onboardingJson("Download Intake request", "intake-request.json")).cases, casePath);
      assert.deepEqual(onboardingDialogs, []);
    }
    assert.deepEqual(onboardingRequests.filter(url => !url.startsWith("blob:") && url !== base + "favicon.svg"), []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.goto(base + "investigate.html");
    await page.getByRole("link", { name: "Release analytics" }).click();
    await expect(page).toHaveURL(base + "analytics.html");
    await expect(page.locator("#analytics-summary")).toContainText("32 switch combinations");
    await expect(page.locator("#count-blocked")).toHaveText("30");
    await expect(page.locator("#count-verified")).toHaveText("0");
    await expect(page.locator("#count-refused")).toHaveText("23");
    await expect(page.locator("#analytics-note")).toContainText("1 HEAL outcome(s) without test-run proof");
    await expect(page.locator("#recurring-rows")).toContainText("CONTRACT_DRIFT");
    await page.getByLabel("Data source").selectOption("history");
    await expect(page.locator("#analytics-summary")).toContainText("0 distinct runs");
    const files = await Promise.all(historyInputs.map(async file => ({
      name: file.split("/").pop(), mimeType: "application/json", buffer: await readFile(file),
    })));
    const heal = JSON.parse(files[2].buffer.toString("utf8"));
    assert.equal(heal.release.decision, "HEAL");
    heal.id = "00000000-0000-4000-8000-000000000001";
    heal.runs = [];
    await page.getByLabel("Release reports", { exact: true }).setInputFiles([
      ...files, { ...files[0], name: "duplicate.json" },
      { name: "unverified.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(heal)) },
      { name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") },
    ]);
    await expect(page.locator("#history-status")).toContainText("5 distinct report(s) · 1 duplicate(s) · 1 invalid");
    await expect(page.locator("#count-blocked")).toHaveText("2");
    await expect(page.locator("#count-verified")).toHaveText("1");
    await expect(page.locator("#count-refused")).toHaveText("1");
    await expect(page.locator("#analytics-note")).toContainText("1 HEAL outcome(s) without test-run proof");
    await expect(page.locator("#recurring-rows")).toContainText("CONTRACT_DRIFT");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + "px: investigation, approval, onboarding and replay/history analytics passed");
  }
} finally {
  await browser.close();
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
