# Local speed model trial

## Result

**The FCNN meets all five criteria and is selected, but the gain does not come from deep learning as such.** It comes from following the recent speed level. A one-line rule does the same on the test months.

The plan below was committed (`e596696`) before training, and the settings (`model_selection.json`) before the test was scored. Every figure is in [`models.json`](../../results/local_speed/models.json) and [`gain_check.json`](../../results/local_speed/gain_check.json). Units are km/h.

| Forecast | Validation MAE | Test MAE | Test RMSE | Test gain over the average (95% interval) |
|---|---|---|---|---|
| Weekday-hour average | 3.16 | 3.17 | 4.02 | |
| XGBoost | 3.05 | 2.94 | 3.75 | 0.23 (0.14 to 0.33), 7.3% |
| **FCNN** | **3.05** | **2.91** | **3.73** | **0.25 (0.17 to 0.34), 8.0%** |

- **Models are level.** The FCNN won the selection by less than 0.001 km/h on validation. On test the two differ by 0.02, with an interval that includes zero.
- **All 15 settings tried gave nearly the same validation error** (3.05 to 3.11), so more tuning is unlikely to help.
- **Whole weeks resampled** instead of days, the FCNN gain is 0.13 to 0.41.
- **Missing forecasts:** 1.0% of test hours with a target, against none for the average.

### Where the gain comes from

| | October | November | December |
|---|---|---|---|
| Average, MAE | 2.93 | 3.05 | 3.51 |
| FCNN, MAE | 2.90 | 2.86 | 2.99 |
| Average, bias | -0.4 | -1.1 | -2.3 |
| FCNN, bias | -0.4 | -0.4 | -1.0 |

Nearly all of it is in November and December, when speeds rose and the fixed average fell behind. By vehicle count, the gain is 1% in hours with 5-9 vehicles, 6% with 10-19 and 11% with 20 or more. No group got worse.

**Check added after scoring.** A plain rule adds one number to the weekday-hour average: how far the mean of the last 7 days sits from the mean of the fitting period.

| | Validation MAE | Test MAE |
|---|---|---|
| Level rule, 7 days | 3.09 | 2.91 |
| FCNN | 3.05 | 2.91 |

On test the FCNN and the rule differ by 0.004 km/h (interval -0.05 to 0.04). The rule was not a candidate, was thought of after the results were seen, and so cannot replace the winner here. It does mean **this trial gives no evidence that a neural network is needed**.

### The 90% range

| | FCNN | Weekday-hour average |
|---|---|---|
| Width | 12.1 (±6.1) | 12.6 (±6.3) |
| Test coverage | 90.4% | 89.1% |
| October, November, December | 89.8%, 92.1%, 89.4% | 91.3%, 90.8%, 85.4% |
| Day, night | 91.6%, 87.8% | 90.2%, 86.8% |
| Hours with 5-9, 10-19, 20+ vehicles | 81.2%, 89.9%, 92.4% | 79.7%, 88.6%, 91.1% |

- **December's shortfall was drift.** The average ran too low, so real speeds fell above its range. The FCNN follows the level and reaches 89.4%.
- **Updating ranges did not help the FCNN.** The version chosen on July to September lowered its worst month from 89.4% to 88.7%, so the fixed range stays. For the weekday-hour average, updating raised December only to 87.2%.
- **Hours with few vehicles stay under-covered.** Their number is unknown a day ahead, so the range cannot widen for them.

Coverage describes these three months. It is not a guarantee.

### Four kinds of uncertainty, kept apart

| Kind | What is known | In the 90% range? |
|---|---|---|
| Forecast error | MAE 2.9 km/h | Yes |
| Sampling noise: few vehicles in an hour | About 3.2 km/h in a typical test hour | Yes, as part of the measured error |
| Measurement bias: standing vehicles are left out | The target reads about 4.4 km/h high | **No** |
| Missing hours | 3.5% of hours have no target; the test had 10 | **No** |

### Decision

| Criterion | FCNN | XGBoost |
|---|---|---|
| 1. Gain of 5% or more | 8.0% | 7.3% |
| 2. No harm: RMSE and groups | RMSE 7% lower, no group worse | RMSE 7% lower, no group worse |
| 3. Leakage tests, and identical second run | Pass | Pass |
| 4. Honest range | Pass | Pass |
| 5. Proportionate | Both models train in about 5 seconds | Same |

