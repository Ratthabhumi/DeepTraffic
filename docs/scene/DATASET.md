# Dataset: traffic camera pictures

Facts below come from [`results/scene/dataset.json`](../../results/scene/dataset.json) and [`results/scene/manifest.csv`](../../results/scene/manifest.csv), written by `python -m scripts.scene.prepare`. The pictures are not in this repository.

## Source

| Item | Value |
|---|---|
| Dataset | [Traffic Density Singapore](https://www.kaggle.com/datasets/rahat52/traffic-density-singapore), Kaggle, by rahat52 |
| Pictures | Expressway cameras of the Land Transport Authority (LTA), Singapore |
| Labels | Five density levels given by hand by the dataset's author: Empty, Low, Medium, High, Traffic Jam |
| Files | 4,038 (the description says 4,054) |
| Checksum | The zip's SHA-256 is fixed in [`configs/scene.json`](../../configs/scene.json); the script stops on any other file |

## Licence

- The dataset is published under the **GNU Free Documentation License 1.3**. Commercial use is allowed. Copies and modified versions must stay under the same licence. For that reason no dataset picture is in this repository or on the site.
- The camera pictures come from LTA through data.gov.sg under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence), which allows commercial use with attribution.
- **Open questions before selling the project.** These are notes, not legal advice.
  - Whether weights trained on GFDL material count as a modified version is not settled. Training again on pictures taken straight from data.gov.sg, with our own labels, would avoid the question.
  - Both networks start from torchvision weights trained on ImageNet. The torchvision code is BSD licensed, but ImageNet offers its pictures for non-commercial research. Many companies use such weights; a buyer may still ask.
- The three example pictures in `web/samples/` come from data.gov.sg, not from the dataset. They are unlabelled.

## From five levels to three classes

| Original label | Class | Used |
|---|---|---|
| Empty, Low | `free_flow` | 1,320 + 1,058 |
| Medium | `moderate` | 784 |
| High, Traffic Jam | `heavy` | 443 + 164 |

Almost all camera pictures labelled Traffic Jam come from two cameras at the border with Malaysia. A separate class would teach the network to recognise those two places. Merging the levels avoids that and keeps labels the author really gave. No label was invented or changed by hand.

## What the audit found

| Finding | Files | Decision |
|---|---|---|
| Pictures that are not camera frames, such as news photos in other sizes. 96 of them are in Traffic Jam | 102 | Removed. A network could learn "news photo" instead of "jam" |
| Extra copies of an identical picture | 161 | Removed |
| Identical pictures filed under two different classes | 6 | Removed |
| Identical pictures found in more than one of the published training, validation and testing folders | 104 groups | The published split leaks, so it is not used |

## Split

A random split would place almost identical frames of one camera in both training and test. Two steps prevent that:

1. **Cameras.** The files carry no camera number. Pictures were grouped by the edges of the road and buildings, and the groups were checked by eye. Two pairs were merged by hand. "Camera view" therefore means one group, not an official camera.
2. **Scenes.** Frames of one view that differ by less than 6 grey levels on average share a scene. A scene is never divided.

| Part | Pictures | Camera views | Free flow | Moderate | Heavy | Use |
|---|---|---|---|---|---|---|
| Training | 2,011 | 58 | 1,268 | 423 | 320 | Learning |
| Validation | 503 | 39 | 317 | 106 | 80 | Choosing the epoch, fitting confidence |
| Test, cameras seen in training | 503 | 40 | 317 | 105 | 81 | Scored once |
| Test, new cameras | 752 | 17 | 476 | 150 | 126 | Scored once. The harder and more honest test |

`tests/test_scene.py` fails if a picture or scene appears in two parts, or if a camera of the new-camera test appears anywhere else.

## Limits

- Labels are one person's judgement, without a published counting rule. The same number of cars may be Medium on one camera and High on another.
- Classes are uneven: 63% free flow.
- Only Singapore: expressways, left-hand traffic and fixed high cameras. No Thai road, and no result here is evidence about Bangkok or KMITL.
- The pictures have no reliable time or weather label, so performance at night or in rain is not measured separately.
- A still picture shows density, not speed.

## Datasets that were considered

| Dataset | Why it was not used for training |
|---|---|
| [Highway Traffic Videos](https://www.kaggle.com/datasets/aryashah2k/highway-traffic-videos-dataset) (UCSD, Seattle) | 254 clips from one camera. Used only as an outside check |
| Dhaka traffic classification, 4 levels | Labels derived, reported accuracy 33 to 54%, share-alike licence |
| shangzx traffic set, Hugging Face | Under 1,000 pictures and a **non-commercial** licence |
| Traffic-Net | Web pictures without a clear licence |
