import json

import pytest

from scripts.scene import browser_count, count


def car(left, top, right, bottom, sure=0.9, kind="car"):
    return (kind, sure, [left, top, right, bottom])


def test_one_vehicle_is_kept_once_and_the_surest_wins():
    assert browser_count.merge([car(0, 0, 100, 100, 0.5, "truck"), car(2, 2, 100, 100, 0.8)]) == [car(2, 2, 100, 100, 0.8)]


def test_score_counts_found_missed_and_extra_vehicles():
    truth = {"a": [("car", [0, 0, 10, 10], None), ("motorcycle", None, (55, 55)), ("car", [200, 0, 210, 10], None)]}
    found = {"a": [car(0, 0, 10, 10), car(50, 50, 60, 60, kind="motorcycle"), car(400, 0, 410, 10), car(500, 0, 510, 10)]}
    s = browser_count.score(truth, found, ["a"])
    assert (s["vehicles"], s["found"], s["boxes_right"], s["mean_abs_error"], s["motorcycles_found"]) == (3, pytest.approx(2 / 3, abs=1e-4), 0.5, 1, 1)


def test_the_published_file_matches_the_script():
    site = json.loads((browser_count.ROOT / "web/data/counter.json").read_text(encoding="utf-8"))
    pinned = json.loads((browser_count.ROOT / "configs/scene_web.json").read_text(encoding="utf-8"))["files"]["web/" + browser_count.MODEL["file"]]
    assert (pinned["url"], pinned["sha256"]) == (browser_count.MODEL["url"], browser_count.MODEL["sha256"])
    assert site["model"]["confidence"] == browser_count.CONFIDENCE
    assert all(set(c) == set(count.TYPES) for c in site["samples"].values())
