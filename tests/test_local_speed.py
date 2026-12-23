"""Target construction, sampling reliability and leakage rules, on made-up data."""
import pathlib
import sys

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "scripts" / "local_speed"))
import baselines  # noqa: E402
import quality  # noqa: E402
import target  # noqa: E402

LAT = 13.745


def lat(m):
    return LAT + m / target.M_LAT


def way(kind, y, name=None):
    lon = [100.78, 100.785]
    return {"tags": {"highway": kind, **({"name:en": name} if name else {})},
            "geometry": [{"lat": lat(y), "lon": x} for x in lon]}


@pytest.fixture
def trees():
    return target.road_trees([way("motorway", 0, "Bangkok-Chonburi Motorway"), way("primary", 30, "Lat Krabang Road"),
                              way("residential", 100)])


def test_road_classes():
    c = target.road_class
    assert c({"highway": "motorway_link"}) == "motorway"
    assert c({"highway": "secondary", "name:en": "Bangkok-Chon Buri Road Left Side Service Road"}) == "service_road"
    assert c({"highway": "primary", "name:en": "Lat Krabang Road"}) == "lat_krabang"
    assert c({"highway": "tertiary"}) == "other_main"
    assert c({"highway": "service"}) == "minor"
    assert not {"motorway", "ambiguous", "minor", "unmatched"} & set(target.LOCAL)


def test_points_go_to_the_nearest_road_or_stay_out(trees):
    m = [2, 15, 28, 98, 60, 300]
    got = target.classify([lat(x) for x in m], [100.782] * len(m), trees)
    assert list(got) == ["motorway", "ambiguous", "lat_krabang", "minor", "unmatched", "unmatched"]


def points(rows):
    d = pd.DataFrame(rows, columns=["vehicle", "time", "speed", "road"])
    d["time"] = pd.to_datetime(d.time)
    return d.assign(hour=d.time.dt.floor("h"), near_15m=True, stop=False)


def test_each_vehicle_counts_once():
    rows = [("busy", f"2024-01-01 08:{i:02d}", 10, "lat_krabang") for i in range(20)]
    rows += [(v, "2024-01-01 08:30", 50, "lat_krabang") for v in "abcd"]
    out = target.aggregate(points(rows), pd.date_range("2024-01-01 08:00", periods=1, freq="h")).iloc[0]
    assert out.speed == pytest.approx((10 + 4 * 50) / 5)
    assert out.speed_ping_weighted == pytest.approx((20 * 10 + 4 * 50) / 24)
    assert (out.vehicles, out.pings) == (5, 24)


def test_only_local_road_points_enter_and_thin_hours_stay_missing():
    rows = [(v, "2024-01-01 08:10", 40, "lat_krabang") for v in "abcde"]
    rows += [(v, "2024-01-01 08:20", 90, r) for v, r in zip("abcd", ["motorway", "ambiguous", "minor", "unmatched"])]
    rows += [(v, "2024-01-01 09:10", 40, "lat_krabang") for v in "abcd"]
    out = target.aggregate(points(rows), pd.date_range("2024-01-01 08:00", periods=3, freq="h"))
    assert out.speed.iloc[0] == 40 and out.pings_motorway.iloc[0] == 1
    assert out.speed.iloc[1:].isna().all() and list(out.vehicles) == [5, 4, 0]


def test_cleaning_rules():
    c = ["vehicle", "lat", "lon", "time", "speed", "heading", "for_hire", "engine"]
    r = lambda v, t, s, la=LAT: (v, la, 100.78, t, s, 0, 0, 1)
    d = pd.DataFrame([r("a", "2024-01-01 00:00:00", 30), r("a", "2024-01-01 00:00:00", 30),  # exact duplicate
                      r("a", "2024-01-01 00:00:00", 60),                                    # same vehicle and time
                      r("b", "2023-12-31 23:59:59", 30), r("b", "2024-02-01 00:00:00", 30),  # other months
                      r("c", "2024-01-31 23:59:59", 205), r("c", "2024-01-05 10:00:00", 0),
                      r("d", "2024-01-05 10:00:00", 30, 13.80)], columns=c)                 # outside the box
    out, n = target.clean(d, "202401")
    assert list(out.speed) == [30, 0]
    assert (n["exact_duplicates"], n["repeated_vehicle_time"], n["outside_month"], n["speed_invalid"], n["zero_speed"]) == (1, 1, 2, 1, 1)


