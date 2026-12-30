import json

import pytest

from scripts.export_local import QUALITY, export

ROW = "{hour},{vehicles},{speed},99.99\n"


def source(tmp_path, hours):
    text = "hour,vehicles,speed,speed_with_stops\n" + "".join(ROW.format(hour=h, vehicles=v, speed=s) for h, v, s in hours)
    (tmp_path / "hourly.csv").write_text(text)
    (tmp_path / "baselines.json").write_text("{}")
    (tmp_path / "gain_check.json").write_text("{}")
    (tmp_path / "next_hour.json").write_text('{"worth_pursuing": false}')
    (tmp_path / "fcnn.json").write_text('{"networks": [[0.123456789]], "inputs": ["speed_24h"]}')
    models = {"hours_compared": 1, "missing_forecast_pct": {}, "selected": "fcnn", "selected_range": "fixed", "models": {}}
    (tmp_path / "models.json").write_text(json.dumps(models))
    (tmp_path / "test_predictions.csv").write_text("hour,xgboost_forecast\n2025-10-01 00:00:00,38.95\n2025-10-01 01:00:00,\n")
    quality = {**dict.fromkeys(QUALITY, 0), "monthly": [], "sensitivity": {"speed_with_stops": {"mean_difference": -4.4}}}
    (tmp_path / "quality.json").write_text(json.dumps(quality))
    return tmp_path


def test_missing_speed_stays_missing(tmp_path):
    out = export(source(tmp_path, [("2024-01-01 00:00:00", 9, 37.98), ("2024-01-01 01:00:00", 3, "")]))
    assert out["speed"] == [3798, None]
    assert out["vehicles"] == [9, 3]
    assert out["next_hour"] == {"worth_pursuing": False}
    assert out["trial"]["xgboost_forecast"] == {"start": "2025-10-01", "speed": [3895, None]}
    assert out["trial"]["network"] == {"networks": [[0.123457]], "inputs": ["speed_24h"]}


def test_a_skipped_hour_is_refused(tmp_path):
    with pytest.raises(ValueError, match="02:00"):
        export(source(tmp_path, [("2024-01-01 00:00:00", 9, 37.98), ("2024-01-01 02:00:00", 9, 40)]))
