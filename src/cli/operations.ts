import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { loadApplication } from "../core/application.ts";
import { redact } from "../core/redactor.ts";
import { openAssistant } from "../ops/assistant.ts";
import { deliver, previewDelivery, reconcileDelivery } from "../ops/delivery.ts";
import { discover } from "../ops/discovery.ts";
import { compareRuns, releaseHistory } from "../ops/reports.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const help = `HealSpec operations
npm run discover -- --allow /,/checkout [--start /] [--depth 1] [--limit 10]
npm run compare -- --before RUN_ID --after RUN_ID
npm run history -- [--limit 10]
npm run ask -- --run RUN_ID --lang en|es|ta [--question TEXT]
npm run delivery -- preview --run RUN_ID --target NAME
npm run delivery -- send --run RUN_ID --target NAME --approve FINGERPRINT
npm run delivery -- reconcile --run RUN_ID --target NAME --approve FINGERPRINT --status confirmed-sent|confirmed-unsent [--issue REFERENCE]`;

function options(args: string[], allowed: string[]) {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]!;
    const value = args[index + 1];
    if (!allowed.includes(key) || values.has(key) || !value || value.startsWith("--")) throw new Error("Invalid command options");
    values.set(key, value);
  }
  return values;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || args.includes("--help")) return console.log(help);
  const output = (value: unknown) => console.log(redact(JSON.stringify(value, null, 2), process.env.OPENAI_API_KEY));
  if (command === "discover") {
    const values = options(args, ["--allow", "--start", "--depth", "--limit"]);
    const app = await loadApplication(root);
    output(await discover(root, app.url, (values.get("--allow") ?? "").split(","), Number(values.get("--depth") ?? 1),
      Number(values.get("--limit") ?? 10), values.get("--start") ?? "/"));
  } else if (command === "compare") {
    const values = options(args, ["--before", "--after"]);
    output(await compareRuns(root, values.get("--before") ?? "", values.get("--after") ?? ""));
  } else if (command === "history") {
    const values = options(args, ["--limit"]);
    output(await releaseHistory(root, Number(values.get("--limit") ?? 10)));
  } else if (command === "ask") {
    const values = options(args, ["--run", "--lang", "--question"]);
    const language = values.get("--lang") ?? "en";
    if (language !== "en" && language !== "es" && language !== "ta") throw new Error("Choose en, es or ta");
    const answer = await openAssistant(root, values.get("--run") ?? "", language);
    const question = values.get("--question");
    if (question) {
      console.log(answer(question));
    } else {
      const input = createInterface({ input: process.stdin, output: process.stdout });
      console.log(answer(""));
      for await (const line of input) {
        if (line.trim() === "/exit") break;
        console.log(answer(line));
      }
      input.close();
    }
  } else if (command === "delivery") {
    const [action, ...params] = args;
    if (action !== "send" && action !== "preview" && action !== "reconcile") throw new Error("Choose preview, send or reconcile");
    const extra = action === "send" ? ["--approve"] : action === "reconcile" ? ["--approve", "--status", "--issue"] : [];
    const values = options(params, ["--run", "--target", ...extra]);
    const name = values.get("--target") ?? "";
    const runId = values.get("--run") ?? "";
    const approval = values.get("--approve") ?? "";
    if (action === "preview") output(await previewDelivery(root, name, runId));
    if (action === "send") output(await deliver(root, name, runId, approval));
    if (action === "reconcile") {
      const outcome = values.get("--status");
      if (outcome !== "confirmed-sent" && outcome !== "confirmed-unsent") throw new Error("Confirm the outcome at the destination first");
      output(await reconcileDelivery(root, name, runId, approval, outcome, values.get("--issue")));
    }
  } else throw new Error("Unknown operations command");
}

main().catch(error => {
  // Avoid emitting raw parser, HTTP or filesystem diagnostics with imported data.
  const message = error instanceof Error && /^(?:Review the current|Set credentials|Delivery outcome|Use the current|Supply the confirmed|Delivery plan changed)/.test(error.message)
    ? error.message : "HealSpec operation failed. Check inputs and use --help for accepted options.";
  console.error(message);
  process.exitCode = 1;
});
