# Live and local sources near KMITL

Checked on 25 December 2026. "Tested" means the address was opened on that day. Drafts of the requests are in [DATA_REQUEST_DRAFTS.md](DATA_REQUEST_DRAFTS.md); none has been sent.

## What was missing, and what was found

| Missing | Found | State |
|---|---|---|
| Vehicle counts on local roads | **Bangkok's junction counts**, on 14 dated days within about 5 km of KMITL | On the website. Source files stay outside Git |
| Live speeds | iTIC live feed | Needs an account |
| A fixed camera nearby | Department of Highways camera PER-3-016, about 6 km away | Stream is public, terms of use not found. Nothing recorded |
| A next-hour forecast | Tried on past data: error 4.5% lower than the day-ahead FCNN | Below the 5% limit ([trial](../experiments/LOCAL_SPEED_NEXT_HOUR.md)) |

## Bangkok's junction counts

[2023-2024](https://data.bangkok.go.th/dataset/traffic_volume), [2025](https://data.bangkok.go.th/dataset/traffic_volume2568), [2026](https://data.bangkok.go.th/dataset/traffic_volume2569). 46 monthly files, 2,496 rows. Each row is one road at one junction on **one day**, counted in three periods: 07-09, 09-17 and 17-19.

| Place | Date | Road | Vehicles, 07:00-19:00 |
|---|---|---|---|
| KMITL library and agriculture faculty | 2024-04-30 | Chalong Krung | 11,022 |
| Lat Krabang - Chalong Krung | 2025-04-28 | Lat Krabang | 36,061 |
| Lat Krabang - Chalong Krung | 2025-04-28 | Chalong Krung | 3,455 |
| Chao Khun Thahan - Chalong Krung | 2025-11-19 | Chalong Krung | 29,731 |
| Chao Khun Thahan - Chalong Krung | 2025-11-19 | Chao Khun Thahan | 20,047 |
| Lat Krabang industrial estate | 2025-11-21 | Chalong Krung | 38,681 |
| Lat Krabang 54 | 2025-04-28, then 2026-05-15 | Lat Krabang | 19,507, then 29,541 |

- **Good for:** the size and mix of traffic near KMITL, and a public reference for a future camera count.
- **Not good for training a forecast:** 14 separate days, and totals of 2 or 8 hours instead of hourly values.
- **No motorcycles.** The columns are car, van, bus, minibus, truck and three-wheeler, so the totals are not all traffic.
- **Two single days do not show a trend.** The rise at Lat Krabang 54 may come from the day chosen.
- **Errors in the source:** some coordinates are wrong (one local junction is placed in central Bangkok), 212 rows have no readable date, and 103 row totals differ from the sum of their parts or could not be compared. Check places by name as well.
- **Licence:** the portal says "not specified". On 25 December 2026 the project owner said the data may be used. The 37 rows near KMITL are in `results/local_counts/near_kmitl.csv` and on the website, with the source named. A written confirmation from the city is still worth having.

Get them with `python scripts/acquisition/bma_volume.py`.

## Live speeds

| Source | Tested | Terms | Verdict |
|---|---|---|---|
| [iTIC traffic feeds](https://traffic.longdo.com/feed/) | The two feeds marked "free" answer 401, so they need an account | Not shown | **Ask first.** Same provider as our archive, so the closest match |
| [iTIC live incidents](https://itic.longdo.com/opendata/) | Works, no account | CC BY 4.0 | Usable now, but it lists events, not speeds |
| [iTIC GPS archive](https://itic.longdo.com/opendata/probe-data/) | Newest month is December 2025. All of 2025 was uploaded on 2 February 2026 | CC BY 4.0 | 2026 data, our clean final test, may appear early in 2027 |
| [TomTom Traffic Flow](https://docs.tomtom.com/pricing) | Not tested, needs an account and key | The [developer terms](https://developer.tomtom.com/terms-and-conditions) restrict storing results and some machine-learning uses (read through a search summary, not in full) | **Do not use for training** without written permission |

## Cameras

The [iTIC camera list](https://camera.longdo.com/feed/?command=json) has 292 entries. The nearest to KMITL are the two directions of PER-3-016 (13.697, 100.732), about 6 km away, owned by the Department of Highways. The list leaves some out: the [department's own page](https://highwaytraffic.go.th/DOHWeb/Home.aspx) also shows PER-9-028 (Highway 3119, about 5 km) and PER-9-027 (Highway 304, Min Buri, about 9 km). On 2 January 2027 PER-9-027 gave pictures and PER-9-028 did not answer.

- The playlist opens without an account. No picture or video was viewed or saved, because no terms for recording or analysis were found.
- It is outside the roads in our speed data, so it could test the counter on Thai traffic but not feed the KMITL forecast.
- For the forecast, a camera on Chalong Krung or Lat Krabang Road is still needed. KMITL's own gates remain the best option ([request](../OPRE_DATA_REQUEST_DRAFT.md)).

## Order of work

1. Send the requests. Bangkok's hourly breakdown and the iTIC feed matter most.
2. When the highway camera is allowed, test the counter on 30 to 50 Thai pictures.
3. When live speeds are allowed, record them for at least 90 days before training anything.
4. When iTIC publishes 2026, score the average, the FCNN and the level rule once.
