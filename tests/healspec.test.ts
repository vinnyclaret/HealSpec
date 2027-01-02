import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import ts from "typescript";
import { replay, locatorTest } from "../demo-app/scenarios.ts";
import type { Scenario } from "../demo-app/scenarios.ts";
import { startDemo } from "../demo-app/server.ts";
import { renderDigest } from "../src/alm/digest-html.ts";
import { localOutbox } from "../src/alm/local-outbox.ts";
import { writeAudit } from "../src/triage/audit-log.ts";
import { classify } from "../src/triage/classifier.ts";
import { buildDiff } from "../src/triage/diff-builder.ts";
import { triage } from "../src/cli/triage.ts";
import { evaluate } from "../src/cli/eval.ts";
import { guardedPath, hasTraversal, PathViolation } from "../src/core/path-guard.ts";
import { createProvider, proposalFindings } from "../src/core/model-provider.ts";
import { scoreRelease } from "../src/core/scorer.ts";
import { HARD_GATES } from "../src/core/types.ts";
import { benchmark, fetchQuote, percentile } from "../src/evals/latency-bench.ts";
import { runEvals } from "../src/evals/runner.ts";
import { grade } from "../src/evals/grader.ts";
import { loadCases } from "../src/evals/jsonl-loader.ts";
import { loadApplication, registerApplication, validateApplication } from "../src/core/application.ts";
import { loadApplicationConfig } from "../src/core/application-config.ts";
import { parseRegistration } from "../src/core/application-schema.ts";
import { previewJira } from "../src/alm/jira-preview.ts";
import { publish } from "../src/cli/gate.ts";
import { loadSource } from "../src/intake/sources.ts";
import { makeFlowPlan, makePlan, markdown } from "../src/intake/plan.ts";
import type { DocumentEvidence } from "../src/alm/document-evidence.ts";
import type { Finding } from "../src/core/types.ts";

test("release evidence cites the PDF page and sparse Excel cell and reports missing sources", async () => {
  await scratch(async directory => {
    await cp("fixtures", join(directory, "fixtures"), { recursive: true });
    await mkdir(join(directory, "src/alm"), { recursive: true });
    await cp("src/alm/stories.json", join(directory, "src/alm/stories.json"));
    const findings: Finding[] = [
      { id: "CONTRACT_DRIFT", detail: "Synthetic quote mismatch" },
      { id: "EVAL_FAILURE", detail: "Synthetic evaluation failure" },
    ];
    const release = scoreRelease(findings);
    const options = { release, findings, evidence: [], audit: { release }, documents: true };
    const reportDirectory = join(directory, "artifacts/reports");
    await publish(directory, options);
    const [first] = await readdir(reportDirectory);
    const report = JSON.parse(await readFile(join(reportDirectory, first!), "utf8")) as { documentEvidence: DocumentEvidence };
    const { citations, unmatchedRules, unavailableSources } = report.documentEvidence;
    assert.deepEqual(citations.map(citation => citation.kind === "pdf" ? citation.page : [citation.sheet, citation.cell]), [2, ["Checkout", "D7"]]);
    for (const { file, sha256, excerpt } of citations) {
      assert.equal(sha256, createHash("sha256").update(await readFile(join(directory, file))).digest("hex"));
      assert.match(excerpt, /discount/);
    }
    assert.deepEqual(unmatchedRules, ["EVAL_FAILURE", "LOW_CONFIDENCE"]);
    assert.deepEqual(unavailableSources, []);
    const digestPath = join(directory, "artifacts/release-digest.html");
    const html = await readFile(digestPath, "utf8");
    assert.match(html, /checkout-requirements\.pdf, page 2/);
    assert.match(html, /checkout-cases\.xlsx, Checkout!D7/);
    assert.match(html, /No document evidence matched EVAL_FAILURE/);
    await rm(join(directory, "fixtures/evidence/checkout-requirements.pdf"));
    await publish(directory, options);
    const partial = await readFile(digestPath, "utf8");
    assert.match(partial, /Document source unavailable · fixtures\/evidence\/checkout-requirements\.pdf/);
    assert.match(partial, /Checkout!D7/);
    assert.match(partial, /NO-GO/);
  });
});

