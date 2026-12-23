"""Check the image dataset, group related frames and write the split.

    python -m scripts.scene.prepare

Reads raw/scene_singapore/ in the data folder and downloads it when missing.
Writes results/scene/manifest.csv and results/scene/dataset.json. No image goes into Git.
"""

import collections
import csv
import hashlib
import json
import urllib.request
import zipfile

import numpy as np
from PIL import Image
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.sparse.csgraph import connected_components
from scipy.spatial.distance import cdist
from sklearn.model_selection import StratifiedGroupKFold

from deeptraffic.scene import CLASSES, CONFIG, ROOT
from scripts.acquisition.paths import data_dir

FOLDER = data_dir() / "raw" / "scene_singapore"
IMAGES = FOLDER / "images" / "Final Dataset"
OUT = ROOT / "results" / "scene"


def download():
    archive = FOLDER / "traffic-density-singapore.zip"
    if not archive.is_file():
        FOLDER.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(CONFIG["dataset"]["download"], archive)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest != CONFIG["dataset"]["zip_sha256"]:
        raise ValueError(f"unexpected dataset file: {digest}")
    if not IMAGES.is_dir():
        with zipfile.ZipFile(archive) as z:
            z.extractall(FOLDER / "images")


def edges(gray):
    """Local edge directions on a 15 x 20 grid. They follow the road and fixed signs, not the cars or light."""
    gy, gx = np.gradient(gray)
    strength = np.hypot(gx, gy)
    direction = ((np.arctan2(gy, gx) % np.pi) / np.pi * 8).astype(int) % 8
    grid = np.zeros((15, 20, 8), np.float32)
    yy, xx = np.mgrid[:240, :320] // 16
    np.add.at(grid, (yy, xx, direction), strength)
    grid /= np.linalg.norm(grid, axis=2, keepdims=True) + 320
    flat = grid.ravel() - grid.mean()
    return flat / np.linalg.norm(flat)


def cameras(features):
    """One id per camera view: average-linkage clusters, with two pairs merged after looking at the images."""
    rule = CONFIG["split"]
    ids = fcluster(linkage(features, "average", metric="cosine"), rule["camera_cluster_distance"], "distance")
    for keep, other in rule["same_camera_clusters_merged_by_eye"]:
        ids[ids == other] = keep
    return ids


def scenes(small, camera):
    """Frames of one camera that are nearly the same picture get one scene id."""
    out, start = np.empty(len(small), int), 0
    for c in np.unique(camera):
        i = np.flatnonzero(camera == c)
        difference = cdist(small[i], small[i], "cityblock") / small.shape[1]
        count, label = connected_components(difference < CONFIG["split"]["near_duplicate_mean_abs_difference"])
        out[i] = label + start
        start += count
    return out


def assign(label, camera, scene):
    """Whole cameras go to test_new_cameras. Whole scenes of the other cameras go to train, val or test."""
    rule = CONFIG["split"]
    split = np.full(len(label), "train", dtype=object)
    folds = StratifiedGroupKFold(rule["unseen_camera_folds"], shuffle=True, random_state=rule["seed"])
    rest, unseen = next(folds.split(label, label, camera))
    split[unseen] = "test_new_cameras"
    folds = StratifiedGroupKFold(rule["seen_camera_folds"], shuffle=True, random_state=rule["seed"])
    parts = [rest[i] for _, i in folds.split(rest, label[rest], scene[rest])]
    split[parts[0]], split[parts[1]] = "test", "val"
    return split


def main():
    download()
    sizes = {tuple(s) for s in CONFIG["dataset"]["camera_frame_sizes"]}
    dropped = collections.Counter()
    by_hash = collections.defaultdict(list)
    for path in sorted(IMAGES.rglob("*.*")):
        with Image.open(path) as image:
            image.load()
            size = image.size
        if size not in sizes:
            dropped["not a traffic camera frame (web pictures in other sizes)"] += 1
            continue
        by_hash[hashlib.sha256(path.read_bytes()).hexdigest()].append(path)
    crossed = sum(len({p.parts[-3] for p in paths}) > 1 for paths in by_hash.values())
    kept = []
    for digest, paths in by_hash.items():
        labels = {CONFIG["class_map"][p.parent.name] for p in paths}
        if len(labels) > 1:
            dropped["identical image filed under two different classes"] += len(paths)
            continue
        dropped["extra copy of an identical image"] += len(paths) - 1
        kept.append((digest, paths[0], labels.pop()))
    kept.sort(key=lambda row: row[1].as_posix())

    features, small = [], []
    for _, path, _ in kept:
        with Image.open(path) as image:
            gray = image.convert("L")
            features.append(edges(np.asarray(gray.resize((320, 240), Image.BILINEAR), np.float32)))
            small.append(np.asarray(gray.resize((64, 48), Image.BILINEAR), np.float32).ravel())
    camera = cameras(np.stack(features))
    scene = scenes(np.stack(small), camera)
    label = np.array([k[2] for k in kept])
    split = assign(label, camera, scene)

    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / "manifest.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["file", "sha256", "original_split", "original_label", "label", "camera", "scene", "split"])
        for (digest, path, name), c, s, part in zip(kept, camera, scene, split):
            w.writerow([path.name, digest, path.parts[-3], path.parent.name, name, c, s, part])

    def count(part):
        mask = split == part
        return {"images": int(mask.sum()), "cameras": len(set(camera[mask])), "scenes": len(set(scene[mask])),
                "classes": {c: int((mask & (label == c)).sum()) for c in CLASSES}}

    summary = {
        "source": CONFIG["dataset"]["url"],
        "zip_sha256": CONFIG["dataset"]["zip_sha256"],
        "files_in_download": sum(dropped.values()) + len(kept),
        "removed": dict(dropped),
        "used": len(kept),
        "identical_images_across_the_original_splits": crossed,
        "class_map": CONFIG["class_map"],
        "original_labels_used": dict(collections.Counter(k[1].parent.name for k in kept)),
        "splits": {part: count(part) for part in ("train", "val", "test", "test_new_cameras")},
        "largest_scene": int(np.bincount(scene).max()),
    }
    (OUT / "dataset.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
