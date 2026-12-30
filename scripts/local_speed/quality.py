"""Quality and sampling reliability of the hourly target. Trains nothing.

  python scripts/local_speed/quality.py

Reads the output of target.py. Writes results/local_speed/quality.json and
results/local_speed/hourly.csv (aggregates only; speeds blank under 5 vehicles).
"""
import json
import pathlib

import numpy as np
import pandas as pd

from target import CLASSES, FIRST, LAST, LOCAL, MIN_VEHICLES, data_dir, months

RESULTS = pathlib.Path(__file__).parents[2] / "results" / "local_speed"
SEED, SPLITS, BOOT = 20261223, 20, 500


def halves(v, rng, splits=SPLITS):
    """Array (split, hour, 2) of mean speeds in two random halves of each hour's vehicles."""
    codes, hours = pd.factorize(v.hour, sort=True)
    speed, k = v.speed.to_numpy(), len(hours)
    size = np.bincount(codes, minlength=k)
    start = np.concatenate([[0], np.cumsum(size)[:-1]])
    out = np.empty((splits, k, 2))
    for s in range(splits):
        order = np.lexsort((rng.random(len(v)), codes))
        rank = np.arange(len(v)) - start[codes[order]]
        # the odd vehicle goes to a random half
        side = (rank + rng.integers(0, 2, k)[codes[order]]) % 2
        for h in (0, 1):
            pick = order[side == h]
            out[s, :, h] = np.bincount(codes[pick], speed[pick], k) / np.bincount(codes[pick], minlength=k)
    return out, pd.DatetimeIndex(hours)


def spearman_brown(h, weight=None):
    """Mean over splits of the stepped-up correlation between halves."""
    w = np.ones(h.shape[1]) if weight is None else weight
    w = w / w.sum()
    a, b = h[..., 0], h[..., 1]
    a, b = a - (a @ w)[:, None], b - (b @ w)[:, None]
    r = (a * b) @ w / np.sqrt((a * a) @ w * ((b * b) @ w))
    return float(np.mean(2 * r / (1 + r)))


def reliability(v, rng, pattern=None):
    """Estimate and 95% interval from resampling whole days. `pattern` is subtracted first."""
    v = v[v.groupby("hour").speed.transform("size") >= MIN_VEHICLES] if len(v) else v
    h, hours = halves(v, rng)
    if pattern is not None:
        h = h - pattern.reindex(hours).to_numpy()[None, :, None]
    day = pd.factorize(hours.normalize())[0]
    boot = [spearman_brown(h, np.bincount(rng.integers(0, day.max() + 1, day.max() + 1), minlength=day.max() + 1)[day].astype(float))
            for _ in range(BOOT)]
    lo, hi = np.percentile(boot, [2.5, 97.5])
    return {"hours": len(hours), "estimate": round(spearman_brown(h), 3), "ci95": [round(lo, 3), round(hi, 3)]}


def weekday_hour(s):
    return s.groupby([s.index.day_of_week, s.index.hour]).transform("mean")


def missing_runs(bad):
    n = bad.groupby((bad != bad.shift()).cumsum()).sum()
    n = n[n > 0]
    return {"runs": len(n), "one_hour": int((n == 1).sum()), "two_to_five": int(n.between(2, 5).sum()),
            "six_or_more": int((n >= 6).sum()), "longest": int(n.max()) if len(n) else 0}


