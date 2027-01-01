import { fileURLToPath } from "node:url";
import { writeJUnitBinding } from "../src/ops/junit-binding.ts";

const [file, appId, commitSha, ...extra] = process.argv.slice(2);
if (!file || !appId || !commitSha || extra.length) {
  console.error("Usage: npm run junit:bind -- JUNIT_XML APP_ID COMMIT_SHA");
  process.exitCode = 1;
} else {
  const root = fileURLToPath(new URL("../", import.meta.url));
  try {
    console.log(await writeJUnitBinding(root, file, appId, commitSha));
  } catch {
    console.error("Could not bind the JUnit report. Check the workspace path, report, app ID and commit SHA.");
    process.exitCode = 1;
  }
}
