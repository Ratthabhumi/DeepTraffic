"""Leakage-safe features for a target hour T, issued at the end of hour T-1.

Rules:
- Volume lags are T-1, T-24 and T-168, looked up by exact timestamp.
- A missing lag is never replaced. The forecast is unavailable instead.
- Every other input is a calendar fact about T, known in advance.
- Weather is not used: the weather of T is unknown when the forecast is issued.
"""

import numpy as np
import pandas as pd
from pandas.tseries.holiday import USFederalHolidayCalendar

LAGS = (1, 24, 168)
LAG_COLUMNS = [f"lag_{lag}" for lag in LAGS]
_HOLIDAYS = USFederalHolidayCalendar().holidays("2011-01-01", "2020-12-31")


def lag_frame(volume, targets):
    """Exact-timestamp lags. Unobserved hours stay NaN."""
    if not volume.index.is_unique:
        raise ValueError("collapse repeated timestamps before building lags")
    targets = pd.DatetimeIndex(targets)
    return pd.DataFrame(
        {f"lag_{lag}": volume.reindex(targets - pd.Timedelta(hours=lag)).to_numpy() for lag in LAGS},
        index=targets,
    )


def build_features(volume, targets):
    """Feature matrix for every requested target, NaN where a lag is missing."""
    x = lag_frame(volume, targets)
    t = x.index
    x["hour"] = t.hour
    x["weekday"] = t.day_of_week
    for h in range(24):
        x[f"hour_{h}"] = (t.hour == h).astype(int)
    for d in range(7):
        x[f"weekday_{d}"] = (t.day_of_week == d).astype(int)
    x["month_sin"] = np.sin(2 * np.pi * (t.month - 1) / 12)
    x["month_cos"] = np.cos(2 * np.pi * (t.month - 1) / 12)
    x["holiday"] = t.normalize().isin(_HOLIDAYS).astype(int)
    for lag in (24, 168):
        x[f"holiday_lag_{lag}"] = (t - pd.Timedelta(hours=lag)).normalize().isin(_HOLIDAYS).astype(int)
    return x.astype("float64")


def supervised(volume, start, end):
    """Eligible samples whose target lies in [start, end): X, y."""
    targets = volume.index[(volume.index >= start) & (volume.index < end)]
    x = build_features(volume, targets)
    x = x[x[LAG_COLUMNS].notna().all(axis=1)]
    return x, volume.loc[x.index]


def missing_inputs(volume, target):
    """Timestamps that must be observed before `target` can be forecast."""
    needed = [pd.Timestamp(target) - pd.Timedelta(hours=lag) for lag in LAGS]
    return [t for t in needed if t not in volume.index]


def uses_flagged(index, flagged):
    """True where the target or any of its lags is a flagged hour."""
    hit = index.isin(flagged)
    for lag in LAGS:
        hit = hit | (index - pd.Timedelta(hours=lag)).isin(flagged)
    return hit
