# HealSpec v1.0

HealSpec checks releases of a synthetic insurance checkout. It proposes a one-line locator repair when the quote contract, latency budget and safety rules pass and the matching button is unambiguous.

## Run locally

Use Node.js 22.18 or newer within the Node 22 release line and npm.

```text
npm ci
npm run build
npm test
npm run gate -- --offline --trials 3 --no-cache
```

The demo and default offline gate run on Node 22. Run `npm ci` before building, running the full test suite, or retrieving document evidence. The initial install needs the registry or a populated npm cache.

| Task | Command |
| --- | --- |
| Open the insurance checkout | `npm run demo` then visit http://127.0.0.1:4173 |
| Open the interactive sandbox | `npm run dashboard` then visit http://127.0.0.1:4174 |
| Propose and verify a selector fix | `npm run triage -- --scenario DRIFT_UI` |
| Apply a verified selector fix | `npm run triage -- --scenario DRIFT_UI --apply` |
| Refuse an ambiguous selector | `npm run triage -- --scenario AMBIGUOUS_UI` |
| Catch a discount regression even when UI drift is present | `npm run gate -- --scenario DRIFT_UI --scenario BUG_API --offline` |
| Verify negative calibration and export Promptfoo | `npm run eval -- --verify-gate --trials 3 --no-cache --offline --export-promptfoo` |

Open `artifacts/release-digest.html` for the latest digest. JSON reports are stored under `artifacts/reports/`. The ALM outbox is under `artifacts/alm/`. A dry run prints the diff and verifies the proposed test from memory. A verified `--apply` changes the registered test and writes the patch alongside its audit report.

The fixture app can combine `DRIFT_UI`, `AMBIGUOUS_UI`, `BUG_API`, `LATENCY_SPIKE`, and `INJECT_DOM`. Use repeatable `--scenario` arguments or set a corresponding environment variable to `1`. After applying a drift fix, use the `DRIFT_UI` scenario to exercise the renamed button.

## Static dashboard

Publish the contents of `dist/site/` after `npm run build`. The build output uses relative paths and can be served from a GitHub Pages project subpath. On Vercel use build command `npm run build` and output directory `dist/site`. The sandbox uses deterministic replay evidence. The CLI records measured HTTP and test evidence.

## Register an application and test

The first registered adapter is `quote-v1`. The target must implement the synthetic quote contract in `docs/spec.md`, expose canonical checkout button markup, and be authorized for testing. The Node test must use `HEALSPEC_DEMO_URL`, contain exactly one `const quoteButtonTestId = "...";` declaration and emit `HEALSPEC_LOCATOR_MISMATCH` only for a locator assertion failure. Proposed-source verification runs through Node stdin from the repository root. Use standalone tests with Node built-in imports for this adapter.

With your authorized application running, register its origin and existing test. This example uses the local demo.

```text
npm run demo -- --scenario DRIFT_UI --port 4173
# In another terminal at the repository root
npm run register -- --url http://127.0.0.1:4173 --test tests/checkout.locator.test.ts
npm run triage -- --application
npm run gate -- --application --offline --trials 3 --no-cache
# After reviewing the proposal, explicit repair approval
npm run triage -- --application --apply
```

Registration creates a local, Git-ignored `healspec.application.json`. Change that file explicitly when approving a different origin or test. Each run validates its schema and guarded test path. Redirects are rejected. Registered runs use the configured origin directly and cannot combine demo scenario flags. The adapter continues to enforce the quote oracle, latency budget, injection, secret, path and evaluation checks. Registered triage also runs offline evaluation calibration before proposing or applying a repair. A dry-run HEAL exits 0 for triage and 1 for the release gate.

## Record task checks

```text
npm run task -- --task registration --check test --model gpt-6.1-sol --reasoning high --source codex-turn:01a2c076-9011-79f1-8e61-ee004102a6ad
```

Use the actual model, reasoning setting and turn ID for your task. Supported checks are `build`, `test`, `gate`, `application-gate`, `harness` and `typecheck`. Each invocation creates unique start and completion JSON files in `harness/tasks/`, captures actual command exit codes, and returns the failing check's exit code. Records include the Git revision, dirty flag and a SHA-256 fingerprint of workspace source files. Missing model metadata is marked `unverified`. Provenance is caller-supplied and can be checked against the cited Codex turn. Release audit JSON inherits these settings when run through this wrapper.

Commit the task records with the work they verify. A start record without a completion record indicates interruption. The wrapper executes only the listed repository checks.

## Preview a synthetic Jira issue

A Jira account is unnecessary for local previews. Generate a failed run, then use the run ID from its printed `artifacts/reports/RUN_ID.json` path.

```text
npm run gate -- --offline --scenario BUG_API
npm run jira:preview -- --run RUN_ID --project SYN
```

The first command deliberately returns exit 1. Replace `RUN_ID` in the second command with the actual UUID. Open the returned `previewPath` JSON file to inspect its synthetic project, summary, labels, description and evidence references.

Each project, application and set of failing rules maps to one local draft identity under `artifacts/jira/`. Repeating a run preserves a single evidence receipt. Later runs add evidence under the same draft. Concurrent calls preserve each run's receipt. Each preview is a separate snapshot, so regenerate it to include receipts written after an earlier snapshot.

Every preview requires delivery approval. Delivery flags are rejected in this release. Real delivery will need a configured Jira account, project metadata and explicit approval of the reviewed payload. Duplicate detection against an existing Jira server remains unverified.

Descriptions use Jira Cloud's Atlassian Document Format. Actual issue types and required fields depend on the configured Jira project. [Jira create-issue reference](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-post)

## Retrieve offline evidence

```text
npm run gate -- --offline --scenario BUG_API --evidence
```

The synthetic failure exits 1 and cites `fixtures/evidence/checkout-requirements.pdf`, page 2, and `fixtures/evidence/checkout-cases.xlsx`, cell `Checkout!D7`. Open `artifacts/release-digest.html` for the excerpts or the printed JSON report for exact locations and a SHA-256 fingerprint of each cited file.

The feature reads the two checked-in fixtures and matches lines or plain text cells that start with the failed rule ID followed by a colon. Each source can contribute one citation per rule. The report lists unavailable files and rules with no match. Retrieved text is supporting evidence for the verdict. Supported inputs are text PDFs and static text cells in `.xlsx` files.

PDF.js provides page-aware text extraction, and `read-excel-file` preserves workbook sheet and cell positions. These parsers are loaded only when evidence retrieval is requested. Extraction requires neither a model nor a network connection. [PDF.js documentation](https://mozilla.github.io/pdf.js/examples/) · [Workbook parser](https://github.com/catamphetamine/read-excel-file)

Use `npm run task -- --task document-evidence --check evidence-demo` to journal the blocked demo and its expected exit 1. Supply the actual Codex model, reasoning setting and turn ID to record provenance.

## Optional integrations

- Run the generated suite with `npx promptfoo eval -c promptfooconfig.yaml` from the repository root. Its custom provider runs the local synthetic checkout.
- To try the live planner, set `OPENAI_API_KEY` in your environment and run `npm run eval`. The optional `HEALSPEC_OPENAI_MODEL` overrides `gpt-5-mini`. Set `HEALSPEC_INPUT_USD_PER_MILLION` and `HEALSPEC_OUTPUT_USD_PER_MILLION` to supply cost rates for the chosen model.
- See [architecture](docs/architecture.md) for the repository hook and optional Codex review, [specification](docs/spec.md) for gate semantics, and [evidence](docs/evidence-pack.md) for verification.
