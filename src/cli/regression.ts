import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { approveRegression, draftRegression, verifyRegression } from "../core/regressions.ts";
import { redact } from "../core/redactor.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "verify" || command === "approve") {
    const fingerprint = args.shift() ?? "";
    const { values, tokens } = parseArgs({ args, tokens: true, options: {
      broken: { type: "string" }, fixed: { type: "string" }, "fixed-incident": { type: "string" },
    } });
    if (tokens.length !== Object.keys(values).length || Object.values(values).some(value => !value)) {
      throw new Error("Expected each verification option at most once with a value");
    }
    const options = { broken: values.broken, fixed: values.fixed, fixedIncident: values["fixed-incident"] };
    const print = (result: Awaited<ReturnType<typeof verifyRegression>>) => {
      for (const item of result.cases) {
        console.log(`${item.label}: broken ${item.broken} · fixed ${item.fixed} · ${item.passed ? "VERIFIED" : "BLOCKED"}`);
      }
    };
    if (command === "verify") {
      const result = await verifyRegression(root, fingerprint, options);
      print(result);
      if (!result.passed) process.exitCode = 1;
      console.log("Verification only. The suite was not changed.");
      return;
    }
    const result = await approveRegression(root, fingerprint, options, print);
    console.log(`Added ${result.added} approved regression case(s) to ${result.file}.`);
    return;
  }
  if (command === "draft") {
    const run = args[0]?.startsWith("--") ? null : args.shift() ?? null;
    const incident = args.length === 2 && args[0] === "--incident" ? args[1] : undefined;
    if ((args.length === 0 && run) || incident) {
      const result = await draftRegression(root, run, incident);
      console.log(JSON.stringify(result.draft, null, 2));
      console.log(`Draft: ${result.file}\nApproval fingerprint: ${result.fingerprint}`);
      return;
    }
  }
  throw new Error("Use regression -- draft [RUN_ID] [--incident FILE] or regression -- verify|approve FINGERPRINT [--broken ORIGIN --fixed ORIGIN] [--fixed-incident FILE]");
}

main().catch(error => {
  console.error(redact(error instanceof Error ? error.message : "Regression command failed", process.env.OPENAI_API_KEY));
  process.exitCode = 1;
});
