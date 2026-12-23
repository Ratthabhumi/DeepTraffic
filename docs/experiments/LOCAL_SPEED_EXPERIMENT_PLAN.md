# Local speed experiment plan

Written on 2026-12-23, before any forecast was scored. Target: [FINAL_ITIC_TARGET_SPEC.md](../data/FINAL_ITIC_TARGET_SPEC.md). Results: [LOCAL_SPEED_BASELINE_RESULTS.md](LOCAL_SPEED_BASELINE_RESULTS.md).

## Question

Can the hourly mean speed of moving GPS probe vehicles on main local roads near KMITL be forecast one day ahead, with an honest 90% range, better than a constant?

**Horizon:** 24 hours. The newest input is the hourly mean from exactly 24 hours before the target hour. That mean is complete 23 hours before the target hour starts, so a forecast could be issued then. The iTIC archive is published months later, so this is a retrospective replay and not a live service.

## The test period is not untouched

All 24 months, the test months included, were inspected before this plan was written: coverage, reliability, monthly means and weekday-hour patterns. No forecast had been scored. Results on 2024-2025 are therefore **exploratory, retrospective evidence**. A final claim needs the 2026 archive, scored once with the rules frozen here.

## Periods

| Part | Period | Use |
|---|---|---|
| Train | 2024-01 to 2025-03 | Fit the weekday-hour average |
| Validation | 2025-04 to 2025-06 | Choose the best baseline by MAE |
| Calibration | 2025-07 to 2025-09 | Set interval widths only |
| Test | 2025-10 to 2025-12 | Report once |

For validation, the average is fitted on Train. For calibration and test, it is fitted once on Train plus Validation. Calibration and test hours never enter a fitted average. Each split covers three months, so none of them shows a full year of seasons.

## Baselines

| Baseline | Forecast for hour t |
|---|---|
| Weekday x hour average | Mean speed of the same weekday and hour in the fitting period |
| Same hour, previous day | Observed speed at t - 24 h |
| Same hour, previous week | Observed speed at t - 168 h |

A constant (the mean of the fitting period) is the reference for skill, not a candidate.

## Rules

- Hours with fewer than 5 vehicles have no target and are never filled, scored or used as input. A baseline whose input hour is missing gives no forecast, and that is counted.
- Lags use exact timestamps, never row order. Lagged values may come from the preceding split because they are already in the past at forecast time.
- All baselines are compared on the same hours: those where the target and all three forecasts exist.
- The number of vehicles in the target hour is unknown at forecast time. It may group results but not shape a forecast or a range.
- No scaling is needed for these baselines. A later model must fit its scaling on Train only.

## Intervals

Split conformal at 90%: the half-width is the ceil((n + 1) x 0.9)-th smallest absolute calibration error. The primary version uses one width for all hours. A secondary version uses one width for 06:00-21:59 and one for 22:00-05:59. The method assumes calibration and test errors are exchangeable, which time series can violate, so coverage is measured and not assumed.

## Measures

MAE, RMSE, bias, error quantiles, out-of-sample R² against the constant, and missing forecast rate; by hour, month and vehicle count. Coverage and mean width of the ranges in the same groups. Uncertainty of MAE differences comes from resampling whole days 2,000 times.

## Gate for XGBoost and FCNN

These are project rules, not scientific standards. All must hold before a model is trained:

1. **Coverage:** at least 95% of hours usable overall, and 90% in every month.
2. **Useful baseline:** the baseline chosen on validation beats the constant in MAE on validation and on test, with the 95% interval of the difference above zero.
3. **Trustworthy range:** test coverage of the primary range between 87% and 93%, and no test month under 85%.
4. **Something left to learn:** after removing the weekday-hour average, split-half reliability has a 95% interval above 0.10.

Passing means a model is worth one controlled trial. It does not mean the model will help. If a rule fails, the baseline stays and the reason is reported.
