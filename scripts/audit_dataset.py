"""Reproducible audit of the raw UCI Metro Interstate Traffic Volume file.

Usage (from the repository root, Python 3.9+, no third-party packages):

    python scripts/audit_dataset.py
    python scripts/audit_dataset.py --csv PATH --json reports/audit.json

The output is JSON with a fixed key order and no run-time timestamps, so two
runs on the same file are byte-identical. The exit code is 0 only when the
file is the expected one and every integrity check passes.

Forecasting rule: predict the volume of hour T using volumes at T-1, T-24 and
T-168. Lags are looked up by timestamp, never by row position. Nothing is
imputed: a sample is usable only if its target and all its lags were observed.
"""

import argparse
import csv
import hashlib
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CSV = ROOT / "data" / "raw" / "Metro_Interstate_Traffic_Volume.csv"
SHA256 = "749c90d720360a4215bb15345526073c079ba4cc95e3fa558796d083f85fce9e"
COLUMNS = [
    "holiday", "temp", "rain_1h", "snow_1h", "clouds_all",
    "weather_main", "weather_description", "date_time", "traffic_volume",
]
HOUR = timedelta(hours=1)
LAGS = (1, 24, 168)
LAG_SETS = {
    "1": (1,),
    "1,24,168": LAGS,
    "1,2,3,24,168": (1, 2, 3, 24, 168),
    "1-24,168": tuple(range(1, 25)) + (168,),
}
NEAR_ZERO_BELOW = 50  # vehicles/hour; flagged, never deleted
COPY_RUN_MIN = 4      # consecutive hours identical to the previous day
MAX_RAIN_MM = 100     # hourly rain above this is treated as invalid
PARTITIONS = ("train", "validation", "calibration", "test")

# Partition start dates, then the exclusive end of the test period.
SELECTED_SPLIT = "B_full_year_calibration"
SPLITS = {
    "A_original": ("2012-10-01", "2016-10-01", "2017-04-01", "2017-10-01", "2018-10-01"),
    "B_full_year_calibration": ("2012-10-01", "2016-04-01", "2016-10-01", "2017-10-01", "2018-10-01"),
    "C_full_year_validation": ("2012-10-01", "2015-10-01", "2016-10-01", "2017-10-01", "2018-10-01"),
}


