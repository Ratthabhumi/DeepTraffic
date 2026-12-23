# Dataset quality report

Measured on 2026-12-22 and 2026-12-23 from the files in the [manifest](DATA_ACQUISITION_MANIFEST.json). Source links and licences are in the [inventory](DATA_SOURCE_INVENTORY.md). "KMITL area" is the box 13.715-13.775 N, 100.765-100.805 E.

## Summary

| Dataset | Target type | Rows | Dates | Interval | Missing | Duplicates | Chronological split possible? |
|---|---|---|---|---|---|---|---|
| iTIC probe, 2024-01 to 2025-12 | Point speed | 1.59 billion | 24 months, 731 daily files (archive: 2017-01 to 2025-12) | About 1-3 min per vehicle | 0.24-0.32% invalid GPS fixes a month | 0.05-0.07% exact duplicates in the Lat Krabang area | Yes, after hourly aggregation |
| iTIC link speeds, samples | Link speed and level | See below | Archive: 2017-01 to 2023-07 | 10 min | 17-55% of link-hours on Chalong Krung Road | 0 exact in the sampled roads | Yes, with gap handling |
| TomTom Bangkok | City speed, congestion, travel time | 4,344 | 2025-01-01 to 2025-06-30 | 1 hour | 0% | 0 | Short only: 181 days |
| METR-LA | Speed | 34,272 × 207 sensors | 2012-03-01 to 2012-06-27 | 5 min | 8.11% zeros, normally treated as missing | 0 | Yes |
| PEMS-BAY | Speed | 52,116 × 325 sensors | 2017-01-01 to 2017-06-30 | 5 min | 12 missing timestamps, 0.003% zeros | 0 | Yes |
| UTD19 | Flow (veh/h per lane), occupancy, some speed | 134,380,371 | 1 to 365 days by city, 2008 to 2018 | 3-5 min in most cities, 15 min or 1 hour in some | See below | 304,287 repeated keys found, 97% in Augsburg | Lucerne and Paris only for a year-long split |
| Highways plaza counts | **Vehicle count** | 1,554 | 2017-01 to 2025-12 | 1 month | 0% after one blank row | 0 | No, for hourly use |
| Highways AADT | Average daily count by class | About 2,700 a year | 2017 to 2025 | 1 year | 0% (2024 file has 2,130 blank rows) | 0 | No |
| Highways density index | Density and level | 18,965 | 2017 to 2025 | 1 year | 3 missing names | 0 | No |
| Rural Roads AADT (long file) | Average daily count | 8,250 | 2012 to 2023 | 1 year | 2.48% of counts | 0 | No |
| Rural Roads by class | Average daily count by class | 3,415 a year | 2023, 2024 | 1 year | 0.03%; 4.1% of 2023 totals are zero | 0 | No |
| BMA travel time | Peak-hour speed and time | 51 roads a year; 60 zone-year rows | 2017 to 2026 | 1 year | Some road values blank | Not applicable | No |
| BMA congestion list | Congestion spots | 470 | Fiscal years 2023 to 2025 | None: no timestamp | Peak period blank in 43.4% | 0 | No |
| Chalong Rat | Toll transactions | No data obtained | | | | | |

These quantities are different things: a count or flow says how many vehicles pass, speed and travel time say how fast they move, occupancy says how long a detector is covered, congestion is a ratio to free flow, and an incident is an event. None is converted to another here.

## Coverage of Lat Krabang and KMITL

| Dataset | Finding |
|---|---|
| iTIC probe | **Yes, measured over 24 months.** 98.4% of hours have at least 5 moving vehicles in the KMITL area; the monthly median is 19 to 29 vehicles an hour |
| iTIC link speeds | **Yes, measured.** Links are named for Chalong Krung, Luang Phaeng, Khum Klao, Rom Klao and Soi Chaokhun Thahan; coordinates come from the location table |
| Highways plaza counts | **Yes.** Lat Krabang plaza on Motorway 7, 108 of 108 months, 855,902 to 1,832,906 vehicles a month |
| BMA congestion list | **Yes.** 5 entries in Lat Krabang district, one at Chaokhun Thahan / Chalong Krung |
| Highways AADT | Survey points on nearby highways (such as routes 7, 304 and 3119), none on Chalong Krung Road found |
| Rural Roads AADT | Roads ending at Ban Lat Krabang in Samut Prakan and Chachoengsao, not the KMITL roads |
| TomTom Bangkok | Not separable: one city-wide value |
| BMA travel time | No Lat Krabang road among the 51 |

