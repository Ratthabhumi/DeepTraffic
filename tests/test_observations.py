import csv
import json

import pytest

from deeptraffic import observations as obs
from deeptraffic.scene import CLASSES, ROOT

# Made-up values that exercise the contract. None of them is a measurement.
CAR = {"timestamp": "2026-01-05T08:00:00+07:00", "location_id": "test-road", "camera_id": "cam-1", "direction": "in",
       "vehicle_type": "car", "vehicle_count": 12, "detection_confidence": 0.8, "source": "video", "model": "test-detector",
       "model_version": "0", "counting_method": "line_crossing", "observation_duration_s": 900}
STILL = {"source": "image", "counting_method": "single_image_detection", "observation_duration_s": 0}
LIMITS = {"min_confidence": 0.5, "min_coverage": 1.0}


def car(**changes):
    return obs.make(**{**CAR, **changes})


def altered(record, **changes):
    """A record changed after it was made, as a damaged file would be."""
    return {**record, **changes}


# The existing classifier

def test_a_classifier_answer_becomes_a_density_record_without_a_count():
    record = obs.from_scene([0.1, 0.2, 0.7], model="resnet50", model_version="2ffa03e2")
    assert obs.problems(record) == []
    assert record["density_class"] == "heavy"
    assert record["density_probabilities"] == dict(zip(CLASSES, [0.1, 0.2, 0.7]))
    assert record["counting_method"] == "not_counted"
    assert record["vehicle_count"] is None and record["vehicle_type"] is None
    assert record["detection_confidence"] is None  # a class probability is not a detection confidence


def test_a_changed_density_class_is_reported_whatever_the_key_order():
    record = json.loads(json.dumps(obs.from_scene([0.1, 0.2, 0.7], model="resnet50", model_version="2ffa03e2"), sort_keys=True))
    assert obs.problems(record) == []
    assert obs.problems(altered(record, density_class="moderate")) == ["density_class is not the most likely class"]


def test_a_classifier_answer_is_never_a_count_feature():
    record = obs.from_scene([0.1, 0.2, 0.7], model="resnet50", model_version="2ffa03e2",
                            timestamp=CAR["timestamp"], location_id="test-road", camera_id="cam-1", direction="in")
    assert obs.unusable(record, **LIMITS) == ["no vehicle was counted"]


@pytest.mark.parametrize("bad", [[0.5, 0.5], [0.9, 0.9, 0.9], [float("nan"), 0.5, 0.5], [-0.1, 0.4, 0.7]])
def test_the_adapter_refuses_what_is_not_three_probabilities(bad):
    with pytest.raises(ValueError):
        obs.from_scene(bad, model="resnet50", model_version="2ffa03e2")


def test_every_published_test_prediction_fits_the_contract_and_none_is_a_feature():
    read = lambda name: list(csv.DictReader(open(ROOT / "results" / "scene" / name, encoding="utf-8")))
    digest = {r["file"]: r["sha256"] for r in read("manifest.csv")}
    rows = read("test_predictions.csv")
    records = [obs.from_scene([float(r[c]) for c in CLASSES], model=r["model"], model_version="checkpoint", media_sha256=digest[r["file"]]) for r in rows]
    assert len(records) == 2 * (503 + 752)
    assert [r["density_class"] for r in records] == [r["predicted"] for r in rows]
    errors, _ = obs.check(records)
    assert errors == []
    reasons = {tuple(obs.unusable(r, **LIMITS)) for r in records}
    assert reasons == {("no timestamp", "no location_id", "no camera_id", "no direction", "no vehicle was counted")}


# One record

def test_a_good_record_survives_json_and_keeps_its_id():
    record = car()
    assert obs.problems(json.loads(json.dumps(record))) == []
    assert car()["observation_id"] == record["observation_id"]
    assert car(vehicle_type="bus")["observation_id"] != record["observation_id"]


def test_the_same_moment_in_two_offsets_has_one_id():
    assert car(timestamp="2026-01-05T01:00:00+00:00")["observation_id"] == car()["observation_id"]


@pytest.mark.parametrize("count", [-1, 1.5, True, "12", None, float("nan")])
def test_an_invalid_count_is_reported(count):
    assert any("vehicle_count" in p for p in obs.problems(altered(car(), vehicle_count=count)))


def test_zero_vehicles_is_a_valid_count_without_a_confidence():
    assert obs.problems(car(vehicle_count=0, detection_confidence=None)) == []
    assert any("detection_confidence" in p for p in obs.problems(altered(car(), detection_confidence=None)))


@pytest.mark.parametrize("confidence", [-0.1, 1.1, float("nan"), "high"])
def test_an_invalid_confidence_is_reported(confidence):
    assert any("detection_confidence" in p for p in obs.problems(altered(car(), detection_confidence=confidence)))


@pytest.mark.parametrize("time", ["2026-01-05T08:00:00", "2569-01-05T08:00:00+07:00", "1999-01-05T08:00:00+07:00", "yesterday", 5])
def test_a_time_without_an_offset_or_with_a_wrong_year_is_reported(time):
    assert any("timestamp" in p for p in obs.problems(altered(car(), timestamp=time)))


def test_unknown_time_and_place_are_kept_but_not_usable():
    record = car(timestamp=None, location_id=None)
    assert obs.problems(record) == []
    assert obs.unusable(record, **LIMITS) == ["no timestamp", "no location_id"]


def test_unknown_fields_are_refused_because_they_may_hold_personal_data():
    assert obs.problems(altered(car(), licence_plate="x")) == ["unexpected fields ['licence_plate']"]


