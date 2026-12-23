# Project status

As of 23 December 2026. DeepTraffic has two separate tracks. Their numbers must not be merged or compared directly, because they measure different things in different places.

| Track | Measures | Status |
|---|---|---|
| A. US benchmark | Vehicles per hour on I-94, one hour ahead | **CONDITIONAL GO** as a demo |
| B. KMITL-area research | Speed of tracked vehicles on local roads, one day ahead | **CONDITIONAL GO** as a replay of 2024-2025 |
| KMITL production service | | **NO-GO** |

Both are in the browser app at <https://deeptraffic.vercel.app> ([details](WEB_APP.md)). The CO₂e scenario calculator belongs to neither track: it uses typed assumptions, because speed or US counts cannot give local emissions.

## Track A: US benchmark

- The FCNN runs the app (test MAE 152.0). XGBoost scored better (146.8), but the FCNN was fixed before the test was opened, so it stays.
- The published model file is identified by its SHA-256 and reproduces every result ([provenance](WEB_APP.md#where-the-numbers-come-from)).
- Also built: a Streamlit app with the same models, and a checker for a future KMITL count file, tested with made-up files only.

## Track B: KMITL area

- 24 months of iTIC data match the publisher's checksums.
- The target weighs each vehicle equally and uses only points matched to main local roads, without Motorway 7 ([spec](data/FINAL_ITIC_TARGET_SPEC.md)).
- 96.5% of hours are usable, but a typical hourly value has a sampling error of 3.7 km/h ([quality](data/FINAL_ITIC_QUALITY_REPORT.md)).

| Question | Answer |
|---|---|
| Is the target defensible? | Yes, as the speed of moving tracked vehicles. No, as the speed of all traffic. It reads about 4.4 km/h high, because standing vehicles are left out |
| Does machine learning add value? | The FCNN's MAE is 2.91 km/h against 3.17 for the weekday-hour average. A one-line rule that follows the last 7 days also scores 2.91, so a neural network is not shown to be needed ([trial](experiments/LOCAL_SPEED_MODEL_TRIAL.md)) |
| Are the ranges trustworthy? | The FCNN's 90% range held 90.4% of test hours, 87.8% at night and 81.2% in hours with 5-9 vehicles |
| Is the test independent? | No. All of 2024-2025 was inspected before the experiment. The 2026 archive should be the final test, scored once, comparing the average, the FCNN and the level rule |

## Not done

- Tests with 5 to 8 people. A five-minute test is ready ([Thai](user_validation.md)). Two people tried earlier versions of the Streamlit app.
- Safari, a screen reader and a physical phone.
- Campus vehicle counts. It is not known whether OPRE's VGAD system can export them ([draft request](OPRE_DATA_REQUEST_DRAFT.md)).
- The UTD19 and PEMS-BAY benchmarks. They are not needed for this release.

## Release checklist, for the owner

1. Merge [PR 2](https://github.com/Ratthabhumi/DeepTraffic/pull/2) into `main` with **Create a merge commit**. A squash makes the later PRs conflict.
2. Point [PR 3](https://github.com/Ratthabhumi/DeepTraffic/pull/3) at `main` and merge it the same way. Then [PR 4](https://github.com/Ratthabhumi/DeepTraffic/pull/4).
3. Point [PR 5](https://github.com/Ratthabhumi/DeepTraffic/pull/5) at `main` and merge it the same way. It contains all of [PR 1](https://github.com/Ratthabhumi/DeepTraffic/pull/1), so PR 1 needs no merge of its own.
4. Publish again if the live site is older than `main`, then run the browser tests against it ([steps](WEB_APP.md#publish)).
5. Back up `models/models.pkl`.
6. Choose a licence for the source code, or leave it unlicensed as the README says.
7. Run the user test before sharing the link widely.
