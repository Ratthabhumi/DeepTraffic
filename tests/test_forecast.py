import numpy as np
import pandas as pd
import pytest

from deeptraffic import conformal, evaluate, features, models
from deeptraffic.forecast import Forecaster


@pytest.fixture
def setup():
    index = pd.date_range("2016-01-01", periods=24 * 60, freq="h")
    volume = pd.Series(3000.0 + 100 * index.hour, index)
    x, y = features.supervised(volume, index[0], index[-1])
    f = Forecaster.__new__(Forecaster)
    f.model = models.make("historical_average").fit(x, y)
    f.calibration = conformal.calibrate(x.index, y + 10, y, "hour_daytype", 0.1)
    return f, volume, index[1000]


def test_forecast_ignores_target_and_future(setup):
    f, volume, t = setup
    base = f.forecast(volume, t)
    assert base["status"] == "ok" and base["low"] <= base["forecast"] <= base["high"]
    changed = volume.copy()
    changed[changed.index >= t] = 0
    assert f.forecast(changed, t) == base


@pytest.mark.parametrize("lag", features.LAGS)
def test_missing_history_is_reported_not_filled(setup, lag):
    f, volume, t = setup
    gone = t - pd.Timedelta(hours=lag)
    result = f.forecast(volume.drop(gone), t)
    assert result == {"status": "unavailable", "target": t, "missing": [gone]}


def test_near_zero_input_is_flagged(setup):
    f, volume, t = setup
    volume = volume.copy()
    volume[t - pd.Timedelta(hours=1)] = 0
    assert f.forecast(volume, t)["status"] == "suspect_input"


def test_block_ci_contains_mean():
    v = np.random.default_rng(0).normal(5, 1, 1000)
    lo, hi = evaluate.block_ci(v, np.arange(1000) // 50)
    assert lo < v.mean() < hi