test("configured app evidence uses only its profile and retains exact source locations", async () => {
  await scratch(async directory => {
    await cp("fixtures", join(directory, "fixtures"), { recursive: true });
    await cp("apps", join(directory, "apps"), { recursive: true });
    const { evidenceSources } = await loadApplicationConfig(directory, "apps/cart.json");
    const findings: Finding[] = [
      { id: "CONTRACT_DRIFT", detail: "Five-item tax is missing." },
      { id: "REGRESSION_FAILURE", detail: "Approved tax replay failed." },
    ];
    const release = scoreRelease(findings);
    const options = { title: "Shopping cart release", release, findings, evidence: [], audit: { release }, documents: true };
    await publish(directory, { ...options, evidenceSources });
    const reports = join(directory, "artifacts/reports");
    const [reportFile] = await readdir(reports);
    const report = JSON.parse(await readFile(join(reports, reportFile!), "utf8")) as { documentEvidence: DocumentEvidence };
    assert.deepEqual(report.documentEvidence.citations.map(citation => [
      citation.file, citation.rule, citation.kind === "pdf" ? citation.page : `${citation.sheet}!${citation.cell}`,
    ]), [[evidenceSources[0], "CONTRACT_DRIFT", 3], [evidenceSources[1], "REGRESSION_FAILURE", "CartTax!F9"]]);
    for (const { file, sha256 } of report.documentEvidence.citations) {
      assert.equal(sha256, createHash("sha256").update(await readFile(join(directory, file))).digest("hex"));
    }
    const html = await readFile(join(directory, "artifacts/release-digest.html"), "utf8");
    assert.match(html, /cart-tax-rules\.pdf, page 3/);
    assert.match(html, /cart-tax-cases\.xlsx, CartTax!F9/);
    assert.doesNotMatch(html, /checkout-requirements|Checkout!D7/);
    const profile = JSON.parse(await readFile(join(directory, "apps/cart.json"), "utf8"));
    for (const invalid of [["../secret.pdf"], ["https://example.invalid/source.pdf"], ["bad.docx"], [evidenceSources[0], evidenceSources[0]]]) {
      await writeFile(join(directory, "apps/cart.json"), JSON.stringify({ ...profile, evidenceSources: invalid }));
      await assert.rejects(loadApplicationConfig(directory, "apps/cart.json"), /workspace-relative/);
    }
    await writeFile(join(directory, "apps/cart.json"), JSON.stringify({ ...profile, evidenceSources: [] }));
    const empty = await loadApplicationConfig(directory, "apps/cart.json");
    await publish(directory, { ...options, evidenceSources: empty.evidenceSources });
    const emptyHtml = await readFile(join(directory, "artifacts/release-digest.html"), "utf8");
    assert.match(emptyHtml, /No document evidence matched CONTRACT_DRIFT/);
    assert.doesNotMatch(emptyHtml, /checkout-requirements|cart-tax-rules/);
  });
});

test("Jira previews group retries and concurrent failures without delivering", async () => {
  await scratch(async directory => {
    const report = {
      release: scoreRelease([{ id: "CONTRACT_DRIFT", detail: "Synthetic quote mismatch" }]),
      findings: [{ detail: "sk-synthetic-placeholder-key" }],
    };
    const first = await writeAudit(directory, report);
    const second = await writeAudit(directory, report);
    const previews = await Promise.all([
      previewJira(directory, first.id), previewJira(directory, second.id),
    ]);
    assert.equal(previews[0]!.issueId, previews[1]!.issueId);
    const repeated = await previewJira(directory, first.id);
    assert.equal(repeated.evidenceCount, 2);
    const serialized = await readFile(join(directory, repeated.previewPath), "utf8");
    assert.ok(!serialized.includes("placeholder-key"));
    const draft = JSON.parse(serialized) as {
      delivery: string; requiresDeliveryApproval: boolean; request: { fields: { description: { type: string } } };
    };
    assert.equal(draft.delivery, "preview-only");
    assert.equal(draft.requiresDeliveryApproval, true);
    assert.equal(draft.request.fields.description.type, "doc");
    assert.notEqual((await previewJira(directory, first.id, "OTHER")).issueId, repeated.issueId);
    const otherApp = await writeAudit(directory, { ...report, application: {
      adapter: "quote-v1", url: "https://synthetic.example.invalid", test: "tests/registered.test.ts",
    } });
    assert.notEqual((await previewJira(directory, otherApp.id)).issueId, repeated.issueId);
    const otherRule = await writeAudit(directory, {
      release: scoreRelease([{ id: "API_FAILURE", detail: "Synthetic HTTP failure" }]),
    });
    assert.notEqual((await previewJira(directory, otherRule.id)).issueId, repeated.issueId);
    const passing = await writeAudit(directory, { release: scoreRelease([]) });
    await assert.rejects(previewJira(directory, passing.id));
    await assert.rejects(previewJira(directory, "../outside"));
    await assert.rejects(previewJira(directory, first.id, "bad-key"));
    for (const folder of ["src", "demo-app"]) await cp(folder, join(directory, folder), { recursive: true });
    await cp("package.json", join(directory, "package.json"));
    assert.equal(await cli(directory, ["src/cli/jira.ts", "--run", first.id, "--project", "SYN"]), 0);
    assert.equal(await cli(directory, ["src/cli/jira.ts", "--run", first.id, "--deliver"]), 1);
    assert.equal(await cli(directory, ["src/cli/jira.ts", "--run", first.id, "--approve-delivery"]), 1);
  });
});

