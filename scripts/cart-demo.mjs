import { startCart } from "../demo-app/cart.ts";

const [scenario = "baseline", value = "4176", ...extra] = process.argv.slice(2);
const port = Number(value);
if (!/^\d+$/.test(value) || port > 65535 || extra.length) throw new Error("Expected an optional scenario and port");
const cart = await startCart(port, scenario);
console.log(`Shopping cart: ${cart.url}/shop`);
