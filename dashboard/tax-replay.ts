// The page reads sanitized snapshots generated against the loopback cart during the build.
import { taxReplay } from "./tax-replay-data.js";

const stages = {
  before: {
    data: taxReplay.broken, replay: "Not in the suite",
    explanation: "The two-item check passed. The five-item response is shown for comparison, but the gate did not check it.",
  },
  approved: {
    data: taxReplay.broken, replay: "Failed",
    explanation: "The approved case checks the five-item response. HTTP 200 still comes back, but missing tax blocks release.",
  },
  fixed: {
    data: taxReplay.fixed, replay: "Passed",
    explanation: "Tax is restored. The same approved case passes and the release is cleared.",
  },
} as const;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const element = (id: string) => document.getElementById(id)!;

function render(value: string) {
  const stage = value === "approved" || value === "fixed" ? value : "before";
  const { data, replay, explanation } = stages[stage];
  const release = taxReplay.release[stage];
  const verdict = element("tax-decision");
  verdict.textContent = release.decision;
  verdict.dataset.state = release.decision;
  document.documentElement.dataset.investigation = JSON.stringify({ view: "cart", stage });
  element("tax-explanation").textContent = explanation;
  element("tax-http").textContent = `HTTP ${data.status}`;
  const amounts = [["Tax", taxReplay.expected.taxCents, data.taxCents],
    ["Total", taxReplay.expected.totalCents, data.totalCents]] as const;
  element("tax-amounts").replaceChildren(...amounts.map(([label, expected, actual]) => {
    const row = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = label;
    row.append(name);
    for (const amount of [expected, actual]) {
      const cell = document.createElement("td");
      cell.textContent = money.format(amount / 100);
      row.append(cell);
    }
    return row;
  }));
  const summary = [
    ["Two-item contract", "Passed"], ["Approved five-item case", replay],
    ["Hard gates", release.hardGates.join(", ") || "None"],
  ];
  element("tax-evidence").replaceChildren(...summary.flatMap(([label, value]) => {
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = label!;
    detail.textContent = value!;
    return [term, detail];
  }));
}
const controls = document.querySelectorAll<HTMLInputElement>('input[name="stage"]');
for (const control of controls) control.addEventListener("change", () => render(control.value));
render([...controls].find(control => control.checked)?.value ?? "before");
