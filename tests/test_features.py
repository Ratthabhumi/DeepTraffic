import numpy as np
import pandas as pd
import pytest

from deeptraffic import data, features, models
from scripts import audit_dataset as audit


@pytest.fixture
def volume():
    index = pd.date_range("2016-01-01", periods=24 * 40, freq="h")
    return pd.Series(np.arange(len(index), dtype=float) + 100, index=index)


def test_lags_match_exact_offsets(volume):
    x, y = features.supervised(volume, volume.index[0], volume.index[-1])
    for lag in features.LAGS:
        assert (y.to_numpy() - x[f"lag_{lag}"].to_numpy() == lag).all()


def test_target_and_future_never_reach_features(volume):
    t = volume.index[500]
    before = features.build_features(volume, [t])
    changed = volume.copy()
    changed[changed.index >= t] = -999
    pd.testing.assert_frame_equal(before, features.build_features(changed, [t]))
    pd.testing.assert_frame_equal(before, features.build_features(volume[volume.index < t], [t]))


def test_gap_is_never_bridged_by_row_order(volume):
    t = volume.index[500]
    gappy = volume.drop(t - pd.Timedelta(hours=1))
    assert np.isnan(features.lag_frame(gappy, [t])["lag_1"].iloc[0])
    x, _ = features.supervised(gappy, gappy.index[0], gappy.index[-1])
    assert t not in x.index
    assert features.missing_inputs(gappy, t) == [t - pd.Timedelta(hours=1)]
    assert features.missing_inputs(volume, t) == []


def test_repeated_timestamps_cannot_expose_target(volume):
    rows = [{"ts": t.to_pydatetime(), "traffic_volume": v} for t, v in volume.items() for _ in range(2)]
    collapsed = data.collapse(rows)
    assert collapsed.index.is_unique
    t = volume.index[500]
    assert features.build_features(collapsed, [t])["lag_1"].iloc[0] == volume[t] - 1
    with pytest.raises(ValueError):
        features.lag_frame(pd.concat([volume, volume]).sort_index(), [t])
    with pytest.raises(ValueError):
        data.collapse(rows + [{"ts": rows[0]["ts"], "traffic_volume": 1}])


def test_partitions_are_ordered_and_disjoint():
    assert data.EDGES == sorted(set(data.EDGES))
    for a, b in zip(data.PARTITIONS, data.PARTITIONS[1:]):
        assert data.bounds(a)[1] == data.bounds(b)[0]


def test_scaler_uses_only_fit_samples(volume):
    x, y = features.supervised(volume, volume.index[0], volume.index[-1])
    train, val = slice(0, 400), slice(400, None)
    params = dict(hidden=(4,), learning_rate=1e-3, loss="mse", steps=2)
    a = models.make("fcnn", **params).fit(x[train], y[train], x[val], y[val])
    b = models.make("fcnn", **params).fit(x[train], y[train], x[val] * 1000, y[val] * 1000)
    pd.testing.assert_series_equal(a.x_mean, x[train].mean())
    pd.testing.assert_series_equal(a.x_mean, b.x_mean)
    assert a.y_mean == b.y_mean == y[train].mean()


@pytest.mark.skipif(not audit.DEFAULT_CSV.is_file(), reason="raw dataset not downloaded")
def test_real_data_matches_audit_counts():
    counts = {"train": 13709, "validation": 3866, "calibration": 8491, "test": 8665}
    unflagged = {"train": 13662, "validation": 3665, "calibration": 8338, "test": 8665}
    volume = data.load_volume("test")
    flagged = data.flagged_hours(volume)
    assert len(flagged) == 140
    for name in data.PARTITIONS:
        x, _ = features.supervised(volume, *data.bounds(name))
        assert len(x) == counts[name]
        assert (~features.uses_flagged(x.index, flagged)).sum() == unflagged[name]
    assert data.load_volume("validation").index.max() < data.bounds("validation")[1]
