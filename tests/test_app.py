from pathlib import Path

import pytest

from deeptraffic.calibrate import MODELS
from deeptraffic.select import ROOT
from scripts.audit_dataset import DEFAULT_CSV

pytestmark = pytest.mark.skipif(
    not (DEFAULT_CSV.is_file() and MODELS.is_file()), reason="needs the dataset and a built model")


def test_app_states():
    from streamlit.testing.v1 import AppTest

    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90).run()
    assert not app.exception
    assert "not live KMITL traffic" in app.warning[0].value
    assert len(app.metric) == 2

    app.button[1].click().run()  # late night
    assert not app.exception and len(app.metric) == 2
    app.toggle[0].set_value(True).run()  # reveal the actual volume
    assert not app.exception

    app.button[2].click().run()  # missing data
    assert not app.exception
    assert len(app.metric) == 0 and len(app.error) == 1

    app.radio[0].set_value("English").run()
    assert "cannot be forecast" in app.error[0].value
