import { locatorTest } from "../../demo-app/scenarios.ts";
import { safeLocator } from "./classifier-core.ts";

const marker = /^const quoteButtonTestId = "([a-z][a-z0-9-]{0,63})";$/;

function findMarker(source: string) {
  const lines = source.split(/\r?\n/);
  const indexes = lines.flatMap((line, index) => marker.test(line) ? [index] : []);
  if (indexes.length !== 1) throw new Error("Expected exactly one registered locator declaration");
  const index = indexes[0]!;
  return { index, line: lines[index]!, id: marker.exec(lines[index]!)![1]! };
}

export function readLocator(source: string) {
  return findMarker(source).id;
}

export function buildDiff(source: string, replacement: string, target = locatorTest) {
  const { index, line, id } = findMarker(source);
  if (!safeLocator.test(replacement) || replacement === id) throw new Error("Unsafe or unchanged replacement locator");
  const newLine = `const quoteButtonTestId = "${replacement}";`;
  const offset = source.split("\n", index).reduce((sum, item) => sum + item.length + 1, 0);
  const modified = source.slice(0, offset) + newLine + source.slice(offset + line.length);
  const diff = [
    `diff --git a/${target} b/${target}`,
    `--- a/${target}`, `+++ b/${target}`,
    `@@ -${index + 1} +${index + 1} @@`, `-${line}`, `+${newLine}`, "",
  ].join("\n");
  return { modified, diff };
}