Use the FCNN with its fixed range, and always show the weekday-hour average beside it. When 2026 data is scored, compare three forecasts fixed in advance: the average, the FCNN and the level rule. If the rule matches the FCNN again, use the rule.

A rerun repeats the numbers on this Windows machine. Training elsewhere may differ slightly, so the app should load the saved weights in `fcnn.json` and not retrain. A test confirms that they give the committed forecasts.

### Files for the app

| File in `results/local_speed` | Content |
|---|---|
| `models.json` | Scores, groups, ranges, criteria, `selected` and `selected_reason` |
| `test_predictions.csv` | October to December 2025, every hour: `speed`, `vehicles`, and `_forecast`, `_low`, `_high` for `weekday_hour`, `xgboost`, `fcnn` |
| `fcnn.json` | Inputs, scaling and weights of the 5 networks, and the half-width. Add the output to the weekday-hour average |
| `forecast_table.json` | The weekday-hour average |

---

## Plan as committed before training

Plan written on 2026-12-23, before any model was trained. It extends [LOCAL_SPEED_EXPERIMENT_PLAN.md](LOCAL_SPEED_EXPERIMENT_PLAN.md): same target, periods, hours, horizon and missing-data rules. One round, two models, no others.

**Known before writing this plan:** the baseline's test results, including its December drift. The features that track the recent speed level are a natural choice, but that knowledge may have influenced them. All 2024-2025 results stay retrospective. No 2026 data is used.

## Models

XGBoost and a fully connected neural network (FCNN) in PyTorch. Both predict the **difference from the weekday-hour average** and are trained on squared error. Both get the same inputs:

| Input | Uses |
|---|---|
| Hour (sine and cosine), weekday (7 flags), weekday-hour average | Calendar and fitting period |
| Speed 24 h and 168 h earlier | Single past hours |
| Mean speed at the same hour over the last 7 days | 24 to 168 h earlier |
| Mean speed at the same weekday and hour over the last 4 weeks | 168 to 672 h earlier |
| Mean speed over the last 7 and 28 days | Hours up to 24 h earlier |
| Vehicles 24 h earlier, and their mean over the last 7 days | Hours up to 24 h earlier |

If any input is missing there is no forecast and no training row. Month is not an input, because 18 months cannot separate season from trend.

## Selection, on validation only

Fit on Train, choose the lowest validation MAE, then refit once on Train plus Validation.

- **XGBoost, 9 settings:** depth 2, 3 or 4; 100, 300 or 600 trees; learning rate 0.03, minimum child weight 20, row and column sampling 0.8.
- **FCNN, 6 settings:** layers 16, 32-16 or 64-32; weight decay 1e-4 or 1e-2. Adam at 1e-3, batches of 256, up to 60 epochs. Setting and epoch count come from the mean of 3 seeds. The final forecast averages 5 seeds.

## A model replaces the baseline only if all hold

1. **Gain:** test MAE at least 5% below the weekday-hour average, the 95% interval of the difference above zero, and validation MAE also lower.
2. **No harm:** test RMSE at most 1% higher. MAE at most 3% higher in any test month, by day or night, or in any vehicle-count group (5-9, 10-19, 20+).
3. **Sound:** leakage tests pass, and a second full run gives the same numbers.
4. **Honest range:** split conformal range from the calibration months with 87-93% test coverage, no month under 85%, and a width at most 5% above the baseline's.
5. **Proportionate:** trains on a CPU in under 5 minutes and needs no data beyond the hourly series.

If both qualify, the one with the lower validation MAE is used. If neither does, the weekday-hour average stays. These limits are project rules.

## Range review

The fixed range covered 85.4% in December. Four updating versions are compared with it. Each uses only errors already known 24 hours before the forecast hour:

- the most recent 28 or 92 days of errors;
- one symmetric width, or separate lower and upper limits from signed errors.

The version is chosen on July to September by the lowest mean interval score, which rewards narrow ranges and penalises misses. It replaces the fixed range only if test coverage stays within 87-93% and the worst month improves.
