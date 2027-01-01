import { citations } from "./investigation-citations.js";
import { citationLocation } from "./investigation-timeline.ts";
import { regressionReview } from "./regression-review-data.js";
import { taxReplay } from "./tax-replay-data.js";

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
for (const [side, stage] of [["broken", "approved"], ["fixed", "fixed"]] as const) {
  const { decision, hardGates } = taxReplay.release[stage];
  const amounts = taxReplay[side];
  element(side + "-verdict").textContent = decision;
  const rows = [
    `HTTP ${amounts.status} · Tax ${money.format(amounts.taxCents / 100)} · Total ${money.format(amounts.totalCents / 100)}`,
    ...regressionReview.cases.map(check => check.label + " · " + check[side]),
    "Failing rules · " + (hardGates.join(", ") || "None"),
    ...citations.cart.filter(citation => hardGates.some(rule => rule === citation.rule)).map(citationLocation),
    ...(side === "fixed" ? ["No failure citations. The same five-item contract passed."] : []),
  ];
  element(side + "-evidence").replaceChildren(...rows.map(value => {
    const row = document.createElement("li");
    row.textContent = value;
    return row;
  }));
}

const { fingerprint } = regressionReview;
element<HTMLInputElement>("reviewed-fingerprint").value = fingerprint;
element("draft-path").textContent = "artifacts/regressions/drafts/" + fingerprint + ".json";
const suffix = fingerprint + " --broken http://127.0.0.1:4176 --fixed http://127.0.0.1:4177";
element("verify-command").textContent = "npm run regression -- verify " + suffix;
element("approve-command").textContent = "npm run regression -- approve " + suffix;

const input = element<HTMLInputElement>("local-draft");
const status = element("draft-status");
const digest = element("local-fingerprint");
const commandPreview = element("command-preview");
let selection = 0;
status.textContent = "Showing the committed example's reviewed fingerprint.";
input.addEventListener("change", async () => {
  const current = ++selection;
  const file = input.files?.[0];
  digest.textContent = "";
  commandPreview.hidden = Boolean(file);
  delete status.dataset.matches;
  if (!file) {
    status.textContent = "Showing the committed example's reviewed fingerprint.";
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    status.textContent = "Choose a draft under 2 MiB.";
    return;
  }
  status.textContent = "Checking the local draft bytes…";
  try {
    const bytes = await file.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    if (selection !== current) return;
    const local = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
    const matches = local === fingerprint;
    digest.textContent = local;
    status.dataset.matches = String(matches);
    status.textContent = matches ? "Matches the reviewed draft bytes. Local verification and explicit approval still apply."
      : "Fingerprint mismatch. The displayed run evidence cannot be used to approve this file.";
    commandPreview.hidden = !matches;
  } catch {
    if (selection === current) status.textContent = "Could not read the draft fingerprint in this browser.";
  }
});
