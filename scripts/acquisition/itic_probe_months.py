"""Cut the iTIC probe archives down to the Lat Krabang area, one month at a time.

  python scripts/acquisition/itic_probe_months.py 2024-01 2025-12 --jobs 2

Reads <data dir>/raw/itic/PROBE-YYYYMM.tar.bz2 as a stream (about 6 GB unpacked per
month, never written to disk). Writes to <data dir>/processed/itic:
  area-YYYYMM.csv.gz    GPS-valid rows in the area. HOLDS VEHICLE IDS: never commit or share.
  stats-YYYYMM.json     nationwide row counts, invalid fixes, wrong dates, vehicles per day
A month whose stats file exists is skipped. Archives still downloading are waited for.
"""
import argparse
import concurrent.futures
import gzip
import json
import tarfile
import time

from paths import data_dir

AREA = (13.65, 13.85, 100.70, 100.90)  # Lat Krabang with a margin; the KMITL box is inside


def months(first, last):
    y, m = map(int, first.split("-"))
    while f"{y}-{m:02d}" <= last:
        yield f"{y}{m:02d}"
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def extract(month, wait_hours):
    src = data_dir() / "raw" / "itic" / f"PROBE-{month}.tar.bz2"
    out = data_dir() / "processed" / "itic"
    out.mkdir(parents=True, exist_ok=True)
    stats = out / f"stats-{month}.json"
    if stats.exists():
        return f"{month} already done"
    deadline = time.time() + wait_hours * 3600
    while not src.exists():
        if time.time() > deadline:
            raise TimeoutError(f"{src} did not arrive")
        time.sleep(15)
    la0, la1, lo0, lo1 = AREA
    days, fleet = {}, set()
    part = out / f"area-{month}.csv.gz.part"
    with tarfile.open(src, "r|bz2") as tar, gzip.open(part, "wb", compresslevel=3) as w:
        w.write(b"vehicle,lat,lon,time,speed,heading,for_hire,engine\n")
        for m in tar:
            f = tar.extractfile(m) if m.isfile() and ".csv" in m.name else None  # skips README
            if f is None:
                continue
            day = m.name.rsplit("/", 1)[-1][:8]
            stamp = f"{day[:4]}-{day[4:6]}-{day[6:]}".encode()
            rows = invalid = malformed = wrong = kept = zero = 0
            seen = set()
            for line in f:
                rows += 1
                p = line.rstrip().split(b",")
                if len(p) != 9:
                    malformed += 1
                    continue
                seen.add(p[0])
                if p[1] != b"1":
                    invalid += 1
                    continue
                if not p[4].startswith(stamp):
                    wrong += 1
                zero += p[5] == b"0"
                try:
                    lat, lon = float(p[2]), float(p[3])
                except ValueError:
                    malformed += 1
                    continue
                if la0 <= lat <= la1 and lo0 <= lon <= lo1:
                    kept += 1
                    w.write(b",".join((p[0], *p[2:])) + b"\n")
            days[day] = dict(rows=rows, gps_invalid=invalid, malformed=malformed, wrong_date=wrong,
                             zero_speed=zero, vehicles=len(seen), kept=kept)
            fleet |= seen
    part.replace(out / f"area-{month}.csv.gz")
    stats.write_text(json.dumps({"month": month, "area": AREA, "vehicles": len(fleet),
                                 "days": dict(sorted(days.items()))}, indent=1))
    return f"{month} {len(days)} days, {sum(d['rows'] for d in days.values()):,} rows"


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("first")
    ap.add_argument("last")
    ap.add_argument("--jobs", type=int, default=2)
    ap.add_argument("--wait-hours", type=float, default=12)
    a = ap.parse_args()
    with concurrent.futures.ProcessPoolExecutor(a.jobs) as ex:
        jobs = [ex.submit(extract, m, a.wait_hours) for m in months(a.first, a.last)]
        for j in concurrent.futures.as_completed(jobs):
            print(time.strftime("%H:%M"), j.result(), flush=True)
