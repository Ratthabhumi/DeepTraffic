# Project status

> **Update, 23 December 2026.** The browser app in `web/` is built and checked but not published. See [`WEB_APP.md`](WEB_APP.md). The rest of this page describes Release 1.

As of 22 December 2026.

| Question | Answer |
|---|---|
| Is Release 1 ready to merge? | **CONDITIONAL GO.** Working and checked, as a US benchmark demo with the limits below |
| Is it ready to deploy? | **CONDITIONAL GO.** Prepared, but never run on Linux or on a host. Finish the [checks after publishing](DEPLOYMENT_RECOMMENDATION.md) before sharing the link |
| Is KMITL production ready? | **NO-GO.** There is no KMITL data, so there is no KMITL model |

## Implemented

- One-hour-ahead forecast with a 90% range on US I-94 data, compared with normal traffic, in Thai and English.
- Four models compared on a time-ordered split, with one test evaluation.
- A separate CO₂e scenario calculator with Thai emission factors.
- A checker that turns a future KMITL file into a data quality report.

## Tested

- Clean install, automatic tests, reproduced results and first start on Windows ([audit](RELEASE_1_AUDIT.md)).
- The data checker, with made-up files only.
- Two people tried earlier versions of the page.

## Not tested

- The current page with users. The plan for 5 to 8 people is in [`user_validation.md`](user_validation.md).
- Linux, macOS, a physical phone and a public host.
- The data checker with a real file from OPRE.

## Blocked by data access

Everything specific to KMITL: the data quality report, local models, local accuracy and coverage, and any campus CO₂e figure. It is not known whether OPRE's VGAD system can export hourly counts. If it cannot, Release 1 stays a US benchmark, and the [fallback plan](OPRE_DATA_REQUEST_DRAFT.md) applies.

## Owner actions, in order

1. Fill in and send the [OPRE request](OPRE_DATA_REQUEST_DRAFT.md). This has the longest wait and does not depend on the rest.
2. Review and merge [PR 1](https://github.com/Ratthabhumi/DeepTraffic/pull/1).
3. Approve and publish the demo on Streamlit Community Cloud.
4. Test the page with 5 to 8 new people.
5. When a file arrives, follow the [acceptance checklist](KMITL_DATA_ACCEPTANCE_CHECKLIST.md) before any model work.
