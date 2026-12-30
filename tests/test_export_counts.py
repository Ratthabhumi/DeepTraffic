import csv
import datetime
import json

import pytest

from scripts.export_counts import ROOT, export

SOURCE = ROOT / "results" / "local_counts" / "near_kmitl.csv"


def test_the_site_file_is_the_export_of_the_committed_rows():
    assert json.loads((ROOT / "web/data/counts.json").read_text(encoding="utf-8")) == export(SOURCE)


def test_no_vehicle_is_lost_or_added():
    rows, out = list(csv.DictReader(SOURCE.open(encoding="utf-8"))), export(SOURCE)
    roads = [road for s in out["surveys"] for road in s["roads"]]
    assert len(roads) == len(rows)
    assert sum(sum(map(sum, r["counts"].values())) for r in roads) == sum(int(r["total"]) for r in rows)


def test_only_places_near_kmitl_and_no_motorcycle_column():
    out = export(SOURCE)
    assert all(s["km"] < out["within_km"] for s in out["surveys"])
    assert "motorcycle" not in out["types"]


def test_a_total_that_does_not_match_is_refused(tmp_path):
    text = SOURCE.read_text(encoding="utf-8").splitlines()
    cells = text[1].split(",")
    cells[-2] = "1"
    (tmp_path / "x.csv").write_text("\n".join([text[0], ",".join(cells)]), encoding="utf-8")
    with pytest.raises(ValueError, match="add up"):
        export(tmp_path / "x.csv")


def test_dates_are_plain_days():
    for s in export(SOURCE)["surveys"]:
        assert datetime.date.fromisoformat(s["date"]).isoformat() == s["date"]
