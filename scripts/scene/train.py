"""Fine-tune one pretrained CNN on the training split and keep the best validation epoch.

    python -m scripts.scene.train resnet50
    python -m scripts.scene.train efficientnet_b0

Only the train and val rows of the manifest are opened. The checkpoint goes to
checkpoints/scene/ (not in Git) and the history to results/scene/train_<name>.json.
"""

import copy
import csv
import hashlib
import json
import platform
import sys
import time

import numpy as np
import torch
from sklearn.metrics import accuracy_score, f1_score
from torch import nn
from torchvision.transforms import v2

from deeptraffic.scene import CLASSES, CONFIG, MEAN, NAMES, ROOT, STD, build, load_square, set_trainable
from scripts.scene.prepare import IMAGES, OUT

CHECKPOINTS = ROOT / "checkpoints" / "scene"


def rows(*splits):
    with open(OUT / "manifest.csv", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if r["split"] in splits]


def load(split):
    chosen = rows(split)
    images = np.stack([load_square(IMAGES / r["original_split"] / r["original_label"] / r["file"]) for r in chosen])
    return torch.from_numpy(images).permute(0, 3, 1, 2), torch.tensor([CLASSES.index(r["label"]) for r in chosen]), chosen


def augmentation():
    a = CONFIG["augment_train_only"]
    jitter = a["brightness_contrast_saturation"]
    return v2.Compose([
        v2.RandomHorizontalFlip(a["horizontal_flip"]),
        v2.RandomAffine(a["rotate_degrees"], translate=(a["translate"],) * 2, scale=a["scale"], interpolation=v2.InterpolationMode.BILINEAR),
        v2.ColorJitter(jitter, jitter, jitter),
        v2.RandomGrayscale(a["grayscale"]),
        v2.ToDtype(torch.float32, scale=True),
        v2.Normalize(MEAN.tolist(), STD.tolist()),
        v2.RandomErasing(a["random_erasing"], scale=(0.02, 0.1)),
    ])


PLAIN = v2.Compose([v2.ToDtype(torch.float32, scale=True), v2.Normalize(MEAN.tolist(), STD.tolist())])


@torch.inference_mode()
def logits(model, images, batch=64):
    model.eval()
    return torch.cat([model(PLAIN(images[i:i + batch]).to(memory_format=torch.channels_last)) for i in range(0, len(images), batch)])


def main(name):
    rule = CONFIG["train"]
    torch.manual_seed(rule["seed"])
    np.random.seed(rule["seed"])
    x, y, _ = load("train")
    vx, vy, _ = load("val")
    model = build(name, pretrained=True).to(memory_format=torch.channels_last)
    counts = torch.bincount(y, minlength=len(CLASSES)).float()
    loss_fn = nn.CrossEntropyLoss(weight=len(y) / (len(CLASSES) * counts))
    augment = augmentation()
    history, best, best_state, started = [], -1.0, None, time.time()

    def epoch(optimizer, stage):
        model.eval()  # fixed batch-norm statistics; dropout of EfficientNet's head is switched on below
        for m in model.modules():
            if isinstance(m, nn.Dropout):
                m.train()
        order, total, right, t = torch.randperm(len(y)), 0.0, 0, time.time()
        for i in range(0, len(order), rule["batch_size"]):
            pick = order[i:i + rule["batch_size"]]
            batch = torch.stack([augment(x[j]) for j in pick]).to(memory_format=torch.channels_last)
            out = model(batch)
            loss = loss_fn(out, y[pick])
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            optimizer.step()
            total += loss.item() * len(pick)
            right += (out.argmax(1) == y[pick]).sum().item()
        out = logits(model, vx)
        guess = out.argmax(1)
        row = {"stage": stage, "epoch": len(history) + 1, "train_loss": total / len(y), "train_accuracy_augmented": right / len(y),
               "val_loss": loss_fn(out, vy).item(), "val_accuracy": accuracy_score(vy, guess), "val_macro_f1": f1_score(vy, guess, average="macro"),
               "seconds": round(time.time() - t, 1)}
        history.append(row)
        print(json.dumps(row), flush=True)
        return row["val_macro_f1"]

    def keep(score):
        nonlocal best, best_state
        if score > best:
            best, best_state = score, copy.deepcopy(model.state_dict())
            return True
        return False

    one, two = rule["stage1"], rule["stage2"]
    top, _ = set_trainable(model, name, 1)
    optimizer = torch.optim.AdamW(top, lr=one["lr_head"], weight_decay=rule["weight_decay"])
    for _ in range(one["epochs"]):
        keep(epoch(optimizer, 1))
    top, blocks = set_trainable(model, name, 2)
    optimizer = torch.optim.AdamW([{"params": top, "lr": two["lr_head"]}, {"params": blocks, "lr": two["lr_backbone"]}], weight_decay=rule["weight_decay"])
    schedule = torch.optim.lr_scheduler.LambdaLR(optimizer, lambda e: 0.05 + 0.95 * (1 + np.cos(np.pi * e / two["max_epochs"])) / 2)
    waited = 0
    for _ in range(two["max_epochs"]):
        waited = 0 if keep(epoch(optimizer, 2)) else waited + 1
        schedule.step()
        if waited >= two["patience"]:
            break

    CHECKPOINTS.mkdir(parents=True, exist_ok=True)
    path = CHECKPOINTS / f"{name}.pt"
    torch.save(best_state, path)
    chosen = max(history, key=lambda r: r["val_macro_f1"])
    result = {
        "model": name, "pretrained": CONFIG["models"][name]["weights"],
        "parameters": sum(p.numel() for p in model.parameters()),
        "parameters_trained_in_stage2": sum(p.numel() for p in top + blocks),
        "train_images": len(y), "val_images": len(vy),
        "config_sha256": hashlib.sha256((ROOT / "configs" / "scene.json").read_bytes()).hexdigest(),
        "manifest_sha256": hashlib.sha256((OUT / "manifest.csv").read_bytes()).hexdigest(),
        "checkpoint": {"path": path.relative_to(ROOT).as_posix(), "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "in_git": False},
        "best_epoch": chosen["epoch"], "training_minutes": round((time.time() - started) / 60, 1),
        "hardware": f"{platform.processor()}, {torch.get_num_threads()} threads, no GPU", "torch": torch.__version__,
        "history": history,
    }
    (OUT / f"train_{name}.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print("best epoch", chosen["epoch"], "val macro F1", round(chosen["val_macro_f1"], 4))


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in NAMES:
        sys.exit(f"usage: python -m scripts.scene.train {{{'|'.join(NAMES)}}}")
    main(sys.argv[1])
