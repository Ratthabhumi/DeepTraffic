# Checking image observations

Checks run in three steps, all in [`deeptraffic/observations.py`](../../deeptraffic/observations.py). Nothing is repaired or filled in.

| Step | Function | Question |
|---|---|---|
| 1 | `problems(record)` | Does the record follow the contract? |
| 2 | `check(records, cameras)` | Does the set make sense together? Returns errors and warnings |
| 3 | `unusable(record, min_confidence, min_coverage)`, `known_by(record, issued_at, delay_s)` | May this record be a forecast input, at this time? |

A record can be valid and still unusable. A picture without a place is a true observation, but not a forecast input.

## Checks in the code

| Risk | Check | Result |
|---|---|---|
| Duplicates | Same `observation_id` twice | Error |
| Conflicting repeats | Same camera, direction, type, method and time, but another picture or model | Error. Check each model's records separately |
| Missing time or place | `timestamp`, `location_id`, `camera_id` or `direction` is `null` | Valid, but unusable |
| Unclear time | No UTC offset, Buddhist year, or unreadable | Invalid |
| Invalid count | Negative, fraction, text, true/false or empty | Invalid |
| Zero or missing | `0` and `null` differ. A type absent at some times | Warning |
| Confidence | Outside 0 to 1, or absent when vehicles were counted | Invalid |
| Low confidence or coverage | Below the limit the caller must give | Unusable |
| Flagged quality | Any flag | Unusable |
| Uneven periods | One camera, direction and method with different lengths | Warning |
| Overlapping periods | A period starts before an earlier one ends | Error. Vehicles could be counted twice |
| Wrong place | One camera at two places, or not where the register says | Error |
| Wrong direction | A direction the camera register does not list | Error |
| Picture read as flow | `vehicles_per_hour()` on anything but a fully observed line crossing | Refused |
| Personal data | Any field outside the contract | Invalid |
| Future information | The period, plus processing delay, ended after the forecast was issued | `known_by()` is false |

The camera register is optional: `{"cam-1": {"location_id": "test-road", "directions": ["in"]}}`. Without it, only a camera that appears at two places is caught.

## Why there is no default confidence limit

The counting trial uses 0.5, chosen on Singapore pictures (see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)). It does not carry over to another detector or road. Choose the limit on labelled validation pictures, by the smallest count error per vehicle type, and fix it before opening the test pictures. A mean confidence can also hide missed vehicles: it describes what was found, not what was not. Only hand counts show that.

## Before counts are trusted

Only a first check on Singapore pictures is done, by one person.

1. A person checks and corrects the automatic counts, per type, in pictures from the intended camera, including night, rain and queues. A second person repeats a part, to show how far people differ.
2. Split by day, never by neighbouring frames, which are nearly identical.
3. Report mean absolute error and average over- or undercount, per type and condition.
4. For line crossings, compare whole periods with a manual count of the same video.

## Leakage rules for the forecast experiment

`known_by()` covers the first rule. The experiment code must follow the others.

- Use only records that ended and were processed before the forecast was issued.
- Split by time. Fit scaling, averages and any filling of gaps on the training period only.
- Choose the detector, confidence limit and counting line before the test period.
- Do not train or tune the detector on pictures from the forecast's test period.
- Do not label a picture's congestion with the speed that will be forecast.
- Compare all models on the same hours. Dropping hours without pictures for one model only would make the comparison unfair.
- Report how many hours were dropped, and whether they differ from the rest.
