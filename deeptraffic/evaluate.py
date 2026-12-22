"""Step 3. Open the test year once, after every decision is committed.

    python -m deeptraffic.evaluate            first and only scoring run
    python -m deeptraffic.evaluate --verify   recompute and compare, change nothing

The first run refuses to start if the code, config or calibration differ from
the last commit, or if test results already exist.
"""

import argparse
import json
import pickle
import subprocess
import sys

import numpy as np
import pandas as pd

from deeptraffic import conformal, data, features, metrics
from deeptraffic.calibrate import CONFIG, MODELS
from deeptraffic.select import ROOT, write_json

RESULT = ROOT / "results" / "test.json"
PREDICTIONS = ROOT / "results" / "test_predictions.csv"
REGIMES = [0, 1500, 4500, np.inf]  # bins of forecast volume, known at issue time


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()


def block_ci(values, weeks, draws=2000):
    """95% interval for a mean, resampling whole weeks to respect autocorrelation."""
    by_week = pd.DataFrame({"v": np.asarray(values, dtype=float), "w": weeks}).groupby("w")["v"].agg(["sum", "count"])
    pick = np.random.default_rng(0).integers(0, len(by_week), (draws, len(by_week)))
    means = by_week["sum"].to_numpy()[pick].sum(1) / by_week["count"].to_numpy()[pick].sum(1)
    return [float(v) for v in np.percentile(means, [2.5, 97.5])]


def breakdown(keys, y, p, lo, hi, alpha):
    frame = pd.DataFrame({"y": y.to_numpy(), "p": p, "lo": lo, "hi": hi, "k": np.asarray(keys)})
    return {str(k): {**metrics.interval(g.y, g.lo, g.hi, alpha), "mae": metrics.point(g.y, g.p)["mae"]}
            for k, g in frame.groupby("k", sort=True)}


def rolling_recalibration(volume, model, config):
    """Secondary diagnostic: each test month uses the previous 12 months of errors."""
    start, end = data.bounds("test")
    x, y = features.supervised(volume, data.bounds("calibration")[0], end)
    p, spec, parts = model.predict(x), config["interval"], []
    for month in pd.date_range(start, end, freq="MS", inclusive="left"):
        past = (x.index >= month - pd.DateOffset(months=12)) & (x.index < month)
        now = (x.index >= month) & (x.index < month + pd.DateOffset(months=1))
        cal = conformal.calibrate(x.index[past], y[past], p[past], spec["grouping"], spec["alpha"])
        parts.append(pd.DataFrame(dict(zip(("lo", "hi"), conformal.apply(cal, x.index[now], p[now]))), index=x.index[now]))
    band = pd.concat(parts)
    truth = y[band.index]
    return {"overall": metrics.interval(truth, band.lo, band.hi, spec["alpha"]),
            "coverage_by_month": {str(k): float(v) for k, v in
                                  ((truth >= band.lo) & (truth <= band.hi)).groupby(band.index.strftime("%Y-%m")).mean().items()}}


def evaluate():
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    calibration = json.loads((ROOT / "results" / "calibration.json").read_text(encoding="utf-8"))
    fitted, alpha = pickle.loads(MODELS.read_bytes()), config["interval"]["alpha"]
    volume = data.load_volume("test")
    start, end = data.bounds("test")
    x, y = features.supervised(volume, start, end)
    grid = pd.date_range(start, end, freq="h", inclusive="left")
    issuable = features.lag_frame(volume, grid).notna().all(axis=1)
    weeks = x.index.to_period("W").astype(str)

    result = {"samples": len(x), "calendar_hours": len(grid),
              "forecast_unavailable_hours": int((~issuable).sum()),
              "forecast_issued_but_target_unobserved_hours": int((issuable & ~grid.isin(volume.index)).sum()),
              "models": {}}
    table, errors = pd.DataFrame(index=x.index), {}
    off_day = np.where((x["weekday"] >= 5) | (x["holiday"] == 1), "day_off", "workday")
    for name, model in fitted.items():
        p = model.predict(x)
        lo, hi = conformal.apply(calibration["models"][name]["interval"], x.index, p)
        errors[name] = np.abs(p - y.to_numpy())
        covered = (y.to_numpy() >= lo) & (y.to_numpy() <= hi)
        regime = pd.cut(p, REGIMES, right=False, labels=["low_under_1500", "medium_1500_4500", "high_over_4500"])
        cut = lambda keys: breakdown(keys, y, p, lo, hi, alpha)
        result["models"][name] = {
            "point": metrics.point(y, p), "mae_ci95": block_ci(errors[name], weeks),
            "interval": metrics.interval(y, lo, hi, alpha), "coverage_ci95": block_ci(covered, weeks),
            "by_month": cut(x.index.strftime("%Y-%m")), "by_hour": cut(x.index.hour),
            "by_day_type": cut(off_day), "by_federal_holiday": cut(x["holiday"].astype(int)),
            "by_forecast_regime": cut(regime.astype(str)),
        }
        table[[f"{name}_forecast", f"{name}_low", f"{name}_high"]] = np.column_stack([p, lo, hi])
    product = config["product_model"]
    result["product_model"] = product
    result["mae_difference_vs_product"] = {
        n: {"mean": float((e - errors[product]).mean()), "ci95": block_ci(e - errors[product], weeks)}
        for n, e in errors.items() if n != product}
    result["rolling_recalibration_diagnostic"] = rolling_recalibration(volume, fitted[product], config)
    return result, table.round(1).rename_axis("target_hour")


def close(a, b, tolerance=1e-3):
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(close(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(map(close, a, b))
    if isinstance(a, float):
        return abs(a - b) <= tolerance * max(1, abs(a))
    return a == b


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--verify", action="store_true")
    if parser.parse_args().verify:
        saved = json.loads(RESULT.read_text(encoding="utf-8"))
        saved.pop("evaluated_at_commit")
        same = close(saved, evaluate()[0])
        print("Test results reproduced." if same else "MISMATCH with results/test.json")
        sys.exit(not same)
    if RESULT.exists():
        sys.exit("error: the test set was already scored. Use --verify to reproduce it.")
    if git("status", "--porcelain", "--", "deeptraffic", "scripts", "configs", "results"):
        sys.exit("error: commit all code, config and calibration before opening the test set.")
    commit = git("rev-parse", "HEAD")
    result, table = evaluate()
    write_json(RESULT, {"evaluated_at_commit": commit, **result})
    table.to_csv(PREDICTIONS, lineterminator="\n")
    for name, r in result["models"].items():
        print(name, r["point"], r["interval"])


if __name__ == "__main__":
    main()
