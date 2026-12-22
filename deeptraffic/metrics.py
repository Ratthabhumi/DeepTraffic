"""Point and interval metrics. MAPE is omitted: volume can be zero."""

import numpy as np


def point(y, p):
    error = np.asarray(p) - np.asarray(y)
    return {
        "n": len(error), "mae": float(np.abs(error).mean()),
        "rmse": float(np.sqrt((error**2).mean())), "bias": float(error.mean()),
        "wape_percent": float(100 * np.abs(error).sum() / np.asarray(y).sum()),
    }


def interval(y, lo, hi, alpha):
    """Coverage, mean width and Winkler interval score (lower is better)."""
    y, lo, hi = map(np.asarray, (y, lo, hi))
    miss = np.maximum(lo - y, 0) + np.maximum(y - hi, 0)
    return {
        "n": len(y), "coverage": float(((y >= lo) & (y <= hi)).mean()),
        "mean_width": float((hi - lo).mean()),
        "interval_score": float((hi - lo + 2 / alpha * miss).mean()),
    }
