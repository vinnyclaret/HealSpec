import { parseApplicationConfig, parseRegistration, registrationFile } from "../src/core/application-schema.ts";

const form = document.querySelector<HTMLFormElement>("#onboarding")!;
const outputs = document.getElementById("onboard-outputs")!;
const status = document.getElementById("onboard-status")!;
const action = document.getElementById("onboard-action")!;
const preview = (kind: string) => document.querySelector<HTMLTextAreaElement>("#" + kind + "-json")!;
let profileName = "";

function jsonText(data: object) {
  return JSON.stringify(data, null, 2).replace(/[<>&\u2028\u2029]/gu,
    char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")) + "\n";
}

function clear() {
  outputs.hidden = true;
  status.textContent = "";
  action.textContent = "";
  preview("profile").value = "";
  preview("registration").value = "";
}
form.addEventListener("input", clear);
form.addEventListener("submit", event => {
  event.preventDefault();
  clear();
  const data = new FormData(form);
  const value = (name: string) => String(data.get(name) ?? "").trim();
  try {
    const registration = parseRegistration({ schemaVersion: 1, adapter: "quote-v1", url: value("origin"), test: value("test") });
    const response = value("response");
    if (response.length > 8192) throw new Error("Expected JSON must be under 8 KiB.");
    let json: unknown;
    try { json = JSON.parse(response); } catch { throw new Error("Enter valid expected response JSON."); }
    const profile = parseApplicationConfig({
      id: value("id"), title: value("title"), latencyBudgetMs: Number(value("budget")),
      contracts: [{ id: value("contractId"), path: value("route"), status: Number(value("status")), json }],
      browser: { path: value("page"), testId: value("buttonId"), buttonName: value("buttonName"),
        after: value("outcome") === "route" ? { path: value("afterRoute") } : { testId: value("afterId"), text: value("afterText") } },
      evidenceSources: value("sources").split(/\r?\n/u).map(line => line.trim()).filter(Boolean),
    });
    profileName = profile.id + ".json";
    preview("registration").value = jsonText(registration);
    preview("profile").value = jsonText(profile);
    outputs.hidden = false;
    status.textContent = "Both JSON files passed schema validation.";
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Invalid application settings.";
  }
});

for (const kind of ["registration", "profile"]) {
  document.querySelector<HTMLButtonElement>(`[data-copy="${kind}"]`)!.addEventListener("click", async () => {
    if (outputs.hidden) return;
    try {
      await navigator.clipboard.writeText(preview(kind).value);
      action.textContent = "Copied JSON.";
    } catch {
      preview(kind).focus();
      preview(kind).select();
      action.textContent = "JSON selected. Use your device's Copy command.";
    }
  });
  document.querySelector<HTMLButtonElement>(`[data-download="${kind}"]`)!.addEventListener("click", () => {
    if (outputs.hidden) return;
    const url = URL.createObjectURL(new Blob([preview(kind).value], { type: "application/json" }));
    const link = document.createElement("a");
    link.download = kind === "registration" ? registrationFile : profileName;
    link.href = url;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
