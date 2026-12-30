"""Check an authorised local vehicle-count file before any model work.

    python -m deeptraffic.local_data FILE.csv
    python -m deeptraffic.local_data FILE.csv --report outputs/quality.md

The expected columns are defined in docs/KMITL_DATA_DICTIONARY.md. Nothing is
filled in or repaired: a problem is reported, and the data owner is asked.
A file with any extra column is refused, so personal data is never loaded.

Exit code: 0 pass, 1 fail, 2 a person must review the warnings.
"""

import argparse
import csv
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from deeptraffic.features import LAGS

COLUMNS = ["timestamp", "gate_id", "direction", "vehicle_type", "vehicle_count", "data_interval"]
KEY = ["timestamp", "gate_id", "direction", "vehicle_type"]
STREAM = ["gate_id", "direction"]
DIRECTIONS = ("in", "out")
VEHICLE_TYPES = ("motorcycle", "car", "pickup", "van", "bus", "truck", "ev", "other", "total")
INTERVALS = (15, 60)  # minutes. Daily totals cannot support an hourly forecast.
TIMEZONE = "Asia/Bangkok"
TIME_FORMAT = r"\d{4}-\d\d-\d\d[ T]\d\d:\d\d(?::00)?(Z|[+-]\d\d:\d\d)?"

# Screening thresholds. They are engineering choices, not properties of KMITL.
MAX_PER_HOUR = 5000     # one gate, one direction
ZERO_RUN_HOURS = 3      # consecutive empty daytime hours
DAYTIME = (6, 22)
COPY_RUN_HOURS = 4      # consecutive hours equal to the day before, as in the Phase 1 audit
MIN_DAYS = 90
MIN_SAMPLES = 2000      # hours with a target and every lag, per gate and direction
MAX_MISSING = 0.05
SHARES = (0.55, 0.15, 0.15, 0.15)
PARTITIONS = ("train", "validation", "calibration", "test")


def read(path):
    """The file as text, refused if a header or a row does not fit the dictionary."""
    with open(path, encoding="utf-8-sig", newline="") as handle:
        lines = csv.reader(handle)
        found = next(lines, [])
        # A value without a header would otherwise be loaded, or shift the row.
        uneven = next((lines.line_num for row in lines if row and len(row) != len(found)), None)
    extra, missing = sorted(set(found) - set(COLUMNS)), sorted(set(COLUMNS) - set(found))
    if extra:
        raise ValueError(f"unexpected columns {extra}. Remove them at the source; they may hold personal data")
    if missing:
        raise ValueError(f"missing columns {missing}")
    if len(found) != len(COLUMNS):
        raise ValueError("a column name is repeated")
    if uneven:
        raise ValueError(f"line {uneven} does not have {len(COLUMNS)} values")
    return pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8-sig")[COLUMNS]


def parse_time(text):
    """Bangkok time without an offset. NaT where the text does not fit TIME_FORMAT.

    A value with an offset is converted. One without is taken as Bangkok time.
    """
    def one(value):
        try:
            t = pd.Timestamp(value)
        except ValueError:
            return pd.NaT
        return t.tz_convert(TIMEZONE).tz_localize(None) if t.tz else t
    known = {v: one(v) for v in text[text.str.fullmatch(TIME_FORMAT)].unique()}
    return pd.to_datetime(text.map(known))


def runs(mask):
    """Lengths and starts of the True runs in a regularly spaced series."""
    group = (mask != mask.shift()).cumsum()[mask]
    return [(g.index[0], len(g)) for _, g in group.groupby(group)]


