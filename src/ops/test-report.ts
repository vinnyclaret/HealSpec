import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { parseXml, XmlCdata, XmlElement, XmlText } from "@rgrove/parse-xml";
import { guardedPath } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import type { TestRunner } from "../core/types.ts";

type Case = { label: string; outcome: "passed" | "failed" | "skipped"; locatorSignal: boolean };

export async function readTestReport(root: string, file: string, runner: TestRunner) {
  if (!/^[A-Za-z0-9_/-]+(?:\.[A-Za-z0-9_-]+)*\.xml$/.test(file) || hasSecret(file, process.env.OPENAI_API_KEY)) {
    throw new Error("Expected a workspace JUnit XML path");
  }
  const path = await guardedPath(root, file);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error("JUnit report exceeds the size limit");
  const bytes = await readFile(path);
  const xml = bytes.toString("utf8");
  if (/<!DOCTYPE\b/i.test(xml)) throw new Error("JUnit reports cannot contain a DOCTYPE");
  const { root: suite } = parseXml(xml);
  if (!suite || !["testsuite", "testsuites"].includes(suite.name)) throw new Error("Expected a JUnit report");
  const pending = [suite];
  const cases: Case[] = [];
  const locator = /\b(?:NoSuchElementException|StaleElementReferenceException|ElementNotFoundException|WebElementNotFoundException|HEALSPEC_LOCATOR_MISMATCH)\b/;
  while (pending.length) {
    const parent = pending.pop()!;
    for (const child of parent.children) {
      if (!(child instanceof XmlElement)) continue;
      if (child.name === "testsuite" || child.name === "testsuites") pending.push(child);
      if (parent.name !== "testsuite" || child.name !== "testcase") continue;
      if (!child.attributes.name || cases.length >= 1000) throw new Error("Missing test name or too many JUnit cases");
      const label = [child.attributes.classname?.replaceAll("\\", "/"), child.attributes.name].filter(Boolean).join(" / ");
      const results = child.children.filter(item => item instanceof XmlElement);
      const failures = results.filter(item => item.name === "failure" || item.name === "error");
      cases.push({
        label: /^[\w .:/()[\]-]{1,160}$/u.test(label) && !hasSecret(label, process.env.OPENAI_API_KEY) ? label : "[omitted]",
        outcome: failures.length ? "failed" : results.some(item => item.name === "skipped") ? "skipped" : "passed",
        locatorSignal: failures.some(item => locator.test([
          item.attributes.type, item.attributes.message,
          ...item.children.flatMap(node => node instanceof XmlText || node instanceof XmlCdata ? [node.text] : []),
        ].join(" "))),
      });
    }
  }
  if (!cases.length) throw new Error("JUnit report contains no recognized test cases");
  const passed = cases.filter(item => item.outcome === "passed").length;
  const failed = cases.filter(item => item.outcome === "failed").length;
  return {
    runner, file, sha256: createHash("sha256").update(bytes).digest("hex"),
    passed, failed, skipped: cases.length - passed - failed, cases,
  };
}
