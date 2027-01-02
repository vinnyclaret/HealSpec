import { defineConfig } from "@playwright/test";

const file = process.env.HEALSPEC_INTAKE_FILE;
if (!/^intake\/[a-z][a-z0-9-]{0,63}\/intake\.spec\.ts$/u.test(file ?? "")) throw new Error("Use the HealSpec Intake gate");
const channel = process.env.HEALSPEC_PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : "chromium");
export default defineConfig({
  testDir: ".", testMatch: "**/" + file, workers: 1, retries: 0, timeout: 12000,
  expect: { timeout: 2000 }, outputDir: process.env.HEALSPEC_INTAKE_OUTPUT,
  reporter: [["junit", { outputFile: process.env.HEALSPEC_INTAKE_JUNIT, stripANSIControlSequences: true }]],
  use: { browserName: "chromium", serviceWorkers: "block", channel: channel === "chromium" ? undefined : channel,
    launchOptions: { executablePath: process.env.HEALSPEC_PLAYWRIGHT_EXECUTABLE } },
});
