"""Audit UTD19 in chunks; the 7 GB file is never loaded whole.

  python scripts/acquisition/utd19_audit.py                # the finished file
  python scripts/acquisition/utd19_audit.py --partial      # finished parts of a running download

Writes <data dir>/reports/utd19_quality.json. --partial covers only the first
bytes of the file, so its cities are not a sample of the whole. Needs pandas.
"""
import argparse
import io
import json

import pandas as pd

from paths import data_dir

COLS = ["day", "interval", "detid", "flow", "occ", "error", "city", "speed"]


def sources(partial):
    raw = data_dir() / "raw" / "utd19"
    if not partial:
        yield raw / "utd19_u.csv", 0
        return
    # consecutive full 32 MB parts from the start; the cut last line is dropped
    data, i = b"", 0
    while (p := raw / "utd19_u.csv.parts" / f"{i:05d}").exists() and p.stat().st_size == 32 << 20:
        data += p.read_bytes()
        i += 1
    if not i:
        raise SystemExit("no finished part yet")
    yield io.BytesIO(data[:data.rfind(b"\n") + 1]), len(data)


def detectors():
    raw = data_dir() / "raw" / "utd19"
    d, l = pd.read_csv(raw / "detectors_public.csv"), pd.read_csv(raw / "links.csv", low_memory=False)
    num = lambda s: pd.to_numeric(s, errors="coerce")
    links = set(zip(l.citycode, num(l.linkid)))
    has = num(d.linkid).notna()
    matched = [(c, k) in links for c, k in zip(d.citycode[has], num(d.linkid)[has])]
    return {"detectors": len(d), "cities": int(d.citycode.nunique()), "link_points": len(l),
            "duplicate_city_detid": int(d.duplicated(["citycode", "detid"]).sum()),
            "detectors_with_linkid": int(has.sum()), "linkid_found_in_links": int(sum(matched)),
            "missing_pct": (100 * d.isna().mean()).round(2).to_dict(),
            "detectors_by_city": d.groupby("citycode").size().sort_values(ascending=False).to_dict()}


def measurements(partial):
    acc, days, dets, steps = [], {}, {}, {}
    for src, nbytes in sources(partial):
        for c in pd.read_csv(src, chunksize=2_000_000, dtype={"detid": "string", "city": "string", "error": "string"}):
            if list(c) != COLS:
                raise SystemExit(f"unexpected columns {list(c)}")
            g = c.groupby("city")
            acc.append(pd.DataFrame({
                "rows": g.size(), "flow": g.flow.count(), "occ": g.occ.count(), "speed": g.speed.count(),
                "error_flag": c[c.error.notna() & (c.error != "0")].groupby("city").size(),
                "duplicates": c[c.duplicated(["city", "detid", "day", "interval"])].groupby("city").size(),
                "negative_flow": c[c.flow < 0].groupby("city").size()}).fillna(0))
            for city, x in g:
                days.setdefault(city, set()).update(x.day.unique())
                dets.setdefault(city, set()).update(x.detid.unique())
                x = x[["detid", "day", "interval"]].drop_duplicates().sort_values(["detid", "day", "interval"])
                s = x.interval.diff()[(x.detid == x.detid.shift()) & (x.day == x.day.shift())]
                for k, n in s.value_counts().items():
                    steps.setdefault(city, {})[k] = steps.get(city, {}).get(k, 0) + int(n)
    t = pd.concat(acc).groupby(level=0).sum()
    out = {}
    for city, r in t.iterrows():
        d = sorted(days[city])
        step = max(steps[city], key=steps[city].get) if city in steps else None
        full = len(dets[city]) * len(d) * 86400 / step if step else None
        out[city] = {"rows": int(r.rows), "detectors": len(dets[city]), "first_day": d[0], "last_day": d[-1],
                     "days": len(d), "calendar_days": (pd.Timestamp(d[-1]) - pd.Timestamp(d[0])).days + 1,
                     "step_s": step, "rows_vs_full_grid_pct": round(100 * r.rows / full, 1) if full else None,
                     **{f"{v}_missing_pct": round(100 * (1 - r[v] / r.rows), 2) for v in ("flow", "occ", "speed")},
                     "error_flag_pct": round(100 * r.error_flag / r.rows, 2), "negative_flow": int(r.negative_flow), "duplicate_keys_within_chunks": int(r.duplicates)}
    return {"partial_bytes": nbytes or None, "rows": int(t.rows.sum()),
            "duplicate_keys_within_chunks": int(t.duplicates.sum()), "cities": out}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--partial", action="store_true")
    a = ap.parse_args()
    result = {"metadata": detectors(), "measurements": measurements(a.partial)}
    text = json.dumps(result, indent=1, default=float)
    (data_dir() / "reports" / "utd19_quality.json").write_text(text)
    print(text)