## iTIC probe, January 2024 to December 2025

All 24 archives match iTIC's published MD5 sums. All 731 daily files are present. Fields: vehicle ID, GPS valid flag, latitude, longitude, time (GMT+7), speed, heading, for-hire light, engine status. No header row.

### Coverage of the KMITL area

| Check | Result |
|---|---|
| Hours with 5 or more moving vehicles | 98.4% of 17,544 |
| Worst month | 96.8% (2024-10) |
| Hours with 10 or more, 20 or more | 88.4%, 58.3% |
| Weakest hours of the day | 02:00 (88.0%) and 03:00 (89.1%) |
| Longest gap | 22 hours, 2025-08-29 from 00:00, with no vehicle at all |

By year, usable hours run from 96.8% to 98.2% a month in 2024, and from 96.9% to 100% in 2025.

### Area level against road level

Points were matched to OpenStreetMap roads within 25 m. Hours need 5 or more moving vehicles.

| Target | Usable hours | Worst month | Mean speed (SD) | Weekday-hour average explains |
|---|---|---|---|---|
| Whole box | 98.4% | 96.8% | 46.1 (7.5) km/h | 18% |
| Local roads (box without Motorway 7) | 96.7% | 93.3% | 32.8 (5.2) | 48% |
| Lat Krabang Road | 88.5% | 77.8% | 25.3 (6.4) | 57% |
| Lat Krabang Road, 06:00-22:59 | 96.6% | 90.0% | 23.1 (5.1) | 32% |
| Chalong Krung Road | 63.6% | 52.2% | 34.0 (6.0) | 39% |
| Chao Khun Thahan Road | 51.0% | 39.9% | | |
| Luang Phaeng Road | 14.8% | 2.8% | | |

An area average is supportable. Among single roads only Lat Krabang Road comes close, and only by day. "Explains" is R² measured on the same data. It describes the series and is not evidence of forecasting skill.

**How these speeds were computed.** Every speed in this table except the whole box is an average over GPS points, so vehicles that report more often weigh more. "Local roads" means every point not matched to Motorway 7, including points matched to no named road. Both are fine for screening, but a forecast target needs equal weight per vehicle and an explicit road class.

**Motorway mixing.** The whole-box speed correlates 0.57 with the share of points on Motorway 7. Much of its movement is therefore a change in which road was sampled.

### Is the hourly average stable?

Each hour's vehicles were split at random into halves (20 repeats, hours with 6 or more vehicles) and the two averages compared. 1 would mean no sampling noise. This measures how consistent the hourly estimate is. It is not a proven upper limit on forecast R².

| Month | Whole box | Local roads | Lat Krabang Road | Chalong Krung Road |
|---|---|---|---|---|
| 2024-03 | 0.29 | 0.46 | 0.70 | 0.43 |
| 2024-09 | 0.25 | 0.46 | 0.62 | 0.35 |
| 2025-03 | 0.23 | 0.39 | 0.58 | 0.29 |
| 2025-11 | 0.28 | 0.55 | 0.66 | 0.42 |

These are estimates from four months. The local-road series also repeats well from day to day (correlation 0.53 at 24 hours, 0.52 at 168 hours).

### Changes in the fleet

- The national fleet grew from 3,428 vehicles in January 2024 to 4,286 in December 2025. Vehicles seen in the KMITL box went from 1,760 to 2,129.
- Between 69% and 80% of one month's vehicles in the box return the next month.
- Vehicles that show a for-hire light at some point fell from 75% to 63% of those in the box. Their local speed was 1.4 to 2.3 km/h higher than the others in the four sampled months, so the fleet change can move the average a little.
- Local-road speed averaged 32.2 km/h in 2024 and 33.3 in 2025; Lat Krabang Road 23.9 and 26.5. This audit cannot separate real change from fleet change.

### Cleaning needed

- 60-70% of points have zero speed. Parked vehicles must be removed before averaging; this also removes vehicles stopped in a jam, so averages lean high in heavy congestion.
- About 0.1% of points carry a date other than the file's date. Filter on the timestamp.
- Speeds above 160 km/h are rare (4 to 21 points a month in the area) and were removed.
- A README inside each archive must not be read as data. The earlier November figure of 31 malformed lines was that file.

