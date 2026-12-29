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

With Node 22 available, the CLI, tests and demo run offline without installed dev dependencies. The first `npm ci` for the TypeScript build needs the packages from the registry or a populated npm cache.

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

## Optional integrations

- Run the generated suite with `npx promptfoo eval -c promptfooconfig.yaml` from the repository root. Its custom provider runs the local synthetic checkout.
- To try the live planner, set `OPENAI_API_KEY` in your environment and run `npm run eval`. The optional `HEALSPEC_OPENAI_MODEL` overrides `gpt-5-mini`. Set `HEALSPEC_INPUT_USD_PER_MILLION` and `HEALSPEC_OUTPUT_USD_PER_MILLION` to supply cost rates for the chosen model.
- See [architecture](docs/architecture.md) for the repository hook and optional Codex review, [specification](docs/spec.md) for gate semantics, and [evidence](docs/evidence-pack.md) for verification.
