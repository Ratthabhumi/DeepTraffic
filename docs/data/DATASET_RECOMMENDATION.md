# Dataset recommendation

**Decision: CONDITIONAL GO** on the iTIC probe archive as the primary dataset for the next experiment.

Evidence is in [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md). No model was trained and Release 1 was not changed.

## Selections

| Question | Choice | Why | Main weakness |
|---|---|---|---|
| Best immediately usable Thailand dataset | **iTIC probe archive** | 108 monthly files (2017-2025), CC BY 4.0, no form | Raw GPS points: speeds must be aggregated first |
| Best Bangkok dataset | **TomTom Bangkok** | Hourly, no gaps, no duplicates | 181 days, one city-wide number per hour, no stated licence |
| Best vehicle-count dataset | **UTD19** for hourly or finer modelling; **Department of Highways plaza counts** for Thai context | UTD19 has real detector flow; the plaza file has 108 consecutive months at Lat Krabang | UTD19 is not Thai and was only sampled; the plaza counts are monthly |
| Best deep-learning benchmark | **PEMS-BAY** | 325 sensors, 5-minute steps, almost no zeros, widely used | Speed only, California freeways |
| Best candidate for KMITL-local forecasting | **iTIC probe archive** | Every hour of November 2025 has data around KMITL | It is a sample of tracked vehicles, not all traffic |

No public Thai source with hourly vehicle counts was found among the sources inspected.

## Primary dataset and what it changes

Use the probe archive to build **hourly mean speed of moving probe vehicles in a fixed box around KMITL** (13.715-13.775 N, 100.765-100.805 E).

This changes the target from vehicle count (Release 1, I-94) to **speed**. The two must not be compared or merged, and speed cannot feed the CO2e calculator, which needs vehicle activity. The number of probe vehicles is not a traffic volume.

The link-speed feeds are the backup. They name Chalong Krung Road directly, but they stop in July 2023, change location-table version, and leave gaps when no probe passes.

## Conditions before any training

1. **Coverage.** Over 2024-01 to 2025-12, at least 95% of hours must have 5 or more moving probe vehicles in the box, with no month below 90%. November 2025 passes at 100%, but one month says nothing about the others. These thresholds are proposed here, not taken from a standard.
2. **Target.** The project owner accepts speed as the target of this experiment.
3. **Privacy.** Vehicle IDs persist within the data, so only hourly aggregates leave the local machine.
4. **Stable sample.** Check probe-vehicle numbers month by month. A change in the fleet can look like a change in traffic.

## Proposed chronological split

| Part | Period |
|---|---|
| Train | 2024-01 to 2025-03 |
| Validation | 2025-04 to 2025-06 |
| Calibration | 2025-07 to 2025-09 |
| Test | 2025-10 to 2025-12 |

Coverage and descriptive speed statistics for November 2025 have already been seen in this audit, and that month falls inside the test period. No model choice was based on them, but the final report must say so. A three-month calibration window does not cover a full year of seasons, which matters for interval coverage. If more history passes the coverage check, move the training start back and lengthen calibration.

## Decision by dataset

| Dataset | Decision | Reason |
|---|---|---|
| iTIC probe | CONDITIONAL GO | Conditions above |
| iTIC link speeds | CONDITIONAL GO, backup | Gaps, version changes, ends 2023-07 |
| TomTom Bangkok | CONDITIONAL GO, secondary test | Too short for seasonal claims; licence must be clarified |
| PEMS-BAY / METR-LA | GO, benchmark only | Clean and complete; METR-LA zeros must be treated as missing |
| UTD19 | CONDITIONAL GO, benchmark only | Full file still to be obtained and audited |
| Highways plaza counts | NO-GO for hourly forecasting; use as context | 108 monthly points |
| Highways and Rural Roads AADT | NO-GO for forecasting | Yearly, and many values look carried forward or scaled |
| BMA speed surveys | NO-GO for forecasting | Yearly peak-hour averages |
| BMA congestion list | NO-GO for forecasting | No timestamps |
| Chalong Rat | NO-GO now | No data available |

## Exact next action

Run the coverage check, without training: for each month from `PROBE-202401` to `PROBE-202512`, download the archive, run `scripts/acquisition/itic_probe_extract.py`, keep the hourly CSV and delete the archive. That is about 27.5 GB of transfer with at most one archive (about 1.5 GB) on disk at a time. At the speeds seen in this sprint it takes roughly 5 to 6 hours unattended. Then apply conditions 1 and 4 and record GO or NO-GO.
