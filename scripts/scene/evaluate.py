"""Score both fine-tuned CNNs on the held-out images. Run once, after training is finished.

    python -m scripts.scene.evaluate            # refuses if results exist or code is uncommitted
    python -m scripts.scene.evaluate --verify   # score again and compare with the committed results

Two test sets that no training or selection step has opened:
  test              new scenes from cameras the models have seen
  test_new_cameras  17 camera views the models have never seen
Two extra checks from outside the dataset, if the files are present:
  ucsd              one middle frame from each of 254 labelled clips of one Seattle camera (raw/scene_ucsd)
  web_jams          pictures removed from the dataset because they are not camera frames; all heavy traffic
"""

import csv
import json
import subprocess
import sys
import time

import numpy as np
import torch
from PIL import Image
from sklearn.metrics import confusion_matrix, precision_recall_fscore_support

from deeptraffic.scene import CLASSES, CONFIG, NAMES, ROOT, SIZE, build, load_square, normalise
from scripts.acquisition.paths import data_dir
from scripts.scene.prepare import IMAGES, OUT
from scripts.scene.train import CHECKPOINTS, load, logits

RESULT = OUT / "test.json"
SETS = ("test", "test_new_cameras")


def softmax(z):
    e = np.exp(z - z.max(1, keepdims=True))
    return e / e.sum(1, keepdims=True)


def fit_temperature(z, y):
    """One number, fitted on validation, that makes the shown probabilities match how often they are right."""
    grid = np.linspace(0.5, 5, 451)
    return float(grid[np.argmin([-np.log(softmax(z / t)[np.arange(len(y)), y]).mean() for t in grid])])


def calibration_error(p, y, bins=10):
    top, right = p.max(1), p.argmax(1) == y
    which = np.minimum((top * bins).astype(int), bins - 1)
    return float(sum((which == b).mean() * abs(top[which == b].mean() - right[which == b].mean()) for b in range(bins) if (which == b).any()))


def macro_f1(y, guess):
    m = confusion_matrix(y, guess, labels=range(len(CLASSES)))
    return float(np.mean(2 * np.diag(m) / np.maximum(m.sum(0) + m.sum(1), 1)))


def resample(groups, seed, times=2000):
    """Bootstrap whole groups, because frames of one scene or camera are not independent."""
    rng = np.random.default_rng(seed)
    members = [np.flatnonzero(groups == g) for g in np.unique(groups)]
    for _ in range(times):
        yield np.concatenate([members[i] for i in rng.integers(len(members), size=len(members))])


def score(y, p, groups):
    guess = p.argmax(1)
    precision, recall, f1, support = precision_recall_fscore_support(y, guess, labels=range(len(CLASSES)), zero_division=0)
    draws = [((y[i] == guess[i]).mean(), macro_f1(y[i], guess[i])) for i in resample(groups, CONFIG["split"]["seed"])]
    low, high = np.percentile(draws, [2.5, 97.5], axis=0)
    return {
        "images": len(y), "accuracy": float((guess == y).mean()), "accuracy_ci95": [float(low[0]), float(high[0])],
        "macro_precision": float(precision.mean()), "macro_recall": float(recall.mean()),
        "macro_f1": float(f1.mean()), "macro_f1_ci95": [float(low[1]), float(high[1])],
        "two_step_errors": int((np.abs(guess - y) == 2).sum()),
        "calibration_error": calibration_error(p, y),
        "per_class": {c: {"precision": float(precision[i]), "recall": float(recall[i]), "f1": float(f1[i]), "images": int(support[i])} for i, c in enumerate(CLASSES)},
        "confusion_matrix": confusion_matrix(y, guess, labels=range(len(CLASSES))).tolist(),
    }


