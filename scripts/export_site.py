"""Export the evaluated models and their evidence for the browser app in web/.

    python -m scripts.export_site

The browser runs the same fitted FCNN and XGBoost, so this script only copies
weights, trees, interval widths and evidence. It trains nothing. It stops unless
models/models.pkl is the accepted file named in configs/web_artifacts.json and
reproduces results/test.json. A retrained model is a different file, so it
cannot replace the published one by accident.
"""

import base64
import hashlib
import json
import pickle
import sys

import numpy as np

from deeptraffic import carbon, data, features
from deeptraffic.calibrate import CONFIG, MODELS
from deeptraffic.evaluate import RESULT, close, evaluate
from deeptraffic.reference import MIN_SAMPLES, Reference
from deeptraffic.select import ROOT
from scripts.audit_dataset import SHA256

OUT = ROOT / "web" / "data"
ACCEPTED = ROOT / "configs" / "web_artifacts.json"
MISSING = 65535  # no recorded volume comes near this
DEPTH = 3


def pack(values, dtype):
    return base64.b64encode(np.asarray(values, dtype=dtype).tobytes()).decode("ascii")


def export_volume(volume):
    """One unsigned 16-bit volume per calendar hour. Unrecorded hours stay missing."""
    start, end = data.EDGES[0], data.EDGES[-1]
    grid = np.full(int((end - start).total_seconds() // 3600), MISSING, dtype="<u2")
    grid[((volume.index - start).total_seconds() // 3600).astype(int)] = volume.to_numpy().astype("<u2")
    return grid.tobytes()


def export_fcnn(model):
    layers = [m for m in model.net.layers if hasattr(m, "weight")]
    return {
        "mean": model.x_mean.tolist(), "std": model.x_std.tolist(),
        "y_mean": model.y_mean, "y_std": model.y_std,
        "layers": [{"inputs": m.in_features, "outputs": m.out_features,
                    "weight": pack(m.weight.detach().numpy(), "<f4"),
                    "bias": pack(m.bias.detach().numpy(), "<f4")} for m in layers],
    }


def export_xgboost(model):
    """Trees as complete binary trees: 7 splits, then 8 leaves, in level order.

    A leaf above the last level is copied to every leaf below it.
    """
    saved = json.loads(model.model.get_booster().save_raw("json"))["learner"]
    feature, threshold, leaf = [], [], []

    def walk(tree, node, slot, level):
        final = tree["left_children"][node] == -1
        if level == DEPTH:
            leaves[slot - (2**DEPTH - 1)] = tree["split_conditions"][node]
            return
        if not final:
            splits[slot] = tree["split_indices"][node], tree["split_conditions"][node]
        for side, child in enumerate(("left_children", "right_children")):
            walk(tree, node if final else tree[child][node], 2 * slot + 1 + side, level + 1)

    for tree in saved["gradient_booster"]["model"]["trees"]:
        splits, leaves = [(0, 0.0)] * (2**DEPTH - 1), [0.0] * 2**DEPTH
        walk(tree, 0, 0, 0)
        feature += [f for f, _ in splits]
        threshold += [t for _, t in splits]
        leaf += leaves
    base = json.loads(saved["learner_model_param"]["base_score"])
    return {"trees": len(leaf) // 2**DEPTH, "base": base[0] if isinstance(base, list) else base,
            "feature": pack(feature, "u1"), "threshold": pack(threshold, "<f4"), "leaf": pack(leaf, "<f4")}


def export_history(model):
    table = model.table.reindex([(d, h) for d in range(7) for h in range(24)]).fillna(model.fallback)
    return {"table": table.tolist()}


def evidence(volume, config, reproduced):
    read = lambda name: json.loads((ROOT / "results" / name).read_text(encoding="utf-8"))
    test, validation, calibration = read("test.json"), read("validation.json"), read("calibration.json")
    normal = Reference(volume[volume.index < data.bounds("train")[1]]).table
    hours = lambda index: ((index - data.EDGES[0]).total_seconds() // 3600).astype(int).tolist()
    partitions = {}
    for name in data.PARTITIONS:
        start, end = data.bounds(name)
        first = max(start, volume.index[0])  # the record begins on 2 October 2012, as in the audit
        x, _ = features.supervised(volume, start, end)
        observed = ((volume.index >= start) & (volume.index < end)).sum()
        partitions[name] = {"start": f"{start:%Y-%m-%d}", "end": f"{end:%Y-%m-%d}", "samples": len(x),
                            "coverage": float(observed / ((end - first).total_seconds() / 3600))}
    return {
        "dataset": {"start": f"{data.EDGES[0]:%Y-%m-%d}", "hours": len(volume), "sha256": SHA256},
        "config": config, "partitions": partitions, "test": test, "models_reproduce_results": reproduced,
        "validation": {n: {"mae": m["unflagged"]["mae"], "rmse": m["unflagged"]["rmse"]}
                       for n, m in validation["models"].items()},
        "training_curve": [[h["epoch"], h["val_mae"]] for h in validation["fcnn_history"]],
        "intervals": {n: {k: m["interval"][k] for k in ("global", "by_group")}
                      for n, m in calibration["models"].items()},
        "normal": {str(k): row for k, row in normal[normal["n"] >= MIN_SAMPLES].to_dict("index").items()},
        "holidays": [f"{d:%Y-%m-%d}" for d in features._HOLIDAYS if data.EDGES[0] <= d < data.EDGES[-1]],
        "flagged_hours": hours(data.flagged_hours(volume)),
        "carbon": {"factors": carbon.FACTORS, "gwp": carbon.GWP, "counts": carbon.DEFAULT_COUNTS,
                   "km": carbon.DEFAULT_KM, "spread": carbon.SPREAD, "source": carbon.SOURCE},
    }


def check_accepted(path=MODELS, accepted=ACCEPTED):
    """Refuse any model file other than the one the published results came from."""
    expected = json.loads(accepted.read_text(encoding="utf-8"))["model_file"]["sha256"]
    if not path.exists():
        sys.exit(f"error: {path.name} is missing. Restore the accepted file (SHA-256 {expected}); do not retrain it.")
    found = hashlib.sha256(path.read_bytes()).hexdigest()
    if found != expected:
        sys.exit(f"error: {path.name} is not the accepted model file, so nothing was exported.\n"
                 f"  accepted {expected}\n  found    {found}")


def main():
    check_accepted()
    saved = json.loads(RESULT.read_text(encoding="utf-8"))
    saved.pop("evaluated_at_commit")
    if not close(saved, evaluate()[0]):
        sys.exit("error: models/models.pkl does not reproduce results/test.json, so nothing was exported.")
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    fitted, volume = pickle.loads(MODELS.read_bytes()), data.load_volume("test")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "volume.bin").write_bytes(export_volume(volume))
    write = lambda name, value: (OUT / name).write_text(
        json.dumps(value, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    write("models.json", {"historical_average": export_history(fitted["historical_average"]),
                          "xgboost": export_xgboost(fitted["xgboost"]), "fcnn": export_fcnn(fitted["fcnn"])})
    write("evidence.json", evidence(volume, config, True))
    print("Exported to web/data. The accepted models reproduce results/test.json.")


if __name__ == "__main__":
    main()
