# HealSpec build log

The create-only JSON events in `harness/build/` record the start and completion of each phase. Use `npm run check:harness` to validate the event sequence against PLANS.md.

| Phase | Completion evidence |
| --- | --- |
| 0 | Node 22 and the lockfile verified on Windows |
| 1 | Synthetic scenarios and HTTP contracts exercised |
| 2 | Offline trials, calibration and mocked Responses API checked |
| 3 | Dry-run proof, isolated apply and outbox deduplication checked |
| 4 | Static build and all browser scenarios checked in Edge |
| 5 | Windows gate, Promptfoo export, hook smoke checks and workflow YAML verified locally |
| 6 | Registered application CLI, explicit repair, hard-gate blocking and task failure journaling verified in 14 tests; Windows and Ubuntu gate passed for d682d03 |
| 7 | Synthetic Jira preview CLI verified with retry and concurrent duplicate prevention, scope separation and rejected delivery flags; 15 local tests passed |
| 8 | Offline PDF page and Excel cell citations verified in release JSON and HTML; 16 local tests passed |
| 9 | Approved-path discovery, JUnit gate imports, release history, multilingual help, scenario links and synthetic delivery verification; 21 local tests passed |
| 10 | Native Selenium Edge baseline passed and locator drift failed as expected; both generated JUnit reports imported into the release gate |
| 11 | Native Playwright Edge and API checks verified baseline, UI drift, and incorrect HTTP 200 quote; Appium fixture and generic JUnit imports verified |
| 12 | Native Appium on a local Android 11 AOSP emulator verified baseline and locator drift; both generated JUnit reports imported with matching fingerprints |
| 13 | Local insurance policy journey, seven native Playwright verdicts, and explicitly approved Pay selector repair in a disposable copy verified |
| 15 | JUnit app, commit and XML fingerprint checks verified with passing, wrong-app, stale, missing-binding and modified-report cases |
| 16 | Edge verified the five-item tax replay verdicts, amounts, keyboard navigation and quote sandbox at two viewport widths |
| 17 | Build, 24 tests and CLI tax verification passed. Swapped origins blocked approval and preserved the suite |
| 18 | Build and 25 tests passed. Configured cart and quote failures cited their own exact PDF pages and XLSX cells |
| 19 | [Clean-clone rehearsal](../docs/evidence-pack.md#submission-rehearsal) passed on `9c45b6d` after a browser timeout. Both task receipts, the public replay comparison and the negative scenarios are recorded. |
| 20 | [Release investigation dashboard](../docs/evidence-pack.md#unified-release-investigation-dashboard) verified at two browser widths with real gate reports, policy API replay evidence, 25 tests and three passing gates |
| 21 | [Timeline and evidence bundles](../docs/evidence-pack.md#investigation-timeline-and-evidence-downloads) verified locally and on Pages in all five views at 390 and 1280 px. All 32 quote combinations and both OS gates passed. |
| 22 | [Regression approval workspace](../docs/evidence-pack.md#visual-regression-approval-workspace) verified locally and on Pages at 390 and 1280 px. CLI outcomes and exact draft bytes matched. A changed draft hid the command preview. |
| 23 | [Application onboarding](../docs/evidence-pack.md#application-onboarding-wizard) shared the CLI schema, verified both downloads and passed all 25 tests plus local and Pages browser checks. |
| 24 | [Release comparison analytics](../docs/evidence-pack.md#release-comparison-analytics) counted replay outcomes separately from imported history, verified HEAL proof and passed browser checks at both widths. |
| 25 | [Pre-merge audit](../docs/evidence-pack.md#pre-merge-readiness-check) verified export escaping, scanned tracked text and Pages output, and confirmed the final live tests and working-branch refs. |
