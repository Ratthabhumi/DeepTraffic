"""Leakage and range rules of the model trial, on made-up data."""
import pathlib
import sys

import numpy as np
import pandas as pd
import pytest
import torch

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "scripts" / "local_speed"))
import baselines  # noqa: E402
import models  # noqa: E402


@pytest.fixture(scope="module")
def data():
    i = pd.date_range("2024-01-01", "2024-06-30 23:00", freq="h")
    rng = np.random.default_rng(7)
    y = pd.Series(36 + 5 * np.sin(i.hour / 24 * 6.28) + rng.normal(0, 2, len(i)), i)
    return y, pd.Series(rng.integers(5, 30, len(i)), i)


def test_inputs_never_see_the_last_24_hours(data):
    y, n = data
    t = pd.DatetimeIndex(["2024-06-10 08:00"])
    table, _ = baselines.fit(y.loc[:"2024-05"])
    y2, n2 = y.copy(), n.copy()
    y2.loc[t[0] - pd.Timedelta(hours=23):], n2.loc[t[0] - pd.Timedelta(hours=23):] = 999., 999
    pd.testing.assert_frame_equal(models.features(y, n, t, table), models.features(y2, n2, t, table))


def test_inputs_match_a_hand_calculation(data):
    y, n = data
    t = pd.Timestamp("2024-06-10 08:00")
    table, _ = baselines.fit(y.loc[:"2024-05"])
    f = models.features(y, n, pd.DatetimeIndex([t]), table).iloc[0]
    ago = lambda h: y[t - pd.Timedelta(hours=h)]
    assert f.speed_24h == ago(24) and f.speed_168h == ago(168)
    assert f.same_hour_7d == pytest.approx(np.mean([ago(24 * d) for d in range(1, 8)]))
    assert f.same_weekday_hour_4w == pytest.approx(np.mean([ago(168 * w) for w in range(1, 5)]))
    assert f.level_7d == pytest.approx(np.mean([ago(h) for h in range(24, 192)]))
    assert f.weekday_0 == 1 and f.weekday_hour == table[0, 8]


def test_missing_inputs_give_no_row(data):
    y, n = data
    gap = y.copy()
    gap[pd.Timestamp("2024-06-09 08:00")] = np.nan
    table, _ = baselines.fit(y.loc[:"2024-05"])
    i = pd.date_range("2024-06-10 07:00", periods=3, freq="h")
    x, _ = models.rows(gap, n, i, table)
    assert list(x.index.hour) == [7, 9]


def test_scaler_uses_fitting_rows_only():
    s = models.Scaler(pd.DataFrame({"a": [0., 2.], "b": [1., 1.]}))
    assert s(pd.DataFrame({"a": [1.], "b": [5.]})).tolist() == [[0., 4.]]


def test_network_learns_and_repeats():
    x = torch.randn(600, 3, generator=torch.Generator().manual_seed(1))
    r = 2 * x[:, 0] - x[:, 1]
    a, curve = models.train_net(x, r, [16], 1e-4, 600, 5, watch=lambda net: float(np.mean((models.predict_net(net, x) - r.numpy()) ** 2)))
    b, _ = models.train_net(x, r, [16], 1e-4, 600, 5)
    assert curve[-1] < .1 * curve[0]
    assert np.array_equal(models.predict_net(a, x), models.predict_net(b, x))


@pytest.mark.parametrize("signed", [False, True])
def test_rolling_range_ignores_recent_errors(data, signed):
    y, _ = data
    f = pd.Series(36., y.index)
    day = pd.date_range("2024-06-10", periods=24, freq="h")
    changed = y.copy()
    changed.loc["2024-06-09 00:00":] = 999.
    for a, b in zip(models.rolling_range(f, y, day, 28, signed), models.rolling_range(f, changed, day, 28, signed)):
        pd.testing.assert_series_equal(a, b)


def test_rolling_range_covers_stable_errors():
    i = pd.date_range("2024-01-01", periods=24 * 120, freq="h")
    y = pd.Series(np.random.default_rng(2).normal(1, 1, len(i)), i)
    test = i[24 * 40:]
    for signed in (False, True):
        low, high = models.rolling_range(pd.Series(0., i), y, test, 28, signed)
        assert .87 < ((y[test] >= -low) & (y[test] <= high)).mean() < .93


def test_interval_score_penalises_misses():
    i = pd.date_range("2025-10-01", periods=2, freq="h")
    s = models.range_score(pd.Series([0., 5.], i), pd.Series(0., i), pd.Series(2., i), pd.Series(2., i), {})
    assert s["coverage"] == .5 and s["interval_score"] == pytest.approx(4 + 20 * 3 / 2)


def test_saved_network_reproduces_the_committed_forecasts():
    """The JSON weights, run with plain numpy, give the forecasts in test_predictions.csv."""
    import json
    read = lambda f: json.loads((baselines.RESULTS / f).read_text())
    h = pd.read_csv(baselines.RESULTS / "hourly.csv", index_col=0, parse_dates=True)
    p = pd.read_csv(baselines.RESULTS / "test_predictions.csv", index_col=0, parse_dates=True)
    net = read("fcnn.json")
    table, _ = baselines.fit(h.speed.loc[:"2025-06"])
    x = models.features(h.speed, h.vehicles, p.index, table)[net["inputs"]].dropna()
    out = []
    for layers in net["networks"]:
        z = ((x - net["mean"]) / net["sd"]).to_numpy()
        for i, l in enumerate(layers):
            z = z @ np.array(l["weight"]).T + l["bias"]
            z = np.maximum(z, 0) if i < len(layers) - 1 else z
        out.append(z[:, 0])
    got = np.mean(out, axis=0) + x.weekday_hour
    assert (got - p.fcnn_forecast[x.index]).abs().max() < .02
    assert len(x) == p.fcnn_forecast.notna().sum()
