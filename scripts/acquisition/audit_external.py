"""Recompute the main figures in docs/data/DATASET_QUALITY_REPORT.md.

  python scripts/acquisition/audit_external.py [folder]   # default: <data dir>/raw

Needs pandas and h5py. Reads files only; parts whose files are absent are skipped.
"""
import pathlib
import sys
import zipfile

import h5py
import pandas as pd

from paths import data_dir

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else data_dir() / "raw")


def read(path):
    return pd.read_csv(path, encoding="utf-8-sig", low_memory=False)


def tomtom():
    with zipfile.ZipFile(ROOT / "tomtom/bangkok-thailand.zip") as z:
        d = pd.read_csv(z.open("Bangkok area, Thailand.csv"), parse_dates=["Time"])
    s = d.set_index("Time")["Speed [kmh]"]
    gaps = pd.date_range(s.index[0], s.index[-1], freq="h").difference(s.index)
    tt = (d["Travel time per 10 km [min]"] - 600 / d["Speed [kmh]"]).abs().max()
    print(f"rows {len(d)}, {s.index[0]} to {s.index[-1]}, missing hours {len(gaps)}, "
          f"duplicates {d.Time.duplicated().sum()}, nulls {d.isna().sum().sum()}")
    print(f"speed mean {s.mean():.1f} sd {s.std():.1f}, congestion {d['Congestion level [%]'].mean():.1f}, "
          f"lag-168 r {s.autocorr(168):.2f}, max |tt - 600/speed| {tt:.2f}")


def plazas():
    parts = []
    for f in sorted((ROOT / "doh").glob("*traffic_2*.csv")):
        d = read(f).drop(columns="_id", errors="ignore")
        month = next(c for c in d.columns if "เดือน" in c)
        parts.append(d.rename(columns={month: "month", "ด่าน": "plaza", "ปริมาณการจราจร": "count"}))
    d = pd.concat(parts)
    ok = d.dropna(subset=["plaza"])
    lkb = pd.to_numeric(ok[ok.plaza.str.strip() == "ลาดกระบัง"]["count"].astype(str).str.replace(",", ""))
    print(f"rows {len(ok)} + {len(d) - len(ok)} blank, duplicate month-plaza {ok.duplicated(['month', 'plaza']).sum()}")
    print(f"Lat Krabang: {len(lkb)} months, {lkb.min():,.0f} to {lkb.max():,.0f}")


def aadt():
    for f in sorted((ROOT / "doh").glob("aadt-*.csv")):
        d = read(f)
        e = d.dropna(how="all")
        print(f"{f.name}: {len(e)} rows + {len(d) - len(e)} blank, duplicates {e.duplicated().sum()}")


def rural():
    v = read(ROOT / "drr/v_aadt_2565.csv").sort_values(["link_id", "budget_year"])
    diff = v.groupby("link_id").sum_aadt.diff()
    print(f"long file {len(v)} rows, missing {v.sum_aadt.isna().mean():.2%}, "
          f"same as previous year {(diff == 0).sum() / diff.notna().sum():.1%}")
    a, b = read(ROOT / "drr/pcu-update-66.csv"), read(ROOT / "drr/pcu-update-67.csv")
    q = (b.sum_AADT / a.sum_AADT)[a.sum_AADT > 0]
    print(f"class files {len(a)} and {len(b)} rows, zero totals 2566 {(a.sum_AADT == 0).mean():.1%}, "
          f"2567/2566 ratio quartiles {q.quantile([.25, .5, .75]).round(3).tolist()}")


def loops():
    for name in ("metr-la", "pems-bay"):
        with h5py.File(ROOT / f"hf_dcrnn/{name}.h5") as h:
            g = h[list(h)[0]]
            v, t = g["block0_values"][:], pd.to_datetime(g["axis1"][:])
        gaps = pd.date_range(t[0], t[-1], freq="5min").difference(t)
        print(f"{name}: {v.shape}, {t[0]} to {t[-1]}, zeros {(v == 0).mean():.3%}, "
              f"missing stamps {len(gaps)}, duplicates {t.duplicated().sum()}")


def links():
    for f in sorted((ROOT / "itic/links").glob("20??-??.csv")):
        d = pd.read_csv(f, dtype=str)
        k = d[d.description.str.startswith("Chalong Krung Road,") & d.from_code.isin(["53862", "53863", "53864"])]
        cols = ["from_code", "from_offset", "from_dir", "to_code", "to_offset"]
        n, m = d.snapshot.nunique(), len(k.drop_duplicates(cols))
        print(f"{f.stem}: {n} snapshots, hours with data {k.snapshot.nunique() / n:.1%}, link-hours "
              f"{len(k.drop_duplicates(['snapshot'] + cols)) / (n * m):.1%}, links {m}, "
              f"table {'/'.join(d.loc_version.unique())}, duplicates {d.duplicated().sum()}")


def probe():
    d = pd.read_csv(ROOT / "itic/links/probe-202511-hourly.csv", parse_dates=["hour"]).set_index("hour")
    s = d.reindex(pd.date_range("2025-11-01", "2025-11-30 23:00", freq="h"))
    v = s.mean_moving_speed
    print(f"hours {len(s)}, >=5 moving vehicles {(s.moving_vehicles >= 5).mean():.1%}, "
          f">=10 {(s.moving_vehicles >= 10).mean():.1%}, median {s.moving_vehicles.median():.0f}, "
          f"lag-24 r {v.autocorr(24):.2f}, lag-168 r {v.autocorr(168):.2f}")
    print("median speed by hour", v.groupby(v.index.hour).median().round(1).to_dict())


for part in (tomtom, plazas, aadt, rural, loops, links, probe):
    print(f"== {part.__name__}")
    try:
        part()
    except FileNotFoundError as e:
        print("skipped, file absent:", e.filename)
