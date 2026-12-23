# Dataset recommendation

**Decision: CONDITIONAL GO.** The iTIC probe archive can support an experiment on hourly average speed near KMITL, on a narrower target than first proposed. A simple baseline may be hard to beat.

Checked on 2026-12-23 over the full 24 months (2024-01 to 2025-12). Evidence is in [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md). No model was trained and Release 1 was not changed.

## Selections

| Question | Choice | Main weakness |
|---|---|---|
| Thailand traffic forecasting | **iTIC probe archive**: 108 monthly files (2017-2025), CC BY 4.0, no form | Raw GPS points from about 4,000 vehicles; speed only |
| Bangkok traffic forecasting | **iTIC probe archive**, checked here only for Lat Krabang. TomTom Bangkok is the only ready-made city-wide series | iTIC coverage elsewhere in Bangkok is unmeasured. TomTom has 181 days and no stated licence |
| Vehicle counts | **UTD19, Lucerne**: 158 detectors, 3-minute flow, all of 2015. For Thai context, Highways plaza counts at Lat Krabang | Lucerne is Swiss, a third of its readings are flagged, licence is non-commercial. Plaza counts are monthly |
| Deep-learning benchmark | **PEMS-BAY**: 325 sensors, 5-minute steps, almost no gaps | Speed only, California freeways |
| KMITL-area average speed | **iTIC, local roads in the KMITL box, motorway removed** | See the next section |

No public Thai source with hourly vehicle counts was found among the sources inspected.

## Can iTIC support a KMITL-area speed experiment?

Yes, if the claim stays modest.

**What passed.** 98.4% of hours have at least 5 moving vehicles in the box, and the worst month has 96.8%. The provisional gate (95% overall, 90% in every month) is met.

**Why passing is not enough.** Coverage says data exists, not that the hourly average is stable. When each hour's vehicles are split into two random halves, the halves agree poorly:

| Target | Hours with 5+ vehicles | Worst month | Reliability in 4 sampled months |
|---|---|---|---|
| Whole box, as first proposed | 98.4% | 96.8% | 0.23-0.29 |
| **Local roads, motorway removed** | **96.7%** | **93.3%** | **0.39-0.55** |
| Lat Krabang Road, all day | 88.5% | 77.8% | 0.58-0.70 |
| Lat Krabang Road, 06:00-22:59 | 96.6% | 90.0% | Not measured separately |
| Chalong Krung Road, all day | 63.6% | 52.2% | 0.29-0.43 |

Reliability here is the consistency of the hourly estimate between random halves of the vehicles. Low values warn that much of the hour-to-hour movement is sampling noise. They are not a proven upper limit on forecast R². The whole-box average mostly reflects how many vehicles happened to be on Motorway 7. That target should be dropped.

**A simple baseline may be hard to beat.** A plain weekday-and-hour average describes 48% of the local-road speed variation. That figure is in-sample and descriptive, not a forecast result. FCNN and XGBoost may not beat such a baseline by a useful margin, and the report must be ready to say so. Honest prediction intervals are the stronger contribution here.

## Proposed experiment

- **Primary target:** hourly mean speed on local roads in the KMITL box, each vehicle counted once per hour, hours with 5 or more vehicles. The screening figures above are weighted by GPS point and count unmatched points as local, so this target must be built and measured again before use.
- **Secondary target:** Lat Krabang Road, 06:00-22:59. It has the clearest signal, but its average rose from 23.9 to 26.5 km/h between 2024 and 2025, and one month sits right at the 90% limit.
- **Baselines first:** weekday-hour average and same hour last week.

| Part | Period |
|---|---|
| Train | 2024-01 to 2025-03 |
| Validation | 2025-04 to 2025-06 |
| Calibration | 2025-07 to 2025-09 |
| Test | 2025-10 to 2025-12 |

This audit has looked at coverage and descriptive speed statistics for all 24 months, including the test months. The report must say so. iTIC published the 2025 files in February 2026, so the 2026 files may appear in early 2027. If they do, they would make a cleaner final test.

## Conditions before training

1. The project owner accepts **speed** as the target instead of vehicle count, and the local-road definition above. *Open.*
2. Vehicle IDs never leave the local machine; only hourly aggregates may be shared. *In place.*
3. Hours with fewer than 5 vehicles stay missing and are never filled in for scoring. *To apply.*
4. Fleet change is reported beside the results. *Measured.*

## Are the 95% and 90% thresholds right?

They are a reasonable check for missing hours, but they come from this project, not from a standard. They would have approved the noisy whole-box target. Keep them, and add two checks: reliability of the hourly mean, and coverage by hour of day, because the thin hours cluster at 02:00-03:59.

## What must not be claimed

- This is not traffic volume. The number of probe vehicles is not a count of traffic.
- It cannot feed the CO2e calculator, which needs vehicle activity.
- It describes tracked vehicles, about two thirds of which show a for-hire light at some point in the month. It does not describe all drivers.
- Results must not be compared with or merged into the I-94 results of Release 1.

## Decision by dataset

| Dataset | Decision | Reason |
|---|---|---|
| iTIC probe | CONDITIONAL GO | Coverage passed; target choice open |
| UTD19 | GO, benchmark only | Audited in full; use Lucerne and respect the error flag |
| PEMS-BAY / METR-LA | GO, benchmark only | METR-LA zeros must be treated as missing |
| iTIC link speeds | Backup | Gaps, version changes, ends 2023-07 |
| TomTom Bangkok | Secondary test only | 181 days; licence must be clarified |
| Highways plaza counts | Context only | 108 monthly points |
| Yearly road counts, BMA surveys and congestion list | NO-GO for forecasting | Yearly or without timestamps |
| Chalong Rat | NO-GO now | No data available |
