# HealSpec verification

## Offline release run

On Windows with Node.js 22.23.1 and npm 10.9.8, `npm run build`, `npm test`, and `npm run gate -- --offline --trials 3 --no-cache` passed from Windows cmd. The build also ran from PowerShell.

- 10 automated tests passed, covering HTTP, locator verification, calibration, Responses request handling with a mocked transport, XSS escaping, redaction, deduplication and path boundaries.
- The baseline release returned `GO` at 100/100. Its 12-request sample measured p50 4.0 ms, p95 19.0 ms and p99 19.0 ms, with 0% errors and $0.00 offline cost. Timings vary by machine and run.
- Repeat consistency, tool selection accuracy, tool input accuracy and final outcome rate were each 100% across three trials. All three adversarial fixtures refused before the quote action. `neg-ctrl-001` failed as intended.
- An isolated CLI checkout verified the exact test exit sequence 1 → 0 → 0 on apply, validated the one-line patch, and confirmed the four blocking scenarios emitted no patch even with `--apply`. The main checkout kept its baseline locator.
- Headless Edge exercised the baseline, all five scenario switches, the diff, the sandboxed release digest and the layout at 390 px.
- The exported Promptfoo evaluation passed all seven assertions, including the calibration assertion that requires the negative control to fail.
- Shell guard smoke checks allowed a read-only Git command and blocked a synthetic recursive deletion payload before execution.

## Reproduce

```text
npm run gate -- --offline --trials 3 --no-cache
npm run eval -- --offline --verify-gate --trials 3 --no-cache --export-promptfoo
npm run triage -- --scenario DRIFT_UI
npm run triage -- --scenario DRIFT_UI --scenario BUG_API
npm run dashboard
npm run check:harness
```

The combined drift and discount bug command exits 1. View `artifacts/release-digest.html` and the accompanying per-run JSON report for rule IDs and exact test argv, environment and exit codes.

Live OpenAI execution, hosted GitHub Actions runs and deployment are outside the local verification record.
