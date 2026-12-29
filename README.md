# DeepTraffic

DeepTraffic forecasts traffic volume one hour ahead, shows the range the real number may fall in, and compares the forecast with normal traffic for that hour. When required history is missing, it says so instead of guessing. A separate calculator gives a CO₂e scenario from assumed vehicle counts and distance.

> **Historical US I-94 benchmark data, not live KMITL traffic.** The volume data comes from one direction of one US highway station. Nothing here applies to KMITL or Lat Krabang without local data and validation.

**Traffic scene classification.** A separate part of the site sorts one traffic camera picture into free flow, moderate or heavy with two fine-tuned CNNs, ResNet50 and EfficientNet-B0. [Results below](#traffic-scene-classification).

**A browser app, live at <https://deeptraffic.vercel.app> ([`web/`](web)).** It runs the same tested models without a server and adds a separate study of traffic speed on main roads near KMITL. See [`docs/WEB_APP.md`](docs/WEB_APP.md).

```bash
npm run assets    # download the image models and ONNX Runtime, about 70 MB
python -m http.server 8123 --bind 127.0.0.1 --directory web   # then open http://127.0.0.1:8123
```

![The forecast page: 6,501 vehicles for 17:00 on 15 May 2018, with a range from 6,137 to 6,864](docs/screenshots/forecast.png)

*The forecast page, replaying past data from a US highway. The real count stays hidden until you ask for it.*

## Contents

[Results](#forecast-results) · [Traffic scenes](#traffic-scene-classification) · [Run it](#run-it) · [How it works](#how-it-works) · [Tests](#tests) · [Limitations](#limitations) · [Data](#data)

## Forecast results

Test period: October 2017 to September 2018, 8,665 hours, scored once after all settings were committed. Volumes are vehicles per hour.

| Model | Validation MAE | Test MAE | Test RMSE | Coverage (target 90%) | Mean interval width |
|---|---|---|---|---|---|
| Historical average | 300.0 | 288.0 | 497.4 | 91.3% | 1,154 |
| Same hour last week | 311.1 | 343.8 | 658.9 | 88.7% | 1,360 |
| **XGBoost** | 162.3 | **146.8** | **236.2** | 91.7% | 684 |
| FCNN (PyTorch), used in the app | **155.1** | 152.0 | 240.0 | 90.3% | 671 |

Validation MAE excludes flagged hours, as the audit requires. The full output is in [`results/`](results).

- **XGBoost won the test.** Its MAE is 5.2 lower than the FCNN's (95% interval 2.2 to 8.3, resampling whole weeks). The FCNN won validation and was fixed as the app's model before the test was opened. Switching now would mean choosing a model on test data.
- **Both beat the simple baselines** by about half. The FCNN shows no advantage over XGBoost in this setting.
- **Average coverage hides weak spots.** FCNN coverage falls to 84.1% in December and 84.8% in January, 80.3% on US federal holidays (239 hours) and 79.8% at 06:00. It reaches 94.7% in August. The app warns where measured coverage is below 87%. Those warnings were added after the test and come from the same year being replayed, so they are hindsight.
- **Newer calibration data did not fix winter.** Recalibrating each month on the previous 12 months gave 84.7% in December and 85.8% in January. The misses are spread over 62 days, so a few extreme days do not explain them.
- **The FCNN's errors lean one way at some hours.** It forecasts 24 vehicles too low on average, 182 too high at 06:00 and 124 too low at 23:00. Its error now also says a little about its error a week later (correlation 0.17), so some weekly pattern is left.
- **81 of 8,760 hours had no forecast** because a required input was missing.

## Traffic scene classification

Both networks start from ImageNet weights and were fine-tuned on 2,011 Singapore expressway pictures under the same settings. The test was scored once.

| Test | ResNet50 accuracy | EfficientNet-B0 accuracy | ResNet50 macro F1 | EfficientNet-B0 macro F1 |
|---|---|---|---|---|
| 503 pictures, cameras seen in training | 86.9% | **89.9%** | 0.834 | **0.881** |
| 752 pictures, 17 new camera views | 84.6% | 83.4% | 0.749 | 0.745 |

- EfficientNet-B0 is better on familiar cameras. On new cameras the difference could be chance.
- Always answering "free flow" would be right 63% of the time, with a macro F1 of 0.258.
- The networks learned from Singapore only and have not been tested on Thai roads. They do not feed the forecasts.

Read the [report](docs/scene/REPORT.md), the [dataset and its licences](docs/scene/DATASET.md) and the [presentation script (Thai)](docs/scene/PRESENTATION_TH.md).

## Run it

You need Python 3.12.

```bash
python -m venv .venv
.venv/Scripts/activate            # macOS or Linux: source .venv/bin/activate
pip install -r requirements.txt
```

These steps run the original Streamlit app. Then, from the repository root:

```bash
python -m scripts.setup_app               # download and check the data, train the models, about 1 minute
python -m deeptraffic.evaluate --verify   # check the committed test results
streamlit run app.py --server.address localhost   # open the replay app, on this computer only
```

Setup trains new models for the Streamlit app. They are close to the published ones but not identical, so they cannot be exported to `web/`.

To download the data by hand, see [`data/README.md`](data/README.md). Run the tests with `python -m pytest`. To repeat model selection, run `python -m deeptraffic.select`. It takes a few minutes and overwrites `configs/frozen.json` and `results/validation.json`.

## Hosting

The browser app is live on Vercel; [`docs/WEB_APP.md`](docs/WEB_APP.md#publish) says how to publish it again. The Streamlit app is not deployed. It needs no secrets or environment variables, and it runs the setup step itself on first start when the data or models are missing. The recommended host, the steps and the checks to make after publishing are in [`docs/DEPLOYMENT_RECOMMENDATION.md`](docs/DEPLOYMENT_RECOMMENDATION.md).

## How it works

```mermaid
flowchart LR
    raw["I-94 hourly counts<br>UCI, 2012 to 2018"] --> audit["Dataset audit<br>and time split"]
    audit --> select["Select settings<br>train + validation"]
    select --> calibrate["Refit and calibrate<br>90% ranges"]
    calibrate --> evaluate["Score the test year<br>once"]
    evaluate --> results["Committed results"]
    calibrate --> streamlit["Streamlit replay app"]
    calibrate --> export["Export, checked against<br>the committed results"]
    results --> export
    export --> web["Browser app<br>no server"]
    scene["Singapore camera pictures"] --> cnn["ResNet50 and<br>EfficientNet-B0"]
    cnn --> web
```

The picture classifiers and the forecasts share the website and nothing else. No picture feeds a forecast.

| Step | Data it can load | Output |
|---|---|---|
| `deeptraffic/select.py` | Train and validation | `configs/frozen.json`, `results/validation.json` |
| `deeptraffic/calibrate.py` | Adds calibration | `models/models.pkl` (not in Git), `results/calibration.json` |
| `deeptraffic/evaluate.py` | Adds test | `results/test.json`, `results/test_predictions.csv` |

Later data is dropped when the file is loaded, so a step cannot see a period it should not use. The first test run refuses to start with uncommitted code or settings, or if results already exist.

**Inputs.** The volumes at T−1, T−24 and T−168 hours, looked up by exact timestamp, plus the hour, weekday, month and US federal holidays. Weather is not used. If any of the three volumes is missing, the forecast is unavailable. If one is below 50 vehicles, the app warns that the sensor may be faulty.

**FCNN.** 41 inputs, hidden layers of 128 and 64 with ReLU, and one linear output. It is trained with L1 loss, back-propagation and Adam at a learning rate of 0.001. Early stopping on validation chose 38 epochs. XGBoost and the FCNN each had 18 configurations to tune, the same samples and the same inputs.

**Final fit.** Each model is refitted once on train plus validation with its fixed settings, then calibrated on October 2016 to September 2017.

**Intervals.** Split conformal prediction. For each hour of day, separately for workdays and days off, the interval half-width is the 90% finite-sample quantile of absolute calibration errors. The standard guarantee needs exchangeable errors, which hourly traffic does not provide, so coverage is reported as measured and not promised.

**Normal traffic.** The app compares each forecast with the training-split median for the same hour and day type (workday, or weekend and US holiday), without the hours the audit flagged. "More" or "less than normal" means the forecast is outside the middle half of those training values. Validation, calibration and test volumes are never used ([`deeptraffic/reference.py`](deeptraffic/reference.py)).

**CO₂e scenario.** Vehicles × distance × a published Thai emission factor per km, shown for a low, base and high distance. It does not use the forecast, because the forecast counts US vehicles. The result is an estimate under assumptions, never a measurement ([`docs/carbon_method.md`](docs/carbon_method.md)).

## Tests

```bash
python -m pytest                  # data, models, intervals, exports
npm ci && npm run assets          # once, for the web checks
npm run lint && npm run types
npm test                          # JavaScript units
npm run e2e                       # browser tests
```

GitHub Actions runs the web checks on every push to `main`. The Python tests run locally and are not in CI.

## Limitations

- The test year has now been used. Any improvement needs new, unseen data for a fair final score.
- The FCNN's validation MAE varied by about 2.4 between random seeds, so small gaps between models should be read with care. The final models use one seed each.
- Validation covers April to September only. In an earlier winter check, XGBoost was slightly ahead of the FCNN (166.9 against 168.3).
- The test year has 99.7% of its hours recorded and no flagged hours. Data with faulty sensors would be harder.
- The models know nothing about crashes, roadworks or weather.
- **User evidence is thin.** One person outside the project tried the app and understood the range, the missing-data message and the US limitation, but not which hour is less certain relative to its traffic ([findings](research/user_validation/findings_v1.md), [design decisions](research/user_validation/ux_requirements.md)). The browser app and the CO₂e calculator have not been tested with anyone. A five-minute test for 5 to 8 people is ready in [`docs/user_validation.md`](docs/user_validation.md) (Thai).
- Vehicle counts near KMITL exist only for single days: Bangkok counted 15 places within 5 km on 15 days, without motorcycles. The website shows them. They cannot train a forecast. A request to the campus office is drafted but not sent ([`docs/OPRE_DATA_REQUEST_DRAFT.md`](docs/OPRE_DATA_REQUEST_DRAFT.md), Thai). `python -m deeptraffic.local_data FILE.csv` checks a file against the [proposed format](docs/KMITL_DATA_DICTIONARY.md) when one arrives.
- Normal traffic comes from 2012 to 2016, so it may lag later changes in traffic.

The next step for the model is to test whether recent weather and the volume at T−2 improve winter and holiday intervals.

## Data

Hogue, J. (2019). *Metro Interstate Traffic Volume* [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5X60B. Licensed under CC BY 4.0. The Phase 1 audit is in [`reports/dataset_audit.md`](reports/dataset_audit.md).

Speeds near KMITL: iTIC Foundation, [probe data](https://itic.longdo.com/opendata/probe-data/), CC BY 4.0, reduced to hourly averages. Roads: © OpenStreetMap contributors, ODbL. Counts near KMITL: [Traffic and Transportation Department, Bangkok](https://data.bangkok.go.th/dataset/traffic_volume2568), no licence stated. Camera pictures: [Traffic Density Singapore](https://www.kaggle.com/datasets/rahat52/traffic-density-singapore), rahat52, GFDL 1.3, used for training and not included here. Example pictures in `web/samples/`: Land Transport Authority, Singapore Open Data Licence 1.0. Fonts in `web/fonts/`: Archivo and Anuphan, SIL Open Font License.

## Source code licence

Copyright © 2026 Ratthabhumi Peansukmanee. All rights reserved. The code may not be used, copied, modified, distributed or sold without prior written permission. See [`LICENSE`](LICENSE). Third-party terms, and what is not cleared for commercial use, are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Third-party data and fonts keep the licences listed above.
