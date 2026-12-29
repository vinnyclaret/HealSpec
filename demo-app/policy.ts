import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { calculateQuote, sampleInput } from "./scenarios.ts";

export const policyScenarios = ["baseline", "drift", "wrong-amount", "eligibility-bypass",
  "duplicate-payment", "unpaid-issuance", "drift-and-wrong-amount"] as const;
type Scenario = typeof policyScenarios[number];

export function policyScenario(value: string | undefined): Scenario {
  const scenario = policyScenarios.find(item => item === (value ?? "baseline"));
  if (!scenario) throw new Error("Unknown policy scenario");
  return scenario;
}

const quote = calculateQuote(sampleInput, []);
type Payment = { id: string; amount: number; currency: string };
type Application = { eligible: boolean; quoteId?: string; payments: Payment[]; policyId?: string };

export async function startPolicy(scenario: Scenario, port = 0) {
  const pages = await Promise.all(["html", "css", "js"].map(ext =>
    readFile(new URL(`./policy-ui/index.${ext}`, import.meta.url), "utf8")));
  const applications = new Map<string, Application>();
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; form-action 'none'");
    const path = req.url ?? "/";
    const send = (status: number, data: object) =>
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    const index = ["/", "/index.css", "/index.js"].indexOf(path);
    if (req.method === "GET" && index >= 0) {
      const types = ["text/html", "text/css", "text/javascript"];
      const page = pages[index]!;
      res.writeHead(200, { "Content-Type": `${types[index]}; charset=utf-8` }).end(index === 0 && scenario.startsWith("drift")
        ? page.replace('data-testid="pay-premium"', 'data-testid="submit-premium"') : page);
      return;
    }

    const origin = `http://127.0.0.1:${port || (server.address() as { port: number }).port}`;
    if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
      send(403, { error: "Only the local policy demo may call this API." });
      return;
    }
    const entry = /^\/api\/applications\/(standard|outside-area)$/.exec(path);
    if (req.method === "POST" && entry) {
      if (applications.size >= 1000) {
        send(503, { error: "Restart the local demo to clear its synthetic records." });
        return;
      }
      const id = randomUUID();
      const eligible = entry[1] === "standard";
      applications.set(id, { eligible, payments: [] });
      send(201, { id, eligible, reason: eligible ? "Inside the demo coverage area." : "Outside the demo coverage area." });
      return;
    }

    const operation = /^\/api\/applications\/([\da-f-]{36})\/(quote|pay|decline|issue|evidence)$/.exec(path);
    const app = operation?.[1] && applications.get(operation[1]);
    if (!app || !operation) {
      send(404, { error: "Application or operation not found." });
      return;
    }
    const action = operation[2];
    if (action === "evidence" && req.method === "GET") {
      send(200, { applicationId: operation[1], ...app });
      return;
    }
    if (req.method !== "POST" || action === "evidence") {
      send(405, { error: "Unsupported method." });
      return;
    }
    if (!app.eligible && scenario !== "eligibility-bypass") {
      send(403, { error: "This application is ineligible." });
      return;
    }
    if (action === "quote") {
      app.quoteId ??= randomUUID();
      send(200, { id: app.quoteId, ...quote });
      return;
    }
    if (!app.quoteId) {
      send(409, { error: "Create a quote first." });
      return;
    }
    if (action === "decline") {
      send(402, { error: "Simulated payment declined." });
      return;
    }
    if (action === "pay") {
      const amount = quote.netPremium + (scenario.includes("wrong-amount") ? 100 : 0);
      if (!app.payments.length || scenario === "duplicate-payment") {
        app.payments.push({ id: randomUUID(), amount, currency: quote.currency });
      }
      send(200, { ...app.payments.at(-1), quoteId: app.quoteId });
      return;
    }
    const payment = app.payments[0];
    if (scenario !== "unpaid-issuance" &&
        (app.payments.length !== 1 || payment?.amount !== quote.netPremium || payment.currency !== quote.currency)) {
      send(409, { error: "One matching confirmed payment is required." });
      return;
    }
    app.policyId ??= randomUUID();
    send(200, { id: app.policyId, quoteId: app.quoteId, paymentId: payment?.id, coverage: "Demo home cover" });
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Policy demo has no TCP port");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
