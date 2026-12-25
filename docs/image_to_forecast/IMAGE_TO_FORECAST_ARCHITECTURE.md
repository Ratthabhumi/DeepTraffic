# From pictures to forecast inputs

Audited on 24 December 2026 at commit `f74c0c7`. This document says what exists, where a connection fits, and what must be true before it is made. What is built and tested is in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

**The main finding: the audited commit had nothing that detects or counts vehicles.** A counting trial with a pretrained detector was added afterwards (`scripts/scene/count.py`); its first scores are in the status document. ResNet50 and EfficientNet-B0 look at a whole picture and choose one of three density classes. They give no boxes, vehicle types or counts, and no count can be worked out from their answer.

```
Picture / video ──> detection and counting ──> observation records ──> hourly features ──> forecast
                    PICTURES: TRIAL             BUILT (contract,        DESIGNED ONLY       unchanged
                    VIDEO: MISSING              checks)
Picture ──> existing density classifier ──────> density record, no count ──> stops here
                                                BUILT (adapter)
```

## 1. What exists

### Image pipeline

| Step | File | Interface |
|---|---|---|
| Classes and preprocessing | `configs/scene.json`, `deeptraffic/scene.py` | `load_square(path)`, `normalise(squares)`, `build(name)`; classes `free_flow`, `moderate`, `heavy` |
| Training and scoring | `scripts/scene/prepare.py`, `train.py`, `evaluate.py` | Writes `results/scene/*.json`, `manifest.csv` and `test_predictions.csv` |
| Browser models | `scripts/scene/export_web.py`, `web/data/scene.json` | ONNX input `image` (1, 3, 224, 224), output `logits` (1, 3) |
| Browser counting | `web/js/count.js`, `web/js/count-worker.js` | `Counter.count(pixels, progress)` returns `{found: {type, confidence, box}[], ms}` for one picture. Not connected to a forecast |
| Browser inference | `web/js/scene.js`, `web/js/scene-worker.js` | `SceneModels.predict(name, pixels, progress)` returns `{probabilities: number[3], ms}` |
| Page | `web/js/views/scene.js` | Keeps the picture and answer in memory only. Nothing is stored or sent |

An uploaded picture has no known place or time. The three example pictures have both (`SAMPLES` in `web/js/context.js`). The dataset pictures have neither.

### Forecast pipelines

| | I-94, Minnesota | KMITL area |
|---|---|---|
| Target | Vehicles per hour, one station, one direction | Mean speed of moving GPS vehicles, about 7 by 4 km, no single road or direction |
| Period | 2012 to 2018 | 2024-01 to 2025-12 |
| Horizon | Next hour | **Next day**: the newest hour it reads starts 24 hours before the target hour |
| Inputs | Volume 1, 24 and 168 h earlier, hour, weekday, month, US holidays | Speeds and vehicle numbers from 24 h to 28 days earlier, hour, weekday, weekday-hour average |
| Feature code | `build_features` in `deeptraffic/features.py` | `features` in `scripts/local_speed/models.py` |
| Forecast code | `Forecaster.forecast` in `deeptraffic/forecast.py`, `web/js/engine.js` | `web/js/local.js` with saved weights |
| Missing input | No forecast | Hour left out |

There is no one-hour forecast for the KMITL area.

### Schemas and storage

| Data | Where | Format |
|---|---|---|
| KMITL gate counts, proposed, none received | `docs/KMITL_DATA_DICTIONARY.md`, `deeptraffic/local_data.py` | CSV: `timestamp, gate_id, direction, vehicle_type, vehicle_count, data_interval` |
| GPS hourly series | `results/local_speed/hourly.csv` | CSV, hour start in Bangkok time, no offset |
| Raw and large files | The `DeepTrafficData` folder, found by `scripts/acquisition/paths.py` | Outside Git |
| How a result is described on the site | `Analysis` and `comparable()` in `web/js/context.js` | JavaScript objects, not stored |

There is no database, and this work does not need one.

## 2. Where the two sides connect

They meet in a file of observation records, defined in [TRAFFIC_OBSERVATION_SCHEMA.md](TRAFFIC_OBSERVATION_SCHEMA.md) and checked by `deeptraffic/observations.py`. The image side writes records. A future feature step reads them. Neither imports the other's model.

