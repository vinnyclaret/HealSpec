import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "healspec-intake-"));
let mode = "normal";
let flowMode = "normal";
let writes = 0;
let outsideRequests = 0;
const outside = createServer((_, response) => {
  outsideRequests++;
  response.end("Out of origin");
}).listen(0, "127.0.0.1");
const server = createServer((request, response) => {
  if (request.method === "POST") writes++;
  if (request.url === "/flow") {
    const destination = flowMode === "other-origin"
      ? "http://127.0.0.1:" + outside.address().port + "/result"
      : flowMode === "redirect" ? "/redirect" : "/result";
    const write = flowMode === "write" ? "fetch('/change', {method:'POST'}).catch(() => undefined);" : "";
    response.setHeader("Content-Type", "text/html");
    response.end('<label>Quote name <input id="quote-name" data-testid="quote-name"></label>' +
      '<button type="button">Review</button><output data-testid="review"></output>' +
      '<a href="' + destination + '">Continue</a><script>' +
      "document.querySelector('button').onclick = () => {" + write +
      "document.querySelector('output').textContent = document.querySelector('input').value; };</script>");
    return;
  }
  if (request.url === "/redirect") {
    response.writeHead(302, { Location: "http://127.0.0.1:" + outside.address().port + "/result" }).end();
    return;
  }
  if (request.url === "/result") {
    const incident = {
      "http-error": "fetch('/flow-missing')",
      "page-error": "throw new Error('Synthetic flow failure')",
      dialog: "alert('Synthetic flow dialog')",
    }[flowMode];
    response.setHeader("Content-Type", "text/html");
    if (flowMode === "late-http-error") {
      response.end('<p data-testid="flow-result">Ready</p><script>fetch("/slow-missing")</script>');
    } else {
      response.end(flowMode === "normal" ? '<p data-testid="flow-result">Ready</p>'
        : '<p>Pending</p>' + (incident ? "<script>setTimeout(() => {" + incident + "}, 300)</script>" : ""));
    }
    return;
  }
  if (request.url === "/slow-missing") {
    setTimeout(() => response.writeHead(404).end(), 1500);
    return;
  }
  if (request.url === "/flow-missing") {
    response.writeHead(404).end();
    return;
  }
  if (request.url === "/missing" && mode === "http-error") {
    response.writeHead(404).end();
    return;
  }
  const incident = mode === "http-error" ? '<img src="/missing">' :
    mode === "page-error" ? '<script>throw new Error("Synthetic page error")</script>' :
    mode === "dialog" ? '<script>alert("Synthetic dialog")</script>' : "";
  const id = mode === "normal" || mode === "contract" ? "total" : "new-total";
  response.setHeader("Content-Type","text/html");
  response.end(incident + '<p data-testid="' + id + '">' + (mode === "contract" ? "Wrong" : "Ready") + '</p>');
}).listen(0,"127.0.0.1");
try {
  await Promise.all([once(server,"listening"), once(outside,"listening")]);
  for (const folder of ["src","demo-app","tests","package.json"]) await cp(folder,join(root,folder),{recursive:true});
  await symlink(join(process.cwd(),"node_modules"),join(root,"node_modules"),"junction");
  await writeFile(join(root,"rules.md"),"Total must show Ready.\n");
  const api = "openapi: 3.1.0\npaths:\n  /result:\n    get:\n      summary: Inspect result\n";
  const requirements = "<h1>Review</h1><p>Result must show Ready.</p><script>alert(1)</script>\n";
  await writeFile(join(root, "api.yml"), api);
  await writeFile(join(root, "requirements.htm"), requirements);
  await writeFile(join(root,"cases.csv"), [
    "title,path,testId,expected,citation,alternate",
    '"Verify total, grounded",/,total,Ready,source-1:L1,new-total',
    "<b>Unapproved</b>,/,missing,Should never run,,",
  ].join("\n"));
  const origin = "http://127.0.0.1:" + server.address().port;
  const env = {...process.env};
  delete env.OPENAI_API_KEY;
  delete env.OPENAI_BASE_URL;
  async function run(code,...args) {
    const child = spawn(process.execPath,args,{cwd:root,env,stdio:["ignore","pipe","pipe"],windowsHide:true});
    let output = "";
    child.stdout.on("data", chunk => output += chunk);
    child.stderr.on("data", chunk => output += chunk);
    const actual = (await once(child,"close"))[0];
    const audit = /^Report: (.+\.json)$/m.exec(output)?.[1];
    if (actual !== code && audit) console.error(JSON.stringify(JSON.parse(await readFile(join(root,audit),"utf8")).runs));
    assert.equal(actual,code,output);
    return output;
  }
  const cli = "src/cli/intake.ts";
  await writeFile(join(root, "legacy.csv"),
    "title,path,testId,expected,citation,alternate\nVerify total,/,total,Ready,,new-total\n");
  const legacyDraft = await run(0, cli, "draft", "--app", "legacy", "--url", "http://127.0.0.1:4173", "--cases", "legacy.csv");
  // Captured by running the locked v1.1.0 CLI on the same inputs.
  const legacyHash = "55c245442609397cab0ec02638ce78e35bde40e9862a558332fd60c8970f2f7a";
  assert.match(legacyDraft, new RegExp("Approval fingerprint: " + legacyHash));
  await run(0, cli, "approve", "--app", "legacy", "--fingerprint", legacyHash, "--case", "case-1");
  await run(0, cli, "handoff", "--app", "legacy");
  const legacySpec = await readFile(join(root, "tests/playwright/intake/legacy/intake.spec.ts"));
  assert.equal(createHash("sha256").update(legacySpec).digest("hex"),
    "4191446a1c0ae195926659f7371a97846f099f44b9b6d7e63de0f0c8d9c1c06f");
  const modeA = await run(0,cli,"draft","--app","discovery","--scope","full-e2e","--url",origin,"--doc","api.yml");
  assert.match(modeA,/Approval fingerprint/);
  assert.match(await readFile(join(root, "apps/discovery/specs/intake-plan.md"), "utf8"), /Review OpenAPI GET \/result/);
  const args = [cli,"draft","--app","shop","--url",origin,"--doc","rules.md","--cases","cases.csv"];
  const draft = await run(0,...args);
  assert.equal(await run(0,...args),draft);
  const plan = await readFile(join(root,"apps/shop/specs/intake-plan.md"),"utf8");
  assert.match(plan,/CONTRACT-BACKED/);
  assert.match(plan,/UI-ASSUMED \(UNVERIFIED\)/);
  assert.doesNotMatch(plan,/<b>/);
  const hash = /Approval fingerprint: ([0-9a-f]{64})/.exec(draft)[1];
  await run(1,cli,"handoff","--app","shop","--register");
  await run(1,cli,"approve","--app","shop","--fingerprint","0".repeat(64),"--case","case-1");
  await run(0,cli,"approve","--app","shop","--fingerprint",hash,"--case","case-1");
  await run(0,cli,"handoff","--app","shop","--register");
  const gate = ["src/cli/index.ts","gate","--application","--offline"];
  const specPath = join(root,"tests/playwright/intake/shop/intake.spec.ts");
  const source = await readFile(specPath,"utf8");
  assert.doesNotMatch(source,/case-2/);
  for (const [scenario, verdict, exits] of [["normal","GO",[0]],["drift","HEAL",[1,0]],["contract","NO-GO",[1]],["http-error","NO-GO",[1]],["page-error","NO-GO",[1]],["dialog","NO-GO",[1]]]) {
    mode = scenario;
    const output = await run(Number(verdict !== "GO"),...gate);
    assert.ok(output.includes("**" + verdict + "**"),output);
    const reportPath = /^Report: (.+\.json)$/m.exec(output)[1];
    const report = JSON.parse(await readFile(join(root,reportPath),"utf8"));
    assert.deepEqual(report.runs.map(r=>r.exitCode),exits);
    assert.equal(await readFile(specPath,"utf8"),source);
    console.log(scenario + " → " + verdict + " · Playwright exit sequence " + exits.join(", "));
  }
  await writeFile(join(root,"apps/shop/context/sources/source-1.md"),"Changed.");
  assert.match(await run(1,...gate),/source bytes changed/);
  console.log("Both entry modes, deterministic fingerprints, escaping, approval and context invalidation passed.");

  await rm(join(root, "healspec.application.json"));
  const flow = { app: "flow", url: origin, scope: "critical", docs: ["api.yml", "requirements.htm"], scenarios: [{
    title: "Review <synthetic> quote", citation: "source-2:section-1", steps: [
      { action: "goto", path: "/flow" },
      { action: "fill", target: { by: "role", role: "textbox", name: "Quote name" }, value: "Sample" },
      { action: "fill", target: { by: "label", label: "Quote name" }, value: "Updated" },
      { action: "fill", target: { by: "testid", id: "quote-name" }, value: "Synthetic" },
      { action: "click", target: { by: "role", role: "button", name: "Review" } },
      { action: "assertText", target: { by: "testid", id: "review" }, text: "Synthetic" },
      { action: "click", target: { by: "role", role: "link", name: "Continue" } },
      { action: "assertUrl", path: "/result" },
      { action: "assertVisible", target: { by: "testid", id: "flow-result" } },
      { action: "assertText", target: { by: "testid", id: "flow-result" }, text: "Ready" },
    ],
  }] };
  const flowRequest = join(root, "flow.json");
  const draftFlow = [cli, "draft", "--request", "flow.json"];
  const writeFlow = request => writeFile(flowRequest, JSON.stringify(request));
  await writeFlow(flow);
  const flowDraft = await run(0, ...draftFlow);
  assert.equal(await run(0, ...draftFlow), flowDraft);
  const flowHash = /Approval fingerprint: ([0-9a-f]{64})/.exec(flowDraft)[1];
  const flowPlan = await readFile(join(root, "apps/flow/specs/intake-plan.md"), "utf8");
  assert.match(flowPlan, /5\. Click role button named/);
  assert.match(flowPlan, /CONTRACT-BACKED — source&#45;2:section&#45;1/);
  assert.doesNotMatch(flowPlan, /<synthetic>/);
  const handoff = [cli, "handoff", "--app", "flow", "--register"];
  await run(1, ...handoff);
  await run(0, cli, "approve", "--app", "flow", "--fingerprint", flowHash, "--case", "case-1");
  const changed = structuredClone(flow);
  changed.scenarios[0].steps[1].value = "Different";
  await writeFlow(changed);
  assert.notEqual(await run(0, ...draftFlow), flowDraft);
  await run(1, ...handoff);
  await writeFlow(flow);
  assert.equal(await run(0, ...draftFlow), flowDraft);
  await run(0, ...handoff);
  const rules = await readFile(join(root, "apps/flow/context/rules.json"), "utf8");
  assert.doesNotMatch(rules, /<script|alert/);
  for (const [file, original] of [["source-1.yml", api], ["source-2.htm.raw", requirements]]) {
    const copy = join(root, "apps/flow/context/sources", file);
    assert.equal(await readFile(copy, "utf8"), original);
    await writeFile(copy, original + "\n");
    assert.match(await run(1, ...gate), /source bytes changed/);
    await writeFile(copy, original);
  }
  const flowSpec = join(root, "tests/playwright/intake/flow/intake.spec.ts");
  const flowSource = await readFile(flowSpec, "utf8");
  for (const [scenario, failure] of [
    ["normal", null], ["locator-only", "toHaveCount"], ["http-error", "HTTP 404"],
    ["page-error", "Uncaught page error"], ["dialog", "Unexpected alert dialog"],
    ["other-origin", "Blocked request"], ["write", "Blocked request"], ["redirect", "Blocked redirect"],
    ["late-http-error", "HTTP 404"],
  ]) {
    flowMode = scenario;
    const output = await run(failure ? 1 : 0, ...gate);
    assert.ok(output.includes(failure ? "**NO-GO**" : "**GO**"), output);
    const reportPath = /^Report: (.+\.json)$/m.exec(output)[1];
    const report = JSON.parse(await readFile(join(root, reportPath), "utf8"));
    assert.deepEqual(report.runs.map(item => item.exitCode), [failure ? 1 : 0]);
    assert.equal(report.proposal, undefined);
    assert.equal(await readFile(flowSpec, "utf8"), flowSource);
    if (failure) {
      const junit = report.runs[0].report;
      assert.equal(junit.failed, 1);
      assert.ok((await readFile(join(root, junit.file), "utf8")).includes(failure), scenario + " did not report " + failure);
    }
    console.log("Flow " + scenario + " → " + (failure ? "NO-GO" : "GO"));
  }
  assert.equal(writes, 0);
  assert.equal(outsideRequests, 0);
} finally {
  await Promise.all([new Promise(resolve => server.close(resolve)), new Promise(resolve => outside.close(resolve))]);
  await rm(root,{recursive:true,force:true});
}
