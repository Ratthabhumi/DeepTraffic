"""The next-hour inputs must never see the target hour or anything after it."""
import pathlib
import sys

import numpy as np
import pandas as pd
import pytest

pytest.importorskip("torch")
pytest.importorskip("xgboost")
sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "scripts" / "local_speed"))
import baselines  # noqa: E402
import next_hour  # noqa: E402


@pytest.fixture
def series():
    index = pd.date_range("2024-01-01", periods=24 * 60, freq="h")
    rng = np.random.default_rng(1)
    return pd.Series(35 + rng.normal(0, 3, len(index)), index), pd.Series(rng.integers(5, 40, len(index)), index)


def test_changing_the_target_hour_and_later_changes_no_input(series):
    y, n = series
    table, _ = baselines.fit(y)
    at = y.index[-48]
    before = next_hour.recent(y, n, y.index, table).loc[at]
    y2, n2 = y.copy(), n.copy()
    y2[at:], n2[at:] = 99.0, 999
    pd.testing.assert_series_equal(before, next_hour.recent(y2, n2, y.index, table).loc[at])


def test_last_hour_is_the_hour_just_before(series):
    y, n = series
    table, _ = baselines.fit(y)
    at = y.index[-48]
    prev = at - pd.Timedelta(hours=1)
    row = next_hour.recent(y, n, y.index, table).loc[at]
    assert row.dev_1h == pytest.approx(y[prev] - table[prev.day_of_week, prev.hour])
    assert row.vehicles_1h == n[prev]


def test_missing_last_hour_stays_missing(series):
    y, n = series
    table, _ = baselines.fit(y)
    at = y.index[-48]
    y[at - pd.Timedelta(hours=1)] = np.nan
    assert np.isnan(next_hour.recent(y, n, y.index, table).loc[at].dev_1h)
