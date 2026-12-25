"""Export the KMITL-area speed study for the browser app in web/.

    python -m scripts.export_local [--source results/local_speed]

Copies hourly aggregates and committed evidence only: the hour, the mean speed
and how many vehicles it rests on. No vehicle ID or GPS point is read or
written. The browser fits the weekday-hour average itself and runs the saved
network on these hours. XGBoost's trees were not saved, so its test forecasts
are copied. tests/web/local.test.js checks the scores against the committed files.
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
SCORES = ["mae", "rmse", "mae_gain_over_baseline"]
FILES = ["hourly.csv", "baselines.json", "quality.json", "models.json", "gain_check.json", "fcnn.json", "test_predictions.csv", "next_hour.json"]


def hundredths(text):
    """A km/h value as a whole number of hundredths. Blank stays missing."""
    return round(float(text) * 100) if text else None


def shorten(value):
    """Network weights to six significant digits, which moves no forecast by 0.01 km/h."""
    if isinstance(value, float):
        return float(f"{value:.6g}")
    if isinstance(value, list):
        return [shorten(v) for v in value]
    return {k: shorten(v) for k, v in value.items()} if isinstance(value, dict) else value


def trial(source):
    """The model trial: scores, the selected network and XGBoost's test forecasts."""
    read = lambda name: json.loads((source / name).read_text(encoding="utf-8"))
    models, rows = read("models.json"), list(csv.DictReader((source / "test_predictions.csv").open(encoding="utf-8")))
    if models["selected_range"] != "fixed":
        raise ValueError("The browser app only knows the fixed range")
    return {
        **{k: models[k] for k in ("hours_compared", "missing_forecast_pct", "selected")},
        "models": {name: {**{k: m[k] for k in SCORES}, "half_width": m["ranges"]["fixed_half_width"], "range": m["ranges"]["options"]["fixed"]["test"]}
                   for name, m in models["models"].items()},
        "gain_check": read("gain_check.json"),
        "network": shorten(read("fcnn.json")),
        "xgboost_forecast": {"start": rows[0]["hour"][:10], "speed": [hundredths(r["xgboost_forecast"]) for r in rows]},
    }


def export(source):
    rows = list(csv.DictReader((source / "hourly.csv").open(encoding="utf-8")))
    start = datetime.fromisoformat(rows[0]["hour"])
    for i, row in enumerate(rows):
        if datetime.fromisoformat(row["hour"]) != start + timedelta(hours=i):
            raise ValueError(f"hourly.csv skips an hour at {row['hour']}")
    quality = json.loads((source / "quality.json").read_text(encoding="utf-8"))
    baselines = json.loads((source / "baselines.json").read_text(encoding="utf-8"))
    return {
        "source_sha256": {n: hashlib.sha256((source / n).read_bytes()).hexdigest() for n in FILES},
        "start": rows[0]["hour"][:10],
        # Hundredths of a km/h. An hour with too few vehicles has no speed and stays missing.
        "speed": [hundredths(r["speed"]) for r in rows],
        "vehicles": [int(float(r["vehicles"] or 0)) for r in rows],
        "baselines": baselines,
        "trial": trial(source),
        # A replay that also knows the hour just past. It missed the 5% gain set beforehand, so it is shown and not offered.
        "next_hour": json.loads((source / "next_hour.json").read_text(encoding="utf-8")),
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
