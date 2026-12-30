import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startCart } from "../demo-app/cart.ts";
import { startDemo } from "../demo-app/server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const suites = [ ["quote", () => startDemo([])], ["cart", () => startCart()] ];
for (const [name, start] of suites) {
  const server = await start();
  try {
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [
        "src/cli/index.ts", "gate", "--config", `apps/${name}.json`, "--url", server.url, "--offline",
      ], { cwd: root, stdio: "inherit", windowsHide: true });
      child.once("error", reject);
      child.once("close", resolve);
    });
    if (code !== 0) throw new Error(`The configured ${name} gate did not pass.`);
  } finally {
    await server.close();
  }
}
