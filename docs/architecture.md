# Architecture

`demo-app/` owns the synthetic server and scenario fixtures. `src/triage/` classifies observations using the independent probe expectation and passes findings to `src/core/scorer.ts`. The CLI runs a loopback server and uses actual HTTP evidence. `dashboard/` imports the same pure classifier, scorer, diff builder and digest renderer. Web hosting needs only `dist/site/`.

`src/evals/` validates JSONL, requests a tool proposal and grades selection, input and quote output. The quote action dispatches only to the local demo with validated numeric inputs. Adversarial fixture text and secret-shaped input are blocked before network calls. The live provider uses native fetch with a timeout and `store: false` on the Responses API. It requests a plan without registering tools. The provider never interprets API output as executable code. [OpenAI Responses prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering?api-mode=responses)

`src/alm/` implements `AlmAdapter` for local story US-101. The story and sorted failing rule IDs define a stable failure signature. Each matching failure creates its own run attachment under the same defect directory. The HTML digest escapes all fixture text and the dashboard previews it in a sandboxed iframe.

Audit JSON records the command, argv, working directory, supplied loopback URL, exit status, candidate rationale and report time. The targeted child process receives only the loopback URL and Windows system root if required. The apply lock serializes cooperating invocations. File checks reject links and traversal, and report files are written with temporary siblings followed by rename.

The only development packages are `typescript` for strict checks and compiling browser modules, and `@types/node` for Node 22 type declarations. Runtime code uses Node and browser built-ins. Promptfoo is an optional external CLI for using the export. [Promptfoo JavaScript provider](https://www.promptfoo.dev/docs/providers/custom-api/)

The trusted repository hook in `.codex/hooks.json` calls `scripts/pre-tool-guard.mjs`, which blocks obvious destructive shell commands. OS sandboxing is the security boundary. Codex requires project and hook trust. The hook works from repository subdirectories by resolving the Git root. [Codex hooks](https://developers.openai.com/en/docs/hooks)

The PR gate runs offline on Ubuntu and Windows and writes a job summary. The optional review job runs only for manual or `codex-review` label events authorized by the comma-separated `CODEX_REVIEW_ALLOW_USERS` repository variable. Add the OpenAI secret in the repository before enabling the job. It checks out the trusted default branch, downloads PR changes as text, and uses `drop-sudo` and the `:read-only` profile. Output is uploaded as a review artifact. Use `ubuntu-latest` because Windows runners lack sandbox support for this action. [Codex Action inputs](https://github.com/openai/codex-action/blob/main/action.yml)
