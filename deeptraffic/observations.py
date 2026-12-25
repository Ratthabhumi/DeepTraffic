"""The data contract for anything read from a picture or a video, and its checks.

One record is what one model saw at one camera: one vehicle type, one direction, one
moment or period. docs/image_to_forecast/TRAFFIC_OBSERVATION_SCHEMA.md explains each field.

Nothing here detects vehicles, and no forecast reads these records. The image classifiers
give a density class, so `from_scene` returns a record without a count. `from_detections`
counts what a separate detector found.
Speeds from GPS vehicles are a different measure and do not fit this contract.
"""

import hashlib
import math
from collections import Counter, defaultdict

import pandas as pd

from deeptraffic import local_data
from deeptraffic.scene import CLASSES

VERSION = "1.0"
# What each method measures. Only the last one is a flow.
METHODS = {
    "not_counted": "a density class for the whole picture",
    "single_image_detection": "vehicles visible at one moment",
    "video_tracking": "different vehicles seen during a period",
    "line_crossing": "vehicles that crossed a virtual line during a period",
}
STILL = ("not_counted", "single_image_detection")
SOURCES = ("image", "video")
# "ev" cannot be seen in a picture, and a total is a sum to compute, not an observation.
VEHICLE_TYPES = tuple(t for t in local_data.VEHICLE_TYPES if t not in ("ev", "total"))
DIRECTIONS = (*local_data.DIRECTIONS, "both", "northbound", "southbound", "eastbound", "westbound")
FLAGS = ("time_estimated", "camera_moved", "view_blocked", "poor_visibility")
FIELDS = ("schema_version", "observation_id", "timestamp", "observation_duration_s", "location_id", "camera_id", "direction",
          "vehicle_type", "vehicle_count", "detection_confidence", "counting_method", "density_class", "density_probabilities",
          "source", "model", "model_version", "media_sha256", "data_quality")
IDENTITY = ("source", "camera_id", "location_id", "direction", "vehicle_type", "counting_method", "observation_duration_s",
            "model", "model_version", "media_sha256")


def moment(text):
    """The timestamp as an aware time. ValueError without a UTC offset or with an impossible year."""
    if not isinstance(text, str):
        raise ValueError("timestamp must be text")
    try:
        t = pd.Timestamp(text)
    except ValueError:
        raise ValueError("timestamp cannot be read") from None
    if t is pd.NaT or t.tz is None:
        raise ValueError("timestamp needs a UTC offset such as +07:00")
    if not 2000 <= t.year <= 2400:
        raise ValueError("timestamp must use a Gregorian year after 2000")
    return t


def identity(record):
    """The same observation always gets the same id, whatever offset its time was written in."""
    try:
        when = moment(record["timestamp"]).tz_convert("UTC").isoformat()
    except ValueError:
        when = str(record["timestamp"])
    return hashlib.sha256(repr([when, *(record[f] for f in IDENTITY)]).encode()).hexdigest()[:16]


def make(*, source, model, model_version, counting_method, observation_duration_s, timestamp=None, location_id=None,
         camera_id=None, direction=None, vehicle_type=None, vehicle_count=None, detection_confidence=None,
         density_class=None, density_probabilities=None, media_sha256=None, data_quality=None):
    """A checked record. What is not known stays None; it is never guessed."""
    record = {**locals(), "schema_version": VERSION, "data_quality": data_quality or {"coverage": 1.0, "flags": []}}
    record["observation_id"] = identity(record)
    record = {f: record[f] for f in FIELDS}
    if found := problems(record):
        raise ValueError("; ".join(found))
    return record


def from_scene(probabilities, *, model, model_version, **context):
    """The existing classifier's answer, probabilities in the order of scene.CLASSES, as a density record.

    `context` may hold timestamp, location_id, camera_id, direction, media_sha256 and data_quality.
    """
    p = [float(v) for v in probabilities]
    if len(p) != len(CLASSES):
        raise ValueError(f"expected {len(CLASSES)} probabilities")
    return make(source="image", model=model, model_version=model_version, counting_method="not_counted", observation_duration_s=0,
                density_class=CLASSES[p.index(max(p))], density_probabilities=dict(zip(CLASSES, p)), **context)


