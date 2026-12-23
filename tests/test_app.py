from pathlib import Path

import pandas as pd
import pytest

from deeptraffic import data
from deeptraffic.calibrate import MODELS
from deeptraffic.select import ROOT
from scripts.audit_dataset import DEFAULT_CSV

pytestmark = pytest.mark.skipif(
    not (DEFAULT_CSV.is_file() and MODELS.is_file()), reason="needs the dataset and a built model")


def test_app_states():
    from streamlit.testing.v1 import AppTest

    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90).run()
    page = lambda: " ".join(e.value for e in [*app.markdown, *app.caption])
    assert not app.exception
    assert "ไม่ใช่ข้อมูลสดของ KMITL" in app.warning[0].value
    assert app.slider[0].value == 8 and app.toggle[0].value is False
    assert "ค่าอ้างอิงจากข้อมูลฝึก" in page() and "จำนวนจริงของเวลานี้คือ" not in page()

    before = app.metric[0].value
    app.slider[0].set_value(3).run()  # moving the slider changes the forecast
    assert not app.exception and app.metric[0].value != before
    app.button(key="evening").click().run()
    assert not app.exception and app.slider[0].value == 17
    app.toggle[0].set_value(True).run()
    assert not app.exception and "จำนวนจริงของเวลานี้คือ" in page()

    app.segmented_control(key="language").set_value("English").run()
    assert not app.exception and "Reference from training data" in page()
    assert "not live KMITL traffic" in app.warning[0].value


def test_app_hides_the_cause_when_the_model_fails(monkeypatch):
    import streamlit as st
    from streamlit.testing.v1 import AppTest

    from deeptraffic.forecast import Forecaster

    def fail(self):
        raise RuntimeError("C:/private/models.pkl")

    monkeypatch.setattr(Forecaster, "__init__", fail)
    st.cache_resource.clear()
    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90).run()
    st.cache_resource.clear()
    assert not app.exception and len(app.error) == 1 and len(app.metric) == 0
    assert "private" not in app.error[0].value and app.slider[0].value == 8


def test_texts_exist_in_both_languages():
    import ast

    tree = ast.parse((Path(ROOT) / "app.py").read_text(encoding="utf-8"))
    text = next(n.value for n in tree.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "TEXT")
    thai, english = ([k.value for k in language.keys] for language in text.values)
    assert sorted(thai) == sorted(english) and len(set(thai)) == len(thai)


def test_app_shows_no_number_when_history_is_missing():
    from streamlit.testing.v1 import AppTest

    volume = data.load_volume("test")
    start, end = data.bounds("test")
    grid = pd.date_range(start, end, freq="h", inclusive="left")
    hour = grid[~grid.isin(volume.index)][0] + pd.Timedelta(hours=1)
    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90).run()
    app.date_input[0].set_value(hour.date()).run()
    app.slider[0].set_value(hour.hour).run()
    assert not app.exception
    assert len(app.error) == 1 and len(app.metric) == 0 and len(app.toggle) == 0


def test_app_keeps_warnings_for_weak_conditions():
    from streamlit.testing.v1 import AppTest

    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90).run()
    assert len(app.warning) == 1  # only the data notice
    app.date_input[0].set_value(pd.Timestamp("2017-12-25").date()).run()
    app.slider[0].set_value(6).run()
    assert not app.exception
    assert all(text in app.warning[1].value for text in ("84%", "80%", "วันหยุดราชการสหรัฐฯ"))


def test_carbon_scenario_updates_and_says_it_is_an_estimate():
    from streamlit.testing.v1 import AppTest

    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90)
    app.session_state["carbon"] = True
    app.run()
    assert not app.exception
    assert any("ไม่ใช่ค่าที่วัดจริง" in w.value for w in app.warning)
    forecast, low, base, high = (m.value for m in app.metric)
    app.number_input(key="km").set_value(4.0).run()
    assert not app.exception and app.metric[0].value == forecast
    kg = lambda text: float(text.split()[0].replace(",", ""))
    assert kg(app.metric[2].value) == pytest.approx(2 * kg(base), abs=2)  # shown rounded
    assert kg(low) < kg(base) < kg(high)


def test_app_explains_a_failed_first_start(monkeypatch, tmp_path):
    import subprocess

    import streamlit as st
    from streamlit.testing.v1 import AppTest

    from scripts import audit_dataset

    def fail(*args, **kwargs):
        raise subprocess.CalledProcessError(1, "C:/private/setup")

    monkeypatch.setattr(audit_dataset, "DEFAULT_CSV", tmp_path / "missing.csv")
    monkeypatch.setattr(subprocess, "run", fail)
    st.cache_resource.clear()
    app = AppTest.from_file(str(Path(ROOT) / "app.py"), default_timeout=90).run()
    assert not app.exception and len(app.error) == 1 and len(app.metric) == 0
    assert "README.md" in app.error[0].value and "private" not in app.error[0].value
