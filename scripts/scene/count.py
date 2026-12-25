"""Count vehicles in camera pictures with two pretrained detectors, for a person to check.

    python -m scripts.scene.count                    # count 100 pictures and write the checking page
    python -m scripts.scene.count --score FILE.json  # compare with the corrections saved from that page

Torchvision's Faster R-CNN, trained on COCO, finds the vehicles. RT-DETRv2-S, trained on CCTV pictures
from Bengaluru (UVH-26), adds the motorcycles that the first one misses. Its file comes from
scripts/scene/export_motorcycle_model.py. Nothing is trained here. The pictures
are the Singapore training pictures, so the classifier's test pictures stay unopened. They have no
time or place, so these counts can never be forecast inputs. Output goes to processed/count_trial
in the data folder, outside Git, because the page contains dataset pictures.
"""

import argparse
import base64
import hashlib
import io
import json
import pathlib

import numpy as np
import pandas as pd
from PIL import Image

from deeptraffic import observations
from scripts.acquisition.paths import data_dir
from scripts.scene.prepare import IMAGES, OUT as RESULTS

MODEL, VERSION = "fasterrcnn_resnet50_fpn_v2+uvh26_rtdetrv2_s", "dd69338a+da733d3e"  # the version is the start of each weight file's SHA-256
SECOND, TWO_WHEELER = "models/uvh26/uvh26_rtdetrv2_s.onnx", 8  # in the data folder, and the class it is used for
COCO = {4: "motorcycle", 3: "car", 6: "bus", 8: "truck"}
TYPES = tuple(COCO.values())
MIN_CONFIDENCE = 0.5  # best balance of missed and extra vehicles on half of the camera views of the first check
SAME_VEHICLE = 0.5    # overlap above which two boxes are one vehicle, whatever their types
PART = 0.85           # share of a box inside another of the same type above which it is a part. Not for cars, which hide each other
NEW_MOTORCYCLE = 0.3  # overlap with a vehicle already found up to which a motorcycle of the second model is added
QUARTER, EDGE = 0.6, 3  # size of an enlarged view as a share of the picture, and its margin in pixels
PICTURES, SEED = 100, 20261225
PAGE = pathlib.Path(__file__).with_name("count_review.html")


def area(b):
    return (b[2] - b[0]) * (b[3] - b[1])


def shared(a, b):
    return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))


def overlap(a, b):
    s = shared(a, b)
    return s / (area(a) + area(b) - s)


def same(kind, box, other, other_box):
    s = shared(box, other_box)
    part = kind == other != "car" and s > PART * min(area(box), area(other_box))
    return part or overlap(box, other_box) > SAME_VEHICLE


def keep(boxes, scores, labels):
    """(type, confidence, box) for each vehicle, the surest first. One vehicle is kept once."""
    out = []
    for i in np.argsort(scores, kind="stable")[::-1]:
        kind = COCO.get(labels[i])
        if kind and scores[i] >= MIN_CONFIDENCE and not any(same(kind, boxes[i], k, b) for k, _, b in out):
            out.append((kind, scores[i], boxes[i]))
    return out


def add_motorcycles(found, boxes, scores):
    """The vehicles already found, unchanged, and the sure motorcycles that overlap none of them."""
    out = list(found)
    for i in np.argsort(scores, kind="stable")[::-1]:
        if scores[i] >= MIN_CONFIDENCE and all(overlap(boxes[i], b) <= NEW_MOTORCYCLE for _, _, b in out):
            out.append(("motorcycle", scores[i], boxes[i]))
    return out


def to_pixels(box, width, height):
    """A box given as centre, width and height in shares of the picture, as left, top, right, bottom in pixels."""
    x, y, w, h = box
    return [round(v, 1) for v in ((x - w / 2) * width, (y - h / 2) * height, (x + w / 2) * width, (y + h / 2) * height)]


def views(width, height):
    """(x, y, width, height) of the whole picture and four overlapping quarters.

    The detector enlarges every view to the same size, so small vehicles are bigger in a quarter.
    """
    w, h = int(width * QUARTER), int(height * QUARTER)
    return [(0, 0, width, height), *((x, y, w, h) for y in (0, height - h) for x in (0, width - w))]


def is_cut(box, view, width, height):
    """True if the vehicle touches an edge of the view that is not an edge of the picture."""
    x, y, w, h = view
    return (x > 0 and box[0] < x + EDGE or y > 0 and box[1] < y + EDGE
            or x + w < width and box[2] > x + w - EDGE or y + h < height and box[3] > y + h - EDGE)


def choose(manifest):
    """Pictures spread evenly over the density classes, and over camera views within each class."""
    train = manifest[manifest["split"] == "train"].sample(frac=1, random_state=SEED)
    train = train.assign(turn=train.groupby(["label", "camera"]).cumcount()).sort_values("turn", kind="stable")
    train = train.assign(place=train.groupby("label").cumcount()).sort_values(["place", "label"], kind="stable")
    return train.head(PICTURES)


