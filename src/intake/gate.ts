import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { guardedPath } from "../core/path-guard.ts";
import { scoreRelease } from "../core/scorer.ts";
import { readTestReport } from "../ops/test-report.ts";
import { publish } from "../cli/gate.ts";
import type { Application } from "../core/application-schema.ts";
import type { Finding } from "../core/types.ts";
import { approved, spec } from "./handoff.ts";
import type { Scenario } from "./plan.ts";

export async function gateIntake(root: string, application: Application) {
  const app = application.test.split("/")[3]!;
  const {plan, selected, hash} = await approved(root, app);
  const source = await guardedPath(root, application.test);
  const expected = spec(plan.url, selected);
  if (plan.url !== application.url || (await readFile(source,"utf8")).replace(/\r\n/g,"\n") !== expected) {
    throw new Error("Intake registration or spec differs from the approved handoff");
  }
  const directory = "artifacts/imports/intake/" + randomUUID();
  const args = ["node_modules/@playwright/test/cli.js", "test", "--config", "tests/playwright/intake.config.mjs"];
  const runs: {label: string; command: string[]; exitCode: number | null; report?: Awaited<ReturnType<typeof readTestReport>>}[] = [];
  async function run(label: string, candidate?: string) {
    const file = directory + "/" + label + ".xml";
    const env: NodeJS.ProcessEnv = {};
    for (const name of ["PATH","SystemRoot","WINDIR","TEMP","TMP","USERPROFILE","LOCALAPPDATA","HOME",
      "PLAYWRIGHT_BROWSERS_PATH","HEALSPEC_PLAYWRIGHT_CHANNEL","HEALSPEC_PLAYWRIGHT_EXECUTABLE"]) {
      env[name] = process.env[name];
    }
    env.HEALSPEC_INTAKE_FILE = application.test.slice("tests/playwright/".length);
    env.HEALSPEC_INTAKE_JUNIT = await guardedPath(root, file);
    env.HEALSPEC_INTAKE_OUTPUT = await guardedPath(root, directory + "/" + label);
    env.HEALSPEC_INTAKE_CANDIDATE = candidate;
    const exitCode = await new Promise<number | null>((resolve, reject) => {
      const child = spawn(process.execPath,args,{cwd:root,env,stdio:"ignore",timeout:90000,windowsHide:true});
      child.once("error",reject); child.once("close",resolve);
    });
    const report = await readTestReport(root,file,"playwright").catch(() => undefined);
    runs.push({label, command:["node", ...args], exitCode, report});
    return report && report.cases.length === selected.length && !report.skipped &&
      selected.every(s => report.cases.filter(c => (c.label === s.id || c.label.endsWith(" / " + s.id))).length === 1) &&
      exitCode === Number(report.failed > 0) ? report : undefined;
  }
  const findings: Finding[] = [];
  const first = await run("registered");
  const failed = first?.cases.filter(c => c.outcome === "failed") ?? [];
  const candidate = failed.length === 1 && failed[0]?.locatorSignal ?
    selected.find((s): s is Scenario => !("steps" in s) && Boolean(s.alternate) &&
      (failed[0]?.label === s.id || failed[0]?.label.endsWith(" / " + s.id) === true)) : undefined;
  let proposal;
  if (!first || failed.length) {
    if (candidate && (await run("proposed", candidate.id))?.failed === 0) {
      proposal = {target: application.test, case: candidate.id, before: candidate.testId, after: candidate.alternate};
      findings.push({id:"LOCATOR_DRIFT",detail:"A reviewed alternate locator passed the complete approved suite. Review the proposal explicitly."});
    } else findings.push({id:"VERIFICATION_FAILED",detail:"First-pass Playwright evidence did not establish a passing approved suite."});
  }
  if ((await approved(root,app)).hash !== hash || (await readFile(source,"utf8")).replace(/\r\n/g,"\n") !== expected) {
    throw new Error("Approved Intake inputs changed during verification");
  }
  const release = scoreRelease(findings);
  await publish(root,{title:"Intake release gate",release,findings,
    evidence:runs.map(r=>r.label + " Playwright run → exit " + r.exitCode),
    audit:{command:"gate",application,approval:hash,release,findings,runs,proposal,applied:false}});
  return release.decision === "GO" ? 0 : 1;
}
