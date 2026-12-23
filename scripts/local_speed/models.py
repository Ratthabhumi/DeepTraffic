"""One controlled trial of XGBoost and an FCNN against the weekday-hour average.

  python scripts/local_speed/models.py --stage validation   # choose settings, never reads test
  python scripts/local_speed/models.py --stage final        # refit, calibrate, score test
  python scripts/local_speed/models.py --stage explain      # where the gain comes from

Follows docs/experiments/LOCAL_SPEED_MODEL_TRIAL.md. Reads results/local_speed/hourly.csv,
so it runs without the GPS archive. Needs numpy, pandas, xgboost and torch (CPU).
Writes model_selection.json, models.json, test_predictions.csv,
forecast_table.json, fcnn.json (network weights) and gain_check.json there.
"""
import argparse
import json
import time

import numpy as np
import pandas as pd
import torch
import xgboost as xgb

from baselines import LEVEL, RESULTS, SEED, SPLITS, day_bootstrap, fit, half_width, is_day, part

GRID_XGB = [{"max_depth": d, "n_estimators": n} for d in (2, 3, 4) for n in (100, 300, 600)]
GRID_NET = [{"layers": l, "weight_decay": w} for l in ([16], [32, 16], [64, 32]) for w in (1e-4, 1e-2)]
EPOCHS, SEEDS_SELECT, SEEDS_FINAL = 60, 3, 5
LAG = 24