## iTIC link speeds near KMITL

Chalong Krung Road, from Chalong Krung 8 to Liap Khlong Lam Ko Phai Road, one snapshot per hour. "Hours with data" means at least one link reported.

| Sample | Snapshots | Hours with data | Link-hours filled | Links seen | Location table version |
|---|---|---|---|---|---|
| 2017-06, days 1-2 | 48 | 87.5% | 44.7% | 62 | 3.2 |
| 2018-06, days 1-2 | 48 | 100% | 61.2% | 62 | 3.2 |
| 2019-06, days 1-7 | 168 | 87.5% | 55.8% | 60 | 5 |
| 2020-06, days 1-2 | 48 | 83.3% | 52.7% | 90 | 5 |
| 2021-06, days 1-2 | 48 | 87.5% | 52.0% | 90 | 5 |
| 2022-06, days 1-2 | 48 | 85.4% | 46.6% | 90 | 5 |
| 2023-05, days 1-2 | 48 | 100% | 82.7% | 90 | 7.0 |

- Links are left out of a snapshot when they have no estimate. In 2019-06 the gaps are worst at 03:00-04:00, so data is not missing at random.
- Speeds look coarse, and neighbouring links often share one value. Do not treat links as independent samples.
- The location table published in the archive is version 3.2. Later feeds use 5 and 7.0, so link identity across years must be checked before joining.
- iTIC labels the 2023 folder "INCOMPLETED DUE TO TECHNICAL ISSUES", and the December 2022 file is only 34 MB. Treat the series as ending in late 2022 unless this is resolved.
- Snapshots of two days cannot show long outages.

## TomTom Bangkok

Fields: region, time, speed, free-flow speed, congestion level, travel time per 10 km. Mean speed is 40.0 km/h (standard deviation 7.7) and mean congestion 38.1%. Travel time is almost exactly 600 / speed (largest difference 0.21 minutes), so using it as an input for speed leaks the answer. Correlation with the same hour one week earlier is 0.88, so a weekly baseline will be strong. The series is TomTom's own estimate, not raw observations.

## Benchmarks

METR-LA zeros are normally treated as missing. The PEMS-BAY gap is one missing hour on a regular 5-minute grid.

### UTD19, full file

The 6.98 GB file matches ETH's published MD5 and was read in chunks.

- **Size differs from the manual.** The file has 134,380,371 rows and 39 cities; the manual states 169,032,955 rows and 40 cities. Tokyo has 1,887 detectors in the detector list but no measurements. Los Angeles is spelled differently in the two files.
- **Most cities are short.** Only Lucerne (365 days), Paris (336), Hamburg (105) and Toronto (61) have 60 days or more. Seventeen have 10 days or fewer.
- **Variables.** Flow is vehicles per hour per lane; occupancy is time a detector is covered. Speed is missing entirely in most cities. Melbourne, Utrecht, Innsbruck and Birmingham have no occupancy.
- **Links.** 20,466 of 23,021 detectors with a link ID match the links file. The links file fetched on 2026-12-22 was incomplete; it was replaced and now has the 140,858 points the manual states.

| City | Days | Step | Detectors | Rows present against a full grid | Flagged as error |
|---|---|---|---|---|---|
| Lucerne | 365 (2015) | 3 min | 158 | 97.1% | 33.7% |
| Paris | 336 (2016) | 1 hour | 208 | 92.3% | 6.9% |
| Hamburg | 105 (2016) | 3 min | 418 | 96.9% | 48.5% |
| Toronto | 61, spread over 153 | 15 min | 188 | 94.7% | 27.0% |

In Lucerne the flags are most common at night (57% at 04:00, 25% by day). After removing flagged readings, 46 of 158 detectors have a usable hourly value (15 or more of 20 readings) in at least 80% of the year, and 5 in at least 90%. The flag needs a stated rule before use, because dropping every flagged reading removes many quiet night hours.

## Yearly road counts

Yearly figures should not be read as independent measurements. In the Rural Roads long file, 48.3% of year-to-year values are identical to the year before. In the class file, most 2024 totals are 2-5% above 2023 with very regular ratios, which looks like a growth factor rather than a new count. That is an inference, not something the source states.
