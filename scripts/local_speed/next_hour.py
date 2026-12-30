"""Replay: would knowing the last hour improve the forecast of the next one?

  python scripts/local_speed/next_hour.py

Follows docs/experiments/LOCAL_SPEED_NEXT_HOUR.md. Reads results/local_speed/hourly.csv and
the settings in model_selection.json. Writes next_hour.json there and changes no other file.
"""
import json

import numpy as np
import pandas as pd
import torch

from baselines import RESULTS, SEED, SPLITS, day_bootstrap, fit, half_width, part
from models import SEEDS_FINAL, Scaler, dump, features, predict_net, train_net, train_xgb


def recent(y, vehicles, index, table):
    """Inputs from the hours just before each target hour. The newest one ends as the target starts."""
    full = pd.date_range(index[0] - pd.Timedelta(hours=48), index[-1], freq="h")
    s = y.reindex(full)
    d = s - table.reindex(pd.MultiIndex.from_arrays([full.day_of_week, full.hour])).to_numpy()
    mean = lambda hours: d.shift(1).rolling(hours, min_periods=(hours + 1) // 2).mean()
    return pd.DataFrame({
        "speed_1h": s.shift(1), "dev_1h": d.shift(1), "dev_2h": d.shift(2), "dev_3h": d.shift(3),
        "dev_mean_3h": mean(3), "dev_mean_6h": mean(6), "dev_mean_24h": mean(24),
        "vehicles_1h": vehicles.reindex(full).astype(float).shift(1)}, index=full).reindex(index)


def forecasts(y, vehicles, fitted, scored, chosen):
    """Every forecast for the scored hours, fitted on `fitted` only."""
    table, _ = fit(fitted)

    def inputs(index):
        x = features(y, vehicles, index, table).join(recent(y, vehicles, index, table)).dropna()
        return x, (y.reindex(x.index) - x.weekday_hour).dropna()

    x, r = inputs(fitted.index)
    x = x.loc[r.index]
    v, a = inputs(scored.index)
    v = v.loc[a.index]
    late = ["speed_1h", "dev_1h", "dev_2h", "dev_3h", "dev_mean_3h", "dev_mean_6h", "dev_mean_24h", "vehicles_1h"]
    hour_inputs = [c for c in x if c != "speed_1h"]          # speed_1h is only for the persistence rule
    out = pd.DataFrame({"weekday_hour": v.weekday_hour, "last_hour": v.speed_1h}, index=v.index)
    design = lambda f: np.column_stack([np.ones(len(f)), f.dev_mean_24h, f.dev_1h])
    share = np.linalg.lstsq(design(x), r, rcond=None)[0]
    out["rule_next_hour"] = v.weekday_hour + design(v) @ share
    net, tree = chosen["fcnn"]["chosen"], chosen["xgboost"]["chosen"]
    for name, cols in (("day_ahead", [c for c in x if c not in late]), ("next_hour", hour_inputs)):
        m = train_xgb(x[cols], r, tree["max_depth"], tree["n_estimators"])
        out[f"xgboost_{name}"] = v.weekday_hour + m.predict(v[cols]).astype(float)
        scale = Scaler(x[cols])
        tx, tr, tv = scale(x[cols]), torch.tensor(r.to_numpy(), dtype=torch.float32), scale(v[cols])
        nets = [train_net(tx, tr, net["layers"], net["weight_decay"], net["epochs"], SEED + s)[0] for s in range(SEEDS_FINAL)]
        out[f"fcnn_{name}"] = v.weekday_hour + np.mean([predict_net(n, tv) for n in nets], axis=0)
    return out, y[v.index], share.tolist()


def main():
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    h = pd.read_csv(RESULTS / "hourly.csv", index_col=0, parse_dates=True)
    y, n, rng = h.speed, h.vehicles, np.random.default_rng(SEED)
    chosen = json.loads((RESULTS / "model_selection.json").read_text())
    mae = lambda f, a: f.sub(a, axis=0).abs().mean().to_dict()
    f, a, _ = forecasts(y, n, part(y, "train"), part(y, "validation"), chosen)
    result = {"horizon": "next hour, replay only", "validation": {"hours": len(a), "mae": mae(f, a)}}
    result["selected_on_validation"] = min((m for m in f if m.endswith("next_hour")), key=lambda m: result["validation"]["mae"][m])
    both = y.loc[SPLITS["train"][0]:SPLITS["validation"][1]]
    later = y.loc[SPLITS["calibration"][0]:SPLITS["test"][1]]
    f, a, share = forecasts(y, n, both, later, chosen)
    c, t, fc, ft = part(a, "calibration"), part(a, "test"), part(f, "calibration"), part(f, "test")
    err = ft.sub(t, axis=0).abs()
    gain = lambda old, new: {"kmh": (err[old] - err[new]).mean(), "pct": 100 * (1 - err[new].mean() / err[old].mean()),
                             "ci95_days": day_bootstrap(err[old] - err[new], rng)}
    best = result["selected_on_validation"]
    result["test"] = {
        "hours": len(t), "hours_with_target": int(part(y, "test").notna().sum()), "mae": mae(ft, t),
        "gain_of_selected_over_day_ahead_fcnn": gain("fcnn_day_ahead", best),
        "gain_of_selected_over_rule": gain("rule_next_hour", best),
        "gain_of_rule_over_day_ahead_fcnn": gain("fcnn_day_ahead", "rule_next_hour"),
        "range_90": {m: {"half_width": half_width(fc[m] - c), "coverage": float((err[m] <= half_width(fc[m] - c)).mean())}
                     for m in sorted({best, "rule_next_hour", "fcnn_day_ahead"})}}
    result["rule"] = dict(zip(("constant", "share_of_mean_24h_deviation", "share_of_last_hour_deviation"), share))
    g = result["test"]["gain_of_selected_over_day_ahead_fcnn"]
    result["worth_pursuing"] = bool(g["pct"] >= 5 and g["ci95_days"][0] > 0)
    print(dump("next_hour.json", result))


if __name__ == "__main__":
    main()
