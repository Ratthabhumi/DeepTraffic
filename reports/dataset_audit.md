# Phase 1 dataset audit

**Decision: CONDITIONAL GO** for one-hour-ahead forecasting on the UCI Metro Interstate Traffic Volume dataset. The conditions are the treatment rules, the split and the safeguards below.

No model has been trained. Every figure in this report is printed by `scripts/audit_dataset.py` or is simple arithmetic on its output, unless it is marked as an interpretation or a decision.

## Reproduce

Place the raw file as described in [`data/README.md`](../data/README.md), then run this from the repository root. It needs Python 3.9 or later and no other packages.

```bash
python scripts/audit_dataset.py
```

The script stops if the file's SHA-256 is not `749c90d720360a4215bb15345526073c079ba4cc95e3fa558796d083f85fce9e`.

## Structure and time coverage

| Check | Result |
|---|---|
| Rows × columns | 48,204 × 9 |
| Time range | 2012-10-02 09:00 to 2018-09-30 23:00 |
| Timestamps | All parse, all on the hour, sorted |
| Unique timestamps | 40,575 |
| Surplus rows from repeated timestamps | 7,629, across 5,445 timestamps |
| Fully identical duplicate rows | 17 |
| Repeated timestamps with conflicting volume | 0 |
| Expected hours in the range | 52,551 |
| Missing hours | 11,976 (22.79%), in 2,588 gaps |
| Single-hour gaps | 2,192 |
| Longest gap | 7,386 hours, between 2014-08-08 01:00 and 2015-06-11 20:00 |

| Year | Observed hours | Coverage |
|---|---|---|
| 2012 (from 2 Oct) | 2,103 | 96.7% |
| 2013 | 7,294 | 83.3% |
| 2014 | 4,501 | 51.4% |
| 2015 | 3,593 | 41.0% |
| 2016 | 7,838 | 89.2% |
| 2017 | 8,713 | 99.5% |
| 2018 (to 30 Sep) | 6,533 | 99.7% |

## Data quality issues and treatment

No cell is empty, but several columns hide missing or invalid values.

| Issue | Evidence | Treatment decision |
|---|---|---|
| Repeated timestamps | Most carry several weather labels for one hour. Volume never conflicts | Collapse to one row per timestamp before building any feature |
| Conflicting weather within an hour | `temp` differs in 78 repeated timestamps, `clouds_all` in 32, `rain_1h` in 9, `weather_main` in 5,349 | Use the median of valid numeric values. Treat labels as a set, not a single value |
| Invalid temperature | 10 rows at 0 K. Otherwise 243.39 to 310.07 K | Treat as missing |
| Invalid rainfall | 9,831.3 mm at 2016-07-11 17:00. The next highest value is 55.63 mm | Treat as missing |
| Unreliable rainfall | All zero in 2012 and 2017, although 2017 has 2,017 rows labelled rain, drizzle or thunderstorm | Leave `rain_1h` out of the first models |
| Unreliable snowfall | 2,845 of 2,876 rows labelled snow record zero snowfall | Leave `snow_1h` out of the first models |
| Holiday flag | Set only on the 00:00 row, for 53 days | Rebuild from a calendar for all 24 hours |
| Near-zero volume | 43 hours below 50 vehicles, 29 of them on 22 to 24 July 2016. Two are zero | Flag, do not delete. The cause is unknown |
| Apparently copied volume | 19 runs of 4 or more hours exactly repeat the previous day, 102 hours in total | Flag, do not delete. Source gap-filling is an interpretation |

The two flags cover 140 distinct hours. Use them only to filter or report results, never as model inputs: the copied-run flag needs later hours to decide. The interquartile-range test finds no volume outliers, because the daily cycle is so wide. Volume ranges from 0 to 7,280 vehicles per hour, with a median of 3,427 over unique hours.

Missing hours are never imputed or interpolated, and no period is dropped for being sparse.

## Forecasting rule and feasibility

At the end of hour *t*, predict the volume of hour *t+1*. For a target hour T, the core inputs are the volumes at T−1, T−24 and T−168, plus the calendar for T. A sample is usable only if the target and all its lags were observed.

| Lags required (hours) | Usable samples |
|---|---|
| 1 | 37,986 |
| **1, 24, 168 (selected)** | **34,731** |
| 1, 2, 3, 24, 168 | 33,367 |
| 1 to 24, and 168 | 28,040 |

## Chronological split

### Options compared

All three options test on October 2017 to September 2018, with 8,665 usable samples. The counts below are usable samples.