def test_gps_speed_is_refused():
    assert obs.problems(altered(car(), source="gps_probe"))
    with pytest.raises(TypeError):
        car(speed_kmh=30)


@pytest.mark.parametrize("changes, reason", [
    ({"observation_duration_s": 0}, "needs an observation_duration_s above 0"),
    ({**STILL, "observation_duration_s": 60}, "a single picture has observation_duration_s 0"),
    ({"source": "image"}, "needs a video"),
    ({"direction": None}, "line_crossing needs a direction"),
    ({"direction": "left"}, "direction is not one of"),
    ({"vehicle_type": "total"}, "vehicle_type is not one of"),
    ({"vehicle_type": "ev"}, "vehicle_type is not one of"),
    ({"vehicle_type": ["car"]}, "vehicle_type is not one of"),
    ({"counting_method": "guess"}, "counting_method is not one of"),
    ({"vehicle_count": 0}, "must be null when nothing was counted"),
    ({"density_class": "heavy"}, "holds no density class"),
    ({"data_quality": {"coverage": 1.2, "flags": []}}, "coverage must be"),
    ({"data_quality": {"coverage": 1.0, "flags": ["seen Somchai"]}}, "flags must come from"),
    ({"data_quality": None}, "data_quality must hold"),
    ({"camera_id": " "}, "camera_id must be text"),
    ({"model": None}, "model is empty"),
])
def test_a_contradiction_is_the_only_problem_reported(changes, reason):
    record = altered(car(), **changes)
    found = obs.problems({**record, "observation_id": obs.identity(record)})
    assert len(found) == 1 and reason in found[0]


def test_an_id_that_does_not_belong_to_the_record_is_reported():
    assert obs.problems(altered(car(), camera_id="cam-2")) == ["observation_id does not match the record"]


# Counts are not flow

def test_only_a_fully_observed_line_crossing_count_has_an_hourly_rate():
    assert obs.vehicles_per_hour(car()) == 48
    for record in (car(**STILL), car(counting_method="video_tracking"), car(data_quality={"coverage": 0.9, "flags": []})):
        assert obs.problems(record) == []
        with pytest.raises(ValueError):
            obs.vehicles_per_hour(record)


# Usable as a forecast input

def test_low_confidence_coverage_and_flags_each_give_a_reason():
    record = car(detection_confidence=0.4, data_quality={"coverage": 0.8, "flags": ["camera_moved"]})
    assert obs.unusable(record, **LIMITS) == ["detection_confidence below 0.5", "coverage below 1.0", "flagged: camera_moved"]
    assert obs.unusable(car(), **LIMITS) == []
    assert obs.unusable(car(vehicle_count=0, detection_confidence=None), **LIMITS) == []


def test_an_observation_is_known_only_after_it_ends():
    assert not obs.known_by(car(), "2026-01-05T08:14:59+07:00")
    assert obs.known_by(car(), "2026-01-05T08:15:00+07:00")
    assert not obs.known_by(car(), "2026-01-05T08:15:00+07:00", delay_s=60)
    assert not obs.known_by(car(timestamp=None), "2026-01-05T09:00:00+07:00")
    with pytest.raises(ValueError):
        obs.known_by(car(), "2026-01-05 09:00")


# Many records

def test_good_records_pass_together():
    later = "2026-01-05T08:15:00+07:00"
    records = [car(timestamp=t, vehicle_type=v) for t in (CAR["timestamp"], later) for v in ("car", "bus")]
    assert obs.check(records) == ([], [])
    assert obs.check(records, cameras={"cam-1": {"location_id": "test-road", "directions": ["in"]}}) == ([], [])
    assert obs.check([]) == (["there are no observations"], [])


def errors(records, **options):
    return " | ".join(obs.check(records, **options)[0])


def test_repeats_and_conflicts_are_found():
    assert "repeated" in errors([car(), car()])
    assert "different" in errors([car(), car(vehicle_count=13, model_version="1")])


def test_overlapping_periods_would_count_a_vehicle_twice():
    assert "overlap" in errors([car(), car(timestamp="2026-01-05T08:10:00+07:00")])


def test_overlap_is_found_behind_a_shorter_period():
    records = [car(observation_duration_s=3600), car(timestamp="2026-01-05T08:10:00+07:00", observation_duration_s=60),
               car(timestamp="2026-01-05T08:30:00+07:00", observation_duration_s=60)]
    assert "overlap in 2" in errors(records)


def test_one_camera_at_two_places_is_an_error():
    assert "more than one location" in errors([car(), car(timestamp="2026-01-05T09:00:00+07:00", location_id="elsewhere")])


def test_cameras_are_checked_against_their_register():
    register = {"cam-1": {"location_id": "test-road", "directions": ["out"]}}
    assert "direction" in errors([car()], cameras=register)
    assert "location" in errors([car(location_id="elsewhere", direction="out")], cameras=register)
    assert "not in the register" in errors([car(camera_id="cam-2")], cameras=register)


def test_mixed_periods_and_absent_types_are_warnings():
    second = car(timestamp="2026-01-05T09:00:00+07:00", observation_duration_s=300)
    assert any("different lengths" in w for w in obs.check([car(), second])[1])
    records = [car(), car(vehicle_type="bus"), car(timestamp="2026-01-05T09:00:00+07:00")]
    assert any("lack some vehicle types" in w for w in obs.check(records)[1])


def test_a_broken_record_is_named_by_its_position():
    assert "record 2: vehicle_count" in errors([car(), altered(car(), vehicle_count=-1)])
    assert "record 1" in errors(["not a record"])
