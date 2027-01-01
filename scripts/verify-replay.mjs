import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { buildTaxReplay } from "./tax-replay-data.mjs";

// Keep this network check separate from the offline release gate.
const base = "https://vinnyclaret.github.io/HealSpec/";
const expected = await buildTaxReplay();
const channel = process.env.HEALSPEC_PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : "chromium");
const browser = await chromium.launch({
  channel: channel === "chromium" ? undefined : channel,
  executablePath: process.env.HEALSPEC_PLAYWRIGHT_EXECUTABLE,
});

async function checkCart(page) {
  const snapshot = page.waitForResponse(base + "dashboard/tax-replay-data.js");
  await page.getByRole("link", { name: /Five-item tax replay/ }).click();
  const response = await snapshot;
  assert.equal(response.status(), 200);
  assert.equal((await response.text()).trim(), "export const taxReplay = " + JSON.stringify(expected) + ";",
    "The published cart snapshot differs from the local regression replay");
  await page.locator("#tax-amounts tr").first().waitFor();
  const approval = page.getByRole("radio", { name: "After approval" });
  for (const [stage, result] of [["before", "Not in the suite"], ["approved", "Failed"], ["fixed", "Passed"]]) {
    if (stage === "approved") await approval.check();
    if (stage === "fixed") await approval.press("ArrowRight");
    const release = expected.release[stage];
    assert.equal(await page.locator("#tax-decision").innerText(), release.decision);
    assert.equal(await page.locator("#tax-http").innerText(), "HTTP 200");
    assert.deepEqual(await page.locator("#tax-evidence dd").allTextContents(),
      ["Passed", result, release.hardGates.join(", ") || "None"]);
    assert.deepEqual(await page.locator("#tax-amounts td").allTextContents(), stage === "fixed"
      ? ["$5.00", "$5.00", "$67.50", "$67.50"] : ["$5.00", "$0.00", "$67.50", "$62.50"]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), stage);
  }
  await page.getByRole("link", { name: "Quote sandbox" }).click();
  await page.locator("#diff .add").waitFor();
}

async function checkQuote(page) {
  const switches = await page.locator("#scenarios input").all();
  const names = await Promise.all(switches.map(input => input.inputValue()));
  assert.deepEqual(names.slice().sort(), ["AMBIGUOUS_UI", "BUG_API", "DRIFT_UI", "INJECT_DOM", "LATENCY_SPIKE"]);
  await page.locator("#reset").click();
  let previous = 0;
  for (let mask = 0; mask < 32; mask++) {
    const active = names.filter((_, i) => mask & (1 << i));
    for (const [i, control] of switches.entries()) {
      if ((previous ^ mask) & (1 << i)) await control.press("Space");
    }
    previous = mask;
    const checked = await page.locator("#scenarios input:checked").evaluateAll(inputs => inputs.map(input => input.value));
    assert.deepEqual(checked, active);
    const verdict = !mask ? "GO" : active.join() === "DRIFT_UI" ? "HEAL" : "NO-GO";
    assert.equal(await page.locator("#decision").innerText(), verdict, active.join());
    assert.equal(await page.locator("#diff .add").count(), Number(verdict === "HEAL"));
    const points = await page.locator("#breakdown dd").allTextContents();
    assert.equal(points.length, 5);
    assert.equal(await page.locator("#score").innerText(),
      points.reduce((sum, point) => sum + parseInt(point, 10), 0) + " / 100");
  }
  const pending = page.waitForEvent("download");
  await page.locator("#download").click();
  const digest = await pending;
  assert.equal(digest.suggestedFilename(), "release-digest.html");
  const html = await readFile(await digest.path(), "utf8");
  assert.match(html, /<strong>NO-GO<\/strong>/);
  assert.ok(html.includes(names.join(", ")));
  assert.equal(html, await page.locator("#digest").getAttribute("srcdoc"));
}

try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    assert.equal((await page.goto(base)).status(), 200);
    await checkCart(page);
    if (width === 1280) await checkQuote(page);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + "px live cart matched local evidence. GO -> NO-GO -> GO.");
  }
  console.log("All 32 live quote combinations and the downloaded digest passed at 1280px.");
} finally {
  await browser.close();
}