def motorcycle_detector():
    import onnxruntime

    path = data_dir() / SECOND
    if not path.exists():
        raise SystemExit(f"{path} is missing. scripts/scene/export_motorcycle_model.py makes it")
    net = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    if net.get_modelmeta().custom_metadata_map.get("weights_sha256", "")[:8] != VERSION.split("+")[1]:
        raise SystemExit(f"{path} was not made from the expected weights")

    def find(image):
        pixels = np.asarray(image.resize((640, 640), Image.Resampling.BILINEAR), np.float32).transpose(2, 0, 1)[None] / 255
        scores, boxes = net.run(None, {"picture": pixels})
        return ([to_pixels(b, image.width, image.height) for b in boxes[0].tolist()],
                [round(s, 4) for s in scores[0, :, TWO_WHEELER].tolist()])
    return find


def detector():
    import torch
    from torchvision.models.detection import FasterRCNN_ResNet50_FPN_V2_Weights, fasterrcnn_resnet50_fpn_v2
    from torchvision.transforms.functional import pil_to_tensor

    net = fasterrcnn_resnet50_fpn_v2(weights=FasterRCNN_ResNet50_FPN_V2_Weights.COCO_V1, box_detections_per_img=300).eval()
    motorcycles = motorcycle_detector()

    def find(image):
        pixels, boxes, scores, labels = pil_to_tensor(image) / 255, [], [], []
        for view in views(image.width, image.height):
            x, y, w, h = view
            with torch.no_grad():
                r = net([pixels[:, y:y + h, x:x + w]])[0]
            for box, confidence, label in zip(r["boxes"].tolist(), r["scores"].tolist(), r["labels"].tolist()):
                box = [round(v + d, 1) for v, d in zip(box, (x, y, x, y))]
                if not is_cut(box, view, image.width, image.height):
                    boxes, scores, labels = [*boxes, box], [*scores, round(confidence, 4)], [*labels, label]
        return add_motorcycles(keep(boxes, scores, labels), *motorcycles(image))
    return find


def embed(data):
    return json.dumps(data).replace("<", "\\u003c")


def score(pictures, checked):
    """Counting error on the pictures a person marked as checked."""
    rows, tally = [], dict.fromkeys(("real", "false", "missed", "wrong_type"), 0)
    for p in pictures:
        c = checked.get(p["file"], {})
        if not c.get("done"):
            continue
        machine = [f[0] for f in p["found"]]
        kept = {i: c["retyped"].get(str(i), t) for i, t in enumerate(machine) if i not in c["removed"]}
        person = [*kept.values(), *(a["type"] for a in c["added"])]
        tally["real"] += len(kept)
        tally["false"] += len(machine) - len(kept)
        tally["missed"] += len(c["added"])
        tally["wrong_type"] += sum(t != machine[i] for i, t in kept.items())
        rows.append((machine, person))
    if not rows:
        raise ValueError("no picture is marked as checked")

    def compare(size):
        m, h = np.array([size(m) for m, _ in rows]), np.array([size(h) for _, h in rows])
        return {"machine": int(m.sum()), "person": int(h.sum()), "mean_abs_error": float(abs(m - h).mean()), "bias": float((m - h).mean())}
    return {"pictures": len(rows), **tally, "all": compare(len), **{t: compare(lambda found, t=t: found.count(t)) for t in TYPES}}


def run(folder):
    if folder.exists():
        raise SystemExit(f"{folder} exists. Choose another --folder, so checked pictures are not lost")
    manifest = pd.read_csv(RESULTS / "manifest.csv")
    paths = {p.name: p for p in IMAGES.rglob("*.*")}
    find, pictures, records = detector(), [], []
    for n, row in enumerate(choose(manifest).itertuples(), 1):
        raw = paths[row.file].read_bytes()
        if hashlib.sha256(raw).hexdigest() != row.sha256:
            raise SystemExit(f"{row.file} is not the file in the manifest")
        image = Image.open(io.BytesIO(raw)).convert("RGB")
        found = find(image)
        records += observations.from_detections([f[:2] for f in found], types=TYPES, model=MODEL, model_version=VERSION,
                                                camera_id=f"sg-view-{row.camera}", media_sha256=row.sha256)
        pictures.append({"file": row.file, "label": row.label, "width": image.width, "height": image.height, "found": found})
        print(f"{n}/{PICTURES} {row.label}: {len(found)}", flush=True)
    errors, _ = observations.check(records)
    if errors:
        raise SystemExit("\n".join(errors))
    folder.mkdir(parents=True)
    (folder / "detections.json").write_text(json.dumps(pictures), encoding="utf-8")
    (folder / "observations.jsonl").write_text("".join(json.dumps(r) + "\n" for r in records), encoding="utf-8")
    shown = [{**p, "src": "data:image/jpeg;base64," + base64.b64encode(paths[p["file"]].read_bytes()).decode()} for p in pictures]
    (folder / "review.html").write_text(PAGE.read_text(encoding="utf-8").replace("/*PICTURES*/[]", embed(shown)), encoding="utf-8")
    print(folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--score", type=pathlib.Path)
    parser.add_argument("--folder", default="count_trial", help="corrections fit only the detections they were made on, so use a new folder for a new run")
    args = parser.parse_args()
    folder = data_dir() / "processed" / args.folder
    if args.score:
        pictures = json.loads((folder / "detections.json").read_text(encoding="utf-8"))
        print(json.dumps(score(pictures, json.loads(args.score.read_text(encoding="utf-8"))), indent=1))
    else:
        run(folder)
