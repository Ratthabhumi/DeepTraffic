"""Step 1. Choose every setting on training and validation data only.

    python -m deeptraffic.select

Writes results/validation.json and configs/frozen.json. Calibration and test
rows are dropped at load time, so they cannot influence any choice here.
"""

import json
from concurrent.futures import ProcessPoolExecutor
from itertools import product
from pathlib import Path

import numpy as np
import pandas as pd

from deeptraffic import conformal, data, features, metrics, models

ROOT = Path(__file__).resolve().parents[1]
ALPHA = 0.1
FINAL_SEED = 0
SEEDS = range(5)
# Eighteen configurations each, so neither learner gets a larger tuning budget.
GRIDS = {
    "xgboost": [dict(max_depth=d, learning_rate=r, objective=o) for d, r, o in product(
        (3, 4, 6), (0.03, 0.1, 0.2), ("reg:squarederror", "reg:absoluteerror"))],
    "fcnn": [dict(hidden=h, learning_rate=r, loss=l) for h, r, l in product(
        ((64, 64), (128, 64), (128, 128, 64)), (3e-4, 1e-3, 3e-3), ("mse", "mae"))],
}
# Earlier cold season inside the training period, trained only on data before it.
WINTER = (pd.Timestamp("2013-10-01"), pd.Timestamp("2014-04-01"))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8", newline="\n")


def fit_one(job):
    name, params, train, val = job
    model = models.make(name, **params).fit(*train, *(val or ()))
    return model


def main():
    volume = data.load_volume("validation")
    train = features.supervised(volume, *data.bounds("train"))
    val = features.supervised(volume, *data.bounds("validation"))
    flagged = data.flagged_hours(volume)
    clean = ~features.uses_flagged(val[0].index, flagged)
    val_clean = (val[0][clean], val[1][clean])
    score = lambda model: metrics.point(val_clean[1], model.predict(val_clean[0]))

    report = {"samples": {"train": len(train[0]), "validation": len(val[0]),
                          "validation_unflagged": int(clean.sum())}, "grid": {}, "models": {}}
    chosen = {"historical_average": {}, "last_week": {}}
    with ProcessPoolExecutor(5) as pool:
        jobs = [(n, {**p, "seed": FINAL_SEED}, train, val_clean) for n in GRIDS for p in GRIDS[n]]
        fitted = list(pool.map(fit_one, jobs))
        for name in GRIDS:
            rows = [{**{k: v for k, v in job[1].items() if k != "seed"}, "steps": m.best_steps,
                     "mae": score(m)["mae"], "rmse": score(m)["rmse"]}
                    for job, m in zip(jobs, fitted) if job[0] == name]
            report["grid"][name] = rows
            best = min(rows, key=lambda r: r["mae"])
            chosen[name] = {k: v for k, v in best.items() if k not in ("mae", "rmse")}

        seeded = {}
        jobs = [(n, {**{k: v for k, v in chosen[n].items() if k != "steps"}, "seed": s}, train, val_clean)
                for n in GRIDS for s in SEEDS]
        for job, m in zip(jobs, pool.map(fit_one, jobs)):
            seeded.setdefault(job[0], []).append(m)

        before = features.supervised(volume, data.EDGES[0], WINTER[0])
        winter = features.supervised(volume, *WINTER)
        jobs = [(n, {**chosen[n], **({"seed": FINAL_SEED} if n in GRIDS else {})}, before, None) for n in chosen]
        winter_models = dict(zip(chosen, pool.map(fit_one, jobs)))

    final = {n: models.make(n).fit(*train) for n in ("historical_average", "last_week")}
    final.update({n: seeded[n][FINAL_SEED] for n in GRIDS})
    for name, model in final.items():
        entry = {"unflagged": score(model), "all": metrics.point(val[1], model.predict(val[0]))}
        if name in seeded:
            maes = [score(m)["mae"] for m in seeded[name]]
            entry["mae_over_seeds"] = {"values": maes, "mean": float(np.mean(maes)), "sd": float(np.std(maes, ddof=1))}
        entry["earlier_winter"] = metrics.point(winter[1], winter_models[name].predict(winter[0]))
        report["models"][name] = entry
    report["samples"]["earlier_winter_train"] = len(before[0])
    report["fcnn_history"] = final["fcnn"].history

    rank = lambda n: report["models"][n].get("mae_over_seeds", {}).get("mean", report["models"][n]["unflagged"]["mae"])
    winner = min(final, key=rank)

    # Choose the interval grouping inside validation: calibrate Apr-Jun, score Jul-Sep.
    x, y = val_clean
    p = final[winner].predict(x)
    early = x.index < pd.Timestamp("2016-07-01")
    report["interval_grouping"] = {}
    for grouping in conformal.GROUPINGS:
        cal = conformal.calibrate(x.index[early], y[early], p[early], grouping, ALPHA)
        report["interval_grouping"][grouping] = metrics.interval(
            y[~early], *conformal.apply(cal, x.index[~early], p[~early]), ALPHA)
    grouping = min(conformal.GROUPINGS, key=lambda g: report["interval_grouping"][g]["interval_score"])

    report["winner"] = winner
    write_json(ROOT / "results" / "validation.json", report)
    write_json(ROOT / "configs" / "frozen.json", {
        "horizon_hours": 1, "lags_hours": list(features.LAGS), "features": list(train[0].columns),
        "split_start_dates": [str(e.date()) for e in data.EDGES], "seed": FINAL_SEED,
        "models": chosen, "product_model": winner,
        "refit_on": ["train", "validation"],
        "interval": {"method": "split conformal, absolute residuals", "grouping": grouping,
                     "nominal_coverage": 1 - ALPHA, "alpha": ALPHA, "calibrated_on": "calibration"},
        "secondary_diagnostic": "recalibrate each test month on the previous 12 months of residuals",
    })
    for name in final:
        m = report["models"][name]
        print(f"{name:20s} unflagged MAE {m['unflagged']['mae']:7.1f} RMSE {m['unflagged']['rmse']:7.1f}"
              f" | all {m['all']['mae']:7.1f} | winter {m['earlier_winter']['mae']:7.1f}", m.get("mae_over_seeds", ""))
    print(json.dumps(chosen), winner, json.dumps(report["interval_grouping"], indent=1))


if __name__ == "__main__":
    main()
