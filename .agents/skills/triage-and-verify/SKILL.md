---
name: triage-and-verify
description: Classify HealSpec checkout failures, inspect locator-only proposals, and collect evidence from the registered test. Use for synthetic checkout drift and release-gate investigations in HealSpec.
---

# Triage and verify

1. Run `npm run triage -- --scenario NAME` from the repository root. Use `npm run gate -- --offline --no-cache` to include the eval gate.
2. Check the hard gates and candidate margin against [triage rules](references/triage-rules.md). Stop patch work on any blocking finding.
3. Validate a captured standalone diff with `node .agents/skills/triage-and-verify/scripts/validate-diff.mjs path/to/locator.patch`. The validator expects the exact one-line patch format.
4. Apply only when explicitly requested, using `npm run triage -- --scenario DRIFT_UI --apply`. Inspect the JSON report for the baseline, proposed source and post-apply test commands and exit codes.

For an explicitly registered application, use `--application` on triage or gate. Add `--application` after the patch path when validating its diff. The registry identifies the sole editable test. Apply still requires explicit `--apply`.
