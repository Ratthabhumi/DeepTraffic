# Project status

As of 23 December 2026. DeepTraffic has two separate tracks. Their numbers must not be merged or compared directly, because they measure different things in different places.

| Track | Measures | Status |
|---|---|---|
| A. US benchmark (Release 1, [PR 1](https://github.com/Ratthabhumi/DeepTraffic/pull/1)) | Vehicles per hour on I-94 | **CONDITIONAL GO** as a demo. Not merged, not deployed |
| B. KMITL-area research | Speed of tracked vehicles on local roads | **CONDITIONAL GO** for one model trial |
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
| Does machine learning add value? | Unknown. Nothing has been trained. About 61% of the remaining squared error is sampling noise |
| Are the ranges trustworthy? | Overall yes. Less so in December, at night and in hours with few vehicles |
| Can it be demonstrated? | As a replay of 2024-2025 with its limits shown. Not as a live service |

## Still exploratory

All of 2024-2025 was inspected before the experiment, so these results are retrospective. The 2026 archive should be the final test, scored once.

## Not done

- XGBoost and FCNN on this target.
- The UTD19 and PEMS-BAY benchmarks.
- A page for Track B, Linux and host tests, and tests with 5 to 8 people.

## Owner actions, in order

1. Review and merge [PR 2](https://github.com/Ratthabhumi/DeepTraffic/pull/2) with **Create a merge commit**. A squash makes the later PRs conflict.
2. Point [PR 3](https://github.com/Ratthabhumi/DeepTraffic/pull/3) at `main`, review it and merge it the same way. Then do the same for the baseline PR.
3. Decide whether to run the one model trial.
4. Track A steps are listed in PR 1. That branch has an older copy of this file; keep this version when they meet.
