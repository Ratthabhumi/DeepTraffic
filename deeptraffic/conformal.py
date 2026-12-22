"""Split conformal intervals from absolute residuals, optionally by group.

The half-width for a group is the ceil((n+1)(1-alpha))-th smallest absolute
calibration residual. The usual coverage guarantee needs exchangeable errors.
Hourly traffic is autocorrelated and drifts, so coverage here is measured, not
guaranteed.
"""

import numpy as np
import pandas as pd

from deeptraffic.features import build_features

GROUPINGS = ("global", "hour", "hour_daytype")
MIN_GROUP = 20  # smaller groups fall back to the global half-width


def groups(index, grouping):
    if grouping == "global":
        return np.zeros(len(index), dtype=int)
    if grouping == "hour":
        return index.hour.to_numpy()
    if grouping == "hour_daytype":  # weekends and US federal holidays are days off
        x = build_features(pd.Series(dtype=float, index=pd.DatetimeIndex([])), index)
        off = (x["weekday"] >= 5) | (x["holiday"] == 1)
        return index.hour.to_numpy() + 24 * off.to_numpy()
    raise ValueError(grouping)


def quantile(residuals, alpha):
    residuals = np.sort(np.asarray(residuals))
    rank = int(np.ceil((len(residuals) + 1) * (1 - alpha)))
    return float("inf") if rank > len(residuals) else float(residuals[rank - 1])


def calibrate(index, y, p, grouping, alpha):
    residuals = np.abs(np.asarray(y) - np.asarray(p))
    g = groups(index, grouping)
    return {
        "grouping": grouping, "alpha": alpha, "n": len(residuals),
        "global": quantile(residuals, alpha),
        "by_group": {str(k): quantile(residuals[g == k], alpha)
                     for k in np.unique(g) if (g == k).sum() >= MIN_GROUP},
    }


def apply(calibration, index, p):
    """Interval bounds. The lower bound is cut at zero vehicles."""
    half = np.array([calibration["by_group"].get(str(k), calibration["global"])
                     for k in groups(index, calibration["grouping"])])
    p = np.asarray(p)
    return np.clip(p - half, 0, None), p + half