| Option | Train | Validation | Calibration |
|---|---|---|---|
| A. Original proposal | to Sep 2016: 17,575 | Oct 2016 to Mar 2017: 4,166 | Apr to Sep 2017: 4,325 |
| **B. Full-year calibration (selected)** | **to Mar 2016: 13,709** | **Apr to Sep 2016: 3,866** | **Oct 2016 to Sep 2017: 8,491** |
| C. Full-year validation and calibration | to Sep 2015: 12,909 | Oct 2015 to Sep 2016: 4,666 | Oct 2016 to Sep 2017: 8,491 |

Usable samples by calendar month:

| Partition | Jan | Feb | Mar | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A calibration | 0 | 0 | 0 | 691 | 744 | 720 | 723 | 740 | 707 | 0 | 0 | 0 |
| B train | 1,096 | 1,259 | 1,205 | 1,342 | 1,240 | 745 | 1,713 | 1,238 | 640 | 820 | 1,066 | 1,345 |
| B validation | 0 | 0 | 0 | 361 | 669 | 685 | 722 | 740 | 689 | 0 | 0 | 0 |
| C validation | 99 | 212 | 107 | 361 | 669 | 685 | 722 | 740 | 689 | 280 | 37 | 65 |
| B and C calibration | 744 | 625 | 729 | 691 | 744 | 720 | 723 | 740 | 707 | 675 | 715 | 678 |
| Test | 738 | 670 | 708 | 719 | 740 | 716 | 744 | 730 | 720 | 743 | 707 | 730 |

### Decision: option B

| Partition | Target dates (inclusive) | Observed hours | Coverage | Usable samples | Without flagged hours |
|---|---|---|---|---|---|
| Train | 2012-10-02 to 2016-03-31 | 18,933 | 61.8% | 13,709 | 13,662 |
| Validation | 2016-04-01 to 2016-09-30 | 4,226 | 96.2% | 3,866 | 3,665 |
| Calibration | 2016-10-01 to 2017-09-30 | 8,683 | 99.1% | 8,491 | 8,338 |
| Test | 2017-10-01 to 2018-09-30 | 8,733 | 99.7% | 8,665 | 8,665 |

"Without flagged hours" excludes samples whose target or any lag is flagged.

- **Why not A:** calibration has no samples from October to March, while test has 4,296. Interval widths would be set without any cold-season errors, and the primary claim of this project is about interval reliability.
- **Why B:** calibration and test each cover all 12 months with at least 625 samples per month. The cost is 3,866 fewer training samples than A, but training still covers every month.
- **Why not C:** its winter validation is thin, with 37 samples in November and 65 in December. That is weak evidence for tuning, and it costs another 800 training samples.

### Weaknesses of option B and how to handle them

- **Validation has no cold season.** Tuning may favour April to September behaviour. Check the chosen configuration on an earlier cold season inside the training period, training only on data before it.
- **Validation holds 41 of the 43 near-zero hours.** Select models on validation samples without flagged hours, and also report the result with them.
- **Training is smaller and older.** After hyperparameters are fixed, refit each model once on train plus validation (17,575 samples), then calibrate. Apply the same rule to every model.
- **One year of calibration sees each holiday about once.** Coverage on holidays will be uncertain.
- **A full seasonal cycle does not make the data exchangeable.** Standard conformal guarantees should not be assumed. Report coverage by month and by hour of day.

## Leakage risks and safeguards

| Risk | Evidence or reason | Safeguard |
|---|---|---|
| Target appears as its own lag | In 7,629 raw rows, the previous row is the same hour with the same volume | Collapse timestamps first |
| Lag spans the wrong interval | 2,588 steps between observed hours are longer than one hour | Look up lags by exact timestamp difference |
| Weather from the target hour | It is not known at issue time | Use weather up to hour *t* only |
| Statistics fitted on all data | Scalers, encodings and historical averages would see the future | Fit on training data only |
| Tuning on calibration or test | Coverage would look better than it is | Select on validation only. Open test once, at the end |

Each target belongs to exactly one partition. The script checks this, the time order and the totals.

Some samples early in a partition use lags from the previous one: 43 in validation, 164 in calibration and 167 in test. This is allowed because those volumes are already known when the forecast is issued. No target is shared between partitions.

## Limitations

- The data covers one direction of one US highway station. Results do not transfer to KMITL or Lat Krabang without local validation.
- The file does not say whether a timestamp marks the start or end of its hour, or how soon counts become available. The task assumes hour *t* is complete at issue time.
- The hours that survive the lag rule in the sparse years may not represent the hours that were lost.
- Test has no flagged hours and 99.7% coverage, so it may be easier than live conditions with faulty sensors.
- MAPE is undefined at zero volume and unstable near it. Use MAE and RMSE as the main metrics.
- The original Minnesota DOT counts were not checked, so the causes of the near-zero and copied values are unconfirmed.

## Source

Hogue, J. (2019). *Metro Interstate Traffic Volume* [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5X60B. Licensed under CC BY 4.0.