def hourly(rows):
    """Hourly volume per gate and direction, NaN unless every expected row exists.

    An absent quarter-hour makes the hour unknown, and so does an absent vehicle
    type when there is no total. Neither is counted as zero. Every stream covers
    the period of the whole file, so a gate that starts late or stops early shows
    missing hours.
    """
    minutes = int(rows["data_interval"].iloc[0])
    hour = rows["timestamp"].dt.floor("h")
    period = pd.date_range(hour.min(), hour.max(), freq="h")
    result = {}
    for key, stream in rows.groupby(STREAM):
        kinds = set(stream["vehicle_type"])
        if "total" in kinds:
            stream, kinds = stream[stream["vehicle_type"] == "total"], {"total"}
        else:  # "ev" describes the engine and may repeat vehicles counted elsewhere
            kinds = kinds - {"ev"} or kinds
            stream = stream[stream["vehicle_type"].isin(kinds)]
        bins = stream.groupby(stream["timestamp"].dt.floor("h"))["vehicle_count"].agg(["sum", "size"])
        volume = bins["sum"].where(bins["size"] == len(kinds) * 60 // minutes).astype(float)
        result[key] = volume.reindex(period)
    return result


def split_edges(first, last):
    """Five midnights that cut the period into four parts in time order."""
    start, end = first.normalize(), (last + pd.Timedelta(hours=1)).ceil("D")
    days = (end - start).days
    cuts = [round(days * share) for share in np.cumsum((0, *SHARES))]
    return [start + pd.Timedelta(days=d) for d in cuts]


def usable(volume):
    """Hours whose target and lags were all observed."""
    ok = volume.notna()
    for lag in LAGS:
        ok &= volume.shift(lag).notna()
    return volume.index[ok]


def check(raw):
    """(errors, warnings, one summary per gate and direction)."""
    errors, warnings, rows = [], [], raw.copy()

    def flag(where, bad, message):
        if (n := int(np.sum(bad))):
            where.append(f"{message}: {n:,} row(s), first at line {int(np.argmax(np.asarray(bad))) + 2}")

    if rows.empty:
        return ["the file has no rows"], [], []
    rows["timestamp"] = parse_time(raw["timestamp"])
    offset = raw["timestamp"].str.extract(f"^{TIME_FORMAT}$")[0].notna()
    count = pd.to_numeric(raw["vehicle_count"], errors="coerce").replace([np.inf, -np.inf], np.nan)
    minutes = pd.to_numeric(raw["data_interval"], errors="coerce")

    flag(errors, rows["timestamp"].isna(), "timestamp is not YYYY-MM-DD HH:MM")
    if offset.any() and not offset.all():
        errors.append("some timestamps have a UTC offset and some do not")
    flag(errors, rows["timestamp"].dt.year > 2400, "timestamp is in the Buddhist era; use the Gregorian year")
    flag(errors, rows["timestamp"].dt.year < 2000, "timestamp is before the year 2000")
    flag(errors, raw["gate_id"].str.strip() == "", "gate_id is empty")
    flag(errors, raw["gate_id"] != raw["gate_id"].str.strip(), "gate_id has spaces around it")
    flag(errors, ~raw["direction"].isin(DIRECTIONS), f"direction is not one of {DIRECTIONS}")
    flag(errors, ~raw["vehicle_type"].isin(VEHICLE_TYPES), f"vehicle_type is not one of {VEHICLE_TYPES}")
    flag(errors, count.isna(), "vehicle_count is empty or not a number")
    flag(errors, count < 0, "vehicle_count is negative")
    flag(errors, count % 1 > 0, "vehicle_count is not a whole number")
    if minutes.nunique() != 1 or minutes.iloc[0] not in INTERVALS or minutes.isna().any():
        errors.append(f"data_interval must be one value, {INTERVALS[0]} or {INTERVALS[1]} minutes, in the whole file")
    if errors:
        return errors, warnings, []  # later checks need clean types

    rows["vehicle_count"], rows["data_interval"] = count, minutes.astype(int)
    step, when = pd.Timedelta(minutes=int(minutes.iloc[0])), rows["timestamp"]
    flag(errors, when != when.dt.floor(step), "timestamp is not at the start of its interval")
    exact, same_key = rows.duplicated(), rows.duplicated(KEY)
    flag(errors, exact, "exact duplicate rows")
    flag(errors, same_key & ~exact, "same time, gate, direction and type with a different count")
    if errors:
        return errors, warnings, []

    for gate, group in rows.groupby("gate_id"):
        if set(group["direction"]) != set(DIRECTIONS):
            warnings.append(f"gate {gate}: only direction {sorted(set(group['direction']))}")
    if rows.groupby(STREAM)["vehicle_type"].agg(frozenset).nunique() > 1:
        warnings.append("gates or directions do not share the same vehicle types")
    if "ev" in set(rows["vehicle_type"]):
        warnings.append("'ev' may repeat vehicles counted as car or motorcycle; it is left out of the sum unless it is the only type")

    streams, volumes = [], hourly(rows)
    for key, stream in rows.groupby(STREAM):
        name, volume = " / ".join(key), volumes[key]
        wide = stream.pivot(index="timestamp", columns="vehicle_type", values="vehicle_count")
        grid = pd.date_range(when.min(), when.max(), freq=step)
        if (partial := int(wide.isna().any(axis=1).sum())):
            warnings.append(f"{name}: {partial:,} interval(s) lack some vehicle types; zero or missing must be confirmed")
        parts = wide.drop(columns=["total", "ev"], errors="ignore")
        if "total" in wide and len(parts.columns):
            seen, whole = parts.sum(axis=1), parts.notna().all(axis=1)
            wrong = int(((wide["total"] < seen) | (whole & (wide["total"] > seen))).sum())
            if wrong:
                errors.append(f"{name}: total differs from the sum of its types in {wrong:,} interval(s)")
        if (high := int((volume > MAX_PER_HOUR).sum())):
            warnings.append(f"{name}: {high:,} hour(s) above {MAX_PER_HOUR:,} vehicles")
        day = (volume.index.hour >= DAYTIME[0]) & (volume.index.hour < DAYTIME[1])
        empty = [r for r in runs((volume == 0) & day) if r[1] >= ZERO_RUN_HOURS]
        copied = [r for r in runs((volume > 0) & (volume == volume.shift(24))) if r[1] >= COPY_RUN_HOURS]
        gaps = runs(pd.Series(~grid.isin(wide.index), grid))
        if empty:
            warnings.append(f"{name}: {len(empty)} daytime run(s) of zeros, first {empty[0][0]} for {empty[0][1]} h; possible downtime")
        if copied:
            warnings.append(f"{name}: {len(copied)} run(s) identical to the day before, first {copied[0][0]}; possible filled values")
        missing = float(volume.isna().mean())
        if missing > MAX_MISSING:
            warnings.append(f"{name}: {100 * missing:.1f}% of hours are missing or incomplete")
        samples, edges = usable(volume), split_edges(volume.index[0], volume.index[-1])
        days = (volume.index[-1] - volume.index[0]).days + 1
        if days < MIN_DAYS or len(samples) < MIN_SAMPLES:
            warnings.append(f"{name}: {days} days and {len(samples):,} usable hours; the plan asks for {MIN_DAYS} and {MIN_SAMPLES:,}")
        streams.append({
            "name": name, "first": volume.index[0], "last": volume.index[-1], "hours": len(volume),
            "missing_percent": 100 * missing, "missing_intervals": sum(n for _, n in gaps),
            "longest_gap": max((n for _, n in gaps), default=0) * step,
            "median": volume.median(), "max": volume.max(), "usable": len(samples),
            "split": {p: (a, int(((samples >= a) & (samples < b)).sum()))
                      for p, a, b in zip(PARTITIONS, edges, edges[1:])},
        })
    return errors, warnings, streams


def verdict(errors, warnings):
    return "FAIL" if errors else "REVIEW" if warnings else "PASS"


def render(name, raw, errors, warnings, streams):
    """The Data Quality Report as Markdown."""
    out = [f"# Data quality report: {name}", "", f"**Result: {verdict(errors, warnings)}** ({len(raw):,} rows)", ""]
    for title, items in (("Errors", errors), ("Warnings for a person to review", warnings)):
        out += [f"## {title}", "", *([f"- {i}" for i in items] or ["None."]), ""]
    if streams:
        out += ["## Hourly coverage", "",
                "| Gate / direction | First hour | Last hour | Missing hours | Missing intervals | Longest gap | Median | Max | Usable hours |",
                "|---|---|---|---|---|---|---|---|---|"]
        out += [f"| {s['name']} | {s['first']} | {s['last']} | {s['missing_percent']:.1f}% | {s['missing_intervals']:,} | "
                f"{s['longest_gap']} | {s['median']:,.0f} | {s['max']:,.0f} | {s['usable']:,} |" for s in streams]
        out += ["", "## Proposed split, in time order", "",
                "Start date and usable hours. Fix the split before looking at any model result.", "",
                "| Gate / direction | " + " | ".join(p.capitalize() for p in PARTITIONS) + " |", "|---" * 5 + "|"]
        out += [f"| {s['name']} | " + " | ".join(f"{a:%Y-%m-%d} ({n:,})" for a, n in s["split"].values()) + " |" for s in streams]
        out.append("")
    return "\n".join(out)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("file", type=Path)
    parser.add_argument("--report", type=Path, help="write the Markdown report here instead of the screen")
    args = parser.parse_args(argv)
    try:
        raw = read(args.file)
    except (OSError, ValueError) as error:
        sys.exit(f"error: {error}")
    errors, warnings, streams = check(raw)
    text = render(args.file.name, raw, errors, warnings, streams)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(text, encoding="utf-8", newline="\n")
        print(f"{verdict(errors, warnings)}: {args.report}")
    else:
        print(text)
    return {"PASS": 0, "FAIL": 1, "REVIEW": 2}[verdict(errors, warnings)]


if __name__ == "__main__":
    sys.exit(main())
