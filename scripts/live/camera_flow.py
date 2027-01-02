"""Estimate vehicles per hour from the live highway camera PER-3-016, outbound, about 6 km from KMITL.

    python -m scripts.live.camera_flow --hours 2             # collect, then print what was seen
    python -m scripts.live.camera_flow --hours 2 --backup    # the backup camera, kept in its own folder
    python -m scripts.live.camera_flow --hours 2 --min-buri  # the Min Buri camera, kept in its own folder

The public stream arrives in short sharp pieces, often 0.2 s, that cover only a few percent of the
time. So this is a sample: vehicles are followed inside each piece, every crossing of eight lines
across the road is counted, and the total is divided by the lines and by the seconds really seen.
Time that was not seen is never counted as empty road. Video is deleted once it is read. Only
numbers are kept, in processed/live_flow of the data folder, outside Git.
"""

import argparse
import datetime as dt
import hashlib
import json
import pathlib
import re
import tempfile
import time
import urllib.request

import numpy as np

from scripts.acquisition.paths import data_dir

CAMERA = "PER-3-016-OUT"
BASE = "https://camerai1.iticfoundation.org/pass2/streaming1.highwaytraffic.go.th/PER-3/PER_3_016_OUT.stream/"
ZONE = dt.timezone(dt.timedelta(hours=7))
LINES = (260, 290, 320, 360, 400, 440, 480, 520)  # image heights. Traffic drives up the picture
ROAD = ((0, 620), (0, 720), (1185, 720), (1185, 215), (960, 215))  # this direction only, without the pavement
CROP, STEP_S, GAP_S, CONFIDENCE = (240, 100, 1280, 720), 0.15, 0.3, 0.4
WINDOW_S = None  # read only this much from the start of each piece, None for all of it
EVERY_S = None  # read only the newest piece, then wait this long, None to read every piece
OUT = data_dir() / "processed" / "live_flow"

# Highway 3 (Sukhumvit) km 59+560, Samut Prakan, about 27 km from KMITL, added when the server of the
# first camera kept going down. Another road: its numbers never join or replace those of PER-3-016.
BACKUP = {
    "CAMERA": "PER-16-012",
    "BASE": "https://camerai1.iticfoundation.org/pass2/streaming4.highwaytraffic.go.th/PER-16/PER_16_012.stream/",
    "LINES": (130, 150, 170, 190, 210, 230, 250, 270),
    "ROAD": ((96, 114), (150, 114), (282, 166), (516, 286), (768, 408), (768, 432), (150, 432)),
    "CROP": (60, 90, 700, 432),
    "STEP_S": 0.1,  # 8 pictures a second, all of them read
    "CONFIDENCE": 0.25,  # 0.4 missed about half of the vehicles seen by eye at night, 0.25 about 30% (14 vehicles)
    "WINDOW_S": 1.5,  # pieces last 10 s and arrive whole, more than a processor can read in time
    "OUT": data_dir() / "processed" / "live_flow_per16012",
}

# Highway 304 km 41+180, Min Buri, the side marked IN, about 9 km from KMITL. A third road on a third server.
MIN_BURI = {
    "CAMERA": "PER-9-027-IN",
    "BASE": "https://camerai1.iticfoundation.org/pass2/streaming2.highwaytraffic.go.th/PER-9/PER_9_027_IN.stream/",
    "LINES": (150, 170, 190, 210, 235, 260, 285, 310),
    "ROAD": ((108, 112), (150, 112), (300, 180), (500, 268), (768, 385), (768, 432), (205, 432), (150, 260)),
    "CROP": (60, 90, 700, 432),
    "STEP_S": 0.1,
    "CONFIDENCE": 0.25,
    "WINDOW_S": 1.5,
    "EVERY_S": 20,  # three cameras share one processor, and reading every piece halved what the other two saw
    "OUT": data_dir() / "processed" / "live_flow_per9027",
}


