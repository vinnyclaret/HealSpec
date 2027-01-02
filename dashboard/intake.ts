import { parseRegistration, safeName } from "../src/core/application-schema.ts";
import { jsonText } from "./json-export.ts";

const form = document.querySelector<HTMLFormElement>("#intake-form")!;
const mode = form.querySelector<HTMLSelectElement>("[name=mode]")!;
const cases = form.querySelector<HTMLInputElement>("[name=cases]")!;
const preview = document.querySelector<HTMLTextAreaElement>("#intake-request")!;
const status = document.querySelector<HTMLElement>("#intake-status")!;
const save = document.querySelector<HTMLButtonElement>("#intake-save")!;

form.addEventListener("input", () => {
  cases.required = mode.value === "cases";
  cases.disabled = !cases.required;
  preview.value = "";
  save.disabled = true;
  status.textContent = "";
});
form.addEventListener("submit", event => {
  event.preventDefault();
  const formData = new FormData(form);
  const value = (name: string) => String(formData.get(name) ?? "").trim();
  try {
    const app = value("app");
    if (!safeName.test(app)) throw new Error("Use a lowercase application ID.");
    const url = parseRegistration({ schemaVersion: 1, adapter: "playwright-intake-v1",
      test: "tests/playwright/intake/" + app + "/intake.spec.ts", url: value("url") }).url;
    const docs = value("docs").split(/\r?\n/u).map(path => path.trim()).filter(Boolean);
    if (docs.length > 8) throw new Error("Choose up to eight document paths.");
    preview.value = jsonText({app,url,scope:value("scope"),docs,...(cases.required ? {cases:value("cases")} : {})});
    save.disabled = false;
    status.textContent = "Save the request in your workspace and run the Intake draft command.";
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Invalid Intake request.";
  }
});
save.addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([preview.value], {type:"application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "intake-request.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
