import pytest

from scripts.live import camera_flow as flow


def box(bottom, left=600):
    return [left, bottom - 60, left + 80, bottom]


def test_a_vehicle_driving_away_crosses_lines_and_one_coming_back_undoes_them():
    assert flow.crossings(410, 390) == 1 and flow.crossings(390, 410) == -1 and flow.crossings(399, 370) == 0


def test_vehicles_are_followed_and_standing_ones_add_nothing():
    frames = [[("car", 0.9, box(410)), ("truck", 0.9, box(300, 100))], [("car", 0.9, box(395)), ("truck", 0.9, box(300, 100))]]
    assert flow.follow(frames) == {"car": 1, "truck": 0}


def test_a_box_that_jumps_is_not_the_same_vehicle():
    assert flow.follow([[("car", 0.9, box(500))], [("car", 0.9, box(270))]]) == {}


def test_a_gap_splits_a_piece_and_each_part_keeps_its_first_and_last_frame():
    times = [0, 0.05, 0.1, 0.15, 0.2, 4.0, 4.05, 4.1, 9.0]
    assert flow.runs(times, step=0.1) == [[0, 2, 4], [5, 7]]


def test_only_seen_seconds_count():
    pieces = [{"time": f"2026-12-25T15:{m:02}:00", "seconds": 3.6, "crossings": {"car": len(flow.LINES) * n}} for m, n in ((1, 2), (2, 4))]
    per_hour, error, seen = flow.rate(pieces)
    assert per_hour == pytest.approx(3000) and error == pytest.approx(1000) and seen == pytest.approx(7.2)
    assert flow.rate(pieces[:1])[0] is None


def test_the_road_leaves_out_the_pavement_and_the_other_direction():
    assert flow.inside(900, 400) and not flow.inside(1230, 400) and not flow.inside(700, 230)
