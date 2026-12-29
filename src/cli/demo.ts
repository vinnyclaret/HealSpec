import { startDemo } from "../../demo-app/server.ts";
import type { Scenario } from "../../demo-app/scenarios.ts";

export async function demo(flags: Scenario[], port: number) {
  const server = await startDemo(flags, port);
  console.log(`Synthetic insurance checkout at ${server.url}`);
}
