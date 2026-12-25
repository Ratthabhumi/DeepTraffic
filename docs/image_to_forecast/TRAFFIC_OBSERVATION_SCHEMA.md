# Traffic observation schema, version 1.0

One record is what one model saw at one camera: one vehicle type, one direction, one moment or period. The code is [`deeptraffic/observations.py`](../../deeptraffic/observations.py). Create records with `make()`, `from_scene()` or `from_detections()`, which refuse invalid ones.

All 18 fields are always present. A fact that is not known is `null`. Any other field is refused, because it could hold personal data.

| Field | Meaning | Rule |
|---|---|---|
| `schema_version` | Version of this contract | `1.0` |
| `observation_id` | Fingerprint of what was observed, when, where and by which model | Computed. Count, confidence, class and quality are not part of it, so a repeat with another count is still found |
| `timestamp` | Moment of the picture, or **start** of the period | ISO 8601 with UTC offset, Gregorian year. `null` if unknown |
| `observation_duration_s` | Length of the period in seconds | `0` for a picture, above 0 for a video, at most 86,400 |
| `location_id` | The place on the road | Text or `null` |
| `camera_id` | The camera view | Text or `null`. A moved camera gets a new id |
| `direction` | Direction of the counted traffic | `in`, `out`, `both`, `northbound`, `southbound`, `eastbound`, `westbound` or `null` |
| `vehicle_type` | One type | `motorcycle`, `car`, `pickup`, `van`, `bus`, `truck`, `other`. `null` if nothing was counted |
| `vehicle_count` | Vehicles counted | Whole number, 0 or more. `0` means looked and saw none. `null` means not counted |
| `detection_confidence` | Mean confidence of the counted detections | 0 to 1. `null` when the count is 0 or nothing was counted |
| `counting_method` | What the number means | `not_counted`, `single_image_detection`, `video_tracking`, `line_crossing` |
| `density_class` | Answer of the existing classifier | `free_flow`, `moderate`, `heavy`. Only with `not_counted` |
| `density_probabilities` | Its three shares | Sum to 1. Only with `not_counted` |
| `source` | Kind of material | `image` or `video` |
| `model`, `model_version` | What produced the record | Required. Use the model file's hash as the version |
| `media_sha256` | Fingerprint of the picture or video | Text or `null`. Never a file name, which could identify a person |
| `data_quality` | `coverage`: share of the period really observed. `flags`: known problems | 0 to 1. Flags: `time_estimated`, `camera_moved`, `view_blocked`, `poor_visibility` |

## Choices worth knowing

- **One row per type**, as in the [KMITL gate-count dictionary](../KMITL_DATA_DICTIONARY.md), and with the same names. `total` is left out because it can be added up. `ev` is left out because a picture cannot show it.
- **Write zeros.** If a camera reports cars and buses, write both for every period. An absent row means unknown.
- **`detection_confidence` is not the classifier's probability.** One is about found vehicles, the other about a whole picture.
- **There is no `valid` field.** Whether a record is good enough depends on its use and is worked out by `unusable()`.
- **GPS speeds do not fit here.** They measure something else, from a sample of vehicles over an area, and stay in `hourly.csv`.
- **Mapping types:** common pretrained detectors know car, motorcycle, bus and truck, but not pickup or van. Document how those are mapped before comparing with gate counts.

## Examples

**Made-up values that show the format only.** Car crossings in 15 minutes:

```json
{
  "schema_version": "1.0", "observation_id": "computed by make()",
  "timestamp": "2026-01-05T08:00:00+07:00", "observation_duration_s": 900,
  "location_id": "test-road", "camera_id": "cam-1", "direction": "in",
  "vehicle_type": "car", "vehicle_count": 12, "detection_confidence": 0.8,
  "counting_method": "line_crossing", "density_class": null, "density_probabilities": null,
  "source": "video", "model": "test-detector", "model_version": "0", "media_sha256": null,
  "data_quality": {"coverage": 1.0, "flags": []}
}
```

**A real record** from the existing ResNet50 and the example picture `web/samples/light.jpg` (Singapore, not Thailand). There is no count:

```json
{
  "schema_version": "1.0", "observation_id": "86e8653338b5375d",
  "timestamp": "2026-12-23T18:11:00+08:00", "observation_duration_s": 0,
  "location_id": "sg-camera-4712", "camera_id": "4712", "direction": null,
  "vehicle_type": null, "vehicle_count": null, "detection_confidence": null,
  "counting_method": "not_counted", "density_class": "free_flow",
  "density_probabilities": {"free_flow": 0.9367532417588765, "moderate": 0.06289211828004691, "heavy": 0.0003546399610765172},
  "source": "image", "model": "resnet50", "model_version": "2ffa03e2",
  "media_sha256": "be7bc8610c5fc627106a48bd4093365243f0a3a26e450b8055c77f049d4b74e2",
  "data_quality": {"coverage": 1.0, "flags": []}
}
```
