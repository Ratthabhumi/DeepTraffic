import csv
import json
import pathlib

import numpy as np
import pytest
from PIL import Image

from deeptraffic import scene
from scripts.scene import evaluate, prepare

ROOT = scene.ROOT
FIXTURE = pathlib.Path(__file__).parent / "web" / "scene-resize.json"


def rows():
    with open(ROOT / "results" / "scene" / "manifest.csv", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def test_no_image_scene_or_test_camera_is_shared_between_splits():
    table = rows()
    splits = {name: [r for r in table if r["split"] == name] for name in ("train", "val", "test", "test_new_cameras")}
    assert sum(map(len, splits.values())) == len(table)
    assert len({r["sha256"] for r in table}) == len(table)
    for column in ("sha256", "scene"):
        seen = [{r[column] for r in part} for part in splits.values()]
        assert sum(map(len, seen)) == len(set().union(*seen))
    known = {r["camera"] for name in ("train", "val", "test") for r in splits[name]}
    assert not known & {r["camera"] for r in splits["test_new_cameras"]}
    for part in splits.values():
        assert {r["label"] for r in part} == set(scene.CLASSES)


def test_labels_follow_the_documented_map():
    assert all(r["label"] == scene.CONFIG["class_map"][r["original_label"]] for r in rows())


def test_near_identical_frames_share_a_scene():
    a = np.full(3072, 100.0)
    small = np.stack([a, a + 2, a + 60, a + 1])
    ids = prepare.scenes(small, np.array([1, 1, 1, 2]))
    assert ids[0] == ids[1] and len({ids[0], ids[2], ids[3]}) == 3


def test_preprocessing_keeps_the_whole_frame(tmp_path):
    picture = np.zeros((90, 160, 3), np.uint8)
    picture[:, 150:] = 255  # the right edge would vanish in a centre crop
    Image.fromarray(picture).save(tmp_path / "a.png")
    square = scene.load_square(tmp_path / "a.png")
    assert square.shape == (224, 224, 3) and square[100, -1].min() == 255 and square[100, 0].max() == 0
    x = scene.normalise(square[None])
    assert x.shape == (1, 3, 224, 224) and x.dtype == np.float32


def test_a_file_that_is_not_an_image_is_refused(tmp_path):
    (tmp_path / "a.jpg").write_text("not a picture")
    with pytest.raises(OSError):
        scene.load_square(tmp_path / "a.jpg")


@pytest.mark.parametrize("name", scene.NAMES)
def test_each_network_gives_three_scores_and_unfreezes_only_later_blocks(name):
    torch = pytest.importorskip("torch")
    pytest.importorskip("torchvision")
    model = scene.build(name).eval()
    with torch.inference_mode():
        assert model(torch.zeros(2, 3, 224, 224)).shape == (2, 3)
    head, blocks = scene.set_trainable(model, name, 1)
    assert not blocks and sum(p.requires_grad for p in model.parameters()) == len(head)
    head, blocks = scene.set_trainable(model, name, 2)
    assert blocks and not next(model.parameters()).requires_grad


def test_scores():
    y, guess = np.array([0, 0, 1, 2]), np.array([0, 1, 1, 2])
    assert evaluate.macro_f1(y, guess) == pytest.approx((2 / 3 + 2 / 3 + 1) / 3)
    z = np.array([[2.0, 0, 0], [0, 2, 0], [0, 0, 2], [2, 0, 0]])
    assert evaluate.fit_temperature(z, np.array([0, 1, 2, 0])) < 1 < evaluate.fit_temperature(5 * z, np.array([0, 1, 2, 1]))


def test_published_metrics_match_the_prediction_file():
    result = json.loads((ROOT / "results" / "scene" / "test.json").read_text(encoding="utf-8"))
    with open(ROOT / "results" / "scene" / "test_predictions.csv", encoding="utf-8") as f:
        table = list(csv.DictReader(f))
    truth = {r["file"]: r["label"] for r in rows()}
    for name in scene.NAMES:
        for part in evaluate.SETS:
            chosen = [r for r in table if r["model"] == name and r["split"] == part]
            y, guess = (np.array([scene.CLASSES.index(r[k]) for r in chosen]) for k in ("label", "predicted"))
            assert all(truth[r["file"]] == r["label"] for r in chosen)
            assert (y == guess).mean() == pytest.approx(result["models"][name][part]["accuracy"])
            assert evaluate.macro_f1(y, guess) == pytest.approx(result["models"][name][part]["macro_f1"])


def test_resize_fixture_for_the_browser_is_current():
    """tests/web/scene.test.js compares the browser's resizing with these Pillow results."""
    rng = np.random.default_rng(0)
    cases = []
    for width, height, size in ((40, 23, 9), (7, 5, 12)):
        picture = rng.integers(0, 256, (height, width, 3), dtype=np.uint8)
        out = np.asarray(Image.fromarray(picture).resize((size, size), Image.BILINEAR))
        cases.append({"width": width, "height": height, "size": size, "rgb": picture.ravel().tolist(), "expected": out.ravel().tolist()})
    if not FIXTURE.exists():
        FIXTURE.write_text(json.dumps(cases) + "\n", encoding="utf-8")
    assert json.loads(FIXTURE.read_text(encoding="utf-8")) == cases