def features(y, vehicles, index, table):
    """Inputs for each hour in `index`. The newest observation used is 24 hours older."""
    full = pd.date_range(min(y.index[0], index[0] - pd.Timedelta(hours=672)), index[-1], freq="h")
    s, n = y.reindex(full), vehicles.reindex(full).astype(float)
    past = lambda x, hours: x.shift(LAG).rolling(hours, min_periods=hours // 2).mean()
    lags = lambda hours: pd.concat([s.shift(h) for h in hours], axis=1).mean(axis=1)
    f = pd.DataFrame({
        "speed_24h": s.shift(24), "speed_168h": s.shift(168),
        "same_hour_7d": lags(range(24, 169, 24)), "same_weekday_hour_4w": lags(range(168, 673, 168)),
        "level_7d": past(s, 168), "level_28d": past(s, 672),
        "vehicles_24h": n.shift(24), "vehicles_7d": past(n, 168)}, index=full).reindex(index)
    angle = 2 * np.pi * index.hour / 24
    f["hour_sin"], f["hour_cos"] = np.sin(angle), np.cos(angle)
    for d in range(7):
        f[f"weekday_{d}"] = (index.day_of_week == d).astype(float)
    f["weekday_hour"] = table.reindex(pd.MultiIndex.from_arrays([index.day_of_week, index.hour])).to_numpy()
    return f


def rows(y, vehicles, index, table):
    """Inputs and target difference for hours that have both."""
    x = features(y, vehicles, index, table).dropna()
    r = (y.reindex(x.index) - x.weekday_hour).dropna()
    return x.loc[r.index], r


class FCNN(torch.nn.Module):
    def __init__(self, inputs, layers):
        super().__init__()
        size = [inputs, *layers]
        self.hidden = torch.nn.ModuleList(torch.nn.Linear(a, b) for a, b in zip(size, size[1:]))
        self.out = torch.nn.Linear(size[-1], 1)

    def forward(self, x):
        for layer in self.hidden:
            x = torch.relu(layer(x))
        return self.out(x).squeeze(-1)


class Scaler:
    """Standardises with the mean and spread of the fitting rows only."""
    def __init__(self, x):
        self.mean, self.sd = x.mean(), x.std().replace(0, 1)

    def __call__(self, x):
        return torch.tensor(((x - self.mean) / self.sd).to_numpy(), dtype=torch.float32)


def train_net(x, r, layers, weight_decay, epochs, seed, watch=None):
    """Mini-batch gradient descent with backpropagation. `watch` returns the error after each epoch."""
    torch.manual_seed(seed)
    net, loss_fn = FCNN(x.shape[1], layers), torch.nn.MSELoss()
    opt = torch.optim.Adam(net.parameters(), lr=1e-3, weight_decay=weight_decay)
    curve = []
    for _ in range(epochs):
        for batch in torch.randperm(len(x)).split(256):
            opt.zero_grad()
            loss_fn(net(x[batch]), r[batch]).backward()
            opt.step()
        if watch:
            curve.append(watch(net))
    return net, curve


def predict_net(net, x):
    with torch.no_grad():
        return net(x).numpy().astype(float)


def train_xgb(x, r, max_depth, n_estimators):
    m = xgb.XGBRegressor(max_depth=max_depth, n_estimators=n_estimators, learning_rate=0.03, min_child_weight=20,
                         subsample=0.8, colsample_bytree=0.8, tree_method="hist", n_jobs=1, random_state=SEED)
    return m.fit(x, r)


def select(y, vehicles):
    """Settings with the lowest validation MAE after fitting on Train."""
    table, _ = fit(part(y, "train"))
    x, r = rows(y, vehicles, part(y, "train").index, table)
    vx, vr = rows(y, vehicles, part(y, "validation").index, table)
    trees = [{**g, "mae": float(np.abs(train_xgb(x, r, **g).predict(vx) - vr).mean())} for g in GRID_XGB]
    scale = Scaler(x)
    tx, tr, tv = scale(x), torch.tensor(r.to_numpy(), dtype=torch.float32), scale(vx)
    nets = []
    for g in GRID_NET:
        curves = [train_net(tx, tr, **g, epochs=EPOCHS, seed=SEED + s,
                            watch=lambda net: float(np.abs(predict_net(net, tv) - vr).mean()))[1] for s in range(SEEDS_SELECT)]
        mean = np.mean(curves, axis=0)
        nets.append({**g, "epochs": int(mean.argmin()) + 1, "mae": float(mean.min()),
                     "seed_spread": float(np.ptp([c[mean.argmin()] for c in curves]))})
    best = lambda grid: min(grid, key=lambda g: g["mae"])
    return {"train_rows": len(x), "validation_hours": len(vx), "baseline_mae": float(vr.abs().mean()),
            "xgboost": {"tried": trees, "chosen": best(trees)}, "fcnn": {"tried": nets, "chosen": best(nets)}}


def rolling_range(f, y, index, days, signed):
    """Lower and upper distance for each hour, from errors known 24 hours earlier."""
    e = (y - f).dropna()
    low, high = pd.Series(np.nan, index), pd.Series(np.nan, index)
    for day in index.normalize().unique():
        # errors of whole days that ended at least 24 h before this day began
        end = day - pd.Timedelta(hours=LAG)
        w = e[(e.index >= end - pd.Timedelta(days=days)) & (e.index < end)].to_numpy()
        if signed:
            k, s = int(np.ceil((len(w) + 1) * (1 + LEVEL) / 2)), np.sort(w)
            lo, hi = -s[len(w) - k], s[k - 1]
        else:
            lo = hi = half_width(w)
        today = index[index.normalize() == day]
        low[today], high[today] = lo, hi
    return low, high


def range_score(y, f, low, high, groups):
    """Coverage, width and the interval score at LEVEL."""
    lo, hi = f - low, f + high
    hit = ((y >= lo) & (y <= hi)).astype(float)
    miss = (lo - y).clip(lower=0) + (y - hi).clip(lower=0)
    return {"coverage": hit.mean(), "mean_width": (low + high).mean(),
            "interval_score": (low + high + 2 / (1 - LEVEL) * miss).mean(),
            "below_range": float((y < lo).mean()), "above_range": float((y > hi).mean()),
            "coverage_by": {k: hit.groupby(v).mean().to_dict() for k, v in groups.items()}}


def group_keys(index, vehicles):
    return {"month": index.strftime("%Y-%m"), "part_of_day": np.where(is_day(index), "day", "night"), "hour": index.hour,
            "vehicles": pd.cut(vehicles.reindex(index), [4, 9, 19, 999], labels=["5-9", "10-19", "20+"]).astype(str).to_numpy()}


def forecast_all(y, vehicles, index, table, xgb_models, nets, scale):
    x = features(y, vehicles, index, table)
    ok = x.notna().all(axis=1)
    out = pd.DataFrame({"weekday_hour": x.weekday_hour}, index=index)
    out["xgboost"] = pd.Series(xgb_models.predict(x[ok]).astype(float), x.index[ok]) + x.weekday_hour
    out["fcnn"] = pd.Series(np.mean([predict_net(n, scale(x[ok])) for n in nets], axis=0), x.index[ok]) + x.weekday_hour
    return out


def final(y, vehicles, chosen):
    rng, started = np.random.default_rng(SEED), time.time()
    span = lambda a, b: y.loc[SPLITS[a][0]:SPLITS[b][1]]
    both = span("train", "validation")
    table, constant = fit(both)
    x, r = rows(y, vehicles, both.index, table)
    trees = train_xgb(x, r, **{k: chosen["xgboost"]["chosen"][k] for k in ("max_depth", "n_estimators")})
    scale, c = Scaler(x), chosen["fcnn"]["chosen"]
    tx, tr = scale(x), torch.tensor(r.to_numpy(), dtype=torch.float32)
    nets = [train_net(tx, tr, c["layers"], c["weight_decay"], c["epochs"], SEED + s)[0] for s in range(SEEDS_FINAL)]
    seconds = time.time() - started
    later = span("calibration", "test")
    f = forecast_all(y, vehicles, later.index, table, trees, nets, scale)
    # Same hours as the baseline experiment: target and both plain lags exist.
    lag = lambda h: y.reindex(later.index - pd.Timedelta(hours=h)).notna().to_numpy()
    use = later.notna().to_numpy() & lag(24) & lag(168)
    missing = (100 * f[part(later, "test").index[0]:][part(later, "test").notna()].isna().mean()).to_dict()
    assert f[use].notna().all().all(), "a model has no forecast for a compared hour"
    a = later[use]
    ca, ta = part(a, "calibration"), part(a, "test")
    keys = group_keys(ta.index, vehicles)
    base = (f.weekday_hour[ta.index] - ta).abs()
    result = {"hours_compared": len(ta), "missing_forecast_pct": missing, "models": {}}

    # Errors before July come from a Train-only fit, so they are out of sample.
    table0, _ = fit(part(y, "train"))
    x0, r0 = rows(y, vehicles, part(y, "train").index, table0)
    s0 = Scaler(x0)
    trees0 = train_xgb(x0, r0, **{k: chosen["xgboost"]["chosen"][k] for k in ("max_depth", "n_estimators")})
    nets0 = [train_net(s0(x0), torch.tensor(r0.to_numpy(), dtype=torch.float32), c["layers"], c["weight_decay"], c["epochs"], SEED + s)[0]
             for s in range(SEEDS_FINAL)]
    f0 = forecast_all(y, vehicles, part(y, "validation").index, table0, trees0, nets0, s0)
    history, known = pd.concat([f0, f]), y.loc[SPLITS["validation"][0]:]

    va = part(y, "validation")[f0.notna().all(axis=1)].dropna()   # validation scores, Train-only fit
    for m in f:
        e = f[m][ta.index] - ta
        err = e.abs()
        gain = base - err
        by = {k: err.groupby(v).mean().to_dict() for k, v in keys.items()}
        ve = f0[m][va.index] - va
        result["models"][m] = {
            "validation": {"hours": len(va), "mae": ve.abs().mean(), "rmse": float(np.sqrt((ve ** 2).mean()))},
            "mae": err.mean(), "rmse": float(np.sqrt((e ** 2).mean())), "bias": e.mean(),
            "abs_error_quantiles": err.quantile([.5, .8, .9, .95]).to_dict(),
            "mae_gain_over_baseline": {"kmh": gain.mean(), "ci95": day_bootstrap(gain, rng), "pct": 100 * gain.mean() / base.mean()},
            "mae_by": by, "bias_by_month": e.groupby(keys["month"]).mean().to_dict()}
        w = half_width(f[m][ca.index] - ca)
        options = {"fixed": lambda i: (pd.Series(w, i), pd.Series(w, i))}
        for days in (28, 92):
            for signed in (False, True):
                options[f"last_{days}d_{'two_sided' if signed else 'symmetric'}"] = (
                    lambda i, d=days, s=signed: rolling_range(history[m], known, i, d, s))
        cal_keys, table_ = group_keys(ca.index, vehicles), {}
        for name, make in options.items():
            entry = {}
            if name != "fixed":                 # the fixed width is made from these months, so it cannot be judged on them
                entry["calibration"] = range_score(ca, f[m][ca.index], *make(ca.index), cal_keys)
            low, high = make(ta.index)
            entry["test"] = range_score(ta, f[m][ta.index], low, high, keys)
            table_[name] = entry
        pick = min((n for n in table_ if n != "fixed"), key=lambda n: table_[n]["calibration"]["interval_score"])
        t, t0 = table_[pick]["test"], table_["fixed"]["test"]
        worst = lambda q: min(q["coverage_by"]["month"].values())
        result["models"][m]["ranges"] = {"fixed_half_width": w, "options": table_, "chosen_on_calibration": pick,
                                         "replaces_fixed": bool(.87 <= t["coverage"] <= .93 and worst(t) > worst(t0))}

    def range_for(m, i):
        _, days, kind = result["selected_range"].split("_", 2)
        return rolling_range(history[m], known, i, int(days[:-1]), kind == "two_sided")

    b = result["models"]["weekday_hour"]
    fixed = lambda m: result["models"][m]["ranges"]["options"]["fixed"]["test"]
    for m, val in (("xgboost", chosen["xgboost"]), ("fcnn", chosen["fcnn"])):
        q = result["models"][m]
        worse = {f"{k}:{g}": 100 * (v / b["mae_by"][k][g] - 1) for k in ("month", "part_of_day", "vehicles") for g, v in q["mae_by"][k].items()}
        months_ok = min(fixed(m)["coverage_by"]["month"].values()) >= .85
        q["criteria"] = {
            "gain": bool(q["mae_gain_over_baseline"]["pct"] >= 5 and q["mae_gain_over_baseline"]["ci95"][0] > 0
                         and val["chosen"]["mae"] < chosen["baseline_mae"]),
            "no_harm": bool(q["rmse"] <= 1.01 * b["rmse"] and max(worse.values()) <= 3),
            "honest_range": bool(.87 <= fixed(m)["coverage"] <= .93 and months_ok and fixed(m)["mean_width"] <= 1.05 * fixed("weekday_hour")["mean_width"]),
            "proportionate": bool(seconds < 300)}
        q["mae_change_pct_by_group"] = worse
        q["qualifies_before_reproduction_check"] = all(q["criteria"].values())
    ok = [m for m in ("xgboost", "fcnn") if result["models"][m]["qualifies_before_reproduction_check"]]
    winner = min(ok, key=lambda m: chosen[m]["chosen"]["mae"]) if ok else "weekday_hour"
    result["selected"] = winner
    result["selected_reason"] = (f"qualified: {', '.join(ok)}; lowest validation MAE among them" if ok
                                 else "no model met every criterion, so the weekday-hour average stays")
    head_to_head = (f.fcnn[ta.index] - ta).abs() - (f.xgboost[ta.index] - ta).abs()
    result["fcnn_minus_xgboost_mae"] = {"kmh": head_to_head.mean(), "ci95": day_bootstrap(head_to_head, rng)}
    result["xgboost_importance"] = dict(sorted(zip(x.columns, trees.feature_importances_.astype(float)), key=lambda t: -t[1]))

    info = result["models"][winner]["ranges"]
    result["selected_range"] = info["chosen_on_calibration"] if info["replaces_fixed"] else "fixed"
    # Every hour of the test months; blank where the target or a forecast is missing.
    # low and high use the same range version for all models: the one selected for the winner.
    index = part(y, "test").index
    out = pd.DataFrame({"speed": y[index], "vehicles": vehicles[index]})
    for m in f:
        low, high = (pd.Series(result["models"][m]["ranges"]["fixed_half_width"], index),) * 2 if result["selected_range"] == "fixed" else (
            s.reindex(index) for s in range_for(m, index))
        out[f"{m}_forecast"], out[f"{m}_low"], out[f"{m}_high"] = f[m][index], f[m][index] - low, f[m][index] + high
    network = {"inputs": list(x.columns), "mean": scale.mean.to_list(), "sd": scale.sd.to_list(), "activation": "relu",
               "adds_to": "weekday_hour", "half_width": result["models"]["fcnn"]["ranges"]["fixed_half_width"],
               "networks": [[{"weight": l.weight.detach().numpy().astype(float).tolist(), "bias": l.bias.detach().numpy().astype(float).tolist()}
                             for l in (*n.hidden, n.out)] for n in nets]}
    return result, out, table, constant, round(seconds, 1), network


def explain(y, vehicles):
    """After the trial: is the gain more than following the recent speed level? Not a candidate.

    The level rule adds one number to the weekday-hour average: how far the mean of the last
    N days (known 24 h earlier) sits from the mean of the fitting period.
    """
    p = pd.read_csv(RESULTS / "test_predictions.csv", index_col=0, parse_dates=True)
    rng, out = np.random.default_rng(SEED), {}
    for name, first in (("validation", "train"), ("test", "validation")):
        table, constant = fit(y.loc[SPLITS["train"][0]:SPLITS[first][1]])
        x = features(y, vehicles, part(y, name).index, table)
        a = part(y, name)[x.notna().all(axis=1)].dropna()
        x, base = x.loc[a.index], (x.weekday_hour[a.index] - a).abs()
        out[name] = {"hours": len(a), "weekday_hour_mae": base.mean()}
        for days in ("7d", "28d"):
            out[name][f"level_rule_{days}_mae"] = (x.weekday_hour + x[f"level_{days}"] - constant - a).abs().mean()
        if name == "test":
            rule = min(("7d", "28d"), key=lambda d: out["validation"][f"level_rule_{d}_mae"])
            simple = (x.weekday_hour + x[f"level_{rule}"] - constant - a).abs()
            out["rule_chosen_on_validation"] = rule
            week = lambda d: d.set_axis(d.index.to_period("W").start_time)   # resample whole weeks
            for m in ("xgboost", "fcnn"):
                err = (p[f"{m}_forecast"][a.index] - a).abs()
                out[f"{m}_gain"] = {
                    "over_weekday_hour": {"kmh": (base - err).mean(), "ci95_weeks": day_bootstrap(week(base - err), rng)},
                    "over_level_rule": {"kmh": (simple - err).mean(), "pct": 100 * (1 - err.mean() / simple.mean()),
                                        "ci95_days": day_bootstrap(simple - err, rng), "ci95_weeks": day_bootstrap(week(simple - err), rng),
                                        "by_month": (simple - err).groupby(a.index.strftime("%Y-%m")).mean().to_dict()}}
    return out


def dump(name, value):
    text = json.dumps(json.loads(json.dumps(value, default=float), parse_float=lambda s: round(float(s), 4)), indent=1)
    (RESULTS / name).write_text(text + "\n", encoding="utf-8", newline="\n")
    return text


def main(stage):
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    h = pd.read_csv(RESULTS / "hourly.csv", index_col=0, parse_dates=True)
    if stage == "validation":
        h = h.loc[:SPLITS["validation"][1]]          # later months are not even in memory
        print(dump("model_selection.json", select(h.speed, h.vehicles)))
        return
    chosen = json.loads((RESULTS / "model_selection.json").read_text())
    if stage == "explain":
        print(dump("gain_check.json", explain(h.speed, h.vehicles)))
        return
    result, out, table, constant, seconds, network = final(h.speed, h.vehicles, chosen)
    print(dump("models.json", result), f"\ntraining took {seconds} s")
    out.rename_axis("hour").round(2).to_csv(RESULTS / "test_predictions.csv", lineterminator="\n")
    (RESULTS / "fcnn.json").write_text(json.dumps(json.loads(json.dumps(network), parse_float=lambda s: float(f"{float(s):.8g}"))) + "\n", newline="\n")
    dump("forecast_table.json", {
        "fitted_on": [SPLITS["train"][0], SPLITS["validation"][1]], "unit": "km/h", "constant": constant,
        "weekday_hour": {str(d): [float(table[d, i]) for i in range(24)] for d in range(7)}, "weekday_0": "Monday"})


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--stage", choices=["validation", "final", "explain"], required=True)
    main(ap.parse_args().stage)
