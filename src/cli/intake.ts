import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { guardedPath } from "../core/path-guard.ts";
import { localPath, safeName } from "../core/application-schema.ts";
import { isRecord } from "../core/types.ts";
import { redact } from "../core/redactor.ts";
import { approve, appRoot, handoff, json, put, readJson, reviewedPlan } from "../intake/handoff.ts";
import { makeFlowPlan, makePlan, markdown } from "../intake/plan.ts";
import { loadSource } from "../intake/sources.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
async function main() {
  const [action, ...args] = process.argv.slice(2);
  const {values} = parseArgs({args, options: {
    app: {type:"string"}, url: {type:"string"}, scope: {type:"string"}, request: {type:"string"},
    doc: {type:"string", multiple:true}, cases: {type:"string"}, fingerprint: {type:"string"},
    case: {type:"string", multiple:true}, register: {type:"boolean"},
  }});
  const request = values.request ? await readJson(root, values.request) : {};
  if (!isRecord(request)) throw new Error("Invalid Intake request");
  const app = values.app ?? request.app;
  if (typeof app !== "string" || !safeName.test(app)) throw new Error("Supply a lowercase --app ID");
  if (action === "approve") {
    await approve(root, app, values.fingerprint ?? "", values.case ?? []);
    console.log("Intake approval saved.");
    return;
  }
  if (action === "handoff") {
    await handoff(root, app, Boolean(values.register));
    console.log("Approved Playwright spec and registration generated.");
    return;
  }
  if (action !== "draft") throw new Error("Use intake draft, approve, or handoff");
  const url = values.url ?? request.url;
  const scope = values.scope ?? request.scope ?? "smoke";
  const docs = values.doc ?? request.docs ?? [];
  const cases = values.cases ?? request.cases;
  const flows = request.scenarios;
  if (typeof url !== "string" || typeof scope !== "string" || !Array.isArray(docs) ||
      docs.length > 8 || !docs.every((doc): doc is string => typeof doc === "string") ||
      (cases !== undefined && cases !== "" && typeof cases !== "string") ||
      (flows !== undefined && (!Array.isArray(flows) || cases))) throw new Error("Invalid Intake draft inputs");
  const sources = [];
  for (const doc of [...new Set(docs)].sort()) sources.push(await loadSource(root, doc, "doc"));
  const manual = cases ? await loadSource(root, cases, "cases") : undefined;
  if (manual) sources.push(manual);
  const folder = appRoot(app);
  const manifest = sources.map((source, i) => ({
    id: "source-" + (i + 1), input: source.path, role: source.role, sha256: source.sha256,
    file: "sources/source-" + (i + 1) + source.extension + ([".html", ".htm"].includes(source.extension) ? ".raw" : ""),
  }));
  const rules = sources.flatMap((source, i) => source.role === "cases" ? [] :
    source.entries.map(entry => ({id: manifest[i]!.id + ":" + entry.location, ...entry})));
  const rows = manual?.cases ?? [
    ["Confirm the entry page", "/"],
    ...(scope !== "smoke" ? [["Confirm the key business outcome"]] : []),
    ...(scope === "full-e2e" ? [["Confirm recovery and completion"]] : []),
    ...rules.flatMap(rule => rule.location.startsWith("GET ") && localPath(rule.location.slice(4))
      ? [["Review OpenAPI " + rule.location, rule.location.slice(4)]] : []).slice(0, scope === "smoke" ? 1 : scope === "critical" ? 5 : 20),
  ];
  const citations = new Set(rules.map(rule => rule.id));
  const plan = flows === undefined ? makePlan(app, url, scope, rows, citations)
    : makeFlowPlan(app, url, scope, flows, citations);
  await mkdir(await guardedPath(root, folder + "/context/sources"), {recursive:true});
  for (const [i, source] of sources.entries()) {
    await writeFile(await guardedPath(root, folder + "/context/" + manifest[i]!.file), source.bytes);
  }
  await put(root, folder + "/context/manifest.json", json(manifest));
  await put(root, folder + "/context/rules.json", json(rules));
  await put(root, folder + "/specs/plan.json", json(plan));
  await put(root, folder + "/specs/intake-plan.md", markdown(plan));
  const {hash} = await reviewedPlan(root, app);
  console.log("Review " + folder + "/specs/intake-plan.md");
  console.log("Approval fingerprint: " + hash);
}
main().catch(error => {
  console.error(redact(error instanceof Error ? error.message : "Intake failed", process.env.OPENAI_API_KEY));
  process.exitCode = 1;
});
