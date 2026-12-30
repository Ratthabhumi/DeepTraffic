"""Turn the two checkpoints into browser files and write the numbers the site shows.

    python -m scripts.scene.export_web

Weights are stored as 16-bit floats and widened to 32 bits when loaded, which halves
the download. The export reruns every test image and stops if an answer changes, except
where the two best classes were within 0.01 of each other. Models go to web/models/ (not in Git); configs/scene_web.json holds
their hashes and scripts/fetch_web_assets.mjs downloads them for a deployment.
"""

import collections
import csv
import hashlib
import json

import numpy as np
import onnx
import onnxruntime
import torch
from onnx import TensorProto, helper, numpy_helper

from deeptraffic.scene import CLASSES, CONFIG, NAMES, ROOT, SIZE, build, load_square, normalise
from scripts.scene.prepare import IMAGES, OUT
from scripts.scene.train import CHECKPOINTS

WEB = ROOT / "web"
RELEASE = "https://github.com/Ratthabhumi/DeepTraffic/releases/download/scene-models-v1"
NEAR_TIE = 0.01  # rounding to 16 bits moves a probability by up to 0.007
LOCK = ROOT / "configs" / "scene_web.json"


def halve(model):
    """Store large float32 weights as float16 followed by a cast back to float32."""
    casts, stored = [], []
    for w in model.graph.initializer:
        if w.data_type != TensorProto.FLOAT or np.prod(w.dims) < 64:
            stored.append(w)
            continue
        value = numpy_helper.to_array(w).astype(np.float16)
        stored.append(numpy_helper.from_array(value, w.name + "_half"))
        casts.append(helper.make_node("Cast", [w.name + "_half"], [w.name], to=TensorProto.FLOAT))
    nodes = [*casts, *model.graph.node]
    del model.graph.initializer[:]
    del model.graph.node[:]
    model.graph.initializer.extend(stored)
    model.graph.node.extend(nodes)
    return model


def softmax(z):
    e = np.exp(z - z.max(-1, keepdims=True))
    return e / e.sum(-1, keepdims=True)


def main():
    test = json.loads((OUT / "test.json").read_text(encoding="utf-8"))
    with open(OUT / "test_predictions.csv", encoding="utf-8") as f:
        published = list(csv.DictReader(f))
    with open(OUT / "manifest.csv", encoding="utf-8") as f:
        manifest = list(csv.DictReader(f))
    where = {r["file"]: IMAGES / r["original_split"] / r["original_label"] / r["file"] for r in manifest}
    heavy = collections.Counter(r["camera"] for r in manifest if r["split"] == "test_new_cameras" and r["label"] == "heavy")
    lock = json.loads(LOCK.read_text(encoding="utf-8")) if LOCK.exists() else {"files": {}}
    (WEB / "models").mkdir(exist_ok=True)
    samples = sorted((WEB / "samples").glob("*.jpg"))
    models = {}
    for name in NAMES:
        model = build(name)
        model.load_state_dict(torch.load(CHECKPOINTS / f"{name}.pt", weights_only=True))
        model.eval()
        temporary = CHECKPOINTS / f"{name}.onnx"
        torch.onnx.export(model, (torch.zeros(1, 3, SIZE, SIZE),), temporary, input_names=["image"], output_names=["logits"], opset_version=18, dynamo=True, external_data=False)
        small = halve(onnx.load(temporary))
        onnx.checker.check_model(small)
        data = small.SerializeToString()
        digest = hashlib.sha256(data).hexdigest()
        for old in (WEB / "models").glob(f"{name}-*.onnx"):
            old.unlink()
        path = WEB / "models" / f"{name}-{digest[:8]}.onnx"
        path.write_bytes(data)
        temporary.unlink()

        session = onnxruntime.InferenceSession(data, providers=["CPUExecutionProvider"])
        temperature = test["models"][name]["temperature"]
        predict = lambda p: softmax(session.run(None, {"image": normalise(load_square(p)[None])})[0][0] / temperature)  # noqa: E731
        rows = [r for r in published if r["model"] == name]
        difference, changed = 0.0, 0
        for r in rows:
            p = predict(where[r["file"]])
            if CLASSES[int(p.argmax())] != r["predicted"]:
                second, first = sorted(float(r[c]) for c in CLASSES)[1:]
                if first - second > NEAR_TIE:
                    raise SystemExit(f"{name}: the browser file changes the answer for {r['file']}")
                changed += 1
            difference = max(difference, *(float(abs(p[i] - float(r[c]))) for i, c in enumerate(CLASSES)))
        print(f"{name}: {len(rows) - changed} of {len(rows)} test answers match, largest probability difference {difference:.4f}, {len(data) / 1e6:.1f} MB")

        for key in [k for k in lock["files"] if k.startswith(f"web/models/{name}-")]:
            del lock["files"][key]
        lock["files"][path.relative_to(ROOT).as_posix()] = {"url": f"{RELEASE}/{path.name}", "bytes": len(data), "sha256": digest}
        trained = json.loads((OUT / f"train_{name}.json").read_text(encoding="utf-8"))
        models[name] = {
            "file": f"models/{path.name}", "bytes": len(data), "temperature": temperature,
            "history": [{k: h[k] for k in ("stage", "epoch", "train_loss", "val_loss", "val_macro_f1")} for h in trained["history"]],
            "pretrained": trained["pretrained"], "trained_in_stage2": trained["parameters_trained_in_stage2"],
            "samples": {s.stem: [round(float(v), 4) for v in predict(s)] for s in samples},
            "largest_probability_difference": round(difference, 4), "near_ties_changed": changed,
        }
    LOCK.write_text(json.dumps(lock, indent=2) + "\n", encoding="utf-8", newline="\n")
    dataset = json.loads((OUT / "dataset.json").read_text(encoding="utf-8"))
    site = {"classes": CLASSES, "size": SIZE, "mean": CONFIG["preprocess"]["mean"], "std": CONFIG["preprocess"]["std"], "samples": [s.name for s in samples],
            "models": models, "test": test, "dataset": dataset, "new_camera_heavy_from_one_camera": max(heavy.values()), "train": CONFIG["train"]}
    out = WEB / "data" / "scene.json"
    out.write_text(json.dumps(site, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    accepted = ROOT / "configs" / "web_artifacts.json"
    record = json.loads(accepted.read_text(encoding="utf-8"))
    record["exported"]["web/data/scene.json"] = hashlib.sha256(out.read_bytes()).hexdigest()
    accepted.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
