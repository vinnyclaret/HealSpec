# HealSpec v1.2 demo walkthrough

Plan for **2 minutes 40 seconds**. Before recording, install dependencies and a supported browser, set up a fresh rehearsal workspace, and start the quote app with `npm run demo`. Keep a second terminal at the repository root. Have the [Intake quickstart](../README.md#intake-quickstart) commands ready to paste.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:30 | Open the live dashboard, follow **Release investigation → Application onboarding**, and scroll to **Intake test planning**. Select **URL and scope** and preview a smoke request for `http://127.0.0.1:4173`. | “Intake starts with an authorized application origin. A URL gives us a draft outline to review.” |
| 0:30–1:00 | Switch to **Convert manual cases**. Enter app ID `intake-quote`, the same origin, `critical` scope, business document `fixtures/intake/requirements.md`, and manual cases `fixtures/intake/cases.csv`. Preview and download `intake-request.json` into the workspace. | “The browser prepares the request. The local CLI loads the documents and case file.” |
| 1:00–1:35 | Run `npm run intake -- draft --request intake-request.json`. Open `apps/intake-quote/specs/intake-plan.md`. Pause on the case ID, requirement citation, and the fingerprint printed in the terminal. | “I can see exactly which check will run and where the requirement came from. I approve this case after reviewing the plan.” |
| 1:35–2:15 | Run `npm run intake -- approve --app intake-quote --fingerprint FINGERPRINT --case case-1` with the real fingerprint, then `npm run intake -- handoff --app intake-quote --register` and `npm run gate -- --application --offline`. Show **GO** and the Playwright exit code in the report. | “Handoff generates the approved spec. Playwright runs against the synthetic app locally. The gate records the command and exit code without an API key.” |
| 2:15–2:40 | Open a prepared `npm run intake:verify` output and point to **Flow normal → GO** and the **NO-GO** lines for the HTTP error, page error, and dialog. | “v1.2 also supports same-origin form flows and offline OpenAPI YAML and HTML input. Browser failures still block release when a locator fails.” |
