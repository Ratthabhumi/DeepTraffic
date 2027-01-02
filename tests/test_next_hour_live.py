import datetime as dt
import json
import subprocess

from scripts.live import next_hour
from scripts.live.camera_flow import ZONE

NOW = dt.datetime(2026, 12, 25, 17, 3, tzinfo=ZONE)
MEASURED = {"2026-12-25T15": (2000.0, 200.0, 30.0), "2026-12-25T16": (3000.0, 200.0, 150.0), "2026-12-25T17": (9000.0, 900.0, 80.0)}


def test_the_forecast_uses_the_finished_hour_and_never_the_running_one():
    assert next_hour.update(MEASURED, [], NOW) == {"hour": "2026-12-25T17", "issued": "2026-12-25T17:03:00+07:00", "vehicles_per_hour": 3000, "method": "last_hour"}


def test_a_forecast_is_made_once_and_not_late():
    first = next_hour.update(MEASURED, [], NOW)
    assert next_hour.update(MEASURED, [first], NOW) is None
    assert next_hour.update(MEASURED, [], NOW.replace(minute=30)) is None


def test_an_hour_with_too_little_video_is_missing():
    assert next_hour.update({"2026-12-25T16": (3000.0, 200.0, 20.0)}, [], NOW) is None
    assert set(next_hour.usable(MEASURED, NOW)) == {"2026-12-25T16"}


def test_after_a_week_the_same_hour_of_earlier_days_is_used():
    hours = {f"2026-12-{d}T17": 1000.0 + d for d in range(18, 25)} | {"2026-12-25T16": 5000.0}
    assert next_hour.forecast(hours, NOW.replace(minute=0)) == (1021.0, "same_hour_average")


def test_a_forecast_is_scored_only_when_its_hour_is_over():
    issued = [{"hour": "2026-12-25T16", "vehicles_per_hour": 2500}, {"hour": "2026-12-25T17", "vehicles_per_hour": 3000}]
    s = next_hour.summary(MEASURED, issued, NOW)
    assert (s["scored"], s["mean_abs_error"]) == (1, 500)
    assert [h["enough"] for h in s["hours"]] == [False, True, False]


def test_publishing_keeps_one_commit_with_one_file(tmp_path):
    remote, file = tmp_path / "remote.git", tmp_path / "live.json"
    subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)
    for text in ("{}\n", '{"updated": 1}\n'):
        file.write_text(text, encoding="utf-8", newline="\n")
        next_hour.publish(file, str(remote))
    git = lambda *a: subprocess.run(["git", "-C", str(remote), *a], capture_output=True, text=True, check=True).stdout
    assert git("for-each-ref", "--format=%(refname)").split() == [next_hour.BRANCH]
    assert git("rev-list", "--count", next_hour.BRANCH).strip() == "1"
    assert git("ls-tree", "--name-only", next_hour.BRANCH).split() == ["live.json"]
    assert git("show", f"{next_hour.BRANCH}:live.json") == '{"updated": 1}\n'


def test_each_other_camera_keeps_its_own_hours_and_forecasts(tmp_path, monkeypatch):
    folders = []
    for name, cars in (("first", 8), ("second", 16), ("third", 24)):
        folder = tmp_path / name
        folder.mkdir()
        rows = [{"time": f"2026-12-25T16:{m:02d}:00+07:00", "seconds": 60, "crossings": {"car": cars}} for m in range(3)]
        (folder / "2026-12-25.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
        folders.append(folder)
    monkeypatch.setattr(next_hour, "FIRST", ("A", 6, folders[0]))
    monkeypatch.setattr(next_hour, "OTHERS", {"backup": ("B", 27, folders[1]), "min_buri": ("C", 9, folders[2]), "absent": ("D", 1, tmp_path / "none")})
    monkeypatch.setattr(next_hour, "OUT", folders[0])
    data = next_hour.step(NOW)
    assert (data["camera"], data["hours"][0]["vehicles_per_hour"], data["forecasts"][0]["vehicles_per_hour"]) == ("A", 60, 60)
    second = data["backup"]
    assert (second["camera"], second["km_from_kmitl"], second["hours"][0]["vehicles_per_hour"], second["forecasts"][0]["vehicles_per_hour"]) == ("B", 27, 120, 120)
    assert (data["min_buri"]["camera"], data["min_buri"]["hours"][0]["vehicles_per_hour"]) == ("C", 180) and "absent" not in data
    assert second["last_video"] == "2026-12-25T16:02:00+07:00"
    assert len((folders[0] / "forecasts.jsonl").read_text().splitlines()) == len((folders[1] / "forecasts.jsonl").read_text().splitlines()) == 1