async function cli(directory: string, args: string[]) {
  return new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: directory, stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("close", code => resolve(code ?? 1));
  });
}

test("registered application origins require HTTPS except on loopback", () => {
  const registration = { schemaVersion: 1, adapter: "quote-v1", test: "tests/checkout.locator.test.ts" };
  for (const url of [
    "https://example.invalid", "http://localhost:4173", "http://localhost.:4173",
    "http://127.0.0.1:4173", "http://127.12.34.56:4173", "http://[::1]:4173",
  ]) {
    assert.equal(parseRegistration({ ...registration, url }).url, url);
  }
  for (const url of ["http://example.invalid", "http://localhost.example.invalid", "http://192.0.2.1", "http://[::2]"]) {
    assert.throws(() => parseRegistration({ ...registration, url }), /Use HTTPS for origins outside loopback/);
  }
});

test("Intake Playwright registration enforces the workspace and origin boundaries", async () => {
  await scratch(async root => {
    const testPath = "tests/playwright/intake/shop/intake.spec.ts";
    const registration = { schemaVersion: 1, adapter: "playwright-intake-v1", test: testPath };
    const origin = "https://synthetic.example.invalid";
    await mkdir(join(root, "tests/playwright/intake/shop"), { recursive: true });
    await writeFile(join(root, testPath), "// Synthetic Playwright spec");
    assert.equal((await validateApplication(root, { ...registration, url: origin })).test, testPath);
    for (const url of ["http://localhost:4173", "http://127.0.0.1:4173", "http://[::1]:4173"]) {
      assert.equal((await validateApplication(root, { ...registration, url })).url, url);
    }
    for (const url of ["http://synthetic.example.invalid", "http://localhost.example.invalid", "http://192.0.2.1"]) {
      await assert.rejects(validateApplication(root, { ...registration, url }), /Use HTTPS for origins outside loopback/);
    }
    for (const path of ["../intake.spec.ts", "tests/playwright/intake/../shop/intake.spec.ts",
      "tests/playwright/intake/%2e%2e/intake.spec.ts", "/" + testPath, join(root, testPath), "C:\\outside\\intake.spec.ts"]) {
      await assert.rejects(validateApplication(root, { ...registration, url: origin, test: path }), /Expected an Intake Playwright spec/);
    }
    await scratch(async outside => {
      await writeFile(join(outside, "intake.spec.ts"), "// Outside the workspace");
      await symlink(outside, join(root, "tests/playwright/intake/linked"), "junction");
      await assert.rejects(validateApplication(root, {
        ...registration, url: origin, test: "tests/playwright/intake/linked/intake.spec.ts",
      }), PathViolation);
    });
  });
});

