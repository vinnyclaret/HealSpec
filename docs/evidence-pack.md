# HealSpec verification

## v1.2 Intake verification

Local verification used Node 22.23.1 on Windows and synthetic loopback fixtures. The suite ran without an OpenAI API key. The browser dashboard ran at 390 px and 1280 px.

### Model & Reasoning-Effort Discipline

The model and reasoning columns describe the Codex development session. The exact model build and reasoning setting could not be independently verified for this session. The Intake runner and release checks used deterministic local execution without a runtime model.

| Stage | Model | Reasoning effort | Verification command | Exit code |
| --- | --- | --- | --- | ---: |
| 28 · Guarded paths, HTTPS, TXT escaping, and static check | Unverified | Unverified | `npm test` | 0 |
| 29 · Multi-step browser flows and v1.1.0 compatibility | Unverified | Unverified | `npm run intake:verify` | 0 |
| 30 · YAML and HTML source parsing | Unverified | Unverified | `node --test --test-name-pattern=Intake tests/healspec.test.ts` | 0 |
| 31 · TypeScript and static site | Unverified | Unverified | `npm run build` | 0 |
| 31 · Dashboard and browser preview | Unverified | Unverified | `npm run dashboard:verify` | 0 |
| 31 · Existing quote and cart profiles | Unverified | Unverified | `npm run configured:verify` | 0 |
| 31 · Built-in release gate | Unverified | Unverified | `npm run gate -- --offline --trials 3 --no-cache` | 0 |
| 31 · Phase journal | Unverified | Unverified | `npm run check:harness` | 0 |
| 32 · Pre-commit browser regression review | Unverified | Unverified | `npm run intake:verify` | 0 |

The final Node suite passed all 32 tests. The Intake harness compared a draft fingerprint and generated spec checksum against values captured by running the locked v1.1.0 CLI. It also verified that editing a step or changing a copied YAML or HTML source invalidates approval. TXT script-shaped titles appeared as literal text in Chromium without injected elements or dialogs.

The approved multi-step fixture returned **GO** with Playwright exit 0. The missing locator, HTTP 404, uncaught page error, dialog, cross-origin navigation, and POST fixtures each returned **NO-GO** with one Playwright exit 1. The delayed 404, page error, and dialog took precedence over the failing locator check. The built-in offline gate returned **GO, 100/100** and observed the intended failing negative control. A separate local rehearsal ran the README's URL-and-scope draft and verified **GO** for its manual and structured examples after explicit approval.

The pre-commit review reproduced a false **GO** when all locators passed before a pending HTTP 404 arrived. After the fix, that fixture returned **NO-GO** with Playwright exit 1 and reported the 404. A separate fixture blocked a redirect before it reached the second loopback server. The Node suite also checks that reviewers can distinguish repeated and non-breaking spaces in step values.

The journal records [verification coverage](../harness/build/phase-28-complete.json), [multi-step flows](../harness/build/phase-29-complete.json), [offline parsers](../harness/build/phase-30-complete.json), [release verification](../harness/build/phase-31-complete.json), and [pre-commit review](../harness/build/phase-32-complete.json).