def inside(x, y, area=ROAD):
    """Whether a point is on the road (ray casting)."""
    hit = False
    for (x1, y1), (x2, y2) in zip(area, area[1:] + area[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def overlap(a, b):
    i = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i)


def crossings(before, after):
    """Lines passed between two heights, positive when driving away from the camera."""
    return sum(after < y <= before for y in LINES) - sum(before < y <= after for y in LINES)


def follow(frames):
    """Net line crossings per vehicle type over consecutive frames of (type, confidence, box)."""
    total, tracks = {}, []
    for found in frames:
        pairs = sorted(((overlap(t, f[2]), i, j) for i, t in enumerate(tracks) for j, f in enumerate(found)), reverse=True)
        old, new = set(), set()
        for o, i, j in pairs:
            if o < 0.2:
                break
            if i in old or j in new:
                continue
            old.add(i), new.add(j)
            kind, _, box = found[j]
            total[kind] = total.get(kind, 0) + crossings(tracks[i][3], box[3])
        tracks = [f[2] for f in found]
    return total


def runs(times, step=STEP_S, gap=GAP_S):
    """Which frames to read: groups without a gap, each from its first to its last frame."""
    out, start = [], 0
    for i in range(1, len(times) + 1):
        if i == len(times) or times[i] - times[i - 1] > gap:
            if i - start > 1:
                n = max(1, round((times[i - 1] - times[start]) / step))
                want = np.linspace(times[start], times[i - 1], n + 1)
                out.append(sorted({start + int(np.argmin(np.abs(np.array(times[start:i]) - w))) for w in want}))
            start = i
    return out


def rate(pieces):
    """(vehicles per hour, standard error, seconds seen). The error treats each minute as one sample."""
    minutes = {}
    for p in pieces:
        m = minutes.setdefault(p["time"][:16], [0.0, 0.0])
        m[0] += sum(p["crossings"].values()) / len(LINES)
        m[1] += p["seconds"]
    c, s = np.array(list(minutes.values())).T if minutes else (np.zeros(0), np.zeros(0))
    if len(s) < 2 or s.sum() <= 0:
        return None, None, float(s.sum())
    r = c.sum() / s.sum()
    error = np.sqrt(len(s) / (len(s) - 1) * ((c - r * s) ** 2).sum()) / s.sum()
    return float(r * 3600), float(error * 3600), float(s.sum())


def detector():
    import cv2
    import onnxruntime

    from scripts.scene.browser_count import KIND, MODEL, ROOT, merge, SIZE
    net = onnxruntime.InferenceSession(str(ROOT / "web" / MODEL["file"]), providers=["CPUExecutionProvider"])
    x0, y0, x1, y1 = CROP

    def find(frame):
        part = cv2.resize(cv2.cvtColor(frame[y0:y1, x0:x1], cv2.COLOR_BGR2RGB), (SIZE, SIZE), interpolation=cv2.INTER_AREA)
        logits, boxes = net.run(None, {"pixel_values": part.astype(np.float32).transpose(2, 0, 1)[None] / 255})
        sure, out = 1 / (1 + np.exp(-logits[0])), []
        for c, kind in KIND.items():
            for q in np.flatnonzero(sure[:, c] >= CONFIDENCE):
                x, y, w, h = boxes[0, q] * [x1 - x0, y1 - y0, x1 - x0, y1 - y0]
                box = [float(x - w / 2 + x0), float(y - h / 2 + y0), float(x + w / 2 + x0), float(y + h / 2 + y0)]
                if inside((box[0] + box[2]) / 2, min(box[3], CROP[3] - 1), ROAD):
                    out.append((kind, float(sure[q, c]), box))
        return merge(out)
    return find


def read(path, find):
    """[(seconds, crossings)] for one video piece."""
    import cv2

    video, frames, times = cv2.VideoCapture(str(path)), [], []
    while True:
        t = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
        ok, frame = video.read()
        if not ok:
            break
        t = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if times and t <= times[-1]:
            continue
        if WINDOW_S and times and t - times[0] > WINDOW_S:
            break
        frames.append(frame), times.append(t)
    video.release()
    return [(times[g[-1]] - times[g[0]], follow([find(frames[i]) for i in g])) for g in runs(times, STEP_S)]


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=12) as answer:
        return answer.read()


def collect(hours, keep=None):
    find, seen, chunks, end = detector(), {}, None, time.time() + hours * 3600
    OUT.mkdir(parents=True, exist_ok=True)
    while time.time() < end:
        try:
            chunks = chunks or re.search(r"^\S+\.m3u8\S*$", get(BASE + "playlist.m3u8").decode(), re.M)[0]
            names = re.findall(r"^\S+\.ts\S*$", get(BASE + chunks).decode(), re.M)
        except Exception:  # the stream restarts often, and then its address changes
            chunks = None
            time.sleep(2)
            continue
        for name in names[-1:] if EVERY_S else names:
            if name in seen:
                continue
            now = dt.datetime.now(ZONE)
            try:
                data = get(BASE + name)
            except Exception:  # tried again while the playlist still names it
                continue
            seen[name] = True
            same = hashlib.md5(data).digest()
            if same in seen:  # after a restart the server sends old pieces under new names
                continue
            seen[same] = True
            with tempfile.TemporaryDirectory() as folder:
                piece = pathlib.Path(folder) / "piece.ts"
                piece.write_bytes(data)
                found = read(piece, find)
            if keep:
                (keep / f"{now:%Y%m%dT%H%M%S}_{len(seen)}.ts").write_bytes(data)
            with open(OUT / f"{now:%Y-%m-%d}.jsonl", "a", encoding="utf-8") as out:
                for seconds, crossed in found:
                    out.write(json.dumps({"time": now.isoformat(timespec="seconds"), "camera": CAMERA, "seconds": round(seconds, 3), "crossings": crossed}) + "\n")
        time.sleep(EVERY_S or 0.7)


def hourly(folder=None):
    """{hour: (vehicles per hour, standard error, seconds seen)}"""
    groups = {}
    for path in sorted((folder or OUT).glob("2*.jsonl")):
        for line in path.read_text(encoding="utf-8").splitlines():
            piece = json.loads(line)
            groups.setdefault(piece["time"][:13], []).append(piece)
    return {hour: rate(pieces) for hour, pieces in groups.items()}


def last_video(folder):
    """When the newest counted piece arrived, or None. A camera that is down adds nothing."""
    paths = sorted(folder.glob("2*.jsonl"))
    lines = paths[-1].read_text(encoding="utf-8").splitlines() if paths else []
    return json.loads(lines[-1])["time"] if lines else None


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--hours", type=float, default=0)
    parser.add_argument("--keep", type=pathlib.Path, help="also keep the video pieces here, to check the counts by eye")
    parser.add_argument("--backup", action="store_true", help="read the backup camera PER-16-012 instead")
    parser.add_argument("--min-buri", action="store_true", help="read the Min Buri camera PER-9-027 instead")
    args = parser.parse_args()
    if args.backup and args.min_buri:
        parser.error("choose one camera")
    globals().update(BACKUP if args.backup else MIN_BURI if args.min_buri else {})
    collect(args.hours, args.keep)
    for hour, (r, e, s) in hourly().items():
        print(hour, "not enough seen" if r is None else f"{r:,.0f} vehicles/h, standard error {e:,.0f}", f"({s:.0f} s seen)")


if __name__ == "__main__":
    main()