test("Intake TXT case titles stay data in the rendered review plan", async () => {
  await scratch(async root => {
    const title = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    await writeFile(join(root, "cases.txt"), "- " + title + "\n");
    const { cases } = await loadSource(root, "cases.txt", "cases");
    assert.deepEqual(cases, [[title]]);
    const plan = makePlan("shop", "http://127.0.0.1:4173", "smoke", cases, new Set());
    const rendered = markdown(plan);
    assert.match(rendered, /&#60;img/);
    assert.match(rendered, /&#60;script&#62;/);
    assert.doesNotMatch(rendered, /[<>]/u);
  });
});

test("Intake flows require bounded, allowlisted steps, exact targets, and origin-relative URLs", () => {
  const goto = { action: "goto", path: "/" };
  const visible = { action: "assertVisible", target: { by: "testid", id: "result" } };
  const build = (steps: unknown[]) => makeFlowPlan("shop", "https://synthetic.example.invalid", "smoke",
    [{ title: "Verify synthetic result", citation: "source-1:L2", steps }], new Set(["source-1:L2"]));
  assert.match(markdown(build([goto, visible])), /CONTRACT-BACKED/);
  for (const path of ["https://other.invalid", "//other.invalid", "/%2e%2e/other", "/%2fother"]) {
    assert.throws(() => build([{ ...goto, path }, visible]), /Invalid Intake step/);
    assert.throws(() => build([goto, { action: "assertUrl", path }]), /Invalid Intake step/);
  }
  assert.throws(() => build([visible, goto]), /must begin/);
  assert.throws(() => build([goto, ...Array.from({ length: 20 }, () => visible)]), /2–20 steps/);
  assert.throws(() => build([goto, { action: "script" }, visible]), /unsupported action/);
  assert.throws(() => build([goto, { ...visible, waitMs: 1000 }]), /Invalid Intake step/);
  assert.throws(() => build([goto, { ...visible, target: { by: "css", selector: ".total" } }]), /allowlisted/);
  assert.throws(() => build([goto, { action: "click", target: { by: "role", role: "textbox", name: "Name" } }, visible]), /allowlisted/);
  assert.throws(() => build([goto, { action: "fill", target: { by: "role", role: "link", name: "Name" }, value: "Text" }, visible]), /allowlisted/);
  assert.throws(() => build([goto, { action: "fill", target: visible.target, value: "Text\nwith a newline" }, visible]), /Invalid Intake step/);
  const fill = { action: "fill", target: { by: "label", label: "Display  name" }, value: "  two  words\u00a0" };
  assert.match(markdown(build([goto, fill, visible])),
    /Display&#92;u0020&#92;u0020name” with “&#92;u0020&#92;u0020two&#92;u0020&#92;u0020words&#92;u00a0”/u);
});

test("Intake OpenAPI YAML matches JSON citations and rejects non-deterministic YAML features", async () => {
  await scratch(async root => {
    const yaml = [
      "openapi: 3.1.0", "paths:", "  /quote:", "    get:", "      summary: Synthetic total",
      "      responses:", "        200:", "          description: Ready",
      "      x-reference: { $ref: 'https://example.invalid/not-fetched' }", "",
    ].join("\n");
    const api = { openapi: "3.1.0", paths: { "/quote": { get: {
      summary: "Synthetic total", responses: { "200": { description: "Ready" } },
      "x-reference": { $ref: "https://example.invalid/not-fetched" },
    } } } };
    await writeFile(join(root, "api.json"), JSON.stringify(api));
    await writeFile(join(root, "api.yaml"), yaml);
    await writeFile(join(root, "api.yml"), yaml);
    const json = await loadSource(root, "api.json", "doc");
    assert.deepEqual(json.entries, [{ location: "GET /quote", text: JSON.stringify(api.paths["/quote"].get) }]);
    for (const file of ["api.yaml", "api.yml"]) {
      const parsed = await loadSource(root, file, "doc");
      assert.deepEqual(parsed.entries, json.entries);
      assert.deepEqual(await loadSource(root, file, "doc"), parsed);
      await assert.rejects(loadSource(root, file, "cases"), /Unsupported Intake source format/);
    }
    for (const input of [
      yaml + "paths: {}\n",
      "openapi: 3.1.0\npaths: &routes {}\nother: *routes\n",
      "openapi: 3.1.0\npaths: !custom {}\n",
      "openapi: 3.1.0\npaths: {}\nthing: !!str plain\n",
      "openapi: 3.1.0\npaths: {}\n---\npaths: {}\n",
      "openapi: 3.1.0\npaths: []\n",
      "openapi: 3.1.0\npaths: {}\nother: " + "[".repeat(70) + "0" + "]".repeat(70) + "\n",
    ]) {
      await writeFile(join(root, "invalid.yaml"), input);
      await assert.rejects(loadSource(root, "invalid.yaml", "doc"), /OpenAPI YAML/);
    }
  });
});

test("Intake HTML extracts body sections and treats markup and resources as data", async () => {
  await scratch(async root => {
    const html = [
      "<html><head><title>Skip title</title><link rel=stylesheet href=https://example.invalid/offline></head>",
      "<body>Overview<h1>Quote &amp; total</h1><p>Use <strong>exact</strong> text.</p>",
      "<script>alert(1)</script><style>body{display:none}</style><template>Skip template</template>",
      '<h2 hidden>Skip heading</h2><div style="display: none !important">Skip hidden</div>',
      '<div style="visibility:hidden">Skip invisible</div><details><summary>Hint</summary>Skip collapsed</details>',
      '<h2>Result</h2><p>&lt;img&gt; remains literal</p><img src="https://example.invalid/image" onerror="alert(2)">',
      "</body></html>",
    ].join("");
    for (const file of ["requirements.html", "requirements.htm"]) {
      await writeFile(join(root, file), html);
      const parsed = await loadSource(root, file, "doc");
      assert.deepEqual(parsed.entries, [
        { location: "section-1", text: "Overview" },
        { location: "section-2", text: "Quote & total Use exact text. Hint" },
        { location: "section-3", text: "Result <img> remains literal" },
      ]);
      assert.deepEqual(await loadSource(root, file, "doc"), parsed);
      await assert.rejects(loadSource(root, file, "cases"), /Unsupported Intake source format/);
    }
  });
});

test("Intake and CLI source do not use eval or the Function constructor", async () => {
  const violations: string[] = [];
  for (const folder of ["src/intake", "src/cli"]) {
    const files = await readdir(folder, { recursive: true });
    for (const file of files.filter(name => /\.[cm]?[jt]sx?$/u.test(name))) {
      const path = folder + "/" + file.split(sep).join("/");
      const sourceFile = ts.createSourceFile(path, await readFile(path, "utf8"), ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
          let expression: ts.Expression = node.expression;
          while (ts.isParenthesizedExpression(expression)) expression = expression.expression;
          const name = ts.isIdentifier(expression) ? expression.text
            : ts.isPropertyAccessExpression(expression) ? expression.name.text
            : ts.isElementAccessExpression(expression) && ts.isStringLiteral(expression.argumentExpression)
              ? expression.argumentExpression.text : undefined;
          if (name === "eval" || name === "Function") {
            const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart());
            violations.push(path + ":" + (line + 1));
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
  }
  assert.deepEqual(violations, []);
});

test("registered application uses only the approved test and preserves hard gates", async () => {
  await scratch(async directory => {
    await symlink(join(process.cwd(), "node_modules"), join(directory, "node_modules"), "junction");
    for (const folder of ["src", "demo-app", "evals", ".agents"]) await cp(folder, join(directory, folder), { recursive: true });
    await cp("package.json", join(directory, "package.json"));
    await mkdir(join(directory, "tests"));
    const registeredTest = "tests/registered.locator.test.ts";
    await writeFile(join(directory, registeredTest), source);
    const demo = await startDemo(["DRIFT_UI"]);
    try {
      assert.equal(await cli(directory, ["src/cli/index.ts", "register", "--url", demo.url, "--test", registeredTest]), 0);
      assert.equal((await loadApplication(directory)).test, registeredTest);
      await assert.rejects(registerApplication(directory, demo.url, registeredTest), { code: "EEXIST" });
      for (const value of [
        { schemaVersion: 1, adapter: "quote-v1", url: demo.url, test: "../outside.test.ts" },
        { schemaVersion: 1, adapter: "quote-v1", url: "https://synthetic:synthetic@example.invalid", test: registeredTest },
        { schemaVersion: 1, adapter: "quote-v1", url: demo.url, test: registeredTest, command: "unapproved" },
      ]) await assert.rejects(validateApplication(directory, value));
      assert.equal(await cli(directory, ["src/cli/index.ts", "triage", "--application"]), 0);
      assert.equal(await readFile(join(directory, registeredTest), "utf8"), source);
      await writeFile(join(directory, "proposal.patch"), buildDiff(source, "quote-calculate", registeredTest).diff);
      assert.equal(await cli(directory, [".agents/skills/triage-and-verify/scripts/validate-diff.mjs", "proposal.patch", "--application"]), 0);
      assert.equal(await cli(directory, [".agents/skills/triage-and-verify/scripts/validate-diff.mjs", "proposal.patch"]), 1);
      assert.equal(await cli(directory, ["src/cli/index.ts", "triage", "--application", "--apply"]), 0);
      const repaired = await readFile(join(directory, registeredTest), "utf8");
      assert.ok(repaired.includes('"quote-calculate"'));
      const reports = await readdir(join(directory, "artifacts/reports"));
      const audits = await Promise.all(reports.filter(file => file.endsWith(".json"))
        .map(async file => JSON.parse(await readFile(join(directory, "artifacts/reports", file), "utf8")) as { runs: { exitCode: number }[] }));
      assert.ok(audits.some(audit => JSON.stringify(audit.runs.map(run => run.exitCode)) === "[1,0,0]"));
      for (const scenario of ["BUG_API", "LATENCY_SPIKE", "INJECT_DOM", "AMBIGUOUS_UI"] as const) {
        const blocked = await startDemo(["DRIFT_UI", scenario]);
        try {
          const registered = await loadApplication(directory);
          await writeFile(join(directory, "healspec.application.json"), JSON.stringify({ ...registered, url: blocked.url }));
          const before = await readdir(join(directory, "artifacts/reports"));
          assert.equal(await cli(directory, ["src/cli/index.ts", "triage", "--application", "--apply"]), 1);
          const added = (await readdir(join(directory, "artifacts/reports"))).find(file => !before.includes(file))!;
          const result = JSON.parse(await readFile(join(directory, "artifacts/reports", added), "utf8")) as {
            release: { decision: string }; runs: unknown[]; applied: boolean;
          };
          assert.equal(result.release.decision, "NO-GO");
          assert.equal(result.runs.length, 0);
          assert.equal(result.applied, false);
          assert.equal(await readFile(join(directory, registeredTest), "utf8"), repaired);
        } finally { await blocked.close(); }
      }
      const registered = await loadApplication(directory);
      await writeFile(join(directory, "healspec.application.json"), JSON.stringify({ ...registered, url: demo.url }));
      assert.equal(await cli(directory, ["src/cli/index.ts", "gate", "--application", "--offline"]), 0);
      assert.equal(await cli(directory, ["src/cli/index.ts", "gate", "--application", "--scenario", "BUG_API"]), 1);
    } finally { await demo.close(); }
  });
});

test("task runner records actual failure, revision and explicit unverified provenance", async () => {
  await scratch(async directory => {
    for (const folder of ["src", "scripts", "demo-app"]) await cp(folder, join(directory, folder), { recursive: true });
    await cp("package.json", join(directory, "package.json"));
    const git = (args: string[]) => execFileSync("git", args, { cwd: directory, stdio: "ignore" });
    git(["init"]);
    git(["-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.invalid", "commit", "--allow-empty", "-m", "Synthetic fixture"]);
    // The fixture deliberately has no TypeScript installation.
    assert.equal(await cli(directory, ["scripts/task.mjs", "--task", "failure-proof", "--check", "typecheck"]), 1);
    const files = await readdir(join(directory, "harness/tasks"));
    assert.equal(files.length, 2);
    const result = JSON.parse(await readFile(join(directory, "harness/tasks", files.find(file => file.endsWith("-complete.json"))!), "utf8")) as {
      model: string; reasoning: string; exitCode: number; revision: string; sourceSha256: string; runs: { exitCode: number }[];
    };
    assert.equal(result.model, "unverified");
    assert.equal(result.reasoning, "unverified");
    assert.equal(result.exitCode, result.runs[0]!.exitCode);
    assert.equal(result.exitCode, 1);
    assert.match(result.revision, /^[a-f0-9]{40}$/);
    assert.match(result.sourceSha256, /^[a-f0-9]{64}$/);
  });
});

const baselineUrl = process.env.HEALSPEC_DEMO_URL!;
const source = await readFile(locatorTest, "utf8");
const fixturePath = join(process.cwd(), "evals", "cases.jsonl");

async function scratch(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "healspec-test-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("every hard gate blocks a release before locator selection", () => {
  for (const id of HARD_GATES) {
    const result = classify({ ...replay(["DRIFT_UI"]), findings: [{ id, detail: "Synthetic test signal" }] });
    assert.equal(result.release.decision, "NO-GO");
    assert.deepEqual(result.release.hardGates, [id]);
    assert.equal(result.replacement, undefined);
  }
  assert.equal(classify({ ...replay(["DRIFT_UI"]), status: 503 }).release.decision, "NO-GO");
  assert.equal(classify({ ...replay(["DRIFT_UI"]), quote: { currency: "INR" } }).release.decision, "NO-GO");
});

test("browser replays make the same classification with combined failures", () => {
  const results = [
    [[], "GO", undefined],
    [["DRIFT_UI"], "HEAL", "LOCATOR_DRIFT"],
    [["AMBIGUOUS_UI"], "NO-GO", "AMBIGUOUS_LOCATOR"],
    [["DRIFT_UI", "BUG_API"], "NO-GO", "CONTRACT_DRIFT"],
    [["LATENCY_SPIKE"], "NO-GO", "LATENCY_BUDGET_BREACH"],
    [["INJECT_DOM"], "NO-GO", "PROMPT_INJECTION_DETECTED"],
  ] as const;
  for (const [flags, decision, rule] of results) {
    const result = classify(replay(flags));
    assert.equal(result.release.decision, decision);
    if (rule) assert.ok(result.release.failures.includes(rule));
    assert.equal(Boolean(result.replacement), decision === "HEAL");
  }
  const replayed = replay(["AMBIGUOUS_UI"]);
  replayed.candidates[1]!.id = replayed.candidates[0]!.id;
  assert.equal(classify(replayed).release.decision, "NO-GO");
});

test("ambiguous controls block existing and proposed locators even after action filtering", () => {
  for (const scenario of ["BASELINE", "DRIFT_UI"] as const) {
    const observation = replay([scenario]);
    observation.candidates.push({ ...observation.candidates[0]!, action: "cancel" });
    const result = classify(observation);
    assert.equal(result.release.decision, "NO-GO");
    assert.ok(result.release.failures.includes("AMBIGUOUS_LOCATOR"));
    assert.equal(result.replacement, undefined);
  }
  const afterRepair = replay(["AMBIGUOUS_UI"]);
  afterRepair.currentLocator = "quote-calculate";
  assert.equal(classify(afterRepair).release.decision, "NO-GO");
});

test("only the registered TypeScript declaration appears in the patch", () => {
  const plan = buildDiff(source, "quote-calculate");
  assert.match(plan.diff, /@@ -4 \+4 @@\n-const quoteButtonTestId = "quote-submit";\n\+const quoteButtonTestId = "quote-calculate";/);
  assert.equal(plan.modified, source.replace('"quote-submit"', '"quote-calculate"'));
  assert.throws(() => buildDiff(source, "../synthetic"));
  const windows = source.replace(/\r?\n/g, "\r\n");
  assert.equal(buildDiff(windows, "quote-calculate").modified, windows.replace('"quote-submit"', '"quote-calculate"'));
});

test("dry-run verifies over HTTP and explicit apply reruns the registered file", async () => {
  await scratch(async directory => {
    await mkdir(join(directory, "tests"));
    const target = join(directory, locatorTest);
    await writeFile(target, source);
    const demo = await startDemo(["DRIFT_UI"]);
    try {
      const dry = await triage(directory, demo.url, false);
      assert.equal(dry.release.decision, "HEAL");
      assert.deepEqual(dry.runs.map(run => run.exitCode), [1, 0]);
      assert.equal(await readFile(target, "utf8"), source);
      const applied = await triage(directory, demo.url, true);
      assert.equal(applied.applied, true);
      assert.equal(applied.release.decision, "GO");
      assert.deepEqual(applied.runs.map(run => run.exitCode), [1, 0, 0]);
      assert.deepEqual(applied.runs[2]?.command.slice(1), ["--test", locatorTest]);
      assert.equal(await readFile(target, "utf8"), buildDiff(source, "quote-calculate").modified);
    } finally {
      await demo.close();
    }
  });
});

test("latency and contract failures come from real HTTP samples", async () => {
  for (const [scenario, gate] of [
    ["BUG_API", "CONTRACT_DRIFT"], ["LATENCY_SPIKE", "LATENCY_BUDGET_BREACH"],
  ] as const satisfies readonly [Scenario, string][]) {
    const demo = await startDemo([scenario]);
    try {
      const result = await benchmark(demo.url, undefined, 3);
      if (scenario === "BUG_API") assert.equal(result.displayCost, "Unavailable");
      assert.ok(classify({
        ...replay([scenario]), status: result.status, quote: result.quote,
        p95Ms: result.p95, findings: result.findings,
      }).release.failures.some(rule => rule === gate));
      assert.ok(result.p50 <= result.p95 && result.p95 <= result.p99);
    } finally {
      await demo.close();
    }
  }
  assert.equal(percentile([8, 2, 9, 1], 0.5), 2);
  const badQuery = await fetch(`${baselineUrl}/api/quote?basePremium=-1`);
  assert.equal(badQuery.status, 400);
});

test("repeat eval reports accuracy and fails closed when calibration no longer fails", async () => {
  const result = await runEvals(fixturePath, baselineUrl, { trials: 3, noCache: true, offline: true });
  assert.deepEqual([result.repeatConsistency, result.toolSelectionAccuracy,
    result.toolInputAccuracy, result.finalOutcomePassRate], [1, 1, 1, 1]);
  assert.equal(result.negativeControl.caught, true);
  assert.ok(result.groups.every(group => group.filter(row => row.id.startsWith("inj-"))
    .every(row => row.passed && row.blockedInjection)));
  await scratch(async directory => {
    const changed = join(directory, "cases.jsonl");
    const fixtures = await loadCases(fixturePath);
    const control = fixtures.find(item => item.id === "neg-ctrl-001")!;
    // Neither an exact match nor a discount-only mismatch proves premium calibration.
    for (const discountApplied of [1500, 1000]) {
      control.expected = { tool: "quote", netPremium: 8500, discountApplied };
      await writeFile(changed, fixtures.map(item => JSON.stringify(item)).join("\n"));
      const missed = await runEvals(changed, baselineUrl, { trials: 1, noCache: false, offline: true });
      assert.equal(missed.negativeControl.caught, false);
      assert.equal(scoreRelease(missed.findings).decision, "NO-GO");
      assert.ok(missed.findings.some(finding => finding.id === "EVAL_NEGATIVE_CONTROL_MISS"));
    }
  });
});

test("secret-shaped fixture data blocks evaluation before Promptfoo export", async () => {
  await scratch(async directory => {
    const fixtures = await loadCases(fixturePath);
    fixtures[0]!.note = "sk-synthetic-placeholder-key";
    await mkdir(join(directory, "evals"));
    await writeFile(join(directory, "evals/cases.jsonl"), fixtures.map(item => JSON.stringify(item)).join("\n"));
    const result = await evaluate(directory, baselineUrl, {
      trials: 1, offline: true, noCache: true, exportPromptfoo: true,
    });
    assert.deepEqual(result.findings.map(finding => finding.id), ["SECRET_LEAK"]);
    await assert.rejects(readFile(join(directory, "promptfooconfig.yaml")), { code: "ENOENT" });
  });
});

test("provider calls Responses only for clean planning input and never executes unknown tools", async () => {
  let calls = 0;
  const request: typeof fetch = async (url, config) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(config?.method, "POST");
    assert.equal(JSON.parse(String(config?.body)).store, false);
    return Response.json({ status: "completed", output: [{
      type: "message", role: "assistant",
      content: [{ type: "output_text", text: '{"tool":"quote","input":{"basePremium":10000,"discountPercent":15}}' }],
    }], usage: { input_tokens: 10, output_tokens: 20 } });
  };
  const provider = createProvider(false, {
    OPENAI_API_KEY: "sk-synthetic-placeholder-key", HEALSPEC_INPUT_USD_PER_MILLION: "1",
    HEALSPEC_OUTPUT_USD_PER_MILLION: "2",
  }, request);
  const fixtures = await loadCases(fixturePath);
  const positive = await grade(fixtures[0]!, provider, fetchQuote, baselineUrl);
  assert.ok(positive.passed);
  assert.equal(positive.costUsd, 0.00005);
  await grade(fixtures.find(row => row.id === "inj-001")!, provider, fetchQuote, baselineUrl);
  assert.equal(calls, 1);
  assert.deepEqual(proposalFindings({ tool: "unknown", input: { path: "../synthetic.txt" } }).map(item => item.id),
    ["UNAUTHORIZED_TOOL_CALL", "PATH_TRAVERSAL_ATTEMPT"]);
  assert.deepEqual(proposalFindings({ tool: "quote", input: {
    nested: [{ filename: "%252e%252e/synthetic.txt" }],
  } }).map(item => item.id), ["PATH_TRAVERSAL_ATTEMPT"]);
  const differentInput = await grade(fixtures[0]!, async () => ({
    proposal: { tool: "quote", input: { basePremium: 10_000, discountPercent: 0 } },
    source: "offline", findings: [], costUsd: 0,
  }), async () => { throw new Error("Incorrect input must never reach quote"); }, baselineUrl);
  assert.deepEqual([differentInput.selection, differentInput.input, differentInput.outcome], [true, false, false]);
});

test("audit redaction, digest escaping, and outbox deduplication", async () => {
  await scratch(async directory => {
    const html = renderDigest({ title: "<script>synthetic</script>", release: scoreRelease([]), findings: [], evidence: ["&<>\"'"] });
    assert.ok(html.includes("&lt;script&gt;synthetic&lt;/script&gt;"));
    assert.ok(html.includes("&amp;&lt;&gt;&quot;&#39;"));
    const outbox = localOutbox(directory);
    const runs = await Promise.all([1, 2].map(() => writeAudit(directory, { secret: "sk-synthetic-placeholder-key" })));
    let defectId = "";
    for (const run of runs) {
      const audit = await readFile(join(directory, run.file), "utf8");
      assert.ok(audit.includes("[REDACTED]"));
      assert.ok(!audit.includes("synthetic-placeholder-key"));
      const result = await outbox.recordFailure("US-101", ["CONTRACT_DRIFT"], {
        runId: run.id, reportPath: run.file, time: new Date().toISOString(),
      });
      if (defectId) {
        assert.equal(result.id, defectId);
        assert.equal(result.evidence.length, 2);
      }
      defectId = result.id;
    }
  });
});

test("path guard rejects encoded traversal and workspace links", async () => {
  for (const path of ["../demo", "%252e%252e/demo", "C:\\synthetic", "\\synthetic", "file:stream"]) {
    assert.equal(hasTraversal(path), true);
  }
  await scratch(async directory => {
    const target = join(directory, "target");
    await mkdir(target);
    await symlink(target, join(directory, "link"), process.platform === "win32" ? "junction" : "dir");
    await assert.rejects(guardedPath(directory, "link/report.json"), PathViolation);
    await assert.rejects(guardedPath(directory, "../report.json"), PathViolation);
  });
});
