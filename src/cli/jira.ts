import { fileURLToPath } from "node:url";
import { previewJira } from "../alm/jira-preview.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
try {
  const args = process.argv.slice(2);
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]!;
    const value = args[index + 1];
    if (!["--run", "--project"].includes(key) || values.has(key) || !value) {
      throw new Error("Use --run RUN_ID and optional --project SYN. Delivery requires a future explicit approval flow.");
    }
    values.set(key, value);
  }
  const result = await previewJira(root, values.get("--run") ?? "", values.get("--project") ?? "SYN");
  console.log(JSON.stringify(result, null, 2));
} catch {
  console.error("Jira preview failed. Use a failed release run ID and a synthetic project key. Delivery is unavailable in preview mode.");
  process.exitCode = 1;
}
