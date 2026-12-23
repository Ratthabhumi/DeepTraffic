# iTIC target quality report

Measured on 2026-12-23 over 2024-01 to 2025-12 (17,544 hours) for the target in [FINAL_ITIC_TARGET_SPEC.md](FINAL_ITIC_TARGET_SPEC.md). All figures come from [`quality.json`](../../results/local_speed/quality.json).

**Verdict: CONDITIONAL GO.** Coverage is good, but each hourly value is imprecise. The typical sampling error is 3.7 km/h, while the whole series varies by 5.4 km/h.

This replaces the "local roads" figures in [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md), which used another weighting and road rule.

## Coverage

| Minimum vehicles per hour | Usable hours | Worst month |
|---|---|---|
| **5 (used)** | **96.5%** | **93.1%** (2024-11) |
| 10 | 81.5% | 73.5% |
| 20 | 31.1% | 12.8% |

- **By hour:** 98.5% or more from 05:00 to 23:59. The weak hours are 01:00 to 04:59, with a low of 75.1% at 02:00.
- **Vehicles per hour:** median 16; the middle half of hours has 11 to 21.
- **Gaps:** 427 runs of missing hours. 296 last one hour, 130 last two to five hours, and one lasts 22 hours (2025-08-29).

The 95% and 90% limits are this project's screening rule. They show that data exists, not that it is precise.

## Is the hourly mean stable?

Each hour's vehicles were split at random into two halves, 20 times, and the two means compared. 1 means no sampling noise, 0 means only noise. Ranges are 95% intervals from resampling whole days.

| Hours | Reliability |
|---|---|
| All | **0.53** (0.51-0.54) |
| 06:00-21:59 | 0.49 (0.47-0.51) |
| 22:00-05:59 | 0.22 (0.18-0.25) |
| With 10 or more vehicles | 0.54 (0.52-0.55) |
| With 20 or more vehicles | 0.56 (0.53-0.58) |
| **All, after removing the weekday-hour average** | **0.22** (0.20-0.25) |

- **By month** it runs from 0.38 (2025-03) to 0.65 (2024-01).
- **A second method agrees.** The spread between vehicles within an hour (13.7 km/h) implies that 47% of the hourly variance is sampling noise.
- **Raising the minimum does not fix it.** It costs many hours and gains little, because busy hours also differ less from each other.
- **The last row matters most for modelling.** Once the usual weekly pattern is removed, most of what remains is noise. Some repeatable signal is left, but not much.

Reliability measures how consistent the hourly estimate is. It is not a proven upper limit on forecast R².

## Pattern over time

- Correlation with the same hour one day earlier is 0.44, and one week earlier 0.44.
- The median is slowest at 18:00 (29.5 km/h) and fastest at 03:00 (41.8 km/h).
- The weekday-hour average describes 39% of the variation. This is in-sample and descriptive, not forecast skill.
- The mix of roads sampled in an hour describes only 2% of the variation, so the old motorway-mix problem is gone.

## Changes in the fleet

- The mean rose from 35.6 km/h in 2024 to 36.7 in 2025, and reached 38.6 in December 2025, the highest month.
- Vehicles that show a for-hire light made 77% of vehicle-hours in January 2024 and 58% in December 2025. They average 35.7 km/h against 35.1 for the others, so this shift alone would not explain the rise.
- Between 65% and 75% of one month's vehicles return the next month.

The audit cannot say how much of the rise is real and how much comes from different vehicles.

## Checks

- Five hours were rebuilt with separate code and exact point-to-line distances. Vehicle counts matched, and speeds agreed within 0.01 km/h.
- Tests cover vehicle weighting, road classes, cleaning, stop detection and reliability on data with a known answer.