- **Format:** JSON Lines, one record per line, in `DeepTrafficData/processed/observations/`. Pictures and videos are not stored with them. The counting trial writes this format to `processed/count_trial/`, because its pictures have no time or place and must not mix with usable records.
- **Existing classifier:** `from_scene()` turns its three probabilities into a record with a density class and `vehicle_count: null`. `unusable()` always refuses such a record as a count feature.
- **Vehicle counter:** `from_detections()` turns what a detector found in one picture into one record per type, with zeros. A video counter would call `make()`.

## 3. Three kinds of count

| Method | What the number means | Needs | Vehicles per hour? |
|---|---|---|---|
| `single_image_detection` | Vehicles visible at one moment | A detector | Never. A long queue and fast heavy traffic can show the same number |
| `video_tracking` | Different vehicles seen during a period | Detector and tracker | No. It includes parked vehicles and depends on the view |
| `line_crossing` | Vehicles that crossed a drawn line in one direction during a period | Detector, tracker, line and fixed camera | Yes, if the whole period was observed |

`vehicles_per_hour()` raises an error for the first two and for a partly observed period. A rate from a short video also says little about the full hour, so hourly features should add up periods that cover the hour.

## 4. How records would become features

Design only. No feature code was written and no model was changed.

### One row per place, direction and hour

| Feature | Rule |
|---|---|
| `crossings` per type | Sum of `line_crossing` counts, only when their periods cover the whole hour |
| `visible_mean` per type | Mean of `single_image_detection` counts. Kept apart from `crossings`, never converted to it |
| `n_pictures`, `coverage` | How much of the hour was seen |
| `mean_confidence` | Mean detection confidence, for inspection first |
| `image_missing` | 1 when no usable record exists. The count stays missing and is never 0 |
| `speed`, `vehicles` (GPS) | From `hourly.csv` in separate columns. `vehicles` is the number of tracked vehicles, not traffic volume |
| Historical patterns | The existing lags and weekday-hour average |

### Alignment

- **Time:** convert to `Asia/Bangkok`, then take the hour start, as `hourly.csv` does. A period that crosses an hour boundary is not split; choose periods that fit into the hour.
- **Place:** a camera sees one point of one road, while the GPS target is an average over the whole area. Joining them on the hour alone would mix places. Either rebuild the GPS speed for the camera's road and direction, or state clearly that one point is used as a hint for the area. The local GPS extracts keep position and heading, so a per-road series may be possible, but few vehicles per road and hour could leave it too noisy. This must be measured first.
- **Known in time:** a record may be used only if it ended, and was processed, before the forecast was issued (`known_by`). For the current KMITL horizon, image inputs need the same 24-hour lag as the speeds. A one-hour horizon would be a new forecast with its own trial.

### No overlap today

| Pair | Can it be joined? |
|---|---|
| Any picture we have, with I-94 | No. Different country and years |
| Singapore pictures, with KMITL speeds | No. Different country, and the dataset pictures have no time |
| New KMITL-area pictures, with GPS data | Only for hours after the camera starts, once iTIC publishes them. The archive comes out months later |

### The future experiment

Compare GPS only, images only, and both, on **the same hours** and the same split in time order. Include the weekday-hour average and the 7-day level rule, because that one-line rule already matched the network. Keep image inputs only if they lower the error on the test period by more than day-to-day variation.

The existing code asks for at least 90 days and 2,000 usable hours per stream (`deeptraffic/local_data.py`). That is a screening minimum, not proof that it is enough. October to December 2025 has already been used as a test and cannot be a clean test again.

## 5. Risks

| Risk | Answer |
|---|---|
| Pretrained detectors may miss motorcycles and small, distant or hidden vehicles, which matter on Thai roads | Compare with hand counts per type before any use |
| Counts at one camera are compared with counts at another | Views differ. Use one fixed camera, or model each separately |
| Errors rise at night and in rain, when traffic also differs | Report error by condition. Use the quality flags |
| Privacy | Use only cameras with written permission. Store counts, not pictures, faces or plates. The contract refuses unknown fields |
| Images add nothing to the forecast | A valid result. Report it |

`CLAUDE.md` says to keep the image classifier separate from both forecasts, and the site says forecasts never use its answer. Both remain true. If a counting model ever feeds a forecast, update both statements in the same change.