def test_stop_in_traffic_needs_movement_on_both_sides():
    t = ["08:00", "08:03", "08:06", "09:00", "08:00", "08:02"]
    d = pd.DataFrame({"vehicle": list("aaaabb"), "speed": [30, 0, 20, 0, 0, 30],
                      "time": pd.to_datetime(["2024-01-01 " + x for x in t])})
    assert list(target.stops_in_traffic(d)) == [False, True, False, False, False, False]


def test_reliability_is_high_for_signal_and_low_for_noise():
    rng = np.random.default_rng(3)
    hour = np.repeat(pd.date_range("2024-01-01", periods=600, freq="h"), 9)
    noise = rng.normal(0, 1, len(hour))
    v = pd.DataFrame({"hour": hour, "speed": np.repeat(rng.normal(0, 10, 600), 9) + noise})
    assert quality.reliability(v, rng)["estimate"] > .95
    lo, hi = quality.reliability(v.assign(speed=noise), rng)["ci95"]
    assert lo < 0 < hi


def test_missing_runs():
    got = quality.missing_runs(pd.Series([0, 1, 0, 1, 1, 1, 0, 0, 1], dtype=bool))
    assert got == {"runs": 3, "one_hour": 2, "two_to_five": 1, "six_or_more": 0, "longest": 3}


@pytest.fixture
def series():
    i = pd.date_range("2024-01-01", "2025-12-31 23:00", freq="h")
    return pd.Series(np.random.default_rng(5).normal(36, 5, len(i)), i)


def test_forecasts_ignore_the_last_24_hours_and_the_future(series):
    t = pd.DatetimeIndex(["2025-11-05 08:00"])
    table, _ = baselines.fit(series.loc[:"2025-06"])
    before = baselines.forecasts(series, t, table)
    changed = series.copy()
    changed.loc[t[0] - pd.Timedelta(hours=23):] = 999
    pd.testing.assert_frame_equal(before, baselines.forecasts(changed, t, table))
    assert before.previous_day.iloc[0] == series["2025-11-04 08:00"]
    assert before.previous_week.iloc[0] == series["2025-10-29 08:00"]


def test_missing_hours_shift_nothing(series):
    t = pd.DatetimeIndex(["2025-11-05 08:00", "2025-11-05 09:00"])
    table, _ = baselines.fit(series.loc[:"2025-06"])
    f = baselines.forecasts(series.drop(pd.Timestamp("2025-11-04 08:00")), t, table)
    assert np.isnan(f.previous_day.iloc[0]) and f.previous_day.iloc[1] == series["2025-11-04 09:00"]


def test_splits_are_ordered_and_do_not_overlap(series):
    parts = [baselines.part(series, s).index for s in ("train", "validation", "calibration", "test")]
    assert all(a[-1] < b[0] for a, b in zip(parts, parts[1:]))
    assert sum(map(len, parts)) == len(series)


def test_conformal_width():
    assert baselines.half_width(range(1, 100)) == 90
    assert baselines.half_width([1, 2, 3]) == float("inf")


def test_noise_share():
    i = pd.date_range("2025-10-01", periods=4, freq="h")
    y = pd.Series([30., 32., 34., 36.], i)
    got = baselines.noise_share(y + 2, y, pd.Series(1., i))
    assert (got["mse"], got["share"], got["bias_by_month"]) == (4, .25, {"2025-10": 2})
