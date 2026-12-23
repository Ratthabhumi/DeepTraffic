"""How much of the hourly probe speed is signal, and how much is the small sample?

  python scripts/acquisition/itic_reliability.py 2024-03 2024-09 2025-03 2025-11

Splits each hour's vehicles into two random halves and correlates the two hourly
means. The Spearman-Brown value estimates how consistent the hourly mean is under
resampling of vehicles. It is not a proven upper limit on forecast R2. "local
roads" here means every point not matched to Motorway 7, unmatched points included. Hours need
6 or more vehicles. Trains nothing. Writes reports/itic_reliability.csv.
"""
import sys

import numpy as np
import pandas as pd

from itic_quality import BOX, assign_road, road_points
from paths import data_dir

SEED, REPEATS = 20261223, 20


def load(month, pts):
    d = pd.read_csv(data_dir() / f"processed/itic/area-{month}.csv.gz",
                    usecols=["vehicle", "lat", "lon", "time", "speed", "for_hire"], dtype={"vehicle": "string"})
    light = d.groupby("vehicle").for_hire.max().eq(1)
    d = d[d.lat.between(*BOX[:2]) & d.lon.between(*BOX[2:]) & d.speed.between(1, 160)]
    d = d[d.time.str.startswith(f"{month[:4]}-{month[4:]}")].drop_duplicates(["vehicle", "time"])
    d = d.assign(hour=d.time.str[:13], road=assign_road(d, pts), light=d.vehicle.map(light))
    return d


def reliability(d, rng):
    v = d.groupby(["hour", "vehicle"]).speed.mean().reset_index()
    v = v[v.groupby("hour").vehicle.transform("size") >= 6]
    rs = []
    for _ in range(REPEATS):
        order = v.assign(u=rng.random(len(v))).sort_values(["hour", "u"])
        half = order.groupby("hour").cumcount() % 2
        m = order.groupby(["hour", half]).speed.mean().unstack()
        r = m[0].corr(m[1])
        rs.append(2 * r / (1 + r))
    return v.hour.nunique(), float(np.mean(rs))


if __name__ == "__main__":
    pts, rng, rows = road_points(), np.random.default_rng(SEED), []
    for month in (m.replace("-", "") for m in sys.argv[1:]):
        d = load(month, pts)
        local = d[d.road != "motorway_7"]
        for name, x in {"whole box": d, "local roads": local, "lat_krabang": d[d.road == "lat_krabang"],
                        "chalong_krung": d[d.road == "chalong_krung"]}.items():
            hours, rel = reliability(x, rng)
            rows.append({"month": month, "target": name, "hours": hours, "reliability": round(rel, 3)})
        s = local.groupby("light").speed.mean()
        rows.append({"month": month, "target": "local ping speed, vehicles with / without for-hire light",
                     "hours": None, "reliability": f"{s.get(True):.1f} / {s.get(False):.1f}"})
        print(pd.DataFrame(rows[-5:]).to_string(index=False, header=False), flush=True)
    pd.DataFrame(rows).to_csv(data_dir() / "reports" / "itic_reliability.csv", index=False)
