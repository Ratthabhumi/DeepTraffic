import json

import pytest

from deeptraffic import observations as obs
from scripts.scene import count

# Made-up detections: (type, confidence, box)
FOUND = [("car", 0.9, [0, 0, 10, 10]), ("car", 0.7, [20, 0, 30, 10]), ("truck", 0.8, [40, 0, 60, 20])]


def test_detections_become_one_count_per_type_with_zeros():
    records = obs.from_detections([d[:2] for d in FOUND], types=count.TYPES, model="m", model_version="1", camera_id="cam-1")
    assert {r["vehicle_type"]: r["vehicle_count"] for r in records} == {"motorcycle": 0, "car": 2, "bus": 0, "truck": 1}
    assert {r["vehicle_type"]: r["detection_confidence"] for r in records} == {"motorcycle": None, "car": pytest.approx(0.8), "bus": None, "truck": 0.8}
    assert {r["counting_method"] for r in records} == {"single_image_detection"}
    assert obs.check(records) == ([], [])


def test_a_type_the_detector_does_not_report_is_refused():
    with pytest.raises(ValueError):
        obs.from_detections([("van", 0.9)], types=count.TYPES, model="m", model_version="1")


def test_one_vehicle_found_as_two_types_is_counted_once():
    boxes = [[0, 0, 10, 10], [0, 0, 10, 11], [50, 50, 60, 60]]
    assert count.keep(boxes, [0.6, 0.9, 0.8], [3, 8, 3]) == [("truck", 0.9, [0, 0, 10, 11]), ("car", 0.8, [50, 50, 60, 60])]


def test_people_and_weak_detections_are_left_out():
    assert count.keep([[0, 0, 10, 10], [20, 0, 30, 10]], [0.99, 0.49], [1, 3]) == []


def test_score_compares_the_machine_with_the_checked_pictures_only():
    pictures = [{"file": "a", "found": FOUND}, {"file": "b", "found": FOUND}]
    # In "a" a person removed one car, called the truck a bus and added two cars.
    checked = {"a": {"done": True, "removed": [1], "retyped": {"2": "bus"}, "added": [{"type": "car"}, {"type": "car"}]}, "b": {"done": False}}
    result = count.score(pictures, checked)
    assert result["pictures"] == 1
    assert (result["real"], result["false"], result["missed"], result["wrong_type"]) == (2, 1, 2, 1)
    assert result["all"] == {"machine": 3, "person": 4, "mean_abs_error": 1.0, "bias": -1.0}
    assert result["car"] == {"machine": 2, "person": 3, "mean_abs_error": 1.0, "bias": -1.0}
    assert result["bus"]["person"] == 1 and result["truck"]["person"] == 0


def test_score_refuses_when_nothing_was_checked():
    with pytest.raises(ValueError):
        count.score([{"file": "a", "found": FOUND}], {})


def test_page_data_cannot_close_its_script_tag():
    assert "</script" not in count.embed([{"file": "</script>"}]) and json.loads(count.embed([{"file": "</script>"}])) == [{"file": "</script>"}]


def test_the_picture_is_also_read_in_four_overlapping_quarters():
    views = count.views(100, 50)
    assert views[0] == (0, 0, 100, 50) and len(views) == 5
    assert all(any(x <= px < x + w and y <= py < y + h for x, y, w, h in views[1:]) for px in range(100) for py in range(50))


def test_a_vehicle_cut_by_the_inner_edge_of_a_quarter_is_left_to_another_view():
    quarter = (40, 0, 60, 30)  # of a 100 x 50 picture: its left and lower edges are inside the picture
    assert count.is_cut([41, 5, 50, 10], quarter, 100, 50) and count.is_cut([60, 20, 70, 29], quarter, 100, 50)
    assert not count.is_cut([90, 0, 100, 10], quarter, 100, 50)  # touches the real edge of the picture
    assert not count.is_cut([0, 0, 100, 50], (0, 0, 100, 50), 100, 50)


def test_a_part_of_a_lorry_is_not_a_second_lorry():
    assert len(count.keep([[0, 0, 40, 20], [30, 0, 40, 19]], [0.9, 0.8], [8, 8])) == 1
    assert len(count.keep([[0, 0, 40, 20], [30, 0, 40, 19]], [0.9, 0.8], [8, 3])) == 2  # a car in front of it


def test_a_motorcycle_only_the_second_model_finds_is_added():
    assert count.add_motorcycles(FOUND, [[70, 0, 80, 20]], [0.6]) == [*FOUND, ("motorcycle", 0.6, [70, 0, 80, 20])]
    assert count.add_motorcycles([], [[70, 0, 80, 20]], [0.6]) == [("motorcycle", 0.6, [70, 0, 80, 20])]


def test_the_second_model_never_changes_or_repeats_a_vehicle_already_found():
    assert count.add_motorcycles(FOUND, [[0, 0, 10, 11]], [0.99]) == FOUND
    assert len(count.add_motorcycles(FOUND, [[70, 0, 80, 20], [70, 1, 80, 21]], [0.6, 0.7])) == len(FOUND) + 1


def test_a_weak_motorcycle_from_the_second_model_is_left_out():
    assert count.add_motorcycles(FOUND, [[70, 0, 80, 20]], [0.49]) == FOUND


def test_boxes_given_as_shares_become_pixels():
    assert count.to_pixels([0.5, 0.5, 0.2, 0.4], 200, 100) == [80.0, 30.0, 120.0, 70.0]
