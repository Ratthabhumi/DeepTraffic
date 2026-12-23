"""Build the hourly target: mean speed of moving GPS probe vehicles on main local
roads in the KMITL study box, without Motorway 7. Trains nothing.

  python scripts/local_speed/target.py --jobs 3

Needs processed/itic/area-*.csv.gz (itic_probe_months.py) and the two OpenStreetMap
snapshots in raw/osm. Writes to <data dir>/processed/local_speed:
  hourly.csv                 hourly aggregates, no vehicle IDs
  monthly.json               cleaning counts, fleet and zero-speed figures
  vehicle_hours-YYYYMM.csv.gz  one row per vehicle and hour. LOCAL ONLY: vehicle numbers
                             are re-drawn every month, but rows still describe single vehicles.
The rules are explained in docs/data/FINAL_ITIC_TARGET_SPEC.md.
"""
import argparse
import concurrent.futures
import json
import pathlib
import sys

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "acquisition"))
from itic_probe_months import months  # noqa: E402
from paths import data_dir  # noqa: E402

BOX = (13.715, 13.775, 100.765, 100.805)
M_LAT, M_LON = 110_600.0, 111_320.0 * np.cos(np.radians(13.745))
NEAR_M = 25        # a point further than this from every road stays unmatched
MARGIN_M = 5       # motorway and local road closer in distance than this: ambiguous
MAX_KMH = 160
MIN_VEHICLES = 5
STOP_GAP_S = 600   # a stop between two moving points this close counts as a stop in traffic
NAMED = {"Chalong Krung Road": "chalong_krung", "Lat Krabang Road": "lat_krabang",
         "Chao Khun Thahan Road": "chao_khun_thahan", "Luang Phaeng Road": "luang_phaeng"}
LOCAL = [*NAMED.values(), "service_road", "other_main"]   # classes in the primary target
CLASSES = [*LOCAL, "motorway", "ambiguous", "minor", "unmatched"]
FIRST, LAST = "2024-01", "2025-12"


def road_class(tags):
    """OpenStreetMap tags to one of our classes."""
    kind, name = tags["highway"], tags.get("name:en") or ""
    if kind.startswith("motorway"):          # ramps included
        return "motorway"
    if kind in ("residential", "unclassified", "service", "living_street", "road"):
        return "minor"
    if "Side Service Road" in name:          # surface road beside the motorway
        return "service_road"
    return NAMED.get(name, "other_main")


