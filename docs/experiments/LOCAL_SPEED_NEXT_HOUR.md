# Next-hour speed trial, KMITL area

## Plan, written on 2026-12-25 before any score was computed

**Question:** if the speed of the last complete hour were known, how much better would a forecast of the next hour be than today's day-ahead forecast?

**This is a replay only.** iTIC publishes its archive months later, so this forecast could not be issued today. No model in the app changes.

**Known before this plan:** all 2024-2025 data, the day-ahead test results, and that an hour's deviation from its weekday-hour average correlates 0.24 with the next hour's (0.13 at 24 hours; January 2024 to June 2025). A small gain is therefore expected. October to December 2025 was already used as a test, so this result is retrospective.

| Item | Rule |
|---|---|
| Target, periods, missing data | Same as [LOCAL_SPEED_MODEL_TRIAL.md](LOCAL_SPEED_MODEL_TRIAL.md) |
| Newest input | The hour that ends when the target hour starts |
| Added inputs | Deviation from the weekday-hour average 1, 2 and 3 hours earlier, mean deviation over the last 3, 6 and 24 hours, vehicles 1 hour earlier |
| Models | XGBoost and FCNN with the settings already chosen for the day-ahead trial. No new tuning |
| Simple rules | Last hour's speed. Weekday-hour average plus a share of the mean deviation of the last 24 hours and of the last hour, both shares fitted by least squares |
| Compared with | Weekday-hour average, and day-ahead XGBoost and FCNN refitted on the same rows |
| Hours scored | Only hours where every forecast exists, so all are scored on the same hours |

**Worth pursuing** if the best next-hour model, picked by validation MAE, lowers test MAE by at least 5% against the day-ahead FCNN, with a 95% interval above zero. If a simple rule is level with it (interval includes zero), prefer the rule.

## Result

**Knowing the last hour helps a little, but not enough to meet the limit set above.** The best model lowers the error by 4.5% against the day-ahead FCNN, and the limit was 5%. Figures are in [`next_hour.json`](../../results/local_speed/next_hour.json); a second run gave the same file.

| Forecast | Validation MAE | Test MAE (km/h) |
|---|---|---|
| Last hour's speed, unchanged | 3.77 | 3.72 |
| Weekday-hour average | 3.15 | 3.17 |
| Day-ahead XGBoost | 3.03 | 2.94 |
| Day-ahead FCNN | 3.05 | 2.89 |
| Next-hour simple rule | 2.93 | 2.81 |
| Next-hour XGBoost | 2.93 | 2.82 |
| **Next-hour FCNN**, picked on validation | **2.92** | **2.76** |

- The gain over the day-ahead FCNN is 0.13 km/h (95% interval 0.05 to 0.22).
- The FCNN also beats the simple rule, by 0.05 km/h (0.02 to 0.08). That is real in this test, but too small to notice in use.
- The next-hour FCNN's 90% range is ±5.9 km/h and held 92.0% of test hours. The day-ahead range is ±6.0.
- Scores cover 2,153 of the 2,198 test hours with a target, because the last hours must also be present. The day-ahead FCNN scores 2.89 here and 2.91 in its own trial, which used slightly different hours.

**Why so little:** the hourly mean comes from few vehicles, and its own sampling noise is about 3.2 km/h in a typical test hour. More vehicles per hour would help more than a shorter horizon.

**Decision:** the app keeps the day-ahead forecast. Look at this again only if a live source with more vehicles becomes available ([options](../data/LIVE_AND_LOCAL_SOURCES.md)).