def ucsd():
    folder = data_dir() / "raw" / "scene_ucsd" / "files"
    if not folder.is_dir():
        return None
    import cv2

    images, labels = [], []
    for line in (folder / "ImageMaster").read_text().splitlines():
        if line.startswith("#") or not line.strip():
            continue
        _, name, kind = line.split()[:3]
        clip = cv2.VideoCapture(str(folder / "video" / f"{name}.avi"))
        frames = []
        while (step := clip.read())[0]:
            frames.append(step[1])
        frame = cv2.cvtColor(frames[len(frames) // 2], cv2.COLOR_BGR2RGB)
        images.append(np.asarray(Image.fromarray(frame).resize((SIZE, SIZE), Image.BILINEAR)))
        labels.append(["light", "medium", "heavy"].index(kind))
    return torch.from_numpy(np.stack(images)).permute(0, 3, 1, 2), np.array(labels)


def web_jams():
    sizes = {tuple(s) for s in CONFIG["dataset"]["camera_frame_sizes"]}
    images = {}
    for path in sorted(IMAGES.rglob("*.*")):
        with Image.open(path) as image:
            other = image.size not in sizes
        if other and CONFIG["class_map"][path.parent.name] == "heavy":
            images[load_square(path).tobytes()] = path
    return torch.from_numpy(np.stack([load_square(p) for p in images.values()])).permute(0, 3, 1, 2)


def latency(model):
    """Median time for one image, network only."""
    model.eval()
    x = torch.from_numpy(normalise(np.zeros((1, SIZE, SIZE, 3), np.uint8)))
    times = []
    with torch.inference_mode():
        for _ in range(60):
            t = time.perf_counter()
            model(x)
            times.append(1000 * (time.perf_counter() - t))
    return float(np.median(times[10:]))


def run():
    data = {name: load(name) for name in ("val", *SETS)}
    truth = {k: v[1].numpy() for k, v in data.items()}
    groups = {"test": np.array([r["scene"] for r in data["test"][2]]), "test_new_cameras": np.array([r["camera"] for r in data["test_new_cameras"][2]])}
    seattle, jams = ucsd(), web_jams()
    result, probabilities = {"models": {}}, {}
    for name in NAMES:
        trained = json.loads((OUT / f"train_{name}.json").read_text(encoding="utf-8"))
        model = build(name)
        model.load_state_dict(torch.load(CHECKPOINTS / f"{name}.pt", weights_only=True))
        z = {k: logits(model, v[0]).numpy() for k, v in data.items()}
        t = fit_temperature(z["val"], truth["val"])
        entry = {
            "temperature": t, "validation_macro_f1": macro_f1(truth["val"], z["val"].argmax(1)),
            "parameters": trained["parameters"], "checkpoint_mb": round(trained["checkpoint"]["bytes"] / 1e6, 1),
            "training_minutes": trained["training_minutes"], "best_epoch": trained["best_epoch"], "epochs_run": len(trained["history"]),
            "latency_ms_one_image_cpu": round(latency(model), 1),
        }
        for part in SETS:
            probabilities[name, part] = softmax(z[part] / t)
            entry[part] = score(truth[part], probabilities[name, part], groups[part])
            entry[part]["calibration_error_before_temperature"] = calibration_error(softmax(z[part]), truth[part])
        outside = {}
        if seattle:
            guess = logits(model, seattle[0]).numpy().argmax(1)
            outside["ucsd"] = {"images": len(guess), "accuracy": float((guess == seattle[1]).mean()), "macro_f1": macro_f1(seattle[1], guess),
                               "confusion_matrix": confusion_matrix(seattle[1], guess, labels=range(3)).tolist()}
        guess = logits(model, jams).numpy().argmax(1)
        outside["web_jams"] = {"images": len(guess), "called_heavy": int((guess == 2).sum()), "called_moderate": int((guess == 1).sum()), "called_free_flow": int((guess == 0).sum())}
        entry["outside_checks"] = outside
        result["models"][name] = entry
    result["always_free_flow"] = {part: {"accuracy": float((truth[part] == 0).mean()), "macro_f1": macro_f1(truth[part], np.zeros_like(truth[part]))} for part in SETS}
    result["resnet50_minus_efficientnet_b0"] = {}
    for part in SETS:
        a, b = (probabilities[n, part].argmax(1) for n in NAMES)
        y = truth[part]
        draws = [macro_f1(y[i], a[i]) - macro_f1(y[i], b[i]) for i in resample(groups[part], CONFIG["split"]["seed"])]
        result["resnet50_minus_efficientnet_b0"][part] = {"macro_f1": macro_f1(y, a) - macro_f1(y, b), "ci95": [float(v) for v in np.percentile(draws, [2.5, 97.5])],
                                                          "same_answer": float((a == b).mean())}
    return result, data, probabilities


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()


def main():
    verify = "--verify" in sys.argv
    if not verify:
        if RESULT.exists():
            sys.exit("The test images were already scored. Use --verify to check the results.")
        if git("status", "--porcelain", "--", "deeptraffic", "scripts/scene", "configs", "results/scene"):
            sys.exit("Commit the code, settings and training records before opening the test images.")
    result, data, probabilities = run()
    if verify:
        published = json.loads(RESULT.read_text(encoding="utf-8"))
        for name in NAMES:
            for part in SETS:
                if result["models"][name][part]["confusion_matrix"] != published["models"][name][part]["confusion_matrix"]:
                    sys.exit(f"{name} on {part} does not reproduce the committed results")
        print("Both models reproduce the committed confusion matrices.")
        return
    result["evaluated_at_commit"] = git("rev-parse", "HEAD")
    RESULT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
    with open(OUT / "test_predictions.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["model", "split", "file", "camera", "label", "predicted", *CLASSES])
        for (name, part), p in probabilities.items():
            for row, q in zip(data[part][2], p):
                w.writerow([name, part, row["file"], row["camera"], row["label"], CLASSES[int(q.argmax())], *(f"{v:.4f}" for v in q)])
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
