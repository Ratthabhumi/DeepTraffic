import pytest

from scripts.live import camera_flow as flow


def box(bottom, left=600):
    return [left, bottom - 60, left + 80, bottom]


def test_a_vehicle_driving_away_crosses_lines_and_one_coming_back_undoes_them():
    assert flow.crossings(410, 390) == 1 and flow.crossings(390, 410) == -1 and flow.crossings(399, 370) == 0


def test_vehicles_are_followed_and_standing_ones_add_nothing():
    frames = [[("car", 0.9, box(410)), ("truck", 0.9, box(300, 100))], [("car", 0.9, box(395)), ("truck", 0.9, box(300, 100))]]
    assert flow.follow(frames) == {"car": 1, "truck": 0}


def test_a_box_that_jumps_is_not_the_same_vehicle():
    assert flow.follow([[("car", 0.9, box(500))], [("car", 0.9, box(270))]]) == {}


def test_a_gap_splits_a_piece_and_each_part_keeps_its_first_and_last_frame():
    times = [0, 0.05, 0.1, 0.15, 0.2, 4.0, 4.05, 4.1, 9.0]
    assert flow.runs(times, step=0.1) == [[0, 2, 4], [5, 7]]


def test_only_seen_seconds_count():
    pieces = [{"time": f"2026-12-25T15:{m:02}:00", "seconds": 3.6, "crossings": {"car": len(flow.LINES) * n}} for m, n in ((1, 2), (2, 4))]
    per_hour, error, seen = flow.rate(pieces)
    assert per_hour == pytest.approx(3000) and error == pytest.approx(1000) and seen == pytest.approx(7.2)
    assert flow.rate(pieces[:1])[0] is None


def test_the_road_leaves_out_the_pavement_and_the_other_direction():
    assert flow.inside(900, 400) and not flow.inside(1230, 400) and not flow.inside(700, 230)


def test_the_backup_camera_keeps_its_own_folder_and_only_sets_known_names():
    assert flow.BACKUP["OUT"] != flow.OUT and flow.BACKUP["CAMERA"] != flow.CAMERA
    assert all(hasattr(flow, name) for name in flow.BACKUP)
    road = flow.BACKUP["ROAD"]
    assert flow.inside(300, 260, road) and not flow.inside(600, 200, road) and not flow.inside(60, 300, road)


def test_the_min_buri_camera_keeps_its_own_folder_and_side_of_the_road():
    assert len({str(o) for o in (flow.OUT, flow.BACKUP["OUT"], flow.MIN_BURI["OUT"])}) == 3
    assert all(hasattr(flow, name) for name in flow.MIN_BURI)
    road = flow.MIN_BURI["ROAD"]
    assert flow.inside(300, 300, road) and not flow.inside(540, 190, road) and not flow.inside(80, 350, road)


def test_a_slower_camera_reads_only_the_newest_piece(monkeypatch, tmp_path):
    clock, waits, asked = iter([0, 0, 99999]), [], []
    monkeypatch.setattr(flow.time, "time", lambda: next(clock))
    monkeypatch.setattr(flow.time, "sleep", waits.append)
    monkeypatch.setattr(flow, "detector", lambda: None)
    monkeypatch.setattr(flow, "OUT", tmp_path)
    monkeypatch.setattr(flow, "EVERY_S", 20)
    monkeypatch.setattr(flow, "read", lambda path, find: [(1.5, {"car": 8})])
    monkeypatch.setattr(flow, "get", lambda url: asked.append(url) or (b"chunks.m3u8" if url.endswith("playlist.m3u8") else b"a_1.ts\nb_1.ts" if url.endswith("chunks.m3u8") else b"video"))
    flow.collect(1)
    assert [u[-6:] for u in asked if u.endswith(".ts")] == ["b_1.ts"] and waits == [20]


def test_a_piece_sent_again_under_a_new_name_is_counted_once(monkeypatch, tmp_path):
    clock = iter([0, 0, 0, 99999])
    monkeypatch.setattr(flow.time, "time", lambda: next(clock))
    monkeypatch.setattr(flow.time, "sleep", lambda s: None)
    monkeypatch.setattr(flow, "detector", lambda: None)
    monkeypatch.setattr(flow, "OUT", tmp_path)
    monkeypatch.setattr(flow, "read", lambda path, find: [(1.5, {"car": 8})])
    monkeypatch.setattr(flow, "get", lambda url: b"chunks.m3u8" if url.endswith("playlist.m3u8") else b"a_1.ts\nb_1.ts" if url.endswith("chunks.m3u8") else b"video")
    flow.collect(1)
    assert sum(len(p.read_text().splitlines()) for p in tmp_path.glob("*.jsonl")) == 1
