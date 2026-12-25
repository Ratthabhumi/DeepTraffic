"""Score the detector that counts vehicles on the website, and write web/data/counter.json.

    python -m scripts.scene.browser_count    # about 10 minutes on a processor

D-FINE small, trained on COCO by its authors and not changed here, looks at the whole picture and at
four overlapping quarters. web/js/count.js follows the same rules. The score uses the 100 Singapore
pictures a person checked (processed/count_trial in the data folder, outside Git). The confidence
limit was chosen on 55 of them, so the 45 pictures from other camera views are the fairer score.
Detections are saved, so a second run only scores them.
"""

import hashlib
import json

import numpy as np
import pandas as pd
from PIL import Image
from scipy.optimize import linear_sum_assignment

from scripts.acquisition.paths import data_dir
from scripts.scene import count
from scripts.scene.prepare import IMAGES, OUT as RESULTS

ROOT = RESULTS.parents[1]
REVISION = "a3cf03147a9b86c78475139115c8ac142577352d"
MODEL = {"name": "D-FINE small (COCO)", "file": "models/dfine-s-cd8a49a9.onnx", "bytes": 41535197,
         "sha256": "cd8a49a945feda6d28c6304ae8ae85c2759ba1d78a5a83a22c5ce8db82ef7238",
         "url": f"https://huggingface.co/onnx-community/dfine_s_coco-ONNX/resolve/{REVISION}/onnx/model.onnx"}
SIZE, CONFIDENCE = 640, 0.4
KIND = {2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}  # the 80 COCO classes, counted from 0
SAVE_FROM = 0.2
TRIAL = data_dir() / "processed" / "count_trial"


def detector(path):
    import onnxruntime

    if hashlib.sha256(path.read_bytes()).hexdigest() != MODEL["sha256"]:
        raise SystemExit(f"{path} is not the expected file. npm run assets downloads it")
    net = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])

    def find(image, confidence=SAVE_FROM):
        out = []
        for view in count.views(*image.size):
            x, y, w, h = view
            pixels = np.asarray(image.crop((x, y, x + w, y + h)).resize((SIZE, SIZE), Image.Resampling.BILINEAR), np.float32)
            logits, boxes = net.run(None, {"pixel_values": pixels.transpose(2, 0, 1)[None] / 255})
            sure = 1 / (1 + np.exp(-logits[0]))
            for c, kind in KIND.items():
                for q in np.flatnonzero(sure[:, c] >= confidence):
                    left, top, right, bottom = count.to_pixels(boxes[0, q].tolist(), w, h)
                    box = [left + x, top + y, right + x, bottom + y]
                    if not count.is_cut(box, view, image.width, image.height):
                        out.append((kind, float(sure[q, c]), box))
        return merge(out)
    return find


def merge(found):
    """Each vehicle once, the surest first."""
    out = []
    for kind, sure, box in sorted(found, key=lambda f: -f[1]):
        if not any(count.same(kind, box, k, b) for k, _, b in out):
            out.append((kind, sure, box))
    return out


def marked():
    """The vehicles a person accepted: (type, box or None, point or None) for each picture."""
    read = lambda name: json.loads((TRIAL / name).read_text(encoding="utf-8"))
    checked, truth = read("corrections.json"), {}
    for p in read("detections.json"):
        c = checked[p["file"]]
        truth[p["file"]] = [(c["retyped"].get(str(i), f[0]), f[2], None) for i, f in enumerate(p["found"]) if i not in c["removed"]]
        truth[p["file"]] += [(a["type"], None, (a["x"], a["y"])) for a in c["added"]]
    refused = set(read("extra-check.json")["not_vehicle"])
    for i, x in enumerate(read("extra.json")):
        if i not in refused:
            truth[x["file"]].append((x["type"], x["box"], None))
    return truth


def match(real, found):
    """Pairs (marked, found) that are the same vehicle."""
    fit = np.zeros((len(real), len(found)))
    for i, (_, box, point) in enumerate(real):
        for j, (_, _, b) in enumerate(found):
            if box:
                o = count.overlap(box, b)
                fit[i, j] = 1 + o if o >= 0.4 else 0
            elif b[0] - 4 <= point[0] <= b[2] + 4 and b[1] - 4 <= point[1] <= b[3] + 4:
                fit[i, j] = 1 + 0.3 / (1 + np.hypot(point[0] - (b[0] + b[2]) / 2, point[1] - (b[1] + b[3]) / 2))
    return [(i, j) for i, j in zip(*linear_sum_assignment(-fit)) if fit[i, j] > 0]


def score(truth, found, files):
    real = right = drawn = motorcycles = motorcycles_right = 0
    errors = []
    for f in files:
        pairs = match(truth[f], found[f])
        real, drawn, right = real + len(truth[f]), drawn + len(found[f]), right + len(pairs)
        motorcycles += sum(t[0] == "motorcycle" for t in truth[f])
        motorcycles_right += sum(truth[f][i][0] == found[f][j][0] == "motorcycle" for i, j in pairs)
        errors.append(len(found[f]) - len(truth[f]))
    return {"pictures": len(files), "vehicles": real, "found": round(right / real, 4), "boxes_right": round(right / drawn, 4),
            "mean_abs_error": round(float(np.abs(errors).mean()), 2), "bias": round(float(np.mean(errors)), 2),
            "motorcycles": motorcycles, "motorcycles_found": round(motorcycles_right / motorcycles, 4)}


def halves(files):
    """Camera views split in two, as in the first comparison. The limit was chosen on the first half."""
    camera = pd.read_csv(RESULTS / "manifest.csv").set_index("file").camera
    views = sorted({int(camera[f]) for f in files})
    np.random.default_rng(count.SEED).shuffle(views)
    chosen = set(views[::2])
    return [f for f in files if camera[f] in chosen], [f for f in files if camera[f] not in chosen]


def main():
    truth, saved = marked(), TRIAL / "dfine_s.json"
    find = detector(ROOT / "web" / MODEL["file"])
    if not saved.exists():
        paths = {p.name: p for p in IMAGES.rglob("*.*")}
        saved.write_text(json.dumps({f: find(Image.open(paths[f]).convert("RGB")) for f in truth}), encoding="utf-8")
    raw = json.loads(saved.read_text(encoding="utf-8"))
    limited = lambda limit: {f: [d for d in raw[f] if d[1] >= limit] for f in truth}
    chosen, others = halves(list(truth))
    for limit in (0.3, 0.35, 0.4, 0.45, 0.5):
        print(limit, "chosen on", score(truth, limited(limit), chosen), "others", score(truth, limited(limit), others))
    found = limited(CONFIDENCE)
    samples = {}
    for path in sorted((ROOT / "web" / "samples").glob("*.jpg")):
        kinds = [k for k, _, _ in find(Image.open(path).convert("RGB"), CONFIDENCE)]
        samples[path.stem] = {t: kinds.count(t) for t in count.TYPES}
    site = {"model": {**{k: v for k, v in MODEL.items() if k != "url"}, "size": SIZE, "confidence": CONFIDENCE},
            "test": {"all": score(truth, found, list(truth)), "other_views": score(truth, found, others)}, "samples": samples}
    text = json.dumps(site, indent=1) + "\n"
    for out in (RESULTS / "browser_counter.json", ROOT / "web" / "data" / "counter.json"):
        out.write_text(text, encoding="utf-8", newline="\n")
    print(text)


if __name__ == "__main__":
    main()
