# Local speed model trial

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
