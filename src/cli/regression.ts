import { fileURLToPath } from "node:url";
import { approveRegression, draftRegression } from "../core/regressions.ts";
import { redact } from "../core/redactor.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "approve" && args.length === 1) {
    const result = await approveRegression(root, args[0]!);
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
  throw new Error("Use regression -- draft [RUN_ID] [--incident FILE] or regression -- approve FINGERPRINT");
}

main().catch(error => {
  console.error(redact(error instanceof Error ? error.message : "Regression command failed", process.env.OPENAI_API_KEY));
  process.exitCode = 1;
});
