# iTIC target specification

**Target:** hourly mean speed of moving GPS probe vehicles on main local roads in the KMITL study area, without Motorway 7, in km/h.

It is **not** the speed of all traffic, and **not** a count of vehicles. Quality figures are in [FINAL_ITIC_QUALITY_REPORT.md](FINAL_ITIC_QUALITY_REPORT.md). Code: [`scripts/local_speed/target.py`](../../scripts/local_speed/target.py).

## Definition

| Item | Rule |
|---|---|
| Source | iTIC probe archive, 2024-01 to 2025-12, CC BY 4.0 |
| Area | 13.715-13.775 N, 100.765-100.805 E |
| Time | Hours in Bangkok time (GMT+7), as recorded in the archive |
| Roads | OpenStreetMap roads of class tertiary or higher, without motorways and their ramps |
| Hourly value | Mean of each vehicle's own mean speed in that hour, so **every vehicle weighs the same** |
| Minimum | 5 vehicles. Below that the hour is missing and is never filled |

## Cleaning, in order

Counts are for 90.3 million GPS-valid rows around Lat Krabang.

1. Drop rows without a valid GPS fix (done during extraction).
2. Drop 52,938 exact duplicates, then 4,059 more rows that repeat a vehicle and time. The first is kept.
3. Drop 6,543 rows dated outside the month of their file.
4. Keep the study area: 4,501,389 rows.
5. Drop speeds above 160 km/h: 25 rows.
6. Set aside 2,640,958 rows with zero speed. This leaves 1,860,406 moving points.

## Road classes

Each moving point goes to the nearest main road within 25 m. Where checked (two months), GPS points lay a median of about 3 to 4 m from the road line, so the match is rarely in doubt.

| Class | Moving points | Mean speed of points | In the target |
|---|---|---|---|
| Other main roads | 406,555 | 29.5 km/h | Yes |
| Lat Krabang Road | 366,546 | 25.8 | Yes |
| Chalong Krung Road | 354,528 | 34.4 | Yes |
| Chao Khun Thahan Road | 208,404 | 49.5 | Yes |
| Luang Phaeng Road | 90,123 | 30.7 | Yes |
| Service roads beside the motorway | 52,411 | 51.8 | Yes |
| Motorway 7 and ramps | 178,647 | 81.3 | No |
| Ambiguous: motorway and local road almost equally near | 8,957 | 59.6 | No |
| Minor roads: side streets, service lanes, campus and car parks | 191,847 | 21.0 | No |
| Unmatched | 2,388 | 12.9 | No |

The first screening series counted every point outside the motorway as local. That included the last three rows, 11% of all moving points in the area.

## What changed from the screening series

| | Screening (`local_speed`) | This target |
|---|---|---|
| Weight | Each GPS point | Each vehicle |
| Roads | Everything except Motorway 7 | Main local roads only |
| Mean, 24 months | 32.8 km/h | 36.2 km/h |

Weighting by GPS point alone lowers the mean by 1.6 km/h, because slow vehicles stay longer and report more often.

## The zero-speed bias

Parked vehicles must go, but removing zeros also removes vehicles standing in a queue. On the main local roads, 823,706 points have zero speed. Of these, 401,127 (49%) sit between two moving points of the same vehicle no more than 10 minutes apart, so they are probably stops in traffic.

Adding those stops back lowers the hourly mean by **4.4 km/h on average**: 3.4 at 04:00 and 5.4 at 17:00. The two series move together (correlation 0.95). So the target reads high, most of all in the evening peak. It suits comparing hours better than stating how fast traffic really was. Some of these stops may be passenger pick-ups, which the data cannot tell apart.

## Other choices, tested

| Change | Mean difference | Correlation with the target |
|---|---|---|
| Match within 15 m instead of 25 m | +0.2 km/h | 0.993 |
| Speed limit of 120 instead of 160 km/h | 0.0 | 1.000 |
| Without the service roads | -0.9 | 0.972 |
| Weighted by GPS point | -1.6 | 0.907 |

## Limits

- Tracked vehicles only. In December 2025, 60% of them showed a for-hire light at some point in the month.
- The road map is from December 2026 and may differ from the roads of 2024.
- Vehicle files stay on the local machine. Git holds hourly aggregates without any vehicle ID.
- Road data © OpenStreetMap contributors, ODbL. Probe data: iTIC, CC BY 4.0.
