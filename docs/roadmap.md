# Roadmap interfaces

| Interface | Available workflow |
| --- | --- |
| Rally, Jira, SharePoint and SMTP | Local preview, explicitly approved delivery, per-run deduplication and reconciliation. Live service checks require configured accounts. |
| PDF and Excel retrieval | Offline rule lookup from synthetic sources with page and cell citations. |
| Controlled application discovery | Follow approved paths linked from a registered origin within set depth, request and response limits. |
| Selenium and Katalon migration | Native Selenium smoke check verified in Edge and imported through the gate as JUnit XML. Katalon import verified with synthetic JUnit XML. |
| Playwright, Appium and other frameworks | Playwright browser and API checks and a native Appium checkout run on Android 11 verified with JUnit imports. Other compatible JUnit reports can provide external test evidence. |
| Multilingual assistant | Ask about saved release reports in English, Spanish or Tamil with offline answers and evidence references. |
| Run history and sharing | List and compare saved runs. Copy a dashboard link that restores the selected synthetic scenarios. |

## Remaining work after the local release rehearsal

Every roadmap area has a usable local workflow. Live Jira, Rally, SharePoint, and SMTP verification requires approved destinations and credentials. Katalon is covered at JUnit import level. Native Katalon execution and project migration remain open.

The local `policy-v1` demo now provides a second verified contract spanning eligibility, quote, payment, and issuance. Its dedicated Playwright verifier can propose and, with explicit approval, apply a change to the registered Pay selector. The generic registration and discovery workflows still use the quote contract and canonical controls. A declarative contract and test registration format remains open.

Imported JUnit reports carry a fingerprint, but the gate does not require proof that the report was generated for the same application and commit. Bind future imports to the tested revision and target so stale reports can be identified. A single verification command should also collect the browser, emulator, and CLI outcome records into one portable evidence bundle.

PDF and Excel search currently reads two fixed, rule-tagged synthetic sources. The multilingual assistant answers supported questions from saved reports. Broader document registration and search are follow-on work.