def main():
    folder, rng = data_dir() / "processed" / "local_speed", np.random.default_rng(SEED)
    h = pd.read_csv(folder / "hourly.csv", index_col=0, parse_dates=True)
    info = json.loads((folder / "monthly.json").read_text())
    vh = pd.concat([pd.read_csv(folder / f"vehicle_hours-{m}.csv.gz", parse_dates=["hour"]) for m in months(FIRST, LAST)],
                   ignore_index=True)
    y, period = h.speed, h.index.to_period("M")
    pattern = weekday_hour(y)
    ok = h.vehicles >= MIN_VEHICLES
    night = (h.index.hour <= 5) | (h.index.hour >= 22)
    r2 = lambda s: 1 - ((s - weekday_hour(s)) ** 2).sum() / ((s - s.mean()) ** 2).sum()

    rows = []
    for i, (p, g) in zip(info, h.groupby(period)):
        v = vh[(vh.hour >= g.index[0]) & (vh.hour <= g.index[-1])]
        rows.append({"month": str(p), "usable_pct": 100 * (g.vehicles >= MIN_VEHICLES).mean(),
                     "median_vehicles": g.vehicles.median(), "mean_speed": g.speed.mean(),
                     "ping_minus_vehicle": (g.speed_ping_weighted - g.speed).mean(),
                     "reliability": reliability(v, rng),
                     **{k: i.get(k) for k in ("local_vehicles", "kept_from_previous_month", "for_hire_vehicle_share",
                                              "for_hire_vehicle_hour_share")}})
        print(rows[-1]["month"], rows[-1]["reliability"], flush=True)

    hours_of = lambda mask: vh[vh.hour.isin(h.index[mask])]
    size = vh.groupby("hour").speed.transform("size")
    g = vh[size >= MIN_VEHICLES].groupby("hour").speed
    h["sampling_variance"] = g.var() / g.size()   # sampling variance of each hourly mean
    noise = h.sampling_variance.mean()
    mix = h[[f"pings_{c}" for c in LOCAL]].div(h.pings, axis=0)[ok]
    x = np.column_stack([np.ones(ok.sum()), mix.iloc[:, 1:]])
    fit = x @ np.linalg.lstsq(x, y[ok].to_numpy(), rcond=None)[0]
    q = [.05, .25, .5, .75, .95]
    diff = lambda c: {"mean_difference": (h[c] - y).mean(), "mean_abs_difference": (h[c] - y).abs().mean(), "r": h[c].corr(y)}
    lights = vh.groupby("light").speed.mean()
    result = {
        "period": [str(h.index[0]), str(h.index[-1])], "hours": len(h), "min_vehicles": MIN_VEHICLES,
        "usable_hours": int(ok.sum()), "usable_pct": 100 * ok.mean(), "worst_month_pct": min(r["usable_pct"] for r in rows),
        "usable_pct_by_threshold": {n: {"all": 100 * (h.vehicles >= n).mean(),
                                        "worst_month": 100 * (h.vehicles >= n).groupby(period).mean().min()} for n in (5, 10, 20)},
        "usable_pct_by_hour": (100 * ok.groupby(h.index.hour).mean()).round(1).to_dict(),
        "vehicles_per_hour_quantiles": h.vehicles.quantile(q).to_dict(), "pings_per_hour_quantiles": h.pings.quantile(q).to_dict(),
        "missing_runs": missing_runs(~ok),
        "speed": {"mean": y.mean(), "sd": y.std(), "quantiles": y.quantile(q).to_dict(), "by_year": y.groupby(y.index.year).mean().to_dict(),
                  "median_by_hour": y.groupby(y.index.hour).median().to_dict(),
                  "r_1h": y.autocorr(1), "r_24h": y.autocorr(24), "r_168h": y.autocorr(168),
                  "weekday_hour_r2_in_sample": r2(y), "weekday_hour_r2_in_sample_06_21": r2(y[~night])},
        "reliability": {
            "all_hours": reliability(vh, rng), "06_21": reliability(hours_of(~night), rng), "22_05": reliability(hours_of(night), rng),
            "after_removing_weekday_hour_mean": reliability(vh, rng, pattern),
            "after_removing_weekday_hour_mean_06_21": reliability(hours_of(~night), rng, pattern),
            **{f"hours_with_{n}_plus": reliability(vh[size >= n], rng) for n in (10, 20)}},
        "sampling_error": {"mean_variance_of_hourly_mean": noise, "typical_error_kmh": float(np.sqrt(noise)),
                           "share_of_hourly_variance": noise / y.var(),
                           "vehicle_sd_within_hour": float(np.sqrt(g.var().mean()))},
        "road_mix": {"mean_share": mix.mean().to_dict(), "r2_of_speed_on_mix_in_sample": 1 - ((y[ok] - fit) ** 2).sum() / ((y[ok] - y.mean()) ** 2).sum()},
        "sensitivity": {c: diff(c) for c in h if c.startswith("speed_")},
        "stops_effect_by_hour": (h.speed_with_stops - y).groupby(h.index.hour).mean().round(2).to_dict(),
        "vehicles_with_for_hire_light_kmh": float(lights.get(True)), "other_vehicles_kmh": float(lights.get(False)),
        "cleaning": {k: sum(i[k] for i in info) for k in ("rows_in_area", "exact_duplicates", "repeated_vehicle_time", "outside_month",
                     "rows_in_box", "speed_invalid", "zero_speed", "moving_points", "local_zero", "local_stops_in_traffic")},
        "moving_points_by_class": {c: sum(i["moving_by_class"].get(c, 0) for i in info) for c in CLASSES},
        "mean_point_speed_by_class": {c: float(np.average([i["moving_speed_by_class"].get(c, 0) for i in info],
                                      weights=[i["moving_by_class"].get(c, 0) for i in info])) for c in CLASSES},
        "monthly": rows}
    RESULTS.mkdir(parents=True, exist_ok=True)
    text = json.dumps(json.loads(json.dumps(result, default=float), parse_float=lambda s: round(float(s), 4)), indent=1)
    (RESULTS / "quality.json").write_text(text + "\n", encoding="utf-8", newline="\n")
    h[["vehicles", "pings", *[f"pings_{c}" for c in CLASSES], "speed", "sampling_variance", "speed_ping_weighted", "speed_with_stops"]].round(2).to_csv(
        RESULTS / "hourly.csv", lineterminator="\n")
    print(text)


if __name__ == "__main__":
    main()
