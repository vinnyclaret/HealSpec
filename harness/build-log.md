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
