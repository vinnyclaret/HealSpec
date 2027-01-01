import { readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const folder = new URL("../harness/build/", import.meta.url);
const plans = new URL("../PLANS.md", import.meta.url);
const files = await readdir(folder);
const events = new Map();
for (const file of files) {
  const name = /^phase-(\d+)-(start|complete)\.json$/.exec(file);
  if (!name) throw new Error(`Invalid harness record name: ${file}`);
  const data = JSON.parse(await readFile(new URL(file, folder), "utf8"));
  if (data.phase !== Number(name[1]) || data.event !== name[2] ||
      typeof data.evidence !== "string" || !data.evidence.trim()) {
    throw new Error(`Invalid harness record: ${file}`);
  }
  events.set(`${data.phase}:${data.event}`, data);
}

const markdown = await readFile(plans, "utf8");
const rows = [...markdown.matchAll(/^- \[([ xX])\] Phase (\d+)\b/gm)];
if (rows.length < 6 || new Set(rows.map(row => row[2])).size !== rows.length) throw new Error("PLANS.md must track each phase once");
const [operation, number, ...words] = process.argv.slice(2);
if (operation === "--against") {
  if (!/^[0-9a-f]{40}$/u.test(number ?? "") || words.length) throw new Error("Expected the base commit SHA");
  const changed = execFileSync("git", [
    "diff", "--name-only", "--no-renames", "--diff-filter=CDMRTUXB",
    number, "HEAD", "--", "harness/build/",
  ], { encoding: "utf8", cwd: new URL("../", folder) });
  if (changed.trim()) throw new Error("Existing build records may only be extended by adding new event files");
  const suite = "evals/regressions.jsonl";
  const gitOptions = { encoding: "utf8", cwd: new URL("../", folder) };
  const previousPath = execFileSync("git", ["ls-tree", number, "--", suite], gitOptions);
  if (previousPath) {
    const previous = execFileSync("git", ["show", `${number}:${suite}`], gitOptions);
    const current = execFileSync("git", ["show", `HEAD:${suite}`], gitOptions);
    if (!current.startsWith(previous)) throw new Error("Approved regressions may only be appended");
  }
} else if (operation) {
  if (!["start", "complete"].includes(operation) || !/^\d{1,3}$/.test(number ?? "") || !words.join(" ").trim()) {
    throw new Error("Usage: npm run check:harness -- start|complete PHASE EVIDENCE");
  }
  const phase = Number(number);
  if (!rows.some(row => Number(row[2]) === phase)) throw new Error("Phase must be planned before recording");
  if (operation === "complete" && !events.has(`${phase}:start`)) throw new Error("Start the phase first");
  if (phase > 0 && !events.has(`${phase - 1}:complete`)) throw new Error("Complete the preceding phase first");
  const data = { phase, event: operation, evidence: words.join(" ").trim() };
  const name = `phase-${phase}-${operation}.json`;
  await writeFile(new URL(name, folder), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
  events.set(`${phase}:${operation}`, data);
}

if ([...events.keys()].some(key => Number(key.split(":")[0]) >= rows.length)) throw new Error("Event has no planned phase");
for (let phase = 0; phase < rows.length; phase++) {
  const row = rows.find(candidate => Number(candidate[2]) === phase);
  if (!row) throw new Error("Planned phases must be contiguous");
  const started = events.has(`${phase}:start`);
  const completed = events.has(`${phase}:complete`);
  if (started && phase > 0 && !events.has(`${phase - 1}:complete`)) throw new Error(`Phase ${phase} started out of order`);
  if ((completed || row[1].toLowerCase() === "x") && !started) throw new Error(`Phase ${phase} was never started`);
  if (row[1].toLowerCase() === "x" && !completed) throw new Error(`Phase ${phase} has no completion evidence`);
}
console.log(`Harness checked ${events.size} immutable-by-command phase records.`);
