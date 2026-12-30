import { once } from "node:events";
import { createServer } from "node:http";

const shop = `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Notebook shop</title>
<style>
body { font: 1rem system-ui; background: #f5f5f0; color: #20302b; margin: 0; }
main { max-width: 34rem; margin: 6vh auto; padding: 2rem; background: white; border-radius: 1rem; }
button, input { font: inherit; padding: .55rem; margin: .25rem; }
button { background: #245b46; color: white; border: 0; border-radius: .35rem; }
</style>
<main><h1>Notebook shop</h1><p>Ruled notebook · $12.50 each</p>
<form><label>Quantity <input name="quantity" type="number" min="1" max="10" value="2" required></label>
<button data-testid="review-basket">Review basket</button></form>
<p role="status" data-testid="basket-total"></p>
</main><script src="/shop.js"></script></html>`;

const shopScript = `
const form = document.querySelector("form");
form.addEventListener("submit", async event => {
  event.preventDefault();
  const total = document.querySelector("[data-testid=basket-total]");
  try {
    const query = new URLSearchParams(new FormData(form));
    const response = await fetch("/basket/summary?" + query);
    if (!response.ok) throw new Error();
    const basket = await response.json();
    total.textContent = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
      .format(basket.totalCents / 100);
  } catch {
    total.textContent = "Basket total unavailable";
  }
});`;

export async function startCart(port = 0, scenario = "baseline") {
  if (!["baseline", "tax-bug", "bulk-tax-bug"].includes(scenario)) throw new Error("Unknown cart scenario");
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method !== "GET") return res.writeHead(405).end();
    if (url.pathname === "/shop") return res.writeHead(200, { "Content-Type": "text/html" }).end(shop);
    if (url.pathname === "/shop.js") return res.writeHead(200, { "Content-Type": "text/javascript" }).end(shopScript);
    if (url.pathname !== "/basket/summary") return res.writeHead(404).end();
    const quantity = url.searchParams.get("quantity") ?? "";
    const send = (status: number, body: object) =>
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (!/^(?:[1-9]|10)$/.test(quantity) || [...url.searchParams].length !== 1) {
      return send(400, { error: "Quantity must be between 1 and 10." });
    }
    const count = Number(quantity);
    const unitCents = 1250;
    const subtotal = count * unitCents;
    const taxCents = scenario === "tax-bug" || (scenario === "bulk-tax-bug" && count === 5) ? 0 : count * 100;
    return send(200, { items: [{ sku: "notebook", quantity: count, unitCents }], taxCents, totalCents: subtotal + taxCents });
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Cart server has no TCP port");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