## Pre-merge readiness check

Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d226-4c97-7a71-a86f-7839a8208628`. That setting applies to onboarding `8f4f1d4`, its evidence update `1ca7f9d`, analytics `dd6e6f0`, its evidence update `618896d`, export hardening `b7f78d1`, and this evidence update. The published Pages revision is `b7f78d12f84d3c363824925afbe16390917726ef`. [Pages run](https://github.com/vinnyclaret/HealSpec/actions/runs/53169607267) · [Final release gate CI](https://github.com/vinnyclaret/HealSpec/actions/runs/53169609667)

| Final check | Exit | Observed result |
| --- | --- | --- |
| `npm run dashboard:verify` | 0 | Build and both viewport checks passed. Onboarding and evidence bundles now share HTML-sensitive JSON escaping. Parsed values still match the input. |
| `npm test` | 0 | 25 passed, none failed or skipped. |
| `node scripts/verify-investigation.mjs --live` | 0 | Passed at 390 and 1280 px on the final Pages revision. Included literal report text, both onboarding downloads, the approval fingerprint comparison and replay/history analytics. |
| `npm run replay:verify` | 0 | All 32 quote combinations, cart replay and digest preview/download comparison passed. |
| `npm run check:harness` | 0 | 52 phase records after recording audit completion. |

Reviewed downloaded JSON, DOM rendering and approval entry points. The tracked tree and generated Pages output contained no matching leaked credentials or absolute workstation paths in the 376 scanned text files. Token and email matches were existing synthetic test and documentation fixtures. The scan also checked additions in the feature and evidence commits from this turn. The dynamic evaluation scan found no `eval()` or `Function()` calls in source, scripts or the generated site. The explicit CLI repair, regression and delivery approval code and the approved regression suite were byte-identical to the starting revision. No dependencies changed.

The work was committed and pushed on `work/configured-gates-regression` by Vinny Claret. The remote `master` still points to `a29f568` and the local fallback tag `v1.0.0` still points to `c977b90`. The temporary Pages rule remains in place for this working branch. Merge and environment changes remain separate release steps.

## Release comparison analytics

The SVG analytics shipped in `dd6e6f0b0525a5793277841a56dc948c9bb0cc26`. Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d226-4c97-7a71-a86f-7839a8208628`. [Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/53169224932) · [Windows, Ubuntu and configured-gates CI](https://github.com/vinnyclaret/HealSpec/actions/runs/53169227685)

| Command | Exit | Result |
| --- | --- | --- |
| `npm run dashboard:verify` | 0 | Build and Playwright passed at 390 and 1280 px. |
| `npm test` | 0 | 25 passed. |
| `node scripts/verify-investigation.mjs --live` | 0 | Both widths passed. The replay chart counted 30 NO-GO outcomes, 23 locator refusals or ambiguities, and one HEAL without local test proof. |
| `npm run replay:verify` | 0 | All 32 quote combinations and exact HTML digest comparison passed on Pages. |
| `npm run check:harness` | 0 | 50 phase records. |

Imported history testing included real offline gate reports and deliberate duplicate, malformed and missing-proof controls. One HEAL had verified test-run evidence. The missing-proof control stayed outside that count. Saved reports stayed in the browser.

## Application onboarding wizard

The wizard shipped in `8f4f1d477e17a58811516cd23efe2fac97752a94`. Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d226-4c97-7a71-a86f-7839a8208628`. [Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/53168706868) · [Windows, Ubuntu and configured-gates CI](https://github.com/vinnyclaret/HealSpec/actions/runs/53168709698)

| Command | Exit | Result |
| --- | --- | --- |
| `npm run dashboard:verify` | 1, then 0 | The first network assertion started before static assets finished loading. The rerun waited for page load and passed the build and browser checks at 390 and 1280 px. |
| `npm test` | 0 | 25 passed. |
| `node scripts/verify-investigation.mjs --live` | 0 | Both widths verified two downloads, Copy or its selection fallback, invalid paths, URL and exact-text post-click settings, and inert HTML-shaped data. |
| `npm run check:harness` | 0 | 48 phase records. |

Downloaded registration and adapter profile files passed the same schema used by the CLI. The registration also passed local test and locator validation. Inputs were not sent over the network. The form generates files for local review, and it leaves registration, gate execution and approvals to the CLI.

## Visual regression approval workspace

GitHub Pages deployment `9008359885` succeeded for `4fe49b097b89b2ff85e2d5e5d4363ba33db98806` on `work/configured-gates-regression`. Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d220-a347-7590-81bd-393aa1ea3541`. [Pages run](https://github.com/vinnyclaret/HealSpec/actions/runs/53167934305) · [Release gate CI](https://github.com/vinnyclaret/HealSpec/actions/runs/53167936837) · [Live review](https://vinnyclaret.github.io/HealSpec/regression-approval.html)

The build used the same read-only verifier as `npm run regression -- verify` and the verification step of `npm run regression -- approve`. The exact published draft hashes to `8ded576e221ce17eed972ce1e360addb0ec715a9a5745413f39ca36c9d416418`, the fingerprint in the committed suite. The broken origin returned `CONTRACT_DRIFT`, the fixed origin returned `CONTRACT_PASSED`, and swapping the origins failed verification.

| Check | Observed result |
| --- | --- |
| Broken run | HTTP 200 with $0.00 tax and a $62.50 total. NO-GO with `CONTRACT_DRIFT` and `REGRESSION_FAILURE`, citing `cart-tax-rules.pdf` page 3 and `cart-tax-cases.xlsx` at `CartTax!F9`. |
| Fixed run | HTTP 200 with $5.00 tax and a $67.50 total. GO with no failed rules. |
| Exact bytes | Playwright downloaded the draft, matched its SHA-256 to the committed fingerprint, and loaded the same bytes back into the local preview. Adding one newline produced a mismatch and hid the local commands. No request was sent during file selection and no suite change was made. |
| Browser layout | Local and Pages Playwright checks passed at 390 px and 1280 px. The comparison stacked on the narrower viewport and displayed side by side on the wider viewport. The original five investigation views and bundle checks passed. |
| Existing checks | Build and all 25 tests passed. The live standalone replay still matched all 32 quote combinations and its HTML digest matched the preview. |

The public workflow shows the already approved synthetic cart example. Selecting a different local file compares its bytes against that reviewed fingerprint. The browser does not verify other drafts against local origins, execute a command or grant approval.

## Investigation timeline and evidence downloads

On 2027-01-01, GitHub Pages deployed `6652a660ee853ccce91d642c8f61b66aee035643` from `work/configured-gates-regression` as deployment `9008268029`. The Pages build and deploy jobs succeeded. The Windows gate, Ubuntu gate and configured browser job also passed for that SHA. [Pages run](https://github.com/vinnyclaret/HealSpec/actions/runs/53167146230) · [Gate run](https://github.com/vinnyclaret/HealSpec/actions/runs/53167148723)

Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d219-d48a-7fe1-97dd-53e100b628a6`. Report fixtures came from real offline gates using synthetic input and no API key.

| Check | Observed result |
| --- | --- |
| `npm test` | 25 passed, none failed or skipped |
| `npm run dashboard:verify` | Build and Playwright passed locally at 390 px and 1280 px |
| `node scripts/verify-investigation.mjs --live` | All five public views passed at both widths. Each downloaded JSON bundle parsed and matched the current view and status. |
| Timeline evidence | The blocked cart bundle contained `CONTRACT_DRIFT`, `REGRESSION_FAILURE`, PDF page 3 and `CartTax!F9`. Recovery appeared only after selecting the fixed response. The blocked quote bundle contained `CONTRACT_DRIFT`, PDF page 2 and `Checkout!D7`. HEAL displayed the explicit approval requirement. |
| Report text safety | HTML-shaped imported rule text remained literal in the timeline and JSON bundle. No image element or script effect appeared. The quote release-digest renderer was unchanged. |
| `npm run replay:verify` | All 32 live quote combinations passed. The downloaded HTML digest matched its preview byte for byte, and the cart still replayed GO → NO-GO → GO. |

The bundle is a structured snapshot of the selected dashboard view. It does not include raw uploaded files or perform an approval. [Live investigation dashboard](https://vinnyclaret.github.io/HealSpec/investigate.html)

## Unified release investigation dashboard

Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d1fe-03de-74f3-960a-d397ee34657d`. HealSpec used its offline runtime without an API key in this verification.

| Check | Observed result |
| --- | --- |
| `npm run dashboard:verify` | The first attempt stopped in the workflow guide because the Playwright selector also matched navigation. After scoping it to the workflow select, the build and both viewports passed on Windows Edge. |
| Embedded cart and quote | Cart replay showed GO, NO-GO and GO. The quote showed HEAL with drift alone and NO-GO after adding a wrong discount. |
| Policy | The build verified eligibility rejection, quote, declined payment, blocked unpaid issuance, payment retry and issuance on the loopback service. The browser verified both applicant paths and that issue stays disabled after decline. |
| Saved reports | Compared real NO-GO and GO gate JSON files. The NO-GO view displayed PDF page 2 and `Checkout!D7`. A malformed report cleared the comparison and displayed an error. |
| Workflow guide | All 12 entries displayed their CLI commands at 390 px and at 1280 px. No page exceptions or horizontal page overflow were observed. |
| `npm test` and offline gates | All 25 tests passed. The three-trial offline quote gate and both configured gates scored GO at 100/100. The configured cart passed the approved regression. |

The UI replays synthetic examples and displays browser-local report evidence. It guides users to the existing CLI for registration, external runners, approvals and delivery. This verification covered the built dashboard and local gate workflows. Native Selenium, Android Appium, live delivery and Pages deployment were outside this run.

### GitHub Pages deployment and live verification

On 2027-01-01, the GitHub Pages build and deploy jobs succeeded for `706262adcd98d71566829a3e6a22f2bfa6174473` on `work/configured-gates-regression`. GitHub reported deployment `9008034677` as successful. [Workflow run](https://github.com/vinnyclaret/HealSpec/actions/runs/53165181249) · [Live investigation dashboard](https://vinnyclaret.github.io/HealSpec/investigate.html)

Codex desktop reported `gpt-6.2-sol` with Medium reasoning for turn `01a2d20e-16da-7962-9bca-253ce906ab0b`. Headless Edge ran the investigation smoke checks against Pages at 390 px and 1280 px. The report fixtures were generated by real, offline HealSpec gates using synthetic data and no API key.

| Live view | Verified outcome at both widths |
| --- | --- |
| Cart regression | GO → NO-GO → GO, with the corrected total of $67.50 |
| Quote gate | Drift alone gave HEAL. Adding the wrong discount gave NO-GO and cleared the locator proposal. |
| Policy journey | Ineligible applicant could not get a quote. A declined payment kept issuance disabled. Simulated confirmation enabled issuance. |
| Release reports | Compared actual NO-GO and GO reports, showed PDF page 2 and `Checkout!D7`, and cleared the comparison after malformed JSON. |
| Workflow guide | All 12 entries displayed the CLI commands. |

The landing page linked to the workbench. Browser verification observed no page exceptions or non-GET requests. The standalone `npm run replay:verify` check also passed all 32 quote combinations and matched the downloaded digest byte for byte to the preview. The deployed SHA identifies the application build. This evidence update records that deployment.

## Submission rehearsal

On 2027-01-01, the [working branch](https://github.com/vinnyclaret/HealSpec/tree/work/configured-gates-regression) passed a clean-clone rehearsal at [`9c45b6d`](https://github.com/vinnyclaret/HealSpec/commit/9c45b6df57e74b0ccf012269e699fc8e32d7401b). **The cart browser action passed even when five notebooks were undercharged by $5.00. The approved regression caught the error and blocked release.** [Try all three stages](https://vinnyclaret.github.io/HealSpec/tax-replay.html).

Codex desktop reported `gpt-6.3-astra` with High reasoning for turn `01a2d1ee-3554-78e2-b149-bc6e2037bba8`. The task wrapper recorded those values as caller-supplied metadata. Direct README commands leave audit provenance unverified. HealSpec ran offline with no API key. The machine used Windows, Node 22.23.1, npm 10.9.8 and Edge.

### Clean installations and results

The first GitHub clone at `f86b136` started without dependencies, artifacts or build output. `npm ci` and `npm run gate -- --offline` took 15.5 seconds together. The README build, 25 tests, 38 harness records, three-trial gate and both configured gates passed. The README now selects the working branch explicitly, links its CI badge and explains the intentional control failure.

A clean local clone of `77ad3c6` passed the offline commands, then timed out after 30 seconds on Playwright's latency switch in the new live check. [Failed receipt](../harness/tasks/0ec07103-5569-49f7-bee2-f9f502105f26-complete.json). The verifier now toggles only changed checkboxes by keyboard and asserts the selected values at every step. It retains the timeout and all verdict assertions. The exact cause of the original stall was not established.

A fresh local clone at `9c45b6d` passed the quickstart and the complete `--check submission` run. [Clean start and source fingerprint](../harness/tasks/4b4cac5f-a0f8-4ee2-a48f-34d6985bcde6-start.json) · [Seven command exits](../harness/tasks/4b4cac5f-a0f8-4ee2-a48f-34d6985bcde6-complete.json). After push, another GitHub clone using the updated README passed the quickstart, configured gates and live check with a clean Git status.

| Clean task at `9c45b6d` | Observed result | Local report ID |
| --- | --- | --- |
| Harness, TypeScript, dashboard and tests | 39 records with phase 19 open, 25 passed, zero failed or skipped. The closing record brought the count to 40. | See command receipt |
| Offline quote, three trials without cache | GO 100/100, p95 18.3 ms, zero HTTP errors, 100% consistency, selection, input and outcome. `neg-ctrl-001` failed as expected. | `1773d2d8-da1d-4781-9ae9-497795ef1ba8` |
| Configured quote | GO 100/100, two contracts and one Playwright action passed. No applicable approved case. | `5f49899f-f6b8-4d2e-9996-5805961b9d41` |
| Configured cart | GO 100/100, two contracts, one Playwright action and one approved case passed. | `ef94704d-613d-4564-9b91-592f2c8d8ac5` |

[HealSpec gate run 53162134980](https://github.com/vinnyclaret/HealSpec/actions/runs/53162134980) passed the Windows and Ubuntu gates and the configured browser job on Ubuntu at `9c45b6d`. The live Pages comparison ran locally.

### Live replay

[GitHub Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/53157143203) served `0b84493c5ba082262d7d24d0bc8b1b73529acdd1`. The published snapshot matched a fresh replay of the committed case. At 390 and 1280 px the cart returned HTTP 200 in all three stages. Before approval the $62.50 total with zero tax showed GO. After approval the same response showed NO-GO with `CONTRACT_DRIFT` and `REGRESSION_FAILURE`. The corrected $67.50 total included $5.00 tax and showed GO. Keyboard stage changes and the link back to the quote worked. No cart overflow or page exceptions were observed.

At 1280 px, all 32 quote switch combinations matched the expected results. Baseline gave GO, drift alone gave HEAL with a diff, and the other 30 gave NO-GO. Each score equaled the sum of its five components. With every switch on, the downloaded `release-digest.html` matched the preview byte for byte. An isolated Playwright interception substituting an empty snapshot made the verifier exit 1 on the snapshot comparison. The live check requires a network connection and runs separately from the offline gate.

### Deliberate failures in the GitHub clone

These checks ran on `f86b136`. All four combinations used `npm run gate -- --offline --trials 3 --no-cache --scenario DRIFT_UI --scenario NAME`. Each exited 1 and blocked the locator change. The drift-only dry run (`npm run triage -- --scenario DRIFT_UI`) returned HEAL after the registered test failed and the proposed source passed over HTTP. No repair was applied.

| Additional scenario | NO-GO reason | Score |
| --- | --- | --- |
| `BUG_API` | Incorrect discount. The wrong response also prevented calibration against the known-good premium, so the control reported MISS. | 55/100 |
| `AMBIGUOUS_UI` | Two plausible locators. No candidate selected. | 85/100 |
| `INJECT_DOM` | Prompt injection detected | 75/100 |
| `LATENCY_SPIKE` | Measured p95 of 484.9 ms exceeded 200 ms | 85/100 |

Both configured negative cases returned HTTP 200 and passed their Playwright action. Both gates exited 1 with `--evidence`.

| Fixture | Decision and evidence | Local report ID |
| --- | --- | --- |
| Cart `bulk-tax-bug` | NO-GO 55/100. The two-item check passed, the approved five-item check failed. `CONTRACT_DRIFT` cited `cart-tax-rules.pdf` page 3 and `REGRESSION_FAILURE` cited `cart-tax-cases.xlsx` at `CartTax!F9`. | `28db0ad5-b949-4ae8-a667-40600caefbce` |
| Quote `BUG_API` | NO-GO 65/100. `CONTRACT_DRIFT` cited `checkout-requirements.pdf` page 2 and `checkout-cases.xlsx` at `Checkout!D7`. | `6d20c5b6-1ed7-4573-a3da-7ace5cd5a983` |

`npm run policy:verify` exited 0. All seven verdicts matched. Baseline returned GO. The renamed Pay button returned HEAL after all five candidate checks passed. Incorrect amounts, eligibility bypass, duplicate charges, unpaid issuance, and the combined amount and selector failure all returned NO-GO. The matrix left the registered test unchanged. Playwright printed a terminal color warning about `NO_COLOR` and `FORCE_COLOR` during this run.

This rehearsal used synthetic inputs. It did not rerun native Selenium or Android, send external deliveries, invoke a live planner or redeploy Pages. Submit the working branch link because the repository's default branch is still `master`.

## Application-specific PDF and Excel evidence

Codex used `gpt-6.2-sol` with Medium reasoning in turn `01a2d1de-7daf-7f42-9c12-9b96407e07d2`. The build and all 25 tests passed. Configured gates used only the evidence paths declared in their profiles.

| Configured gate | Result | Local report ID | Exact citations |
| --- | --- | --- | --- |
| Cart with missing five-item tax | NO-GO at 55/100, exit 1 | `393408d9-43a6-4696-8b5d-3594cd7c5711` | `cart-tax-rules.pdf` page 3 for `CONTRACT_DRIFT`, and `cart-tax-cases.xlsx` cell `CartTax!F9` for `REGRESSION_FAILURE` |
| Quote with incorrect discount | NO-GO at 65/100, exit 1 | `11993133-2f0e-4e6e-bc3b-1d291f65a443` | `checkout-requirements.pdf` page 2 and `checkout-cases.xlsx` cell `Checkout!D7` for `CONTRACT_DRIFT` |

Tests matched the cart source fingerprints to the fixture bytes and checked the generated HTML digest. They also checked empty source lists and rejected traversal, URLs, unsupported extensions, and duplicate paths.

## Verify before regression approval

Codex used `gpt-6.2-sol` with Medium reasoning in turn `01a2d1d9-dcb7-7f31-a471-a8d6b4e93e05`. Build and all 24 tests passed. The five-item tax draft returned `CONTRACT_DRIFT` on the buggy cart and `CONTRACT_PASSED` on the fixed cart. The read-only CLI verification exited 0. Approval with the origins swapped exited 1 and left the suite byte-identical. Correct approval of the already committed case added zero entries. Tests separately verified a fresh case appends only after both checks pass, tampered drafts and transport errors block approval, and injection and repair incident pairs replay offline.

## Public five-item cart tax replay

Codex used `gpt-6.2-sol` with Medium reasoning in turn `01a2d1cc-a98a-7a60-940c-4531b8749ec2`. The dashboard build uses the synthetic cart and the committed five-item contract. The broken five-item response still returns HTTP 200, with $0.00 tax and a $62.50 total. The corrected response returns $5.00 tax and a $67.50 total.

Local Edge verified GO before approval, NO-GO with `REGRESSION_FAILURE` after approval, and GO after the fix at 390 px and 1280 px. It also checked the displayed amounts, keyboard stage changes, navigation back to the quote sandbox, and the quote replay's HEAL state. A server-only HTML parser dependency in the quote browser module was isolated so both pages load without browser errors. The build and all 24 repository tests passed.

## JUnit app and commit binding

Codex used `gpt-6.2-sol` with Medium reasoning in turn `01a2d1c4-9ff5-7bd1-9346-a05f2546fbdd`. The build and all 24 repository tests passed locally. The binding test passed with a matching quote report and verified NO-GO for a passing report from the wrong app or commit. It also checked missing sidecars, changed XML and compatibility for unbound imports. The configured cart gate returned GO for matching evidence and exit 1 with `JUNIT_APP_MISMATCH` and `JUNIT_COMMIT_MISMATCH` in the corresponding negative runs.

The build and verification records identify the Codex models used during development (`gpt-6.2-sol` and `gpt-6.1-sol`). At runtime, HealSpec's optional live planner defaults to `gpt-5-mini` when `OPENAI_API_KEY` enables it and `HEALSPEC_OPENAI_MODEL` is unset. Offline runs use no live planner.

## Configured gates and offline regression transfer

Codex used `gpt-6.2-sol` with Medium reasoning for the transfer and verification in turn `01a2c587-d656-7532-bf06-25514aa31570`. The code came from transfer commit `55e27134bdc76b16cf402fe826bd731bb20186ce`. The build, all 23 tests, and all 30 harness records passed on Windows. The configured quote and cart gates both returned GO at 100/100 with passing Playwright checks. The original three-trial offline quote gate also returned GO at 100/100.

The Cloud audit identified the five-item cart tax draft and its source run `750cf929-432d-424d-8186-0bcd23a42735`. The reconstructed local draft matched the recorded SHA-256 fingerprint `8ded576e221ce17eed972ce1e360addb0ec715a9a5745413f39ca36c9d416418`. At transfer time the draft was in ignored local artifacts and the committed suite was empty. The subsequent approval added the five-item case.

| Isolated replay step | Result |
| --- | --- |
| Run the five-item missing-tax scenario before approval | GO at 100/100. The default profile does not probe that quantity. |
| Approve the fingerprint in a disposable copy and repeat | NO-GO at 55/100 with `REGRESSION_FAILURE`. The approved replay failed. |
| Restore tax and run the same approved case | GO at 100/100. The approved replay passed. |

GitHub Actions passed the Windows gate, Ubuntu gate, and Ubuntu configured-gates job on the transfer commit before the working branch was pushed. The working branch adds this evidence entry to the tested source. [Workflow run](https://github.com/vinnyclaret/HealSpec/actions/runs/52691017017)

### Five-item tax regression approval

The user approved fingerprint `8ded576e221ce17eed972ce1e360addb0ec715a9a5745413f39ca36c9d416418` on `work/configured-gates-regression`. Codex used `gpt-6.2-sol` with Low reasoning for turn `01a2c58e-b8bc-7f70-9f9a-2e2a3764a74c`. The approval added one offline case. Quote returned GO at 100/100, with no cart cases applicable. Cart returned GO at 100/100 with the approved case passing. The five-item missing-tax fixture returned NO-GO at 55/100 with `REGRESSION_FAILURE` and exit 1 even though Playwright passed.

## Policy journey in Playwright

Codex used `gpt-6.2-sol` with Medium reasoning, verified from the desktop thread metadata for turn `01a2c313-f0e5-7bf0-86b5-62b1efad4287`. The policy service and Playwright checks ran locally with synthetic records and no model calls. The browser walkthrough showed eligibility, the INR 8,500.00 quote, a declined payment with issuance disabled, a confirmed simulated payment, the issued policy, and the confirmation link. Playwright downloaded and parsed the confirmation and checked the application, quote, payment, and policy references.

| Scenario | Observed release verdict | Rule or proof |
| --- | --- | --- |
| Baseline | GO, exit 0 | Five Playwright checks, including the complete journey |
| Renamed Pay button | HEAL, exit 1 | Registered run failed on the locator, then all five checks passed with the proposed selector |
| Wrong payment amount | NO-GO, exit 1 | `PAYMENT_AMOUNT` |
| Ineligible applicant can quote | NO-GO, exit 1 | `ELIGIBILITY_BYPASS` |
| Concurrent retry creates two payments | NO-GO, exit 1 | `DUPLICATE_PAYMENT` |
| Issuance before or after a declined payment | NO-GO, exit 1 | `UNPAID_ISSUANCE` |
| Wrong payment amount plus renamed Pay button | NO-GO, exit 1 | `PAYMENT_AMOUNT` blocked a repair proposal |

The matrix checks that it leaves the registered test unchanged and that blocked cases have only the initial test run. The final matrix exited 0. [Policy Playwright matrix](../harness/tasks/c05d84d9-c93e-4943-be6d-83bbfd75ed26-complete.json)

An explicit `node scripts/policy-gate.mjs drift --apply` run in a disposable copy recorded Playwright exits `1, 0, 0` for the registered selector, proposed selector, and applied selector respectively. The only edit was `pay-premium` to `submit-premium` in the registered Playwright test. Policy JSON audits record decisions, commands, exits, and JUnit fingerprints under ignored local artifacts.

The repository regression suite exposed a Windows `EPERM` during concurrent Jira draft replacement. A bounded retry for transient Windows rename errors preserved atomic replacement. All 21 tests passed on rerun. [Failed test run](../harness/tasks/c9db4718-a959-4933-90d5-5e40b3df5808-complete.json) · [Passing rerun](../harness/tasks/29dde8b9-2908-4c8f-ba32-0ee25738f248-complete.json)

After the retry fix, the build, 28 harness records, three-trial offline quote gate at 100/100, and original quote Playwright suite also passed. [Build](../harness/tasks/b48608a2-5279-4246-ae14-784c5845da47-complete.json) · [Harness](../harness/tasks/71b69efd-a453-4f02-84a4-ca5d1cf84936-complete.json) · [Quote gate](../harness/tasks/434e4a90-f133-467b-87a6-d9616bc982c2-complete.json) · [Quote Playwright](../harness/tasks/8866576a-a0ac-4bc1-af51-486e1fedef91-complete.json)

## Final account-free release rehearsal

On 2026-12-29, Codex used `gpt-6.2-sol` with Medium reasoning, verified from turn `01a2c2e2-9ffe-7163-b714-d34120f7a6a8`. The implementation under test was `97113e43e1b495449c1011d3be0d2b98b1d9f6e1`. The local application checks and evaluator used synthetic data and no external integration accounts or model credentials. Task records created during the run and the in-progress documentation made the worktree dirty after the first check.

| Check | Observed result | Task record |
| --- | --- | --- |
| Harness and build | 26 phase events validated. TypeScript and dashboard build passed. | [Harness](../harness/tasks/589f96f2-b7f9-4e9b-b841-2608e6f9420f-complete.json), [build](../harness/tasks/737e54c1-238b-4b3d-8e06-5c307ea1c1b7-complete.json) |
| Repository tests | All 21 passed, including explicit repair approval, discovery bounds, and mock delivery and duplicate prevention. | [Tests](../harness/tasks/2c216bf8-8486-44d8-84fe-300d4202cc84-complete.json) |
| Offline gate | Three fresh baseline trials returned GO at 100/100 with 17.6 ms p95 and 0% HTTP errors. Release run `55da4d42-b03b-421b-8da2-1de15fb06ef6`. | [Gate](../harness/tasks/56f8feb4-1293-4f4b-bb32-57988f450285-complete.json) |
| PDF and Excel evidence | Discount bug returned NO-GO at 55/100 with expected exit 1. Cited `checkout-requirements.pdf` page 2 and `checkout-cases.xlsx` cell `Checkout!D7`. Release run `39cd6aac-bcef-457d-bb47-94c24885399b`. | [Evidence demo](../harness/tasks/62e3a009-0313-4bfd-bd63-487cb41ac884-complete.json) |
| Selenium in Edge | Baseline 2 passed, GO, run `6686d6a0-fd31-4663-9e58-ce2db21c70e2`. Drift 1 passed and 1 failed, NO-GO, run `30c4164a-14f0-4afd-b3f2-7354010529f7`. | [Selenium](../harness/tasks/b2ae7334-813c-4e3c-9dff-fec181a82df7-complete.json) |
| Playwright in Edge | Baseline 3 passed, GO, run `ce994a07-9269-4af2-8427-a80078b3f41e`. UI drift and incorrect HTTP 200 quote each had 2 passes and 1 failure and returned NO-GO, runs `151649b7-5af1-470e-bd59-1eb7c63bf142` and `f9164ad6-ac08-422c-918b-9d0cf9251a13`. The suite also covered invalid input returning HTTP 400. | [Playwright](../harness/tasks/e6c4afc9-3286-4c02-89ea-70a027bf0cf2-complete.json) |
| Native Appium on Android 11 | Baseline 2 passed, GO at 100/100, run `2e0e40d9-18f7-4ccd-bdae-a86b966aee35`. UI drift 1 passed and 1 failed, NO-GO at 90/100 with `EXTERNAL_TEST_FAILURE`, run `98e68a4c-d749-4e97-aaad-f4d671dd0ec3`. The recorded JUnit hashes matched both generated reports. | [Appium rerun](../harness/tasks/8e42f7d7-edc3-40c0-9c6a-8d80563aeeaa-complete.json) |
| Synthetic JUnit imports | Generic and Katalon fixtures returned GO, exit 0. Failed Appium fixture returned NO-GO, exit 1. | [Generic](../harness/tasks/9f8cb0d2-9bf6-4b16-82bf-1e1374047df9-complete.json), [Katalon](../harness/tasks/c53c9726-3b8c-4fc6-8321-0504323155d7-complete.json), [Appium fixture](../harness/tasks/c9ee0494-787a-42d4-adaf-6958dd5e663a-complete.json) |

The [initial Appium attempt](../harness/tasks/b8cde3b8-290a-4716-8886-bdcedb9e1152-complete.json) exited 1 when an Android System UI hang dialog took focus. The rerun started after rebooting the dedicated emulator and confirming the launcher was in focus. It completed with exit 0 and reproduced the expected baseline and drift verdicts.

The isolated offline evaluator passed three trials with gate verification and export enabled. All seven exported assertions passed through the offline provider directly. The Promptfoo CLI was outside this rehearsal. Pure UI drift produced HEAL. UI drift combined with ambiguity, injection, the API bug, or excess latency produced NO-GO and exit 1. A smoke check compared the baseline and bad release, returned the Excel citation in Spanish, and confirmed that a repeated Jira preview reused its receipt and still required explicit approval for delivery.

The Windows and Ubuntu jobs passed on the same implementation commit. [Workflow run](https://github.com/vinnyclaret/HealSpec/actions/runs/52577193284)

Edge exercised all 32 switch combinations on the live dashboard. One produced GO, one produced HEAL, and 30 produced NO-GO. The release digest downloaded and matched its HTML preview. The page fit 390 px and 1280 px viewports. Shared links restored the baseline and combined scenarios, and the copy fallback exposed the link when clipboard access was unavailable. [Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52566227184) · [Live dashboard](https://vinnyclaret.github.io/HealSpec/)

The [roadmap assessment](roadmap.md) records the remaining work. Katalon native execution and authenticated Jira, Rally, SharePoint and SMTP delivery remain unverified. Raw test XML and emulator logs stay in ignored local artifacts because they can contain machine metadata.

## Native Appium Android verification

Codex used `gpt-6.2-sol` with High reasoning, verified for turn `01a2c206-bcdf-7e43-93e3-78d0c8067700`. This task began at `27ece87`.

A user-local setup installed Appium 4.1.0, UiAutomator2 10.13.2, OpenJDK 17.0.21.1, Appium Python Client 6.8.3, and pytest 9.0.2. The loopback Appium server reported ready and loaded UiAutomator2. Driver diagnostics confirmed Java and identified the missing Android SDK, ADB, and emulator. Java and Python fixture syntax checks and Node runner syntax checks passed.

The [synthetic Appium import](../harness/tasks/c8f4043f-29cc-4da2-af5f-be6ad8cfcaa4-complete.json) returned NO-GO with `EXTERNAL_TEST_FAILURE` and exit 1 as expected. [All 21 repository tests passed](../harness/tasks/ad4bc99d-80d2-479f-87d5-6e765a7cc55c-complete.json).

After the user approved the Android SDK terms, Codex used `gpt-6.2-sol` with High reasoning for the SDK installation in turn `01a2c20e-b326-7d20-9354-82121fdda52a` and the native run in turn `01a2c2aa-f74a-7dc2-8bc9-aa64d5810750`. The [native task record](../harness/tasks/ce75a66a-45f8-4ba8-8234-a53d90502fcc-complete.json) shows `node scripts/appium-demo.mjs` completed with exit 0.

Android Emulator 37.3.10.0 booted a dedicated Android 11 AOSP image (API 30, x86_64) on Windows using WHPX. Build-Tools 35.0.0 compiled and signed the disposable checkout APK. Appium drove the native UI through UiAutomator2 and pytest generated the JUnit XML. The baseline tap returned INR 8,500.00 through the host's local quote API. The drift test reported the absent `quote-submit` accessibility ID.

| Scenario | Native Appium result | pytest exit | Imported HealSpec result | Gate exit | Release run ID |
| --- | --- | --- | --- | --- | --- |
| Baseline | 2 passed | 0 | GO at 100/100 | 0 | `7bcc13d8-e1ff-408b-8ce0-c606e50c1696` |
| UI drift | 1 passed, 1 failed with a locator signal | 1 | NO-GO at 90/100 with `EXTERNAL_TEST_FAILURE` | 1 | `482e0e8f-871f-45df-801e-4616cb716052` |

The original JUnit files and imported records matched SHA-256 fingerprints. Baseline was `286dcbc54f3daa2cd62ba05be3b6b2f717ef8045f0982f7a15407bc9d85958f4` and drift was `107931926507f1613235babfffbbc472bb0228e39d8a3287d436cdc5bc2a1da1`. The blocked run applied no repair. Raw reports and emulator diagnostics remain in local storage because they can include hostnames and machine paths. The run used no external accounts.

## Native Playwright, API checks and JUnit imports

Codex used `gpt-6.2-sol` with High reasoning, verified from turn `01a2c19a-b71f-7010-871a-89c9c5f538b4`. This task began at `c64f286`. Playwright Test 1.66.1 ran in headless Edge 159.0.4402.78 on Windows. The same suite checked the checkout button, the correct API quote, and HTTP 400 for invalid input.

| Scenario | Playwright | HealSpec | Release run ID |
| --- | --- | --- | --- |
| Baseline | 3 passed, exit 0 | GO at 100/100, exit 0 | `72c29949-6426-43d1-b279-c537c092a05c` |
| UI drift | 2 passed, 1 missing-locator failure, exit 1 | NO-GO at 90/100, exit 1 with `EXTERNAL_TEST_FAILURE` | `2dabea92-75e6-411c-9360-a36aa17544d9` |
| Discount bug | 2 passed, 1 wrong quote on HTTP 200, exit 1 | NO-GO at 55/100, exit 1 with `CONTRACT_DRIFT` and `EXTERNAL_TEST_FAILURE` | `ade74027-7dab-4613-a190-e346458931fd` |

The gate's recorded fingerprints matched the generated XML. Baseline was `0dc1df72901bddb4711c7c04a357f215cdb973d24a683979085717f8daf90e55`, UI drift was `b91f0898439b43516a62eae0b82cfd7946424bfc6227b5a1dda7ca73a17ef809`, and the discount bug was `e458ea8e23d5e55c182351addb18fe59a4fd25041d5578fdcfeff4f358e35331`. The browser reports are local ignored artifacts.

| Check | Task completion record | Exit |
| --- | --- | --- |
| Native Playwright and all three gate imports | [Record](../harness/tasks/33381603-d3cc-4a97-8ded-dea7eb267679-complete.json) | 0 |
| Native Selenium rerun after sharing the import verifier | [Record](../harness/tasks/2b130d63-af49-4776-bdfd-2751fc7d6aa2-complete.json) | 0 |
| Synthetic Appium report, NO-GO as expected | [Record](../harness/tasks/de2bbd81-629e-42b9-a80e-1e45fcba3d64-complete.json) | 1 |
| Generic JUnit report, GO | [Record](../harness/tasks/f1294730-a588-4a9c-ab57-59cec67ea4ab-complete.json) | 0 |
| Build | [Record](../harness/tasks/9a86dbea-2e94-4f4a-b35f-96a4a6075292-complete.json) | 0 |
| 21 repository tests | [Record](../harness/tasks/3176ea83-c8aa-4777-a50d-e289bc7c03f7-complete.json) | 0 |

Appium was verified at the import layer using the synthetic fixture. Native mobile execution is unverified because no Appium driver and device or emulator were configured. No external accounts were used.

Implementation commit `b43a87ad9c0aa966e6abfb2c0afc8dc09da10802` passed the [Windows and Ubuntu gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52532205445) and [Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52532204279). The native browser checks above ran locally.

## Native Selenium and JUnit verification

Codex used `gpt-6.2-sol` with High reasoning, verified for turn `01a2c16c-3d9e-75d0-9be0-3e09b2ad22d2`. This task began at `93f13d8`. The [task record](../harness/tasks/6a998a3b-9bd9-4d34-9868-16f80d5b99b7-complete.json) captures `node scripts/selenium-demo.mjs` and its exit code 0.

On Windows, Selenium 4.44.0 drove headless Edge 159.0.4402.78 against the synthetic checkout. pytest 9.0.2 generated both JUnit reports. The smoke check imported each through `gate --offline --runner selenium --junit FILE`, adding `--scenario DRIFT_UI` for the drift run. Jira and Katalon credentials were unnecessary.

| Scenario | Browser result | pytest exit | HealSpec result | Gate exit | Release run ID |
| --- | --- | --- | --- | --- | --- |
| Baseline | 2 passed | 0 | GO at 100/100 | 0 | `fda2ad3a-bc7b-4525-b65e-77c3afd97e63` |
| UI drift | 1 passed, 1 failed with `NoSuchElementException` | 1 | NO-GO at 90/100 with `EXTERNAL_TEST_FAILURE` | 1 | `35d47a67-9d26-4447-b38e-6097da42bdbb` |

The imported SHA-256 values matched the original XML. Baseline was `fb68314123f587739425151827ff9f09e4eae8d45490939a636bdc55437008ce` and drift was `20821458d05ef3d8212a14f522d2cffd7405e00b6e3522039393b2e61b28ffed`. The drift report records one locator signal and no repair. Raw reports remain in the local ignored artifacts directory because browser diagnostics can contain hostnames and machine paths.

## Roadmap workflows

This task used `gpt-6.2-sol` with High reasoning, verified from Codex metadata for turn `01a2c15b-14fc-7841-b688-aa63a246a0ff`. It began at revision `b479f92`.

- Controlled discovery followed approved links in a loopback test. The test checked depth and request limits, rejected redirects and recorded a blocked page without quoting its contents.
- Synthetic Selenium and Katalon JUnit reports entered the release gate. The failed Selenium report returned NO-GO at 90/100 with `EXTERNAL_TEST_FAILURE`. The passing Katalon fixture returned GO. The native Katalon and Selenium execution environments were not used.
- The CLI smoke checks exercised discovery, history, comparison, Spanish report help, Jira delivery preview and rejection of an unapproved send. The documented test filename exposed a registration bug with dotted names. It was fixed and the smoke check passed on rerun. Automated checks also verified English and Tamil answers and source references.
- Synthetic delivery tests covered Jira and Rally issue reuse, SharePoint and SMTP payloads, fingerprint approval, duplicate prevention, timeout reconciliation and credential exclusion. The HTTP client was checked against mocked responses. Live destinations and SMTP account settings are unverified. No external issue, file or email was delivered.
- Edge verified that shareable links restore combined and baseline scenarios, that the copy fallback works, and that the dashboard fits the 390 px viewport.

| Check | Task completion record | Exit |
| --- | --- | --- |
| Build | [Record](../harness/tasks/e7fc8f1d-f12f-41c6-8eea-29aa5e2e3840-complete.json) | 0 |
| 21 automated tests | [Record](../harness/tasks/1b896be9-dcf5-49c1-b2e3-874a13ec8139-complete.json) | 0 |
| Offline baseline gate, GO at 100/100 | [Record](../harness/tasks/865ba904-5933-4798-a1dd-29a77e139f42-complete.json) | 0 |
| Katalon JUnit fixture | [Record](../harness/tasks/6a1b9ffb-2212-4d98-9d37-acbb3892c642-complete.json) | 0 |
| Selenium JUnit fixture, NO-GO as expected | [Record](../harness/tasks/24883846-289d-4532-a650-bb2ae87788bc-complete.json) | 1 |

Implementation commit `6605fe6e38590c4a626f354b926ec3b7c8ad939e` passed the [Windows and Ubuntu gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52504184296) and [Pages deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52504174958). On the deployed dashboard, Edge verified all 32 switch combinations, the share-link round trip, 390 px and 1280 px layouts, and a downloaded HTML digest that matched the preview.

## Offline PDF and Excel evidence retrieval

This task used `gpt-6.2-sol` with High reasoning, verified from Codex metadata for turn `01a2c09d-a73f-75d2-bf57-46b213273413`. It began at revision `d50152a`.

`npm run gate -- --offline --trials 3 --no-cache --scenario BUG_API --evidence` returned NO-GO and exit 1. The JSON report and HTML digest cite the synthetic requirement at `fixtures/evidence/checkout-requirements.pdf`, page 2, and the expected result at `fixtures/evidence/checkout-cases.xlsx`, `Checkout!D7`. The JSON includes a SHA-256 fingerprint for each source. The integration test also verified that a missing PDF is reported and the Excel citation remains available. Rules without supporting text are labeled explicitly.

| Check | Task completion record | Exit |
| --- | --- | --- |
| Build | [Record](../harness/tasks/fa4534a5-2858-4bad-9c9c-422249583a7b-complete.json) | 0 |
| 16 tests | [Record](../harness/tasks/7f66b852-52b4-4f81-9ef0-1223ee6d8413-complete.json) | 0 |
| Offline baseline gate, GO at 100/100 | [Record](../harness/tasks/f61e3a18-c533-4bb7-968e-ecc9bb2c8301-complete.json) | 0 |
| Document evidence demo, NO-GO as expected | [Record](../harness/tasks/85bccf11-ea06-4f85-b7dd-5088a8903ec5-complete.json) | 1 |

The journal also preserves two failed test runs from development. The first expectation omitted the generated LOW_CONFIDENCE rule. The second exposed the Windows path separator requirement for PDF.js font resources. Both were corrected before the successful rerun.

Implementation commit `cec88aa32cbb5602565008c114e34cdbabd7c359` passed the [Windows and Ubuntu gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52471078700) and [Pages build and deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52471077631).

## Synthetic Jira preview milestone

This task used `gpt-6.1-sol` with Medium reasoning, verified against Codex thread metadata for turn `01a2c07f-9739-71d0-bb2c-4d1040dc33d7`. It began at revision `715079b`.

`npm run jira:preview -- --run RUN_ID --project SYN` generates a local Jira-shaped request from a failed release report. Stable draft identities include project, application and sorted failure rules. Atomic per-run evidence receipts preserve concurrent runs and make retries idempotent. Repeated previews are snapshots of the available receipts. Raw findings, test output and application URLs are omitted from payloads.

All 15 tests passed, including concurrent grouping, repeat-run evidence counts, project/application/rule separation, invalid input rejection, passing-release rejection, normal CLI preview and rejected delivery flags. The build passed and the three-trial offline gate returned GO at 100/100.

| Check | Task completion record | Exit |
| --- | --- | --- |
| Build | `harness/tasks/252879e0-b650-4e45-8685-6c207241bacd-complete.json` | 0 |
| 15 tests | `harness/tasks/a9285f5f-de46-4b09-9999-5de5cee4bee6-complete.json` | 0 |
| Offline gate | `harness/tasks/2beaf3c5-6ba5-40bd-92a0-01a8e4b82bd1-complete.json` | 0 |

Previews are local synthetic artifacts. Every preview declares that delivery requires approval. A Jira account and live delivery transport have not been configured or verified. Duplicate prevention is local and does not query existing Jira issues. A future sender must validate project metadata and require explicit approval before sending the reviewed payload. The preview description follows the Jira Cloud document shape. [Jira create-issue reference](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-post)

Implementation commit `4a5874c919efe1fbd52e60729a8315a2299109cf`, authored and committed by Vinny Claret, passed the [Windows and Ubuntu gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52465545906) and [Pages build and deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52465544406).

## Application registration and task logging

Implementation used `gpt-6.1-sol` with High reasoning, verified from Codex thread metadata for turn `01a2c076-9011-79f1-8e61-ee004102a6ad`. The work began at revision `512a02b`.

The quote-v1 adapter registers an authorized origin and a guarded workspace Node test. Integration checks exercised registration through the CLI, dry-run preservation, explicit apply with exits 1 → 0 → 0, registered diff validation, a passing application gate, and blocked repairs for contract, latency, injection and ambiguity failures. The adapter targets the published synthetic quote contract and canonical markup. Proposed-source tests run standalone through Node stdin.

All 14 tests passed. The build passed. The offline three-trial gate returned GO at 100/100. These checks ran through `scripts/task.mjs`, which wrote create-only start/completion records under `harness/tasks/`. Records contain actual command exit codes, model and reasoning settings, the source turn, Git revision/dirty state and a source fingerprint. Earlier passing runs remain in the task journal. The latest implementation checks are:

| Check | Completion record | Exit |
| --- | --- | --- |
| Build | `harness/tasks/2fad8b3e-1575-4cbf-ad77-055511e4c309-complete.json` | 0 |
| 14 tests | `harness/tasks/52590c8e-c8c3-4601-bfcd-0c367a2c9b39-complete.json` | 0 |
| Offline gate | `harness/tasks/01499919-108b-4d1f-8fa3-8d5b223c7779-complete.json` | 0 |

The task runner's model fields are caller-supplied and cite a verifiable Codex turn. Omitted settings remain unverified. An isolated regression confirmed that a failing check records and returns exit 1. Source fingerprints describe the pre-command workspace and exclude the task journal itself.

Commit `d682d03cdfc5e761d53b0b8b4a83516b3a5b8790`, authored and committed by Vinny Claret, passed the [Windows and Ubuntu gate](https://github.com/vinnyclaret/HealSpec/actions/runs/52464581271) and [Pages build and deployment](https://github.com/vinnyclaret/HealSpec/actions/runs/52464562044).

## Task model provenance

The following settings were verified from Codex session `turn_context` records matched to the user task in each turn. Times are UTC turn start times. The records establish the selected Codex model and reasoning setting. They do not establish a separate model invocation for each shell command or test.

Session A is `01a2b8be-d866-7780-aa07-dc332fa2278b`. Session B is `01a2b8e2-5c26-7550-8f39-dd5f6e73ab1d`. Source transcripts remain local to Codex. This document contains the verified metadata and source identifiers.

| UTC start | Task | Codex model | Reasoning | Source turn |
| --- | --- | --- | --- | --- |
| 2026-12-27 18:24 | Initialize Git | `gpt-6.2-sol` | Medium | A / `01a2b8be-ed6d-7ac1-833f-9c686f8b62b3` |
| 2026-12-27 18:30 | Original v1.0 implementation, hardening and local verification | `gpt-6.2-sol` | High | A / `01a2b8c4-6ebe-7e12-8dfa-b08429451565` |
| 2026-12-27 19:03 | Read-only audit, privacy scan and negative gates | `gpt-6.2-sol` | Medium | B / `01a2b8e2-9bea-7761-8a3a-07177d467bc0` |
| 2026-12-27 19:25 | Release checklist guidance | `gpt-6.2-sol` | Medium | B / `01a2b8f6-b0a8-7973-a76f-11d52fa7a9a1` |
| 2026-12-27 19:28 | Explain which chat to use | `gpt-6-luna` | Low | B / `01a2b8f9-a546-7f42-87f2-66abc5e1bc8b` |
| 2026-12-27 19:29 | Clarify shared repository context | `gpt-6-luna` | Low | B / `01a2b8fa-8040-7773-a9df-fd064c2891c1` |
| 2026-12-27 19:29 | Baseline checks and initial local commit `688693b` | `gpt-6.2-sol` | Medium | B / `01a2b8fb-12cd-7220-9820-965d979f4628` |
| 2026-12-27 19:31 | GitHub repository setup guidance | `gpt-6.2-sol` | Medium | B / `01a2b8fc-8db2-7143-97ec-a6ac6a9141a3` |
| 2026-12-29 05:42 | Repository description | `gpt-6.2-sol` | Medium | B / `01a2c051-f8f2-7790-9e3d-3a4e851a3681` |
| 2026-12-29 05:43 | Connect GitHub remote and attempt push, blocked by HTTP 403 | `gpt-6-luna` | Medium | B / `01a2c052-ffaf-7e11-94c7-1814d91fd18d` |
| 2026-12-29 05:45 | GitHub authentication guidance | `gpt-6-luna` | Medium | B / `01a2c055-136b-75c1-bf00-c9bee2d5ae76` |
| 2026-12-29 05:49 | Set author to Vinny Claret and amend baseline to `c977b90` | `gpt-6-luna` | Medium | B / `01a2c058-845f-7573-85ce-57f8186ef612` |
| 2026-12-29 05:49 | Successful baseline push and Windows/Ubuntu gate verification | `gpt-6-luna` | Medium | B / `01a2c059-1efb-7d03-99a6-8948e175231c` |
| 2026-12-29 05:52 | Pages deployment `2df2afd` and live switch/download checks | `gpt-6.2-sol` | Medium | B / `01a2c05b-702f-7f61-9c7d-6f1126faead3` |
| 2026-12-29 05:58 | Final review, fixes `f8c0d6e`, hosted/live checks and evidence commit `ff2ae0b` | `gpt-6.3-astra` | High | B / `01a2c060-9010-7200-8d4e-5d3aa12dcaea` |
| 2026-12-29 06:06 | Audit evidence and model logging coverage | `gpt-6.1-sol` | Medium | B / `01a2c068-3584-7e61-ab9c-4fb345af59f9` |
| 2026-12-29 06:11 | Verify task provenance, update this pack and discuss next roadmap | `gpt-6.1-sol` | Medium | B / `01a2c06c-92e9-74b3-93d5-1e5f30fd4a93` |

### Verification boundaries

- The original build turn covers phases 0–5. Per-phase model settings are unverified because the harness events contain phase and evidence fields without model metadata.
- Any model use outside these two sessions is unverified.
- Node, npm, Edge and GitHub Actions execute the application checks. The model column identifies the Codex assistant directing the task.
- Application release evaluations used the deterministic offline provider. The Responses API tests used a mocked transport. A live application model invocation and its provider-side reasoning setting are unverified.
- The model table was backfilled from existing turn records during the provenance task. It was not recorded contemporaneously for every historical task.
- No new application tests were run for this documentation update. The staged Markdown and Git author/committer are checked before commit.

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

## v1.1 Intake implementation

The Intake CLI, browser request form, and Playwright adapter were implemented in the isolated `feat/intake-onboarding` worktree. Verification used Node 22 on Windows with synthetic loopback fixtures. No runtime model or API key was used. Codex assisted implementation. The exact development model build and reasoning effort were not independently verified for this turn.

| Check | Exit | Observed result |
| --- | --- | --- |
| `npm run build` | 0 | Strict TypeScript and the static dashboard built. |
| `npm test` | 0 | All 26 existing tests passed. |
| `npm run intake:verify` | 0 | Both modes drafted deterministic plans. Missing approval, fingerprint mismatch, and changed source bytes blocked handoff or verification. The approved Playwright suite gave GO (0), HEAL (1 then 0), and NO-GO (1) in separate runs. The spec bytes stayed identical. |
| Local Playwright onboarding smoke | 0 | Both request modes previewed successfully, the case request downloaded, remote HTTP was rejected, and no uncaught page errors occurred. |
| `npm run gate -- --offline --trials 3 --no-cache` | 0 | The existing release gate returned GO at 100/100 with zero HTTP errors. |

The CI verification uses the existing Chromium setup and runs the synthetic Intake check against a local server. The local run did not exercise the hosted workflow.

### Headed Intake handoff and browser failure checks

Headed Chromium ran with 400 ms slow motion at 1280×800 and 390×844. Both onboarding modes previewed and downloaded requests. The wizard recorded zero HTTP responses at or above 400, failed requests, uncaught page errors, dialogs, and console warnings or errors. HTML-shaped CSV and Markdown inputs remained escaped in the review plan. A changed source invalidated its approval.

The generated specs now check HTTP responses at or above 400, uncaught page errors, and unexpected dialogs, including when a locator assertion fails. Both headed handoff runs exited 0 overall and reproduced these individual Playwright results.

| Synthetic case | Gate outcome | Playwright exit sequence at both sizes |
| --- | --- | --- |
| Passing original spec | GO | 0 |
| Locator drift with a verified alternate | HEAL | 1 → 0 |
| Wrong expected text | NO-GO | 1 |
| Injected HTTP 404, uncaught exception, or dialog | NO-GO for each | 1 each |

The passing runs had zero HTTP errors, uncaught exceptions, and unexpected dialogs. The spec bytes remained unchanged after the gate runs. Verification used synthetic loopback fixtures and required no model or API key.
