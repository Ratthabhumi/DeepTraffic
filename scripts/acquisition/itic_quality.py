"""Quality gate for hourly probe speed near KMITL. Trains nothing.

  python scripts/acquisition/itic_quality.py 2024-01 2025-12

Reads the files made by itic_probe_months.py and the OpenStreetMap roads in
raw/osm/roads-latkrabang.json. Writes to <data dir>/reports:
  itic_hourly_kmitl.csv   hourly aggregates, no vehicle IDs
  itic_monthly.csv        one row per month
  itic_quality.json       the figures quoted in DATASET_QUALITY_REPORT.md
Needs numpy and pandas.
"""
import json
import sys

import numpy as np
import pandas as pd

from itic_probe_months import months
from paths import data_dir

BOX = (13.715, 13.775, 100.765, 100.805)
ROADS = {"Chalong Krung Road": "chalong_krung", "Lat Krabang Road": "lat_krabang",
         "Chao Khun Thahan Road": "chao_khun_thahan", "Luang Phaeng Road": "luang_phaeng",
         "Bangkok-Chonburi Motorway": "motorway_7"}
NEAR_M, MIN_VEHICLES = 25, 5
M_LAT, M_LON = 110_600.0, 111_320.0 * np.cos(np.radians(13.745))


def road_points():
    """Points every 10 m along each named road inside the box, in metres."""
    data = json.loads((data_dir() / "raw/osm/roads-latkrabang.json").read_text(encoding="utf-8"))
    pts = {r: [] for r in ROADS.values()}
    for way in data["elements"]:
        road = ROADS.get(way["tags"].get("name:en"))
        if not road:
            continue
        xy = np.array([(g["lon"] * M_LON, g["lat"] * M_LAT) for g in way["geometry"]])
        for a, b in zip(xy[:-1], xy[1:]):
            n = max(1, int(np.hypot(*(b - a)) // 10))
            pts[road].append(a + (b - a) * np.linspace(0, 1, n + 1)[:, None])
    return {r: np.vstack(p) for r, p in pts.items()}


def cells(xy):
    return np.floor(xy / NEAR_M).astype(np.int64)


def assign_road(d, pts):
    """Nearest named road within NEAR_M metres, else 'other'."""
    xy = np.column_stack([d.lon * M_LON, d.lat * M_LAT])
    best, name = np.full(len(d), np.inf), np.full(len(d), "other", dtype=object)
    for road, p in pts.items():
        grid = {}
        for i, c in enumerate(map(tuple, cells(p))):
            grid.setdefault(c, []).append(i)
        frame = pd.DataFrame(cells(xy), columns=["x", "y"])
        for key, idx in frame.groupby(["x", "y"]).indices.items():
            cand = [i for dx in (-1, 0, 1) for dy in (-1, 0, 1) for i in grid.get((key[0] + dx, key[1] + dy), ())]
            if not cand:
                continue
            dist = np.sqrt(((xy[idx][:, None] - p[cand][None]) ** 2).sum(-1)).min(1)
            hit = (dist <= NEAR_M) & (dist < best[idx])
            best[idx[hit]], name[idx[hit]] = dist[hit], road
    return name


def month_frames(month, pts):
    d = pd.read_csv(data_dir() / f"processed/itic/area-{month}.csv.gz", on_bad_lines="skip",
                    dtype={"vehicle": "string", "time": "string"})
    first = pd.Timestamp(f"{month[:4]}-{month[4:]}-01")
    hours = pd.date_range(first, first + pd.offsets.MonthBegin(1), freq="h", inclusive="left")
    info = {"area_rows": len(d), "exact_duplicates": int(d.duplicated().sum()),
            "repeated_vehicle_time": int(d.duplicated(["vehicle", "time"]).sum())}
    d = d.drop_duplicates(["vehicle", "time"])
    t = pd.to_datetime(d.time, errors="coerce")
    ok = t.between(hours[0], hours[-1] + pd.Timedelta("1h"), inclusive="left")
    info["outside_month"] = int((~ok).sum())
    d = d[ok].assign(hour=t[ok].dt.floor("h"))
    info["speed_over_160"] = int((d.speed > 160).sum())
    k = d[d.lat.between(*BOX[:2]) & d.lon.between(*BOX[2:]) & (d.speed <= 160)].copy()
    k["taxi_light"] = k.for_hire == 1
    lights = d.groupby("vehicle").for_hire.max()
    info["area_vehicles"] = int(d.vehicle.nunique())
    info["box_vehicles"] = int(k.vehicle.nunique())
    info["box_vehicles_with_for_hire_light"] = float((lights.reindex(k.vehicle.unique()) == 1).mean())
    mv = k[k.speed > 0].copy()
    mv["road"] = assign_road(mv, pts)
    g = mv.groupby("hour")
    out = pd.DataFrame({"moving_vehicles": g.vehicle.nunique(), "moving_pings": g.size(),
                        "mean_ping_speed": g.speed.mean(),
                        # each vehicle counts once an hour, so one busy tracker cannot dominate
                        "mean_vehicle_speed": mv.groupby(["hour", "vehicle"]).speed.mean().groupby("hour").mean(),
                        # ping-weighted, and "local" is every point not matched to Motorway 7,
                        # unmatched ones included: a screening series, not a forecast target
                        "motorway_share": g.road.apply(lambda s: (s == "motorway_7").mean()),
                        "local_speed": mv[mv.road != "motorway_7"].groupby("hour").speed.mean(),
                        "local_vehicles": mv[mv.road != "motorway_7"].groupby("hour").vehicle.nunique()})
    for road in ROADS.values():
        r = mv[mv.road == road].groupby("hour")
        out[f"{road}_vehicles"], out[f"{road}_speed"] = r.vehicle.nunique(), r.speed.mean()
    out = out.reindex(hours)
    counts = [c for c in out if c.endswith("vehicles") or c == "moving_pings"]
    out[counts] = out[counts].fillna(0).astype(int)
    return out, info, set(k.vehicle.unique())


def main(first, last):
    pts, hourly, rows, previous = road_points(), [], [], None
    for month in months(first, last):
        h, info, fleet = month_frames(month, pts)
        s = json.loads((data_dir() / f"processed/itic/stats-{month}.json").read_text())
        days = pd.DataFrame({k: v for k, v in s["days"].items() if k.isdigit()}).T  # skips README
        n = days.sum()
        row = {"month": f"{month[:4]}-{month[4:]}", "day_files": len(days), "hours": len(h),
               "usable_pct": 100 * (h.moving_vehicles >= MIN_VEHICLES).mean(),
               "usable_local_pct": 100 * (h.local_vehicles >= MIN_VEHICLES).mean(),
               "empty_hours": int((h.moving_vehicles == 0).sum()),
               "median_vehicles_h": h.moving_vehicles.median(), "min_vehicles_h": h.moving_vehicles.min(),
               "mean_speed": h.mean_vehicle_speed.mean(), "local_speed": h.local_speed.mean(),
               "motorway_share": h.motorway_share.mean(),
               "fleet_kept_from_previous": np.nan if previous is None else len(fleet & previous) / len(previous),
               **{f"{r}_usable_pct": 100 * (h[f"{r}_vehicles"] >= MIN_VEHICLES).mean() for r in ROADS.values()},
               "nation_rows": int(n.rows), "nation_vehicles": s["vehicles"], "nation_invalid_pct": 100 * n.gps_invalid / n.rows,
               "nation_malformed": int(n.malformed), "nation_wrong_date_pct": 100 * n.wrong_date / n.rows,
               "nation_zero_speed_pct": 100 * n.zero_speed / n.rows, **info}
        previous = fleet
        hourly.append(h)
        rows.append(row)
        print(row["month"], f"usable {row['usable_pct']:.1f}% median {row['median_vehicles_h']:.0f}", flush=True)
    h, m = pd.concat(hourly).rename_axis("hour"), pd.DataFrame(rows)
    out = data_dir() / "reports"
    h.round(3).to_csv(out / "itic_hourly_kmitl.csv")
    m.round(4).to_csv(out / "itic_monthly.csv", index=False)

    usable = h.moving_vehicles >= MIN_VEHICLES
    bad = ~usable
    runs = bad.groupby((bad != bad.shift()).cumsum()).sum()
    summary = {
        "period": [str(h.index[0]), str(h.index[-1])], "hours": len(h), "min_vehicles": MIN_VEHICLES,
        "usable_pct": 100 * usable.mean(), "worst_month_pct": m.usable_pct.min(),
        "gate_95_90_passed": bool(usable.mean() >= .95 and m.usable_pct.min() >= 90),
        "usable_pct_by_threshold": {n: 100 * (h.moving_vehicles >= n).mean() for n in (1, 3, 5, 10, 20)},
        "usable_pct_by_hour": (100 * usable.groupby(h.index.hour).mean()).round(1).to_dict(),
        "gaps": int((runs > 0).sum()), "longest_gap_hours": int(runs.max()),
        "road_usable_pct": {r: 100 * (h[f"{r}_vehicles"] >= MIN_VEHICLES).mean() for r in ROADS.values()},
        "road_median_vehicles": {r: float(h[f"{r}_vehicles"].median()) for r in ROADS.values()},
    }
    for c in ("mean_vehicle_speed", "local_speed", "motorway_share"):
        v = h[c].where(usable)
        # share of variance that the plain weekday-hour mean explains (descriptive, in sample)
        how = v.groupby([v.index.day_of_week, v.index.hour]).transform("mean")
        summary[c] = {"mean": v.mean(), "sd": v.std(), "lag1_r": v.autocorr(1), "lag24_r": v.autocorr(24),
                      "lag168_r": v.autocorr(168), "weekday_hour_r2": 1 - ((v - how) ** 2).sum() / ((v - v.mean()) ** 2).sum()}
    summary["r_speed_vs_motorway_share"] = h.mean_vehicle_speed.corr(h.motorway_share)
    (out / "itic_quality.json").write_text(json.dumps(summary, indent=1, default=float))
    print(json.dumps(summary, indent=1, default=float))


if __name__ == "__main__":
    main(*sys.argv[1:3])
