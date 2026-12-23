"""Export the KMITL-area speed study for the browser app in web/.

    python -m scripts.export_local [--source results/local_speed]

Copies hourly aggregates and committed evidence only: the hour, the mean speed
and how many vehicles it rests on. No vehicle ID or GPS point is read or
written. The browser fits the weekday-hour average itself from these hours, and
tests/web/local.test.js checks that it reaches the scores in baselines.json.
"""

import argparse
import csv
import hashlib
import json
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).parents[1]
QUALITY = ["period", "hours", "min_vehicles", "usable_hours", "usable_pct", "worst_month_pct", "usable_pct_by_hour",
           "vehicles_per_hour_quantiles", "missing_runs", "sampling_error", "stops_effect_by_hour"]


def export(source):
    rows = list(csv.DictReader((source / "hourly.csv").open(encoding="utf-8")))
    start = datetime.fromisoformat(rows[0]["hour"])
    for i, row in enumerate(rows):
        if datetime.fromisoformat(row["hour"]) != start + timedelta(hours=i):
            raise ValueError(f"hourly.csv skips an hour at {row['hour']}")
    quality = json.loads((source / "quality.json").read_text(encoding="utf-8"))
    baselines = json.loads((source / "baselines.json").read_text(encoding="utf-8"))
    return {
        "source_sha256": {n: hashlib.sha256((source / n).read_bytes()).hexdigest() for n in ("hourly.csv", "baselines.json", "quality.json")},
        "start": rows[0]["hour"][:10],
        # Hundredths of a km/h. An hour with too few vehicles has no speed and stays missing.
        "speed": [round(float(r["speed"]) * 100) if r["speed"] else None for r in rows],
        "vehicles": [int(float(r["vehicles"] or 0)) for r in rows],
        "baselines": baselines,
        "quality": {**{k: quality[k] for k in QUALITY},
                    "with_stops_difference": quality["sensitivity"]["speed_with_stops"]["mean_difference"],
                    "monthly": [{"month": m["month"], "usable_pct": m["usable_pct"]} for m in quality["monthly"]]},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source", type=Path, default=ROOT / "results" / "local_speed")
    out = ROOT / "web" / "data" / "local.json"
    out.write_text(json.dumps(export(parser.parse_args().source), separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"Exported {out.relative_to(ROOT)}, {out.stat().st_size:,} bytes")
