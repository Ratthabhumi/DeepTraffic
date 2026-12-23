"""The files here are made up to exercise the checks. They are not traffic data."""

import numpy as np
import pandas as pd
import pytest

from deeptraffic import local_data as ld


def frame(days=100, minutes=60, kinds=("car", "motorcycle")):
    times = pd.date_range("2026-01-05", periods=days * 1440 // minutes, freq=f"{minutes}min")
    rows = pd.MultiIndex.from_product([times, ["G1"], ld.DIRECTIONS, kinds], names=ld.KEY).to_frame(index=False)
    rows["vehicle_count"] = np.random.default_rng(0).integers(10, 200, len(rows))
    rows["data_interval"] = minutes
    rows["timestamp"] = rows["timestamp"].dt.strftime("%Y-%m-%d %H:%M")
    return rows.astype(str)


def test_a_clean_file_passes_and_splits_in_time_order():
    errors, warnings, streams = ld.check(frame())
    assert errors == warnings == [] and len(streams) == 2
    starts = [start for start, _ in streams[0]["split"].values()]
    assert starts == sorted(starts) and len(set(starts)) == 4
    assert sum(n for _, n in streams[0]["split"].values()) == streams[0]["usable"] == 100 * 24 - 168


@pytest.mark.parametrize("column, value, message", [
    ("timestamp", "2026-13-01 00:00", "timestamp is not"),
    ("timestamp", "05/01/2026 00:00", "timestamp is not"),
    ("timestamp", "2026-01-05 00:00+07:00", "UTC offset"),
    ("timestamp", "2569-01-05 00:00", "Buddhist"),
    ("timestamp", "2026-01-05 00:00 UTC", "timestamp is not"),
    ("timestamp", "0026-01-05 00:00", "before the year 2000"),
    ("gate_id", "G1 ", "spaces around"),
    ("timestamp", "2026-01-05 00:07", "start of its interval"),
    ("gate_id", " ", "gate_id is empty"),
    ("direction", "IN", "direction is not"),
    ("vehicle_type", "bicycle", "vehicle_type is not"),
    ("vehicle_count", "", "empty or not a number"),
    ("vehicle_count", "inf", "empty or not a number"),
    ("vehicle_count", "-1", "negative"),
    ("vehicle_count", "1.5", "whole number"),
    ("data_interval", "15", "data_interval"),
])
def test_bad_values_are_errors(column, value, message):
    rows = frame(days=2)
    rows.loc[0, column] = value
    errors, _, _ = ld.check(rows)
    assert any(message in e for e in errors), errors


def test_daily_totals_are_refused():
    rows = frame(days=2)
    rows["data_interval"] = "1440"
    assert "data_interval" in ld.check(rows)[0][0]


def test_exact_and_conflicting_duplicates_are_told_apart():
    rows = frame(days=2)
    assert "exact duplicate" in ld.check(pd.concat([rows, rows.iloc[[5]]]))[0][0]
    other = rows.iloc[[5]].assign(vehicle_count="9999")
    assert "different count" in ld.check(pd.concat([rows, other]))[0][0]


def test_offsets_are_converted_to_bangkok_time():
    assert ld.parse_time(pd.Series(["2026-01-05T17:00Z"]))[0] == pd.Timestamp("2026-01-06 00:00")


def test_an_incomplete_hour_is_unknown_not_smaller():
    rows = frame(days=2, minutes=15, kinds=("car",))
    parsed = rows.assign(timestamp=pd.to_datetime(rows["timestamp"]), vehicle_count=rows["vehicle_count"].astype(int))
    whole = ld.hourly(parsed)[("G1", "in")]
    inbound = parsed[parsed["direction"] == "in"]
    assert whole.iloc[0] == inbound["vehicle_count"].iloc[:4].sum()
    holed = ld.hourly(parsed.drop(inbound.index[1]))[("G1", "in")]
    assert np.isnan(holed.iloc[0]) and holed.iloc[1:].equals(whole.iloc[1:])


def test_ev_is_not_added_on_top_and_total_must_match():
    rows = frame(kinds=("car", "ev"))
    _, warnings, streams = ld.check(rows)
    cars = rows[(rows["vehicle_type"] == "car") & (rows["direction"] == "in")]["vehicle_count"].astype(int)
    assert any("'ev'" in w for w in warnings) and streams[0]["max"] == cars.max()
    assert "total differs" in ld.check(frame(days=2, kinds=("car", "total")))[0][0]


def test_gaps_downtime_and_copied_days_are_flagged():
    rows = frame()
    t = pd.to_datetime(rows["timestamp"])
    rows.loc[(t >= "2026-02-02 08:00") & (t < "2026-02-02 12:00"), "vehicle_count"] = "0"
    day = lambda d: t.dt.normalize() == d
    rows.loc[day("2026-02-10"), "vehicle_count"] = rows.loc[day("2026-02-09"), "vehicle_count"].to_numpy()
    rows = rows[~day("2026-03-01")]
    errors, warnings, streams = ld.check(rows)
    text = " ".join(warnings)
    assert not errors and "zeros" in text and "identical to the day before" in text
    assert streams[0]["missing_intervals"] == 24 and streams[0]["longest_gap"] == pd.Timedelta(hours=24)


def test_a_short_file_needs_review():
    assert any("usable hours" in w for w in ld.check(frame(days=20))[1])


def test_command_refuses_personal_columns_and_writes_a_report(tmp_path):
    path, report = tmp_path / "counts.csv", tmp_path / "out" / "quality.md"
    frame().to_csv(path, index=False)
    assert ld.main([str(path), "--report", str(report)]) == 0
    assert "**Result: PASS**" in report.read_text(encoding="utf-8")
    frame(days=2).assign(license_plate="x").to_csv(path, index=False)
    with pytest.raises(SystemExit, match="license_plate"):
        ld.main([str(path)])


@pytest.mark.parametrize("change", [lambda line: "PLATE123," + line, lambda line: line + ",PLATE123", lambda line: line[:-3]])
def test_rows_that_do_not_match_the_header_are_refused(tmp_path, change):
    header, *lines = frame(days=2).to_csv(index=False).splitlines()
    path = tmp_path / "counts.csv"
    path.write_text("\n".join([header, *map(change, lines)]), encoding="utf-8")
    with pytest.raises(ValueError, match="line 2 does not have 6 values"):
        ld.read(path)


def test_a_gate_that_stops_early_shows_missing_hours_and_shares_the_split():
    rows = frame(days=200)
    short = rows[pd.to_datetime(rows["timestamp"]) < "2026-04-15"].assign(gate_id="G2")
    _, warnings, streams = ld.check(pd.concat([rows, short], ignore_index=True))
    assert any(w.startswith("G2 / in: 50.0%") for w in warnings)
    starts = [[a for a, _ in s["split"].values()] for s in streams]
    assert all(s == starts[0] for s in starts)


def test_a_total_present_only_at_first_leaves_later_hours_unknown():
    rows = frame(kinds=("car",))
    total = rows[pd.to_datetime(rows["timestamp"]) < "2026-01-06"].assign(vehicle_type="total")
    errors, _, streams = ld.check(pd.concat([rows, total], ignore_index=True))
    assert not errors and streams[0]["missing_percent"] == pytest.approx(99)


def test_a_total_below_its_visible_types_is_an_error():
    rows = frame(days=2, kinds=("car", "van", "total"))
    rows.loc[rows["vehicle_type"] == "total", "vehicle_count"] = "1"
    errors, _, _ = ld.check(rows[rows["vehicle_type"] != "van"].reset_index(drop=True))
    assert "total differs" in errors[0] and "48 interval" in errors[0]
