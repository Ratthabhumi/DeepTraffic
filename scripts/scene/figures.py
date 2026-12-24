"""Draw the report's figures from the committed results.

    python -m scripts.scene.figures
"""

import json

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from deeptraffic.scene import CLASSES, NAMES, ROOT  # noqa: E402
from scripts.scene.prepare import OUT  # noqa: E402

FIGURES = ROOT / "docs" / "scene" / "figures"
LABEL = {"resnet50": "ResNet50", "efficientnet_b0": "EfficientNet-B0"}
COLOR = {"resnet50": "#1f3fe0", "efficientnet_b0": "#0a1230"}
CLASS = {"free_flow": "Free flow", "moderate": "Moderate", "heavy": "Heavy"}
SETS = {"test": "Cameras seen in training", "test_new_cameras": "New cameras"}


def save(figure, name):
    FIGURES.mkdir(parents=True, exist_ok=True)
    figure.savefig(FIGURES / name, dpi=160, bbox_inches="tight", metadata={"Software": None})
    plt.close(figure)


def curves(trained):
    figure, axes = plt.subplots(1, 2, figsize=(11, 3.8))
    for name in NAMES:
        h = trained[name]["history"]
        x = [e["epoch"] for e in h]
        axes[0].plot(x, [e["val_macro_f1"] for e in h], color=COLOR[name], label=LABEL[name])
        best = trained[name]["best_epoch"]
        axes[0].plot(best, h[best - 1]["val_macro_f1"], "o", color=COLOR[name], ms=9)
        axes[1].plot(x, [e["train_loss"] for e in h], color=COLOR[name], label=f"{LABEL[name]}, training")
        axes[1].plot(x, [e["val_loss"] for e in h], color=COLOR[name], ls="--", label=f"{LABEL[name]}, validation")
    axes[0].set(title="Validation macro F1 (dot: version kept)", xlabel="Epoch")
    axes[1].set(title="Loss (training pictures are augmented)", xlabel="Epoch")
    for a in axes:
        a.axvline(3.5, color="#6b77a6", ls=":")
        a.legend(frameon=False)
        a.spines[["top", "right"]].set_visible(False)
    save(figure, "learning_curves.png")


def matrices(test):
    figure, axes = plt.subplots(2, 2, figsize=(9, 8), layout="constrained")
    for row, (part, title) in zip(axes, SETS.items()):
        for a, name in zip(row, NAMES):
            m = np.array(test["models"][name][part]["confusion_matrix"])
            share = m / m.sum(1, keepdims=True)
            a.imshow(share, cmap="Blues", vmin=0, vmax=1)
            for i in range(3):
                for j in range(3):
                    a.text(j, i, f"{m[i, j]}\n{share[i, j]:.0%}", ha="center", va="center", color="white" if share[i, j] > 0.55 else "black")
            a.set(title=f"{LABEL[name]}: {title.lower()}", xlabel="Answer", ylabel="Label")
            a.set_xticks(range(3), [CLASS[c] for c in CLASSES])
            a.set_yticks(range(3), [CLASS[c] for c in CLASSES], rotation=90, va="center")
    save(figure, "confusion_matrices.png")


def scores(test):
    figure, axes = plt.subplots(1, 2, figsize=(11, 3.4), sharey=True)
    for a, (part, title) in zip(axes, SETS.items()):
        for i, name in enumerate(NAMES):
            r = test["models"][name][part]
            x = np.arange(4) + (i - 0.5) * 0.36
            values = [r["macro_f1"], *(r["per_class"][c]["f1"] for c in CLASSES)]
            a.bar(x, values, 0.34, color=COLOR[name], label=LABEL[name])
            for k, (at, v) in enumerate(zip(x, values)):
                a.text(at, (v if k else r["macro_f1_ci95"][1]) + 0.015, f"{v:.2f}", ha="center", fontsize=9)
            low, high = r["macro_f1_ci95"]
            a.plot([x[0], x[0]], [low, high], color="#d0d6f0" if i else "#0a1230", lw=2)
        a.set(title=title, ylim=(0, 1.08))
        a.set_xticks(range(4), ["Macro F1", *(f"F1 {CLASS[c].lower()}" for c in CLASSES)])
        a.spines[["top", "right"]].set_visible(False)
    figure.legend(*axes[0].get_legend_handles_labels(), frameon=False, loc="upper center", ncols=2, bbox_to_anchor=(0.5, 1.09))
    save(figure, "test_scores.png")


def main():
    test = json.loads((OUT / "test.json").read_text(encoding="utf-8"))
    curves({n: json.loads((OUT / f"train_{n}.json").read_text(encoding="utf-8")) for n in NAMES})
    matrices(test)
    scores(test)


if __name__ == "__main__":
    main()
