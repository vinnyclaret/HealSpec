# HealSpec verification

## v1.0 review and release

Vinny Claret published the [baseline](https://github.com/vinnyclaret/HealSpec/commit/c977b90aa290123f1285804dc1e0c10a4b15495d). The [baseline gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52459588008) passed on Windows and Ubuntu.

The final Codex review used GPT-6.3 Astra with High reasoning on commit `2df2afd022dfa2ec40f6d5d469eab6492684c2c6`, the [first Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52459941579).

The [review fixes](https://github.com/vinnyclaret/HealSpec/commit/f8c0d6eab9c8e4d59c3d635b7f17b5ac7ee9e98e) address four findings.

- Secret-shaped notes could reach the Promptfoo export. Fixture validation now blocks affected notes and IDs before trials or export.
- Filtering by action could hide duplicate test IDs. The classifier checks the selected ID across all parsed controls and enforces the margin on an existing locator too.
- A wrong discount alone could satisfy the negative control. Both graders now require a wrong expected premium and a valid observed quote. The fixture changes only the premium.
- When every HTTP task failed, the CLI displayed zero cost per success. It now reports that metric as unavailable.

### Verification of f8c0d6e

The [Windows and Ubuntu gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52460992146) and [Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52460979158) passed for `f8c0d6eab9c8e4d59c3d635b7f17b5ac7ee9e98e`. Pages now checks the harness, tests and offline gate before publishing `dist/site/`.

| Local command | Exit | Result |
| --- | --- | --- |
| `npm run check:harness` | 0 | 12 phase records validated |
| `npm run build` | 0 | TypeScript and dashboard built |
| `npm test` | 0 | All 12 tests passed |
| `npm run gate -- --offline --trials 3 --no-cache` | 0 | GO, 100/100 |
| `npm run eval -- --offline --verify-gate --trials 3 --no-cache --export-promptfoo` | 0 | All seven exported expectations also matched direct calls to the offline Promptfoo provider |
| `npm run triage -- --scenario DRIFT_UI` | 0 | HEAL, verified dry run |
| `npm run gate -- --offline --trials 3 --no-cache --scenario DRIFT_UI --scenario NAME` | 1 each | NO-GO for each of `AMBIGUOUS_UI`, `BUG_API`, `LATENCY_SPIKE` and `INJECT_DOM` |

Headless Edge exercised all 32 switch combinations on the [live dashboard](https://vinnyclaret.github.io/HealSpec/). Baseline returned GO, UI drift alone returned HEAL with a diff, and the other 30 combinations returned NO-GO without a diff. The five score components summed to the displayed total in every case. With all switches enabled, the downloaded `release-digest.html` matched the preview exactly. The page fit 390 px and 1280 px viewports without horizontal overflow.

## Original offline release run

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

The application’s live OpenAI provider was tested with a mocked transport. The hosted release checks used offline evaluation.
