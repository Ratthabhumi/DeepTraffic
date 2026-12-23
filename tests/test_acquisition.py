"""Download, extraction and audit logic, on small made-up files. No network."""
import gzip
import hashlib
import io
import json
import sys
import tarfile

import numpy as np
import pandas as pd
import pytest

import fetch
import fetch_large
import itic_probe_months
import itic_quality
import itic_reliability
import utd19_audit


class Reply(io.BytesIO):
    status = 206


@pytest.fixture
def server(monkeypatch):
    body = bytes(range(256)) * 40
    asked = []

    def get(url, headers=None):
        start, end = map(int, headers["Range"][6:].split("-"))
        asked.append((start, end))
        return Reply(body[start:end + 1])
    monkeypatch.setattr(fetch_large, "get", get)
    monkeypatch.setattr(fetch_large, "PART", 4096)
    return body, asked


def test_large_download_joins_parts_and_checks_md5(server, tmp_path):
    body, _ = server
    e = fetch_large.fetch("u", tmp_path / "f", len(body), hashlib.md5(body).hexdigest(), 2)
    assert (tmp_path / "f").read_bytes() == body
    assert e["md5_ok"] and e["sha256"] == hashlib.sha256(body).hexdigest()
    assert not (tmp_path / "f.parts").exists()


def test_large_download_resumes_a_cut_part(server, tmp_path):
    body, asked = server
    (tmp_path / "f.parts").mkdir()
    (tmp_path / "f.parts" / "00000").write_bytes(body[:1000])
    fetch_large.fetch("u", tmp_path / "f", len(body), hashlib.md5(body).hexdigest(), 1)
    assert asked[0] == (1000, 4095)
    assert (tmp_path / "f").read_bytes() == body


def test_wrong_checksum_is_reported(server, tmp_path):
    body, _ = server
    assert not fetch_large.fetch("u", tmp_path / "f", len(body), "0" * 32, 1)["md5_ok"]


def test_itic_reports_failures_and_picks_the_requested_months(monkeypatch, tmp_path):
    names = [f"PROBE-2024{m:02d}.tar.bz2" for m in range(1, 13)]

    def get(url, headers=None):
        r = Reply("\n".join(f"{'0' * 32}  {n}" for n in names).encode())
        r.headers = {"Content-Length": "1"}
        return r
    seen = []
    monkeypatch.setattr(fetch_large, "get", get)
    monkeypatch.setattr(fetch_large, "data_dir", lambda: tmp_path)
    monkeypatch.setattr(fetch_large, "fetch", lambda url, dest, *a: seen.append(dest.name) or {"md5_ok": False})
    assert fetch_large.itic("2024-03", "2024-05", 1) == 3
    assert seen == names[2:5]


@pytest.mark.parametrize("content,code", [(b"good", 0), (b"changed", 1)])
def test_fetch_verify_exit_code(monkeypatch, tmp_path, content, code):
    manifest = tmp_path / "m.json"
    manifest.write_text(json.dumps({"files": [{"source": "s", "path": "a.csv", "url": "x",
                                               "sha256": hashlib.sha256(b"good").hexdigest()}]}))
    (tmp_path / "a.csv").write_bytes(content)
    monkeypatch.setattr(fetch, "MANIFEST", manifest)
    monkeypatch.setattr(sys, "argv", ["fetch.py", "--verify", "--dest", str(tmp_path)])
    with pytest.raises(SystemExit) as e:
        fetch.main()
    assert e.value.code == code


def test_extract_filters_and_counts(monkeypatch, tmp_path):
    monkeypatch.setattr(itic_probe_months, "data_dir", lambda: tmp_path)
    rows = ["a,1,13.74,100.78,2024-01-01 00:00:01,30,0,0,1",   # kept
            "b,0,13.74,100.78,2024-01-01 00:00:01,30,0,0,1",   # no GPS fix
            "c,1,14.90,100.78,2024-01-01 00:00:01,0,0,0,1",    # outside the area, stopped
            "d,1,13.74,100.78,2023-12-31 23:59:59,30,0,0,1",   # wrong date, still kept here
            "broken,row"]
    src = tmp_path / "raw" / "itic" / "PROBE-202401.tar.bz2"
    src.parent.mkdir(parents=True)
    with tarfile.open(src, "w:bz2") as tar:
        for name, text in {"PROBE/20240101.csv.out": "\n".join(rows) + "\n", "PROBE/README.md": "hello\n"}.items():
            info = tarfile.TarInfo(name)
            info.size = len(text)
            tar.addfile(info, io.BytesIO(text.encode()))
    itic_probe_months.extract("202401", 0)
    out = tmp_path / "processed" / "itic"
    s = json.loads((out / "stats-202401.json").read_text())
    assert s["days"] == {"20240101": dict(rows=5, gps_invalid=1, malformed=1, wrong_date=1, zero_speed=1, vehicles=4, kept=2)}
    with gzip.open(out / "area-202401.csv.gz", "rt") as f:
        assert [r[0] for r in f.read().splitlines()[1:]] == ["a", "d"]


def test_months_cross_the_year():
    assert list(itic_probe_months.months("2024-11", "2025-02")) == ["202411", "202412", "202501", "202502"]


def test_road_match_uses_distance():
    lat = 13.745
    line = np.column_stack([np.linspace(0, 200, 21) + 100.78 * itic_quality.M_LON, np.full(21, lat * itic_quality.M_LAT)])
    d = pd.DataFrame({"lat": [lat, lat + 20 / itic_quality.M_LAT, lat + 40 / itic_quality.M_LAT],
                      "lon": 100.78 + 100 / itic_quality.M_LON})
    assert list(itic_quality.assign_road(d, {"r": line})) == ["r", "r", "other"]


def test_reliability_separates_signal_from_noise():
    rng = np.random.default_rng(1)
    hour, n = np.repeat(np.arange(400), 10), 4000
    signal = np.repeat(rng.normal(0, 10, 400), 10)
    d = pd.DataFrame({"hour": hour, "vehicle": np.arange(n), "speed": signal + rng.normal(0, 1, n)})
    assert itic_reliability.reliability(d, rng)[1] > .95
    assert abs(itic_reliability.reliability(d.assign(speed=rng.normal(0, 1, n)), rng)[1]) < .25


def test_utd19_counts(monkeypatch, tmp_path):
    raw = tmp_path / "raw" / "utd19"
    raw.mkdir(parents=True)
    (raw / "utd19_u.csv").write_text(",".join(utd19_audit.COLS) + "\n" + "\n".join([
        "2015-01-01,0,d1,10,0.1,0,x,", "2015-01-01,300,d1,-1,0.1,1,x,", "2015-01-01,300,d1,12,,0,x,",
        "2015-01-01,600,d1,12,0.2,,x,"]) + "\n")
    monkeypatch.setattr(utd19_audit, "data_dir", lambda: tmp_path)
    c = utd19_audit.measurements(False)["cities"]["x"]
    assert (c["rows"], c["step_s"], c["negative_flow"], c["duplicate_keys_within_chunks"]) == (4, 300, 1, 1)
    assert (c["error_flag_pct"], c["occ_missing_pct"], c["speed_missing_pct"]) == (25, 25, 100)
