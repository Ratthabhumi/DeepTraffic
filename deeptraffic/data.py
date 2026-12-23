"""Load the audited hourly series and assign targets to partitions.

Cleaning rules come from scripts/audit_dataset.py (Phase 1); nothing is imputed.
"""

import hashlib
from datetime import timedelta

import pandas as pd

from scripts import audit_dataset as audit

PARTITIONS = audit.PARTITIONS
EDGES = [pd.Timestamp(d) for d in audit.SPLITS[audit.SELECTED_SPLIT]]


def bounds(partition):
    """Start (inclusive) and end (exclusive) of a partition."""
    i = PARTITIONS.index(partition)
    return EDGES[i], EDGES[i + 1]


def collapse(rows):
    """One volume per timestamp. Conflicting volumes raise an error."""
    volume = {}
    for row in rows:
        if volume.setdefault(row["ts"], row["traffic_volume"]) != row["traffic_volume"]:
            raise ValueError(f"conflicting volumes at {row['ts']}")
    return pd.Series(volume, dtype="float64").sort_index()


def load_volume(until, path=audit.DEFAULT_CSV):
    """Hourly volume up to the end of partition `until`.

    Later partitions are dropped here, so model selection cannot see them.
    """
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != audit.SHA256:
        raise ValueError(f"checksum mismatch: {digest}")
    volume = collapse(audit.load(path))
    return volume[volume.index < bounds(until)[1]]


def flagged_hours(volume):
    """Near-zero and copied hours. For filtering and reporting, never an input."""
    values = {t.to_pydatetime(): v for t, v in volume.items()}
    grid = list(audit.hours(min(values), max(values) + timedelta(hours=1)))
    near_zero = {t for t, v in values.items() if v < audit.NEAR_ZERO_BELOW}
    return pd.DatetimeIndex(sorted(near_zero.union(*audit.find_copied_runs(values, grid))))
