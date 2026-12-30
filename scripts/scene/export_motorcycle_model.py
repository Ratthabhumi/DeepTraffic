"""Export the second detector of scripts.scene.count to ONNX. It is used as published: nothing is trained.

    python scripts/scene/export_motorcycle_model.py RTDETR_CODE WEIGHTS

RTDETR_CODE is the rtdetrv2_pytorch folder of github.com/lyuwenyu/RT-DETR (commit 0e359ab), and WEIGHTS is
weights/RT-DETRv2-S/UVH-26-MV-RT-DETRv2-S.pth of huggingface.co/iisc-aim/UVH-26 (Apache 2.0). Run it in a separate
environment with that code's requirements: the project does not need them. Move the result to models/uvh26 in the data folder.
"""

import hashlib
import pathlib
import sys

import onnx
import torch

SHA256 = "da733d3e3934d5d0c10766ae06f33d0d8e6845902decf507b9ef22e02c854bb1"
OUT = "uvh26_rtdetrv2_s.onnx"

if __name__ == "__main__":
    code, weights = map(pathlib.Path, sys.argv[1:])
    if hashlib.sha256(weights.read_bytes()).hexdigest() != SHA256:
        raise SystemExit(f"{weights} is not the published file")
    sys.path.insert(0, str(code))
    from src.core import YAMLConfig

    config = YAMLConfig(str(code / "configs/rtdetrv2/rtdetrv2_r18vd_120e_coco.yml"), num_classes=15, remap_mscoco_category=False,
                        PResNet={"depth": 18, "freeze_at": -1, "freeze_norm": False, "pretrained": False})
    config.model.load_state_dict(torch.load(weights, map_location="cpu", weights_only=True)["ema"]["module"])

    class Detector(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.net = config.model.deploy()

        def forward(self, picture):
            out = self.net(picture)
            return out["pred_logits"].sigmoid(), out["pred_boxes"]

    torch.onnx.export(Detector().eval(), (torch.rand(1, 3, 640, 640),), OUT, input_names=["picture"],
                      output_names=["scores", "boxes"], opset_version=17, dynamo=False)
    model = onnx.load(OUT)
    onnx.helper.set_model_props(model, {"weights_sha256": SHA256})
    onnx.save(model, OUT)
    print(OUT)
