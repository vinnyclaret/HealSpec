import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { importJUnit, writeJUnitBinding } from "../src/ops/junit-binding.ts";

const current = "b".repeat(40);
const stale = "a".repeat(40);
const report = '<testsuite><testcase name="Checkout passes"/></testsuite>';
const run = promisify(execFile);

test("passing JUnit evidence must match the app, commit and XML fingerprint in binding mode", async () => {
  const root = process.cwd();
  await mkdir("artifacts", { recursive: true });
  const directory = await mkdtemp(join(root, "artifacts", "junit-binding-"));
  const file = relative(root, join(directory, "report.xml")).replaceAll("\\", "/");
  const input = { file, runner: "junit" as const, commitSha: current };
  try {
    await writeFile(file, report);
    assert.equal((await importJUnit(root, { file, runner: "junit" }, "quote")).findings.length, 0);
    assert.equal((await importJUnit(root, input, "quote")).findings[0]?.id, "JUNIT_BINDING_INVALID");
    const gate = () => run(process.execPath, ["src/cli/index.ts", "gate", "--offline",
      "--runner", "junit", "--junit", file, "--require-binding", "--commit", current]);
    for (const [appId, commitSha, rule] of [
      ["quote", stale, "JUNIT_COMMIT_MISMATCH"],
      ["cart", current, "JUNIT_APP_MISMATCH"],
    ] as const) {
      await writeJUnitBinding(root, file, appId, commitSha);
      await assert.rejects(gate(), (error: unknown) => {
        assert.ok(error instanceof Error && "code" in error && "stdout" in error);
        assert.equal(error.code, 1);
        const output = String(error.stdout);
        assert.match(output, /\*\*NO-GO\*\*/);
        assert.ok(output.includes(`Hard gates: ${rule}`));
        const audit = /^Report: (artifacts\/reports\/[a-f0-9-]+\.json)$/m.exec(output)?.[1];
        assert.ok(audit);
        return true;
      });
    }
    await writeJUnitBinding(root, file, "quote", current);
    const passed = await gate();
    assert.match(passed.stdout, /\*\*GO\*\*/);
    const audit = /^Report: (artifacts\/reports\/[a-f0-9-]+\.json)$/m.exec(passed.stdout)?.[1];
    assert.ok(audit);
    assert.equal(JSON.parse(await readFile(audit, "utf8")).externalReport.binding.verified, true);
    await writeFile(file, report + "\n");
    assert.equal((await importJUnit(root, input, "quote")).findings[0]?.id, "JUNIT_BINDING_INVALID");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
