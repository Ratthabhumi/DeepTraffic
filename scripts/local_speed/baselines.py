"""Three day-ahead baselines with 90% ranges, following LOCAL_SPEED_EXPERIMENT_PLAN.md.

  python scripts/local_speed/baselines.py

Reads results/local_speed/hourly.csv (in Git, no vehicle IDs), so it runs without the
GPS archive. Writes results/local_speed/baselines.json. Needs numpy and pandas.
"""
import json
import pathlib

import numpy as np
import pandas as pd

RESULTS = pathlib.Path(__file__).parents[2] / "results" / "local_speed"
SPLITS = {"train": ("2024-01", "2025-03"), "validation": ("2025-04", "2025-06"),
          "calibration": ("2025-07", "2025-09"), "test": ("2025-10", "2025-12")}
NAMES = ["weekday_hour", "previous_day", "previous_week"]
LEVEL, SEED, BOOT = 0.9, 20261223, 2000


def part(x, name):
    first, last = SPLITS[name]
    return x.loc[first:last]


def fit(y):
    """Weekday-hour means and the constant from a fitting period; missing hours are left out."""
    y = y.dropna()
    return y.groupby([y.index.day_of_week, y.index.hour]).mean(), y.mean()


def forecasts(y, index, table):
    """Forecasts for `index`. The newest input is the hourly mean 24 hours earlier."""
    key = pd.MultiIndex.from_arrays([index.day_of_week, index.hour])
    lag = lambda hours: y.reindex(index - pd.Timedelta(hours=hours)).to_numpy()
    return pd.DataFrame({"weekday_hour": table.reindex(key).to_numpy(),
                         "previous_day": lag(24), "previous_week": lag(168)}, index=index)


def half_width(errors, level=LEVEL):
    """Split conformal half-width: the ceil((n + 1) * level)-th smallest absolute error."""
    e = np.sort(np.abs(np.asarray(errors)))
    k = int(np.ceil((len(e) + 1) * level))
    return float(e[k - 1]) if k <= len(e) else float("inf")


def is_day(index):
    return (index.hour >= 6) & (index.hour < 22)


def day_bootstrap(diff, rng):
    """95% interval of the mean of an hourly series, resampling whole days."""
    g = diff.groupby(diff.index.normalize())
    s, n = g.sum().to_numpy(), g.size().to_numpy()
    pick = rng.integers(0, len(s), (BOOT, len(s)))
    return np.percentile(s[pick].sum(1) / n[pick].sum(1), [2.5, 97.5]).tolist()


def score(y, f, constant):
    e = f - y
    return {"hours": len(y), "mae": e.abs().mean(), "rmse": float(np.sqrt((e ** 2).mean())), "bias": e.mean(),
            "r2_vs_constant": 1 - (e ** 2).sum() / ((y - constant) ** 2).sum(),
            "abs_error_quantiles": e.abs().quantile([.5, .8, .9, .95]).to_dict()}


def evaluate(y, vehicles, name, table, constant, rng):
    actual = part(y, name)
    f = forecasts(y, actual.index, table)
    target = actual.notna()
    use = target & f.notna().all(axis=1)
    a, g, n = actual[use], f[use], part(vehicles, name)[use]
    groups = {"month": a.index.strftime("%Y-%m"), "hour": a.index.hour,
              "vehicles": pd.cut(n, [4, 9, 19, 999], labels=["5-9", "10-19", "20+"]).astype(str)}
    base = (constant - a).abs()
    out = {"hours_in_split": len(actual), "hours_with_target": int(target.sum()), "hours_compared": int(use.sum()),
           "constant": score(a, pd.Series(constant, a.index), constant), "baselines": {}}
    for b in NAMES:
        err = (g[b] - a).abs()
        gain = base - err
        out["baselines"][b] = {
            **score(a, g[b], constant),
            "missing_forecast_pct": 100 * f[b][target].isna().mean(),
            "mae_gain_over_constant": {"mean": gain.mean(), "ci95": day_bootstrap(gain, rng)},
            "mae_by": {k: err.groupby(v).mean().to_dict() for k, v in groups.items()}}
    return out, a, g, groups


def noise_share(f, y, variance):
    """How much of the squared error is sampling noise in the observed hourly mean itself.

    Descriptive, added after the first scoring. It changes no forecast, range or gate rule.
    """
    e = f - y
    return {"mse": (e ** 2).mean(), "sampling_variance": variance[e.index].mean(),
            "share": variance[e.index].mean() / (e ** 2).mean(), "bias_by_month": e.groupby(e.index.strftime("%Y-%m")).mean().to_dict()}


def main():
    h = pd.read_csv(RESULTS / "hourly.csv", index_col=0, parse_dates=True)
    y, rng = h.speed, np.random.default_rng(SEED)
    train, both = part(y, "train"), y.loc[SPLITS["train"][0]:SPLITS["validation"][1]]
    result = {"horizon_hours": 24, "splits": SPLITS, "level": LEVEL}
    result["validation"], *_ = evaluate(y, h.vehicles, "validation", *fit(train), rng)
    chosen = min(NAMES, key=lambda b: result["validation"]["baselines"][b]["mae"])
    result["chosen_on_validation"] = chosen
    table, constant = fit(both)
    cal, ca, cf, _ = evaluate(y, h.vehicles, "calibration", table, constant, rng)
    result["calibration"] = {"hours_compared": cal["hours_compared"],
                             "mae": {b: cal["baselines"][b]["mae"] for b in NAMES}}
    result["test"], ta, tf, groups = evaluate(y, h.vehicles, "test", table, constant, rng)
    result["sampling_noise_in_test_error"] = noise_share(tf[chosen], ta, h.sampling_variance)
    result["intervals"] = {}
    for b in NAMES:
        e, err, day = (cf[b] - ca), (tf[b] - ta).abs(), is_day(ta.index)
        one = np.full(len(ta), half_width(e))
        two = np.where(day, half_width(e[is_day(ca.index)]), half_width(e[~is_day(ca.index)]))
        res = {}
        for label, w in {"one_width": one, "day_night_widths": two}.items():
            hit = (err <= w).astype(float)
            res[label] = {"half_width": sorted(set(np.round(w, 3))), "coverage": hit.mean(), "coverage_ci95": day_bootstrap(hit, rng),
                          "mean_width": float(2 * w.mean()), "median_width": float(2 * np.median(w)),
                          "coverage_day": hit[day].mean(), "coverage_night": hit[~day].mean(),
                          "coverage_by": {k: hit.groupby(v).mean().to_dict() for k, v in groups.items()}}
        result["intervals"][b] = res

    q = json.loads((RESULTS / "quality.json").read_text())
    r = result["intervals"][chosen]["one_width"]
    left = q["reliability"]["after_removing_weekday_hour_mean"]["ci95"][0]
    gain = [result[s]["baselines"][chosen]["mae_gain_over_constant"]["ci95"][0] for s in ("validation", "test")]
    result["gate"] = {
        "coverage": bool(q["usable_pct"] >= 95 and q["worst_month_pct"] >= 90),
        "useful_baseline": bool(min(gain) > 0),
        "trustworthy_range": bool(.87 <= r["coverage"] <= .93 and min(r["coverage_by"]["month"].values()) >= .85),
        "something_left_to_learn": bool(left > .10)}
    result["gate"]["passed"] = all(result["gate"].values())
    text = json.dumps(json.loads(json.dumps(result, default=float), parse_float=lambda s: round(float(s), 4)), indent=1)
    (RESULTS / "baselines.json").write_text(text + "\n", encoding="utf-8", newline="\n")
    print(text)


if __name__ == "__main__":
    main()
