import { spawn } from "node:child_process";
import { startDemo } from "../demo-app/server.ts";

const demo = await startDemo([]);
try {
  const child = spawn(process.execPath, ["--test", "tests/checkout.locator.test.ts", "tests/healspec.test.ts", "tests/operations.test.ts", "tests/regressions.test.ts", "tests/junit-binding.test.ts"], {
    env: { ...process.env, HEALSPEC_DEMO_URL: demo.url },
    stdio: "inherit", windowsHide: true,
  });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", code => resolve(code ?? 1));
  });
} finally {
  await demo.close();
}
