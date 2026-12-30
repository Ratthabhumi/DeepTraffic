import numpy as np
import pandas as pd
import pytest

from deeptraffic import data
from deeptraffic.reference import Reference, level


@pytest.fixture
def volume():
    index = pd.date_range("2013-01-01", "2014-12-31 23:00", freq="h")
    noise = np.random.default_rng(0).normal(0, 100, len(index))
    return pd.Series(2000 + 100 * index.hour + 500 * (index.day_of_week < 5) + noise, index)


def test_rejects_anything_after_the_training_split(volume):
    late = pd.Series([1000.0], [data.bounds("validation")[0]])
    with pytest.raises(ValueError):
        Reference(pd.concat([volume, late]))


def test_normal_is_the_median_of_same_hour_and_day_type(volume):
    row = Reference(volume).normal(pd.DatetimeIndex(["2018-05-15 08:00"])).iloc[0]  # Tuesday
    holidays = pd.tseries.holiday.USFederalHolidayCalendar().holidays("2013", "2015")
    same = volume[(volume.index.hour == 8) & (volume.index.day_of_week < 5) & ~volume.index.normalize().isin(holidays)]
    assert row["normal"] == same.median() and row["n"] == len(same)


def test_holiday_uses_day_off_reference(volume):
    rows = Reference(volume).normal(pd.DatetimeIndex(["2018-07-04 08:00", "2018-07-07 08:00"]))
    assert rows["normal"].iloc[0] == rows["normal"].iloc[1]


def test_too_few_samples_gives_no_reference(volume):
    rows = Reference(volume[:24 * 30]).normal(pd.DatetimeIndex(["2018-05-15 08:00"]))
    assert rows.isna().all(axis=None)


def test_level():
    row = {"low": 90, "normal": 100, "high": 110}
    assert [level(v, row) for v in (89, 90, 110, 111)] == ["lower", "typical", "typical", "higher"]
