import json

import pytest

from scripts.export_site import check_accepted


def accepted(tmp_path, sha256):
    path = tmp_path / "accepted.json"
    path.write_text(json.dumps({"model_file": {"sha256": sha256}}))
    return path


def test_a_retrained_model_is_refused(tmp_path):
    model = tmp_path / "models.pkl"
    model.write_bytes(b"retrained")
    with pytest.raises(SystemExit, match="not the accepted model file"):
        check_accepted(model, accepted(tmp_path, "0" * 64))


def test_a_missing_model_is_not_replaced(tmp_path):
    with pytest.raises(SystemExit, match="do not retrain"):
        check_accepted(tmp_path / "models.pkl", accepted(tmp_path, "0" * 64))


def test_the_accepted_model_passes(tmp_path):
    model = tmp_path / "models.pkl"
    model.write_bytes(b"")
    check_accepted(model, accepted(tmp_path, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"))
