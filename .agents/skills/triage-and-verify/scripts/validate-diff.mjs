import { readFileSync } from "node:fs";
import { loadApplication } from "../../../../src/core/application.ts";

try {
  if (process.argv.length > 4 || (process.argv[3] && process.argv[3] !== "--application")) throw new Error("Unexpected validator arguments");
  const path = process.argv[3] === "--application"
    ? (await loadApplication(process.cwd())).test : "tests/checkout.locator.test.ts";
  const expected = [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
  const data = readFileSync(process.argv[2] ?? 0, "utf8");
  const lines = data.replace(/\r\n/g, "\n").split("\n");
  const hunk = /^@@ -(\d+) \+(\d+) @@$/.exec(lines[3] ?? "");
  const oldId = /^-const quoteButtonTestId = "([a-z][a-z0-9-]{0,63})";$/.exec(lines[4] ?? "");
  const newId = /^\+const quoteButtonTestId = "([a-z][a-z0-9-]{0,63})";$/.exec(lines[5] ?? "");
  if (lines.length !== 7 || lines[6] !== "" || expected.some((line, index) => lines[index] !== line) ||
      !hunk || hunk[1] !== hunk[2] || Number(hunk[1]) < 1 || !oldId || !newId || oldId[1] === newId[1]) {
    throw new Error("Expected a single locator declaration replacement in the registered test");
  }
  console.log("Valid registered locator diff.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
