const byId = id => document.getElementById(id);
const buttons = ["eligibility", "quote", "pay", "decline", "issue"];
let application;
let quote;
let payment;
let receipt;

function updateButtons(busy = false) {
  const enabled = [true, application?.eligible && !quote, !!quote && !receipt, !!quote && !payment, !!payment];
  buttons.forEach((id, index) => { byId(id).disabled = busy || !enabled[index]; });
}

async function post(path) {
  const response = await fetch(path, { method: "POST" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function onAction(id, fn) {
  byId(id).addEventListener("click", async () => {
    updateButtons(true);
    byId("error").textContent = "";
    try { await fn(); }
    catch (error) { byId("error").textContent = error.message; }
    finally { updateButtons(); }
  });
}

const api = action => `/api/applications/${application.id}/${action}`;
const money = (amount, currency) => `${currency} ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

onAction("eligibility", async () => {
  application = await post(`/api/applications/${byId("profile").value}`);
  quote = payment = undefined;
  if (receipt) URL.revokeObjectURL(receipt);
  receipt = undefined;
  const download = byId("receipt");
  download.hidden = true;
  download.removeAttribute("href");
  for (const id of ["quote-status", "payment-status", "policy-status"]) byId(id).textContent = "";
  byId("eligibility-status").textContent = `${application.eligible ? "Eligible" : "Ineligible"} · ${application.reason}`;
});
onAction("quote", async () => {
  quote = await post(api("quote"));
  byId("quote-status").textContent = `Premium ${money(quote.netPremium, quote.currency)}`;
});
onAction("pay", async () => {
  payment = await post(api("pay"));
  byId("payment-status").textContent = `Payment confirmed · ${money(payment.amount, payment.currency)}`;
});
onAction("decline", async () => { await post(api("decline")); });
onAction("issue", async () => {
  const policy = await post(api("issue"));
  byId("policy-status").textContent = `Policy issued · ${policy.id}`;
  if (receipt) URL.revokeObjectURL(receipt);
  receipt = URL.createObjectURL(new Blob([JSON.stringify({ applicationId: application.id, ...policy }, null, 2)],
    { type: "application/json" }));
  const download = byId("receipt");
  download.href = receipt;
  download.hidden = false;
});
