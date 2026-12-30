import { defineConfig } from "@playwright/test";

const baseURL = process.env.HEALSPEC_PLAYWRIGHT_URL ?? "";
const runDirectory = process.env.HEALSPEC_PLAYWRIGHT_RUN_DIRECTORY;
const channel = process.env.HEALSPEC_PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : "chromium");
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) || !runDirectory) {
  throw new Error("Run these loopback checks with npm run playwright:verify");
}
if (!["chromium", "msedge", "chrome"].includes(channel)) throw new Error("Choose chromium, msedge, or chrome");

export default defineConfig({
  testDir: ".",
  testMatch: process.env.HEALSPEC_CONFIGURED_BROWSER ? "configured.spec.mjs"
    : process.env.HEALSPEC_POLICY_CHECK ? "policy.spec.mjs" : "checkout.spec.mjs",
  workers: 1,
  retries: 0,
  timeout: 12_000,
  expect: { timeout: 2_000 },
  outputDir: runDirectory,
  reporter: [["list"], ["junit", { outputFile: process.env.HEALSPEC_PLAYWRIGHT_JUNIT, stripANSIControlSequences: true }]],
  use: { baseURL, browserName: "chromium", channel: channel === "chromium" ? undefined : channel,
    launchOptions: { executablePath: process.env.HEALSPEC_PLAYWRIGHT_EXECUTABLE } },
});
