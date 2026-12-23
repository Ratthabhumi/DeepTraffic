import numpy as np
import pandas as pd
import torch

from deeptraffic import conformal, features, models


def sample():
    index = pd.date_range("2016-01-01", periods=24 * 60, freq="h")
    rng = np.random.default_rng(0)
    volume = pd.Series(3000 + 2000 * np.sin(index.hour / 24 * 2 * np.pi) + rng.normal(0, 50, len(index)), index)
    return features.supervised(volume, index[0], index[-1])


def test_fcnn_shapes_and_every_layer_learns():
    net = models.FCNN(5, (8, 4))
    out = net(torch.randn(3, 5))
    assert out.shape == (3,)
    out.sum().backward()
    assert all(p.grad is not None for p in net.parameters())


def test_fcnn_learns_and_is_reproducible():
    x, y = sample()
    params = dict(hidden=(16,), learning_rate=3e-3, loss="mse", steps=15, seed=1)
    a, b = (models.make("fcnn", **params).fit(x, y) for _ in range(2))
    np.testing.assert_array_equal(a.predict(x), b.predict(x))
    assert a.history[-1]["train_loss"] < a.history[0]["train_loss"] / 2


def test_baselines():
    x, y = sample()
    np.testing.assert_array_equal(models.make("last_week").fit(x, y).predict(x), x["lag_168"])
    p = models.make("historical_average").fit(x, y).predict(x)
    same = (x["weekday"] == x["weekday"].iloc[0]) & (x["hour"] == x["hour"].iloc[0])
    assert np.isclose(p[0], y[same].mean())


def test_conformal_quantile_rank():
    assert conformal.quantile(np.arange(1, 100), 0.1) == 90  # ceil(100 * 0.9)
    assert conformal.quantile([1, 2, 3], 0.1) == float("inf")


def test_conformal_covers_exchangeable_errors_in_each_group():
    rng = np.random.default_rng(0)
    index = pd.date_range("2016-01-01", periods=24 * 800, freq="h")
    y = 5000 + rng.normal(0, 1, len(index)) * (10 + 20 * index.hour)
    p = np.full(len(index), 5000.0)
    half = len(index) // 2
    cal = conformal.calibrate(index[:half], y[:half], p[:half], "hour", 0.1)
    lo, hi = conformal.apply(cal, index[half:], p[half:])
    covered = (y[half:] >= lo) & (y[half:] <= hi)
    by_hour = pd.Series(covered).groupby(index[half:].hour).mean()
    assert abs(covered.mean() - 0.9) < 0.02 and by_hour.min() > 0.83