def road_trees(ways):
    """One search tree per class, with a point every 5 m along each road."""
    pts = {}
    for w in ways:
        xy = np.array([(g["lon"] * M_LON, g["lat"] * M_LAT) for g in w["geometry"]])
        for a, b in zip(xy[:-1], xy[1:]):
            n = max(1, int(np.hypot(*(b - a)) // 5))
            pts.setdefault(road_class(w["tags"]), []).append(a + (b - a) * np.linspace(0, 1, n + 1)[:, None])
    return {k: cKDTree(np.vstack(v)) for k, v in pts.items()}


def load_roads():
    raw = data_dir() / "raw" / "osm"
    ways = [w for f in ("roads-latkrabang.json", "roads-latkrabang-minor.json")
            for w in json.loads((raw / f).read_text(encoding="utf-8"))["elements"]]
    return road_trees(ways)


def classify(lat, lon, trees, near=NEAR_M):
    """Nearest main road within `near` metres; minor roads only when no main road is."""
    xy = np.column_stack([np.asarray(lon) * M_LON, np.asarray(lat) * M_LAT])
    dist = pd.DataFrame({k: t.query(xy)[0] for k, t in trees.items()})
    main = dist.drop(columns="minor", errors="ignore")
    out = main.idxmin(axis=1).to_numpy(dtype=object)
    far = main.min(axis=1).to_numpy() > near
    if "motorway" in main and main.shape[1] > 1:
        other = main.drop(columns="motorway").min(axis=1)
        both = (main.motorway <= near) & (other <= near) & ((main.motorway - other).abs() < MARGIN_M)
        out[both.to_numpy()] = "ambiguous"
    minor = dist.minor.to_numpy() <= near if "minor" in dist else np.zeros(len(dist), bool)
    out[far & minor], out[far & ~minor] = "minor", "unmatched"
    return out


def clean(d, month):
    """Documented filters. Returns moving and stopped rows in the box, and the counts."""
    n = {"rows_in_area": len(d), "exact_duplicates": int(d.duplicated().sum())}
    d = d.drop_duplicates()
    n["repeated_vehicle_time"] = int(d.duplicated(["vehicle", "time"]).sum())
    d = d.drop_duplicates(["vehicle", "time"])       # keeps the first
    t = pd.to_datetime(d.time, errors="coerce")      # already Bangkok time (GMT+7)
    first = pd.Timestamp(f"{month[:4]}-{month[4:]}-01")
    ok = (t >= first) & (t < first + pd.offsets.MonthBegin(1))
    n["outside_month"] = int((~ok).sum())
    d = d[ok].assign(time=t[ok])
    d = d[d.lat.between(*BOX[:2]) & d.lon.between(*BOX[2:])]
    n["rows_in_box"] = len(d)
    bad = ~d.speed.between(0, MAX_KMH)
    n["speed_invalid"] = int(bad.sum())
    d = d[~bad]
    n["zero_speed"] = int((d.speed == 0).sum())
    return d.assign(hour=d.time.dt.floor("h")).sort_values(["vehicle", "time"]).reset_index(drop=True), n


def stops_in_traffic(d):
    """Zero-speed points between two moving points of the same vehicle within STOP_GAP_S."""
    moving = d.time.where(d.speed > 0)
    before, after = moving.groupby(d.vehicle).ffill(), moving.groupby(d.vehicle).bfill()
    return (d.speed == 0) & ((after - before).dt.total_seconds() <= STOP_GAP_S)


def vehicle_mean(d):
    """Mean over vehicles of each vehicle's own mean, so frequent reporters do not dominate."""
    return d.groupby(["hour", "vehicle"]).speed.mean().groupby("hour").mean()


def aggregate(d, hours):
    """Hourly table from cleaned, classified points. Speeds stay missing under MIN_VEHICLES."""
    mv = d[d.speed > 0]
    loc = mv[mv.road.isin(LOCAL)]
    out = pd.DataFrame(index=hours)
    out["vehicles"], out["pings"] = loc.groupby("hour").vehicle.nunique(), loc.groupby("hour").size()
    for c in CLASSES:
        out[f"pings_{c}"] = mv[mv.road == c].groupby("hour").size()
    out = out.fillna(0).astype(int)
    out["speed"] = vehicle_mean(loc)
    out["speed_ping_weighted"] = loc.groupby("hour").speed.mean()
    out["speed_with_stops"] = vehicle_mean(d[d.road.isin(LOCAL) & ((d.speed > 0) | d.stop)])
    out["speed_near_15m"] = vehicle_mean(loc[loc.near_15m])
    out["speed_max_120"] = vehicle_mean(loc[loc.speed <= 120])
    out["speed_no_service_road"] = vehicle_mean(loc[loc.road != "service_road"])
    out["speed_all_but_motorway"] = vehicle_mean(mv[mv.road != "motorway"])
    speeds = [c for c in out if c.startswith("speed")]
    out.loc[out.vehicles < MIN_VEHICLES, speeds] = np.nan
    return out


def month_table(month):
    d = pd.read_csv(data_dir() / f"processed/itic/area-{month}.csv.gz", on_bad_lines="skip",
                    dtype={"vehicle": "string", "time": "string"})
    d, info = clean(d, month)
    trees = load_roads()
    d["road"] = classify(d.lat, d.lon, trees)
    d["near_15m"] = classify(d.lat, d.lon, trees, 15) == d.road
    d["stop"] = stops_in_traffic(d)
    first = pd.Timestamp(f"{month[:4]}-{month[4:]}-01")
    out = aggregate(d, pd.date_range(first, first + pd.offsets.MonthBegin(1), freq="h", inclusive="left"))
    mv, local = d[d.speed > 0], d[d.road.isin(LOCAL)]
    light = d.groupby("vehicle").for_hire.max().eq(1)
    loc = local[local.speed > 0]
    vh = loc.groupby(["hour", "vehicle"]).agg(speed=("speed", "mean"), pings=("speed", "size")).reset_index()
    vh["light"] = vh.vehicle.map(light)
    codes = pd.Series(np.random.default_rng().permutation(vh.vehicle.nunique()), index=vh.vehicle.unique())
    folder = data_dir() / "processed" / "local_speed"
    folder.mkdir(parents=True, exist_ok=True)
    vh.assign(vehicle=vh.vehicle.map(codes), speed=vh.speed.round(3)).to_csv(folder / f"vehicle_hours-{month}.csv.gz", index=False)
    info |= {"month": month, "moving_points": len(mv), "moving_by_class": mv.road.value_counts().to_dict(),
             "moving_speed_by_class": mv.groupby("road").speed.mean().round(2).to_dict(),
             "local_zero": int((local.speed == 0).sum()), "local_stops_in_traffic": int(local.stop.sum()),
             "local_vehicles": int(loc.vehicle.nunique()), "median_pings_per_vehicle_hour": float(vh.pings.median()),
             "for_hire_vehicle_share": float(light.reindex(loc.vehicle.unique()).mean()),
             "for_hire_vehicle_hour_share": float(vh.light.mean())}
    return out, info, set(loc.vehicle.unique())


def main(jobs):
    todo = list(months(FIRST, LAST))
    with concurrent.futures.ProcessPoolExecutor(jobs) as ex:
        res = []
        for m, r in zip(todo, ex.map(month_table, todo)):
            res.append(r)
            print(m, f"{100 * (r[0].vehicles >= MIN_VEHICLES).mean():.1f}% usable", flush=True)
    info = [r[1] for r in res]
    for i in range(1, len(res)):
        info[i]["kept_from_previous_month"] = len(res[i][2] & res[i - 1][2]) / len(res[i - 1][2])
    folder = data_dir() / "processed" / "local_speed"
    pd.concat([r[0] for r in res]).rename_axis("hour").round(3).to_csv(folder / "hourly.csv")
    (folder / "monthly.json").write_text(json.dumps(info, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--jobs", type=int, default=3)
    main(ap.parse_args().jobs)