def load(path):
    """Read the CSV strictly: a schema or type problem raises an error."""
    with open(path, encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != COLUMNS:
            raise ValueError(f"unexpected columns: {reader.fieldnames}")
        rows = list(reader)
    for row in rows:
        row["ts"] = datetime.strptime(row["date_time"], "%Y-%m-%d %H:%M:%S")
        row["traffic_volume"] = int(row["traffic_volume"])
        row["clouds_all"] = int(row["clouds_all"])
        for name in ("temp", "rain_1h", "snow_1h"):
            row[name] = float(row[name])
    return rows


def hours(start, stop):
    """Yield every hour in [start, stop)."""
    while start < stop:
        yield start
        start += HOUR


def find_copied_runs(volume, grid):
    """Runs of >= COPY_RUN_MIN hours whose volume equals the previous day's."""
    runs, run = [], []
    for ts in grid:
        if ts in volume and volume.get(ts - 24 * HOUR) == volume[ts]:
            run.append(ts)
            continue
        if len(run) >= COPY_RUN_MIN:
            runs.append(run)
        run = []
    if len(run) >= COPY_RUN_MIN:
        runs.append(run)
    return runs


def usable(volume, lags):
    return [t for t in volume if all(t - lag * HOUR in volume for lag in lags)]


def audit_structure(rows, volume, grid):
    by_ts = defaultdict(list)
    for row in rows:
        by_ts[row["ts"]].append(row)
    observed = sorted(volume)
    gaps = [
        (int((b - a) / HOUR) - 1, a, b)
        for a, b in zip(observed, observed[1:]) if b - a > HOUR
    ]
    longest = max(gaps)
    expected, seen = Counter(t.year for t in grid), Counter(t.year for t in observed)
    return {
        "rows": len(rows),
        "empty_cells": sum(str(row[c]).strip() == "" for row in rows for c in COLUMNS),
        "first_timestamp": str(grid[0]),
        "last_timestamp": str(grid[-1]),
        "off_hour_timestamps": sum(bool(t.minute or t.second) for t in volume),
        "rows_sorted_by_time": all(a["ts"] <= b["ts"] for a, b in zip(rows, rows[1:])),
        "unique_timestamps": len(volume),
        "surplus_rows": len(rows) - len(volume),
        "repeated_timestamps": sum(len(g) > 1 for g in by_ts.values()),
        "identical_duplicate_rows": len(rows) - len({tuple(r[c] for c in COLUMNS) for r in rows}),
        "timestamps_with_conflicts": {
            c: sum(len({r[c] for r in g}) > 1 for g in by_ts.values())
            for c in COLUMNS if c != "date_time"
        },
        "rows_where_previous_row_is_same_hour": sum(
            a["ts"] == b["ts"] for a, b in zip(rows, rows[1:])
        ),
        "expected_hours": len(grid),
        "missing_hours": len(grid) - len(volume),
        "missing_percent": round(100 * (1 - len(volume) / len(grid)), 2),
        "gaps": len(gaps),
        "single_hour_gaps": sum(size == 1 for size, _, _ in gaps),
        "longest_gap": {
            "missing_hours": longest[0], "after": str(longest[1]), "before": str(longest[2]),
        },
        "coverage_by_year": {
            str(y): {"observed": seen[y], "percent": round(100 * seen[y] / n, 1)}
            for y, n in sorted(expected.items())
        },
    }


def audit_values(rows, volume, near_zero, copied_runs):
    wet = {"Rain", "Drizzle", "Thunderstorm"}
    years = sorted({r["ts"].year for r in rows})
    rain = [r for r in rows if r["rain_1h"] > MAX_RAIN_MM]
    snow = [r for r in rows if r["weather_main"] == "Snow"]
    flagged = [r for r in rows if r["holiday"] != "None"]
    volumes = sorted(volume.values())
    q1, q3 = volumes[len(volumes) // 4], volumes[3 * len(volumes) // 4]
    return {
        "traffic_volume": {
            "min": volumes[0], "median": median(volumes), "max": volumes[-1],
            "zero_hours": volumes.count(0),
            "iqr_outliers": sum(
                v < q1 - 1.5 * (q3 - q1) or v > q3 + 1.5 * (q3 - q1) for v in volumes
            ),
            "near_zero_hours": len(near_zero),
            "near_zero_by_date": dict(sorted(Counter(str(t.date()) for t in near_zero).items())),
            "copied_runs": len(copied_runs),
            "copied_hours": sum(map(len, copied_runs)),
            "longest_copied_run": max(map(len, copied_runs)),
        },
        "temp_zero_kelvin_rows": sum(r["temp"] == 0 for r in rows),
        "temp_valid_range_k": [
            min(r["temp"] for r in rows if r["temp"] > 0), max(r["temp"] for r in rows),
        ],
        "invalid_rain": [{"timestamp": str(r["ts"]), "mm": r["rain_1h"]} for r in rain],
        "max_valid_rain_mm": max(r["rain_1h"] for r in rows if r["rain_1h"] <= MAX_RAIN_MM),
        "clouds_range": [min(r["clouds_all"] for r in rows), max(r["clouds_all"] for r in rows)],
        "rain_by_year": {
            str(y): {
                "wet_label_rows": sum(r["ts"].year == y and r["weather_main"] in wet for r in rows),
                "nonzero_rain_rows": sum(r["ts"].year == y and r["rain_1h"] > 0 for r in rows),
            } for y in years
        },
        "snow_label_rows": len(snow),
        "snow_label_rows_with_zero_snowfall": sum(r["snow_1h"] == 0 for r in snow),
        "nonzero_snow_rows": sum(r["snow_1h"] > 0 for r in rows),
        "holiday_flagged_days": len({r["ts"].date() for r in flagged}),
        "holiday_flag_hours_of_day": sorted({r["ts"].hour for r in flagged}),
    }


def audit_split(volume, bounds, flagged, first):
    edges = [datetime.fromisoformat(b) for b in bounds]
    samples = usable(volume, LAGS)
    result = {}
    for name, lo, hi in zip(PARTITIONS, edges, edges[1:]):
        observed = [t for t in volume if lo <= t < hi]
        inside = [t for t in samples if lo <= t < hi]
        lags = {t: [t - lag * HOUR for lag in LAGS] for t in inside}
        months = Counter(t.month for t in inside)
        result[name] = {
            "first_target": str(min(inside)),
            "last_target": str(max(inside)),
            "observed_hours": len(observed),
            "coverage_percent": round(100 * len(observed) / ((hi - max(lo, first)) / HOUR), 1),
            "usable_samples": len(inside),
            "usable_samples_unflagged": sum(
                t not in flagged and flagged.isdisjoint(lags[t]) for t in inside
            ),
            "flagged_targets": sum(t in flagged for t in inside),
            "near_zero_observed": sum(volume[t] < NEAR_ZERO_BELOW for t in observed),
            "mean_volume": round(mean(volume[t] for t in observed), 1),
            "samples_with_lags_from_earlier_partition": sum(min(lags[t]) < lo for t in inside),
            "samples_by_month": [months[m] for m in range(1, 13)],
        }
    return result


def check_split(volume, bounds, split):
    """Check a split by assigning every usable target independently."""
    edges = [datetime.fromisoformat(b) for b in bounds]
    samples = usable(volume, LAGS)
    owners = {t: [i for i in range(4) if edges[i] <= t < edges[i + 1]] for t in samples}
    ordered = [owners[t][0] for t in sorted(samples) if owners[t]]
    return {
        "boundaries_increase": edges == sorted(set(edges)),
        "every_target_in_exactly_one_partition": all(len(o) == 1 for o in owners.values()),
        "partitions_in_time_order": ordered == sorted(ordered),
        "counts_add_up": sum(p["usable_samples"] for p in split.values()) == len(samples),
        "last_target_before_next_first": all(
            split[a]["last_target"] < split[b]["first_target"]
            for a, b in zip(PARTITIONS, PARTITIONS[1:])
        ),
    }


def run(path):
    digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()
    if digest != SHA256:
        raise ValueError(f"checksum mismatch: expected {SHA256}, got {digest}")
    rows = load(path)
    volume = {}
    for row in rows:
        if volume.setdefault(row["ts"], row["traffic_volume"]) != row["traffic_volume"]:
            raise ValueError(f"conflicting volumes at {row['ts']}")
    grid = list(hours(min(volume), max(volume) + HOUR))
    near_zero = {t for t, v in volume.items() if v < NEAR_ZERO_BELOW}
    copied_runs = find_copied_runs(volume, grid)
    flagged = near_zero.union(*copied_runs)

    structure = audit_structure(rows, volume, grid)
    splits = {n: audit_split(volume, b, flagged, grid[0]) for n, b in SPLITS.items()}
    checks = {
        "timestamps_on_the_hour": structure["off_hour_timestamps"] == 0,
        "rows_sorted_by_time": structure["rows_sorted_by_time"],
        "splits": {n: check_split(volume, b, splits[n]) for n, b in SPLITS.items()},
    }
    return {
        "file": {"name": Path(path).name, "bytes": Path(path).stat().st_size, "sha256": digest},
        "structure": structure,
        "values": audit_values(rows, volume, near_zero, copied_runs),
        "flagged_hours": len(flagged),
        "usable_samples_by_lag_set": {n: len(usable(volume, s)) for n, s in LAG_SETS.items()},
        "selected_split": SELECTED_SPLIT,
        "splits": splits,
        "checks": checks,
    }


def all_true(node):
    return all(map(all_true, node.values())) if isinstance(node, dict) else node is True


def main():
    parser = argparse.ArgumentParser(description="Audit the raw UCI traffic dataset.")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--json", type=Path, help="write the result here instead of stdout")
    args = parser.parse_args()
    if not args.csv.is_file():
        sys.exit(f"error: {args.csv} not found. See data/README.md for download steps.")
    try:
        result = run(args.csv)
    except ValueError as error:
        sys.exit(f"error: {error}")
    text = json.dumps(result, indent=2) + "\n"
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(text, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(text)
    passed = all_true(result["checks"])
    print("All checks passed." if passed else "CHECKS FAILED", file=sys.stderr)
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
