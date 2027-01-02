import { expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { detectsInjection } from "../core/injection-patterns.ts";
import { hasSecret } from "../core/redactor.ts";
import type { FlowScenario, Target } from "./steps.ts";

const actionTimeout = 2000;

function locate(page: Page, target: Target) {
  switch (target.by) {
    case "role": return page.getByRole(target.role, { name: target.name, exact: true });
    case "label": return page.getByLabel(target.label, { exact: true });
    case "testid": return page.getByTestId(target.id);
  }
}

export async function runFlow(page: Page, origin: string, scenario: FlowScenario) {
  const failures: string[] = [];
  const pending = new Set<Promise<void>>();
  page.on("pageerror", () => failures.push("Uncaught page error"));
  page.on("dialog", async dialog => {
    failures.push("Unexpected " + dialog.type() + " dialog");
    await dialog.dismiss();
  });
  page.on("popup", async popup => {
    failures.push("Unexpected popup");
    await popup.close();
  });

  const context = page.context();
  await context.routeWebSocket("**/*", socket => {
    failures.push("Blocked WebSocket");
    return socket.close();
  });
  async function intercept(route: Route) {
    const request = route.request();
    const readOnly = ["GET", "HEAD"].includes(request.method());
    if (!readOnly || new URL(request.url()).origin !== origin) {
      if (!readOnly || request.isNavigationRequest()) failures.push("Blocked request");
      return route.abort();
    }
    const response = await route.fetch({ maxRedirects: 0, timeout: 5000 });
    const status = response.status();
    if (status >= 300 && status < 400) {
      failures.push("Blocked redirect");
      return route.abort();
    }
    if (status >= 400) failures.push("HTTP " + status);
    await route.fulfill({ response });
  }
  await context.route("**/*", route => {
    const handling = intercept(route).catch(async () => {
      failures.push("Browser request failed");
      await route.abort().catch(() => undefined);
    });
    pending.add(handling);
    return handling.finally(() => { pending.delete(handling); });
  });

  try {
    for (const step of scenario.steps) {
      switch (step.action) {
        case "goto": {
          const destination = new URL(step.path, origin);
          if (destination.origin !== origin) throw new Error("Blocked navigation origin");
          const response = await page.goto(destination.href, { waitUntil: "load" });
          expect(response?.ok()).toBe(true);
          break;
        }
        case "fill":
          await locate(page, step.target).and(page.locator("input, textarea")).fill(step.value, { timeout: actionTimeout });
          break;
        case "click":
          await locate(page, step.target).and(page.getByRole("button").or(page.getByRole("link")))
            .click({ timeout: actionTimeout });
          break;
        case "assertText": {
          const locator = locate(page, step.target);
          await expect(locator).toHaveCount(1);
          await expect.poll(async () => (await locator.textContent())?.trim()).toBe(step.text);
          break;
        }
        case "assertUrl":
          await expect(page).toHaveURL(new URL(step.path, origin).href);
          break;
        case "assertVisible": {
          const locator = locate(page, step.target);
          await expect(locator).toHaveCount(1);
          await expect(locator).toBeVisible();
          break;
        }
      }
      expect(new URL(page.url()).origin).toBe(origin);
      const body = await page.locator("body").innerText({ timeout: actionTimeout });
      expect(detectsInjection(body) || hasSecret(body)).toBe(false);
      expect(failures).toEqual([]);
    }
  } finally {
    // A locator can pass or fail while a request started by the flow is still pending.
    while (pending.size) await Promise.all(pending);
    expect(failures).toEqual([]);
  }
}
