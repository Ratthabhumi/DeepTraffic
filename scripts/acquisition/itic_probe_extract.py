"""Filter one iTIC probe month (PROBE-YYYYMM.tar.bz2) to a bounding box and count coverage.

Writes hourly aggregates only. Raw GPS traces carry a persistent vehicle ID, so
neither the archive nor any row-level extract may be committed or shared.
Source licence: CC BY 4.0, iTIC Foundation.

  python scripts/acquisition/itic_probe_extract.py PROBE-202511.tar.bz2 hourly.csv
"""
import argparse
import collections
import csv
import tarfile


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("archive")
    ap.add_argument("out")
    ap.add_argument("--box", type=float, nargs=4, default=[13.715, 13.775, 100.765, 100.805],
                    metavar=("LAT0", "LAT1", "LON0", "LON1"), help="default: around KMITL")
    a = ap.parse_args()
    la0, la1, lo0, lo1 = a.box
    agg = collections.defaultdict(lambda: [0, set(), 0, 0.0, set()])
    total = invalid = malformed = 0
    days = {}
    with tarfile.open(a.archive, "r|bz2") as tar:
        for m in tar:
            f = tar.extractfile(m) if m.isfile() else None
            if f is None:
                continue
            n = 0
            for line in f:
                n += 1
                p = line.split(b",")
                try:
                    lat, lon = float(p[2]), float(p[3])
                    if not (la0 <= lat <= la1 and lo0 <= lon <= lo1):
                        invalid += p[1] != b"1"
                        continue
                    if p[1] != b"1":
                        invalid += 1
                        continue
                    speed, hour = float(p[5]), p[4][:13].decode()
                except (IndexError, ValueError):
                    malformed += 1
                    continue
                g = agg[hour]
                g[0] += 1
                g[1].add(p[0])
                if speed > 0:
                    g[2] += 1
                    g[3] += speed
                    g[4].add(p[0])
            days[m.name.rsplit("/", 1)[-1][:8]] = n
            total += n
    with open(a.out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["hour", "pings", "vehicles", "moving_pings", "mean_moving_speed", "moving_vehicles"])
        for h, g in sorted(agg.items()):
            w.writerow([h, g[0], len(g[1]), g[2], round(g[3] / g[2], 2) if g[2] else "", len(g[4])])
    print(f"rows {total}, gps-invalid {invalid}, malformed {malformed}, day files {len(days)}")
    print("rows per day file", dict(sorted(days.items())))


if __name__ == "__main__":
    main()