def from_detections(detections, *, types, model, model_version, **context):
    """One record per vehicle type for one picture, from (type, confidence) pairs the detector kept.

    `types` are all types the detector can report, so a type it did not find is recorded as 0.
    """
    found = {t: [] for t in types}
    for kind, confidence in detections:
        if kind not in found:
            raise ValueError(f"{kind} is not a type this detector reports")
        found[kind].append(float(confidence))
    return [make(source="image", model=model, model_version=model_version, counting_method="single_image_detection", observation_duration_s=0,
                 vehicle_type=kind, vehicle_count=len(c), detection_confidence=sum(c) / len(c) if c else None, **context)
            for kind, c in found.items()]


def _number(value, low, high):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and low <= value <= high


def _one_of(value, allowed):
    return isinstance(value, str) and value in allowed


def problems(record):
    """Why one record breaks the contract. An unknown time or place is allowed here; see `unusable`."""
    if not isinstance(record, dict):
        return ["not a record"]
    if extra := sorted(set(record) - set(FIELDS), key=str):
        return [f"unexpected fields {extra}"]
    if missing := [f for f in FIELDS if f not in record]:
        return [f"missing fields {missing}"]
    r, out = record, []

    def need(ok, message):
        if not ok:
            out.append(message)

    need(r["schema_version"] == VERSION, f"schema_version is not {VERSION}")
    if r["timestamp"] is not None:
        try:
            moment(r["timestamp"])
        except ValueError as error:
            out.append(str(error))
    for f in ("location_id", "camera_id", "media_sha256"):
        need(r[f] is None or isinstance(r[f], str) and r[f] and r[f] == r[f].strip(), f"{f} must be text without spaces around it, or null")
    for f in ("model", "model_version"):
        need(isinstance(r[f], str) and r[f].strip(), f"{f} is empty")
    need(r["direction"] is None or _one_of(r["direction"], DIRECTIONS), f"direction is not one of {DIRECTIONS}")
    need(_one_of(r["source"], SOURCES), f"source is not one of {SOURCES}")
    quality = r["data_quality"]
    if not isinstance(quality, dict) or set(quality) != {"coverage", "flags"}:
        out.append("data_quality must hold coverage and flags")
    else:
        need(_number(quality["coverage"], 0, 1), "coverage must be from 0 to 1")
        need(isinstance(quality["flags"], (list, tuple)) and all(_one_of(f, FLAGS) for f in quality["flags"]), f"flags must come from {FLAGS}")

    method, length = r["counting_method"], r["observation_duration_s"]
    if not _one_of(method, METHODS):
        return [*out, f"counting_method is not one of {tuple(METHODS)}"]
    need(_number(length, 0, 86400), "observation_duration_s must be from 0 to 86,400 seconds")
    if method in STILL:
        need(length == 0, "a single picture has observation_duration_s 0")
    else:
        need(length != 0, f"{method} needs an observation_duration_s above 0")
        need(r["source"] != "image", f"{method} needs a video")
    need(method != "line_crossing" or r["direction"] is not None, "line_crossing needs a direction")

    count, confidence, density = r["vehicle_count"], r["detection_confidence"], r["density_probabilities"]
    if method == "not_counted":
        need(count is None and r["vehicle_type"] is None and confidence is None,
             "not_counted allows no vehicle_count, vehicle_type or detection_confidence")
        ok = (isinstance(density, dict) and set(density) == set(CLASSES) and all(_number(p, 0, 1) for p in density.values())
              and abs(sum(density.values()) - 1) < 0.001)
        need(ok, "density_probabilities must be one share per class that sum to 1")
        need(not ok or density.get(r["density_class"]) == max(density.values()), "density_class is not the most likely class")
    else:
        need(density is None and r["density_class"] is None, "a count record holds no density class")
        need(_one_of(r["vehicle_type"], VEHICLE_TYPES), f"vehicle_type is not one of {VEHICLE_TYPES}")
        valid = isinstance(count, int) and not isinstance(count, bool) and count >= 0
        need(valid, "vehicle_count must be a whole number, 0 or more")
        if valid and count == 0:
            need(confidence is None, "detection_confidence must be null when nothing was counted")
        else:
            need(_number(confidence, 0, 1), "detection_confidence must be from 0 to 1")
    need(r["observation_id"] == identity(r), "observation_id does not match the record")
    return out


