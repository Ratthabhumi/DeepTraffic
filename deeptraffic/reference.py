"""Normal traffic for an hour, taken from the training split only.

Reference population: training hours at the same hour of day and the same day
type (workday, or weekend and US federal holiday). Near-zero and copied hours
found by the audit are left out. The normal value is the median. A forecast is
called higher or lower than normal when it leaves the middle half (25th to 75th
percentile) of that population.
"""

from deeptraffic import conformal, data

GROUPING = "hour_daytype"
MIN_SAMPLES = 100  # below this, no comparison is shown


class Reference:
    def __init__(self, volume):
        if volume.index.max() >= data.bounds("train")[1]:
            raise ValueError("the reference may only use the training split")
        volume = volume[~volume.index.isin(data.flagged_hours(volume))]
        grouped = volume.groupby(conformal.groups(volume.index, GROUPING))
        self.table = grouped.quantile([0.25, 0.5, 0.75]).unstack()
        self.table.columns = ["low", "normal", "high"]
        self.table["n"] = grouped.size()

    def normal(self, index):
        """One row per target hour, NaN where there are too few samples."""
        rows = self.table.reindex(conformal.groups(index, GROUPING)).set_index(index)
        return rows.where(rows["n"] >= MIN_SAMPLES)


def level(forecast, row):
    if forecast > row["high"]:
        return "higher"
    return "lower" if forecast < row["low"] else "typical"
