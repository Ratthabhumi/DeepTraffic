"""Traffic scene classification: classes, preprocessing and the two pretrained CNNs."""

import json
import pathlib

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / "configs" / "scene.json").read_text(encoding="utf-8"))
CLASSES = CONFIG["classes"]
SIZE = CONFIG["preprocess"]["size"]
MEAN = np.array(CONFIG["preprocess"]["mean"], np.float32)
STD = np.array(CONFIG["preprocess"]["std"], np.float32)
NAMES = list(CONFIG["models"])


def load_square(path):
    """The whole frame as a SIZE x SIZE RGB array. Nothing is cropped, so no lane is lost."""
    with Image.open(path) as image:
        return np.asarray(image.convert("RGB").resize((SIZE, SIZE), Image.BILINEAR))


def normalise(squares):
    """uint8 images (n, SIZE, SIZE, 3) to the float32 (n, 3, SIZE, SIZE) input both networks take."""
    x = (np.asarray(squares, np.float32) / 255 - MEAN) / STD
    return x.transpose(0, 3, 1, 2).astype(np.float32)


def build(name, pretrained=False):
    """The network with its 1,000-class ImageNet head replaced by a three-class one."""
    import torchvision
    from torch import nn

    model = torchvision.models.get_model(name, weights=CONFIG["models"][name]["weights"].split(".")[1] if pretrained else None)
    if name == "resnet50":
        model.fc = nn.Linear(model.fc.in_features, len(CLASSES))
    else:
        model.classifier[1] = nn.Linear(model.classifier[1].in_features, len(CLASSES))
    return model


def head(model):
    return model.fc if hasattr(model, "fc") else model.classifier


def set_trainable(model, name, stage):
    """Stage 1 trains the head. Stage 2 adds the later backbone blocks. Returns (head, backbone) parameters."""
    for p in model.parameters():
        p.requires_grad = False
    top = list(head(model).parameters())
    blocks = [p for block in CONFIG["models"][name]["unfreeze"] for p in model.get_submodule(block).parameters()] if stage == 2 else []
    for p in top + blocks:
        p.requires_grad = True
    return top, blocks