def check(records, cameras=None):
    """(errors, warnings) for a whole set. `cameras` maps camera_id to its location_id and directions."""
    errors, warnings = [], []
    for i, record in enumerate(records, 1):
        errors += [f"record {i}: {p}" for p in problems(record)]
    if not records:
        errors.append("there are no observations")
    if errors:
        return errors, warnings  # later checks need valid records

    if n := sum(c - 1 for c in Counter(r["observation_id"] for r in records).values()):
        errors.append(f"{n} repeated observation(s)")
    places, slots, streams = defaultdict(set), defaultdict(set), defaultdict(list)
    for r in records:
        if r["camera_id"] is None:
            continue
        places[r["camera_id"]].add(r["location_id"])
        if r["timestamp"] is not None:
            stream = (r["camera_id"], r["direction"], r["counting_method"])
            slots[(*stream, r["vehicle_type"], moment(r["timestamp"]), r["observation_duration_s"])].add(r["observation_id"])
            streams[stream].append(r)
    if n := sum(len(ids) > 1 for ids in slots.values()):
        errors.append(f"{n} time(s) with different observations of the same camera, direction and type")
    for camera, found in places.items():
        if len(found - {None}) > 1:
            errors.append(f"camera {camera}: more than one location {sorted(found - {None})}")
        if cameras is not None and camera not in cameras:
            errors.append(f"camera {camera}: not in the register")
        elif cameras is not None:
            if wrong := sorted(found - {None, cameras[camera]["location_id"]}):
                errors.append(f"camera {camera}: location {wrong} differs from the register")
            seen = {r["direction"] for r in records if r["camera_id"] == camera}
            if wrong := sorted(seen - {None, *cameras[camera]["directions"]}):
                errors.append(f"camera {camera}: direction {wrong} differs from the register")

    for stream, found in streams.items():
        name, kinds = " / ".join(map(str, stream)), {r["vehicle_type"] for r in found}
        if len({r["observation_duration_s"] for r in found}) > 1:
            warnings.append(f"{name}: periods of different lengths")
        seen = defaultdict(set)
        for r in found:
            seen[moment(r["timestamp"])].add(r["vehicle_type"])
        if n := sum(types != kinds for types in seen.values()):
            warnings.append(f"{name}: {n} time(s) lack some vehicle types; missing is not zero")
        overlaps = 0
        for kind in kinds:
            end = None
            for start, length in sorted({(moment(r["timestamp"]), r["observation_duration_s"]) for r in found if r["vehicle_type"] == kind}):
                overlaps += end is not None and start < end
                stop = start + pd.Timedelta(seconds=length)
                end = stop if end is None else max(end, stop)
        if overlaps:
            errors.append(f"{name}: periods overlap in {overlaps} place(s), so vehicles may be counted twice")
    return errors, warnings


def unusable(record, *, min_confidence, min_coverage):
    """Why a valid record may not become a count feature. Empty means it may.

    Neither limit has a default: they must be chosen on labelled validation pictures.
    """
    out = [f"no {f}" for f in ("timestamp", "location_id", "camera_id", "direction") if record[f] is None]
    if record["vehicle_count"] is None:
        out.append("no vehicle was counted")
    if record["detection_confidence"] is not None and record["detection_confidence"] < min_confidence:
        out.append(f"detection_confidence below {min_confidence}")
    if record["data_quality"]["coverage"] < min_coverage:
        out.append(f"coverage below {min_coverage}")
    return out + [f"flagged: {f}" for f in record["data_quality"]["flags"]]


def vehicles_per_hour(record):
    """The hourly rate during one period. Refused for anything but a fully observed line crossing."""
    if record["counting_method"] != "line_crossing":
        raise ValueError(f"{record['counting_method']} measures {METHODS[record['counting_method']]}, not vehicles per hour")
    if record["data_quality"]["coverage"] < 1:
        raise ValueError("part of the period was not observed")
    return record["vehicle_count"] * 3600 / record["observation_duration_s"]


def known_by(record, issued_at, delay_s=0):
    """True if the observation had ended, and `delay_s` had passed, when a forecast was issued."""
    issued = moment(issued_at)
    if record["timestamp"] is None:
        return False
    return moment(record["timestamp"]) + pd.Timedelta(seconds=record["observation_duration_s"] + delay_s) <= issued
