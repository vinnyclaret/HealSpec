import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const output = "dist/site";
await mkdir(join(output, "dashboard"), { recursive: true });
const modules = [
  "dashboard/app.js", "demo-app/scenarios.js", "src/alm/digest-html.js",
  "src/core/injection-detector.js", "src/core/redactor.js", "src/core/scorer.js",
  "src/core/types.js", "src/triage/classifier.js", "src/triage/diff-builder.js",
];
await Promise.all(modules.map(file => cp(join("dist", file), join(output, file))));
await Promise.all(["index.html", "style.css"].map(file => cp(join("dashboard", file), join(output, file))));
const target = await readFile("tests/checkout.locator.test.ts", "utf8");
// Replay always starts from the original synthetic locator, even after a local --apply.
const fixture = target.replace(/^const quoteButtonTestId = "[a-z][a-z0-9-]*";$/m, 'const quoteButtonTestId = "quote-submit";');
await writeFile(join(output, "checkout.locator.txt"), fixture);
