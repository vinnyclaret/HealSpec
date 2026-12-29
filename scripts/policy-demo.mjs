import { policyScenario, startPolicy } from "../demo-app/policy.ts";

const [rawScenario, rawPort = "4175", ...extra] = process.argv.slice(2);
const port = Number(rawPort);
if (extra.length || !/^\d+$/.test(rawPort) || port < 1 || port > 65535) throw new Error("Invalid policy demo port");
const demo = await startPolicy(policyScenario(rawScenario), port);
console.log(`Policy journey: ${demo.url}`);
