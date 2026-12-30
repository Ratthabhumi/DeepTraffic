# Local speed baseline results

Run on 2026-12-23 under [LOCAL_SPEED_EXPERIMENT_PLAN.md](LOCAL_SPEED_EXPERIMENT_PLAN.md), which was committed first (`b1d78a9`). All figures come from [`baselines.json`](../../results/local_speed/baselines.json).

**Result:** the weekday-hour average is a useful baseline, by a small margin. All four gate rules pass, one of them narrowly. These months had been explored before, so this is **retrospective evidence, not a clean final test**.

## Accuracy, one day ahead

Every row uses the same hours. The constant is the mean of the fitting period.

| Forecast | Validation MAE | Test MAE | Test RMSE | Test R² against the constant |
|---|---|---|---|---|
| Constant | 3.99 | 3.96 | 5.05 | 0 |
| **Weekday x hour average** | **3.16** | **3.17** | **4.02** | **0.37** |
| Same hour, previous day | 4.03 | 3.86 | 4.93 | 0.05 |
| Same hour, previous week | 4.22 | 3.97 | 5.12 | -0.03 |

Validation compares 2,123 hours and test 2,176. Units are km/h.

- The weekday-hour average, chosen on validation, beats the constant on test by 0.79 km/h (95% interval 0.65 to 0.92).
- Yesterday's and last week's values do no better than a constant, because each copies one noisy hour.
- **Missing forecasts on test:** none for the average, 0.5% for each of the other two.
- **Error size:** half of test errors are under 2.7 km/h, and 90% are under 6.4.

## Where it fails

| Group | Test MAE of the weekday-hour average |
|---|---|
| October, November, December | 2.93, 3.05, 3.51 |
| Hours with 5-9, 10-19, 20+ vehicles | 3.97, 3.25, 2.96 |
| Best and worst hour | 2.50 at 10:00, 3.92 at 01:00 |

**It lags the rise in speed.** The forecast is too low by 1.3 km/h on average, and by 2.3 km/h in December.

## The 90% range

The widths come from July to September only.

| Baseline | Width | Test coverage | Lowest month |
|---|---|---|---|
| **Weekday x hour average** | **12.6 km/h** (±6.3) | **89.1%** (86.5-91.4) | 85.4% (December) |
| Same, separate day and night widths | 12.4 on average | 88.1% | 84.7% (December) |
| Previous day | 16.8 | 91.7% | 90.5% (October) |
| Previous week | 16.2 | 88.2% | 86.9% (October) |

- Coverage is close to 90% overall and falls as speeds drift: 91.3%, 90.8%, 85.4%.
- Hours with 5-9 vehicles are covered only 79.7% of the time. The vehicle count is unknown a day ahead, so the range cannot adjust for it.
- Night coverage is 86.8%. By hour, the lowest is 82.4% at 02:00.
- Separate day and night widths did not help overall.

The range describes the measured mean of tracked vehicles. It is not a guarantee and not a range for one driver's speed.

## How much of the error could a model remove?

About **61% of the squared test error is sampling noise in the observed hourly mean**, which no forecast can remove. That leaves a typical error of about 3.2 km/h even for a perfect forecast of the underlying speed, against 4.0 now. The rest includes the drift above. This estimate was added after scoring and changed no result.

## Gate

| Rule | Result | Passed |
|---|---|---|
| At least 95% usable overall, 90% each month | 96.5%, worst 93.1% | Yes |
| Average beats the constant on validation and test | Intervals 0.70 to 0.97 and 0.65 to 0.92 | Yes |
| Coverage 87-93%, no month under 85% | 89.1%, lowest 85.4% | Yes, narrowly |
| Reliability after removing the pattern above 0.10 | 0.20 at the low end | Yes |

**Decision: CONDITIONAL GO for one controlled trial of XGBoost and FCNN.** Expect a small gain at best. Models must be chosen on validation, use the same hours and splits, and answer the December drift. If neither beats the weekday-hour average clearly, the average stays. The trial has since been run: [LOCAL_SPEED_MODEL_TRIAL.md](LOCAL_SPEED_MODEL_TRIAL.md).
