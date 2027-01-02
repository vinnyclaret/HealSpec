import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "healspec-intake-"));
let mode = "normal";
const server = createServer((request, response) => {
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
  await once(server,"listening");
  for (const folder of ["src","demo-app","tests","package.json"]) await cp(folder,join(root,folder),{recursive:true});
  await symlink(join(process.cwd(),"node_modules"),join(root,"node_modules"),"junction");
  await writeFile(join(root,"rules.md"),"Total must show Ready.\n");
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
  const modeA = await run(0,cli,"draft","--app","discovery","--scope","full-e2e","--url",origin);
  assert.match(modeA,/Approval fingerprint/);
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
} finally {
  await new Promise(resolve=>server.close(resolve));
  await rm(root,{recursive:true,force:true});
}
