"""Forecast the next hour at the live camera, score it once that hour is over, and write live.json.

    python -m scripts.live.next_hour --watch              # run beside camera_flow, updates every 2 minutes
    python -m scripts.live.next_hour --watch --publish    # also send live.json to GitHub about every 5 minutes

Step 1 of a real forecast: until the camera has a week of hours, the forecast is the hour that just
ended. After that it is the average of the same hour on earlier days. Both are deliberately simple.
A trained model has to beat them first. Forecasts are written down before the hour is known and are
never changed afterwards. An hour with less than a minute of video is missing, not zero.

The Min Buri and backup cameras are other roads. Each has its own hours, forecasts and score under
"min_buri" and "backup" in live.json, and nothing of them reaches the numbers of the first camera.
"""

import argparse
import datetime as dt
import json
import os
import subprocess
import time

from scripts.live.camera_flow import BACKUP, CAMERA, MIN_BURI, OUT, ZONE, hourly, last_video

ENOUGH_S, DAYS, LATE = 60, 7, dt.timedelta(minutes=10)
KEY = "%Y-%m-%dT%H"
FIRST = (CAMERA.removesuffix("-OUT"), 6, OUT)  # name, km from KMITL, folder
OTHERS = {"min_buri": (MIN_BURI["CAMERA"].removesuffix("-IN"), 9, MIN_BURI["OUT"]), "backup": (BACKUP["CAMERA"], 27, BACKUP["OUT"])}
BRANCH, PUBLISH_S = "refs/heads/live-data", 290


def forecast(hours, target):
    """(value, method) for the target hour, from usable hours that ended before it. None without data."""
    past = {h: v for h, v in hours.items() if h < target.strftime(KEY)}
    same = [v for h, v in past.items() if h[11:] == target.strftime("%H")]
    if len(same) >= DAYS:
        return sum(same) / len(same), "same_hour_average"
    last = past.get((target - dt.timedelta(hours=1)).strftime(KEY))
    return (last, "last_hour") if last is not None else None


def usable(measured, now):
    """{hour: rate} for finished hours with enough video."""
    return {h: r for h, (r, _, seen) in measured.items() if h < now.strftime(KEY) and r is not None and seen >= ENOUGH_S}


def update(measured, issued, now):
    """The new forecast for the hour that has just begun, or None. Too late after ten minutes."""
    target = now.replace(minute=0, second=0, microsecond=0)
    if now - target > LATE or any(f["hour"] == target.strftime(KEY) for f in issued):
        return None
    made = forecast(usable(measured, now), target)
    return made and {"hour": target.strftime(KEY), "issued": now.isoformat(timespec="seconds"), "vehicles_per_hour": round(made[0]), "method": made[1]}


def summary(measured, issued, now, camera="PER-3-016", km=6, seen=None):
    """What the website shows: the last 48 hours, the forecasts, and how they did."""
    good, first = usable(measured, now), (now - dt.timedelta(hours=48)).strftime(KEY)
    hours = [{"hour": h, "vehicles_per_hour": None if r is None else round(r), "standard_error": None if e is None else round(e), "seen_s": round(s),
              "finished": h < now.strftime(KEY), "enough": h in good} for h, (r, e, s) in sorted(measured.items()) if h >= first]
    scored = [abs(f["vehicles_per_hour"] - good[f["hour"]]) for f in issued if f["hour"] in good]
    return {"updated": now.isoformat(timespec="seconds"), "camera": camera, "km_from_kmitl": km, "last_video": seen, "hours": hours, "forecasts": issued[-48:],
            "scored": len(scored), "mean_abs_error": round(sum(scored) / len(scored)) if scored else None}


def one(now, camera, km, folder):
    """The summary of one camera, from its own folder only."""
    path = folder / "forecasts.jsonl"
    issued = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []
    measured = hourly(folder)
    if new := update(measured, issued, now):
        issued.append(new)
        with open(path, "a", encoding="utf-8") as out:
            out.write(json.dumps(new) + "\n")
    return summary(measured, issued, now, camera, km, last_video(folder))


def step(now):
    data = one(now, *FIRST)
    for key, camera in OTHERS.items():
        if last_video(camera[2]):  # a camera that never gave a picture is left out
            data[key] = one(now, *camera)
    (OUT / "live.json").write_text(json.dumps(data) + "\n", encoding="utf-8", newline="\n")
    return data


def publish(path, remote="origin"):
    """Replace the live-data branch with one commit that holds only this file, so no history piles up. Totals only, never pictures."""
    def git(*args, text=""):  # bytes, because text mode on Windows would put \r in the file name
        return subprocess.run(["git", *args], input=text.encode(), capture_output=True, check=True, timeout=60, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"}).stdout.decode().strip()
    blob = git("hash-object", "-w", "--no-filters", str(path))
    commit = git("commit-tree", git("mktree", text=f"100644 blob {blob}\tlive.json\n"), "-m", "data: latest live camera counts")
    git("push", "--quiet", "--force", remote, f"{commit}:{BRANCH}")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--publish", action="store_true")
    args, sent = parser.parse_args(), None
    while True:
        try:
            data = step(dt.datetime.now(ZONE))
            print(data["updated"], *[(d["camera"], d["last_video"], d["hours"][-1:], d["forecasts"][-1:]) for d in (data, *(data.get(key) for key in OTHERS)) if d], flush=True)
            if args.publish and (sent is None or time.monotonic() - sent >= PUBLISH_S):
                publish(OUT / "live.json")
                sent = time.monotonic()
        except (OSError, ValueError, subprocess.SubprocessError) as error:  # a lost connection must not end the watch
            print("failed, trying again:", error, getattr(error, "stderr", ""), flush=True)
            if not args.watch:
                raise
        if not args.watch:
            return
        time.sleep(120)


if __name__ == "__main__":
    main()
