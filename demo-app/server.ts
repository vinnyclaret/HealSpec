import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout } from "node:timers/promises";
import { calculateQuote, checkoutHtml, sampleInput, scenarios, spikeMs } from "./scenarios.ts";
import type { Scenario } from "./scenarios.ts";
import { isQuoteInput } from "../src/core/types.ts";

export function envScenarios(env = process.env): Scenario[] {
  return scenarios.filter(flag => flag !== "BASELINE" && env[flag] === "1");
}

export async function startDemo(flags: readonly Scenario[], port = 0) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (req.method !== "GET" || !["/", "/api/quote"].includes(url.pathname)) {
        res.writeHead(req.method === "GET" ? 404 : 405).end();
        return;
      }
      const input = {
        basePremium: url.searchParams.has("basePremium") ? Number(url.searchParams.get("basePremium")) : sampleInput.basePremium,
        discountPercent: url.searchParams.has("discountPercent") ? Number(url.searchParams.get("discountPercent")) : sampleInput.discountPercent,
      };
      if (!isQuoteInput(input) || [...url.searchParams].some(([key, value]) =>
        !Object.hasOwn(input, key) || !/^\d+$/.test(value) || url.searchParams.getAll(key).length !== 1)) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "Invalid quote inputs" }));
        return;
      }
      if (url.pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(checkoutHtml(flags, input));
        return;
      }
      if (flags.includes("LATENCY_SPIKE")) await setTimeout(spikeMs);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(calculateQuote(input, flags)));
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Demo server has no TCP port");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
