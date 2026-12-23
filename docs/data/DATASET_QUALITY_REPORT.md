# Dataset quality report

Measured on 2026-12-22 from the files in the [manifest](DATA_ACQUISITION_MANIFEST.json). Source links and licences are in the [inventory](DATA_SOURCE_INVENTORY.md). "KMITL area" is the box 13.715-13.775 N, 100.765-100.805 E.

## Summary

| Dataset | Target type | Rows | Dates | Interval | Missing | Duplicates | Chronological split possible? |
|---|---|---|---|---|---|---|---|
| iTIC probe, 2025-11 | Point speed | 72,647,359 | 2025-11, 30 daily files (archive: 2017-01 to 2025-12) | About 1-3 min per vehicle | 218,741 invalid GPS fixes, 31 malformed lines | 0 exact in 2 days checked; 833 and 668 repeated vehicle-time pairs | Yes, after hourly aggregation |
| iTIC link speeds, samples | Link speed and level | See below | Archive: 2017-01 to 2023-07 | 10 min | 17-55% of link-hours on Chalong Krung Road | 0 exact in the sampled roads | Yes, with gap handling |
| TomTom Bangkok | City speed, congestion, travel time | 4,344 | 2025-01-01 to 2025-06-30 | 1 hour | 0% | 0 | Short only: 181 days |
| METR-LA | Speed | 34,272 × 207 sensors | 2012-03-01 to 2012-06-27 | 5 min | 8.11% zeros, normally treated as missing | 0 | Yes |
| PEMS-BAY | Speed | 52,116 × 325 sensors | 2017-01-01 to 2017-06-30 | 5 min | 12 missing timestamps, 0.003% zeros | 0 | Yes |
| UTD19 | Flow (veh/h per lane), occupancy, some speed | About 170 million (publisher's figure) | Varies by city | 3-5 min in most samples, 1 hour in Paris | Not measured | Not measured | Likely for long cities, not verified |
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
| iTIC probe | **Yes, measured.** All 720 hours of November 2025 have at least 5 moving vehicles in the KMITL area; 96.4% have 10 or more; the median is 26 |
| iTIC link speeds | **Yes, measured.** Links are named for Chalong Krung, Luang Phaeng, Khum Klao, Rom Klao and Soi Chaokhun Thahan; coordinates come from the location table |
| Highways plaza counts | **Yes.** Lat Krabang plaza on Motorway 7, 108 of 108 months, 855,902 to 1,832,906 vehicles a month |
| BMA congestion list | **Yes.** 5 entries in Lat Krabang district, one at Chaokhun Thahan / Chalong Krung |
| Highways AADT | Survey points on nearby highways (such as routes 7, 304 and 3119), none on Chalong Krung Road found |
| Rural Roads AADT | Roads ending at Ban Lat Krabang in Samut Prakan and Chachoengsao, not the KMITL roads |
| TomTom Bangkok | Not separable: one city-wide value |
| BMA travel time | No Lat Krabang road among the 51 |

## iTIC probe, November 2025

- Fields: vehicle ID, GPS valid flag, latitude, longitude, time (GMT+7), speed, heading, for-hire light, engine status. No header row.
- About 3,900 vehicles a day nationwide in the two days checked. About 63% of points have zero speed, so parked vehicles must be removed before averaging.
- 3,000-3,400 points a day carry a date other than the file's date, and a few hours far outside the month appear (as early as 2006). Filter on the timestamp.
- Hourly mean speed in the KMITL area falls to about 33 km/h at 17:00-18:00 and rises to about 43 km/h at night (medians by hour). The correlation with the same hour one day earlier is 0.37, and one week earlier 0.32. The signal is there but noisy.
- **A single road is much thinner.** Within 100 m of the straight line between location points on Chalong Krung Road, the two days checked had 1 to 11 moving vehicles an hour, with some hours empty. An area average is supportable; a road-level hourly forecast is not yet.
- The box mixes the motorway with local roads, so its mean speed also moves with the mix of roads driven.
- The vehicles are those carrying trackers, such as taxis and trucks. They are not a random sample of traffic.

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

**UTD19 was sampled, not audited.** Twenty-four range requests of 12 KB across the file showed 12 cities, with readings dated from 2008 to 2017. The manual defines flow as vehicles per hour, adjusted to one lane. Lucerne samples run from January to September 2015, which suggests a long series. The error flag must be handled. Row counts, gaps and duplicates are unknown.

## Yearly road counts

Yearly figures should not be read as independent measurements. In the Rural Roads long file, 48.3% of year-to-year values are identical to the year before. In the class file, most 2024 totals are 2-5% above 2023 with very regular ratios, which looks like a growth factor rather than a new count. That is an inference, not something the source states.
