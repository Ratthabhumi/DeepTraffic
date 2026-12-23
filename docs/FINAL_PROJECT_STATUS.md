# Project status

As of 23 December 2026. DeepTraffic has two separate tracks. Their numbers must not be merged or compared directly, because they measure different things in different places.

| Track | Measures | Status |
|---|---|---|
| A. US benchmark (Release 1, [PR 1](https://github.com/Ratthabhumi/DeepTraffic/pull/1)) | Vehicles per hour on I-94 | **CONDITIONAL GO** as a demo. Not merged, not deployed |
| B. KMITL-area research | Speed of tracked vehicles on local roads | **CONDITIONAL GO** as a replay of 2024-2025 |
| KMITL production service | | **NO-GO** |

The CO₂e scenario calculator belongs to Track A. Speed alone cannot give emissions.

## Track B: verified

- 24 months of iTIC data match the publisher's checksums.
- The target weighs each vehicle equally and uses only points matched to main local roads ([spec](data/FINAL_ITIC_TARGET_SPEC.md)).
- 96.5% of hours are usable, but a typical hourly value has a sampling error of 3.7 km/h ([quality](data/FINAL_ITIC_QUALITY_REPORT.md)).
- A weekday-hour average beats a constant by 0.79 km/h one day ahead, and its 90% range covers 89.1% of test hours ([results](experiments/LOCAL_SPEED_BASELINE_RESULTS.md)).

## Answers

| Question | Answer |
|---|---|
| Is the target defensible? | Yes, as the speed of moving tracked vehicles. No, as the speed of all traffic |
| Is a baseline useful? | Yes, modestly |
| Does machine learning add value? | It beats the fixed average by 8% (FCNN) and 7% (XGBoost). A one-line rule that follows the recent speed level does as well, so a neural network is not shown to be needed ([trial](experiments/LOCAL_SPEED_MODEL_TRIAL.md)) |
| Which forecast is used? | The FCNN, by rules fixed before training, shown beside the weekday-hour average |
| Are the ranges trustworthy? | For the FCNN: 90.4% of test hours, and 89.4% or more in every month. Less so at night (87.8%) and in hours with 5-9 vehicles (81.2%) |
| Can it be demonstrated? | As a replay of 2024-2025 with its limits shown. Not as a live service |

## Still exploratory

All of 2024-2025 was inspected before the experiment, so these results are retrospective. The 2026 archive should be the final test, scored once, comparing the average, the FCNN and the level rule.

## Not done

- The UTD19 and PEMS-BAY benchmarks.
- A page for Track B, Linux and host tests, and tests with 5 to 8 people.

## Owner actions, in order

1. Review and merge [PR 2](https://github.com/Ratthabhumi/DeepTraffic/pull/2) with **Create a merge commit**. A squash makes the later PRs conflict.
2. Point [PR 3](https://github.com/Ratthabhumi/DeepTraffic/pull/3) at `main`, review it and merge it the same way. Then do the same for the baseline PR.
3. Merge [PR 1](https://github.com/Ratthabhumi/DeepTraffic/pull/1) when ready. It has an older copy of this file: keep this version, which already holds the Release 1 facts below.
4. Then follow the Release 1 steps below.
5. When the 2026 iTIC archive appears, score it once.

## Track A: Release 1 facts

From the status file in PR 1, 22 December 2026.

- **Works:** a one-hour-ahead forecast with a 90% range on US I-94 data, compared with normal traffic, in Thai and English; four models compared with one test evaluation; a separate CO₂e scenario calculator with Thai emission factors; a checker for a future KMITL file.
- **Tested on Windows:** clean install, automatic tests, reproduced results and first start. The checker was tested with made-up files only. Two people tried earlier versions.
- **Not tested:** the current page with 5 to 8 users, Linux, macOS, a physical phone, a public host, and the checker with a real OPRE file.
- **Blocked by data access:** campus vehicle counts, and any campus forecast or CO₂e figure built on them. It is not known whether OPRE's VGAD system can export hourly counts.
- **Owner steps:** send the OPRE request, approve and publish the demo, test with 5 to 8 new people, and follow the acceptance checklist when a file arrives. The documents are in PR 1.
