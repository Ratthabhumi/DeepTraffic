# Implementation status: image to forecast

25 December 2026. No existing model or dataset was changed. The website gained a rough counter on its picture page.

**In short:** the format and its checks exist, and a pretrained detector now counts vehicles in still pictures as a trial. On 100 Singapore pictures checked by a person it finds most vehicles, but too few motorcycles and distant vehicles. No picture can feed a forecast yet.

## Implemented and tested

The contract is in [`deeptraffic/observations.py`](../../deeptraffic/observations.py), with 57 tests in [`tests/test_observations.py`](../../tests/test_observations.py). The counting trial is in [`scripts/scene/count.py`](../../scripts/scene/count.py), with 14 tests in [`tests/test_count.py`](../../tests/test_count.py). No new dependency.

| Part | Function |
|---|---|
| Data contract, version 1.0 | `make`, `problems` |
| Adapter from the existing classifier. Gives a density class, never a count | `from_scene` |
| Counts from a detector, one record per type with zeros | `from_detections` |
| Checks over many records | `check` |
| Reasons a record may not be a forecast input | `unusable` |
| Protection against reading a picture as flow | `vehicles_per_hour` |
| Protection against future information | `known_by` |

Evidence:

- The full Python suite passes: 192 tests, of which 121 existed before.
- All 2,510 published test predictions (1,255 pictures, two networks) fit the contract. All are refused as forecast inputs, because they have no count, time, place or direction.
- 19 faults were put into a copy of the contract code, one at a time. The tests caught all 19.

## Partially tested

| Part | What was checked | What was not |
|---|---|---|
| Real pictures through the adapter | The three example pictures ran through both ONNX networks once, by hand. The probabilities matched the published ones to four decimals | Not an automatic test, because the model files are not in Git |
| Vehicle counting in a picture | Faster R-CNN from torchvision, trained on COCO, plus RT-DETRv2-S trained on UVH-26 for motorcycles. Neither was changed. Scored on 100 checked Singapore pictures, below | Thai roads, and any motorcycle-heavy traffic. The comparison was made by a one-off script that is not in the repository |
| Checking page | Adding, removing, changing type, saving and scoring worked in Chromium. One person checked all 100 pictures with it | A second person, to show how far people differ |

## Not implemented

| Part | What it needs |
|---|---|
| Video tracking and line crossing | The above, a tracker and a fixed camera |
| Usable observation files, and the camera register | Counts from a camera with a known time and place |
| Hourly image features and the join with GPS speeds | Counts and GPS data for the same place and hours |
| Forecast with image inputs | The above, over months, and a new trial |
| Live data | Not assumed. No feed has been confirmed |

## First counting result

One person corrected the automatic counts of 100 Singapore training pictures, then judged 195 further boxes the second method drew: 167 were vehicles and 28 were not. That gives 2,537 marked vehicles. "Enlarged" also reads four overlapping quarters of each picture and is now the method in `scripts/scene/count.py`. Its confidence limit was compared on 55 pictures. The other 45, from other camera views, are the fairer score.

| | Whole picture, all 100 | Enlarged, all 100 | Whole picture, 45 | Enlarged, 45 |
|---|---|---|---|---|
| Marked vehicles found | 75% | 87% | 77% | 89% |
| Motorcycles found (61 and 23) | 48% | 66% | 35% | 57% |
| Found in the top 15% of the picture | 57% | 78% | 38% | 69% |
| Boxes that match a marked vehicle | 99.9% | 96% | 100% | 96% |
| F1, which combines the found and matching shares | 0.86 | 0.91 | 0.87 | 0.92 |
| Average counting error per picture | 6.3 | 2.9 | 6.7 | 2.9 |

Cautions:

- One person did both checks while seeing the machine's boxes. Vehicles that the person and both methods all missed are not counted, so the true share found is probably lower.
- The second check looked only at boxes from the enlarged method, which favours it somewhat.
- There are few motorcycles, so their shares are uncertain. The method still counts too few vehicles, by 2.5 per picture on average.
- These are Singapore expressways. Nothing here was measured on Thai roads.

## Trial of a model trained on Indian CCTV

The small RT-DETRv2 model of the Indian Institute of Science ([UVH-26](https://huggingface.co/iisc-aim/UVH-26), Apache 2.0, SHA-256 starts `da733d3e`) was run unchanged on the same 100 pictures. The counter now uses it to add motorcycles. `scripts/scene/export_motorcycle_model.py` converts the published file to ONNX. The model file itself is not in Git.

- Alone it is worse: it finds 57% of all vehicles against 87%, and 28% of the most distant ones against 78%.
- For motorcycles it is better, so the useful form is a combination: the first detector for everything, plus the motorcycles that only this model finds in the whole picture, with a confidence of at least 0.5.

| Motorcycles, counted only if the type is also right | First detector only | Combination, now in the counter |
|---|---|---|
| Found, all 100 pictures | 38 of 61 (62%) | 49 of 61 (80%) |
| Found, 45 pictures not used for choosing | 12 of 23 | 17 of 23 |
| Drawn boxes that match a marked motorcycle, all 100 | 38 of 38 | 49 of 61 |
| Average counting error per picture, all vehicles | 2.9 | 2.7 |

The first table gives 66% for the first detector because it also accepts a motorcycle found under another type.

Of 32 motorcycle boxes that nobody had marked, 16 look like real motorcycles that the person overlooked. This was read by eye by the assistant, not by the person. Counting them, the combination finds 58 of 77 (75%), the first detector 38 of 77 (49%), and 58 of the 61 drawn boxes are right.

## The smaller counter on the website

The counter above needs a computer with Python. The website uses D-FINE small instead (Apache 2.0, unchanged, 41.5 MB), on the same five views. The code is [`web/js/count.js`](../../web/js/count.js), and [`scripts/scene/browser_count.py`](../../scripts/scene/browser_count.py) scores it on the same marked pictures. It is clearly weaker, so the page calls the count rough and shows every box.

| | All 100 pictures | 45 pictures from other camera views |
|---|---|---|
| Marked vehicles found | 74% | 73% |
| Boxes that match a marked vehicle | 85% | 86% |
| Motorcycles found, type also right | 37 of 61 | 12 of 23 |
| Average counting error per picture | 5.7 | 6.6 |

- The confidence limit of 0.4 gave the lowest counting error on the other 55 pictures.
- One view takes about 2 seconds in Chromium on the project computer, so a picture takes about 10. A phone will be slower and was not tried.
- The count stays on the page. It is not saved, not sent and not given to a forecast.

## Next smallest step

1. Measure on Thai pictures, used with permission. No result so far says anything about Thai roads.
2. Train only if that measurement is poor. [UVH-26](https://huggingface.co/datasets/iisc-aim/UVH-26) has 26,646 pictures and [BMD-45](https://huggingface.co/datasets/iisc-aim/BMD-45) 45,986, with boxes, under CC BY 4.0. They take about 90 GB and 153 GB, and training needs a graphics card that this computer does not have.

The harder need is still **a fixed camera near KMITL, with written permission, recording the time**. Without it, no picture can be matched to the KMITL speeds.
