"""DeepTraffic replay: explore forecasts for the held-out test year.

    streamlit run app.py --server.address localhost
"""

import json
import logging
import subprocess
import sys
from pathlib import Path

import altair as alt
import pandas as pd
import streamlit as st

from deeptraffic import carbon, data, features
from deeptraffic.reference import Reference, level
from scripts.audit_dataset import DEFAULT_CSV

WEAK = 0.87  # warn where measured coverage fell clearly below the 90% target
FORECAST, ACTUAL, NORMAL, BAND, INK = "#1f6fd1", "#d9541e", "#6b7280", "#a9c9f2", "#31333f"
MUTED = "#5b616e"
ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models" / "models.pkl"
EVIDENCE = ROOT / "results" / "test.json"
ARROWS = {"higher": "up", "lower": "down", "typical": "off"}
PRESETS = {"morning": 8, "midday": 12, "evening": 17, "night": 22}
NAMES = {"historical_average": "Historical average", "last_week": "Same hour last week",
         "xgboost": "XGBoost", "fcnn": "FCNN (PyTorch)"}

TEXT = {
    "ไทย": {
        "notice": "**ข้อมูลย้อนหลังทางหลวง I-94 สหรัฐฯ ปี 2017–2018** ไม่ใช่ข้อมูลสดของ KMITL ใช้วางแผนเดินทางไม่ได้",
        "intro": "พยากรณ์ปริมาณรถล่วงหน้า 1 ชม.",
        "months": "ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.".split(),
        "loading": "กำลังโหลดข้อมูลและโมเดล…",
        "failed": "แสดงค่าคาดการณ์ไม่ได้", "failed_body": "โหลดข้อมูลหรือโมเดลไม่สำเร็จ ลองเปิดหน้านี้ใหม่ ถ้ายังไม่ได้ ให้แจ้งผู้ดูแลระบบ",
        "preparing": "เปิดครั้งแรก กำลังดาวน์โหลดข้อมูลและฝึกโมเดล อาจใช้เวลาหลายนาที…",
        "setup_body": "เตรียมข้อมูลหรือโมเดลไม่สำเร็จ ลองเปิดหน้านี้ใหม่ ถ้ายังไม่ได้ ให้ผู้ดูแลทำตามขั้นตอนติดตั้งใน README.md",
        "explain": "อ่านช่วงคาดการณ์และค่าปกติอย่างไร",
        "explain_range": "- ค่าจริงหลุดออกนอกช่วงได้ และแต่ละค่าในช่วงมีโอกาสเกิดไม่เท่ากัน\n"
                         "- ตัวเลข {all:.0f}% คือสัดส่วนครั้งที่ค่าจริงอยู่ในช่วงเมื่อทดสอบย้อนหลังทั้งปี ไม่ใช่ความแม่นของตัวเลขคาดการณ์ และไม่รับประกันสำหรับครั้งนี้\n"
                         "- เฉพาะเวลา {h:02d}:00 น. ช่วงครอบคลุมค่าจริง {c:.0f}% (จาก {n} ครั้ง)",
        "weak_list": "**จุดที่ช่วงคาดการณ์พลาดบ่อยกว่าเป้าหมาย 90%:** {items}", "weak_day": "วันหยุดราชการสหรัฐฯ",
        "date": "เลือกวันที่ในอดีต (ต.ค. 2017 – ก.ย. 2018)", "hour": "เลื่อนเพื่อเลือกเวลา",
        "morning": "เช้า", "midday": "เที่ยง", "evening": "เย็น", "night": "ดึก",
        "selected": "{d} {m} {y}, {h:02d}:00 น.",
        "forecast": "จำนวนรถที่คาดการณ์", "unit": "คัน/ชั่วโมง",
        "forecast_note": "จำนวนรถที่โมเดลคาดว่าจะพบในชั่วโมงที่เลือก",
        "range": "ช่วงที่ค่าจริงอาจอยู่", "low": "ขอบล่าง", "high": "ขอบบน", "point": "คาดการณ์",
        "range_alt": "คาดการณ์ {p:,.0f} คัน ช่วงที่ค่าจริงอาจอยู่ {lo:,.0f} ถึง {hi:,.0f} คัน",
        "range_note": "ค่าจริงอาจอยู่ในช่วงนี้ แต่ไม่จำเป็นต้องอยู่ในช่วงทุกครั้ง",
        "allow": "เผื่อไว้ราว **±{w:,.0f} คัน** คิดเป็น **{r:.0f}%** ของค่าคาดการณ์ ยิ่งเปอร์เซ็นต์สูง ยิ่งไม่แน่นอนเมื่อเทียบกับจำนวนรถ",
        "coverage": "จากการทดสอบย้อนหลัง ช่วงลักษณะนี้ครอบคลุมค่าจริงประมาณ {all:.0f}% ของตัวอย่างทั้งหมด",
        "wide": "ช่วงนี้กว้างมากเมื่อเทียบกับค่าคาดการณ์ ควรใช้ตัวเลขนี้อย่างระมัดระวัง",
        "weak": "ช่วงคาดการณ์นี้พลาดบ่อยกว่าที่ตั้งเป้าไว้", "weak_body": "ผลทดสอบทั้งปีพบว่า {items} ซึ่งต่ำกว่าเป้าหมาย 90% (รู้จากการดูย้อนหลัง)",
        "weak_month": "เดือนนี้ครอบคลุมค่าจริงเพียง {c:.0f}%", "weak_hour": "เวลานี้ครอบคลุมค่าจริงเพียง {c:.0f}%",
        "weak_holiday": "วันหยุดราชการสหรัฐฯ ครอบคลุมค่าจริงเพียง {c:.0f}%",
        "compare": "มากหรือน้อยกว่าปกติ?", "normal": "ค่าปกติ",
        "higher": "มากกว่าปกติ", "lower": "น้อยกว่าปกติ", "typical": "ใกล้เคียงปกติ",
        "more": "มากกว่าค่าปกติ **{d:,.0f} คัน** ({r:+.0f}%)", "less": "น้อยกว่าค่าปกติ **{d:,.0f} คัน** ({r:+.0f}%)",
        "usual": "เวลานี้มักมีรถราว {a:,.0f}–{b:,.0f} คัน",
        "same": "แทบไม่ต่างจากค่าปกติ (ต่างกัน {d:,.0f} คัน)",
        "unsure": "ค่าปกติยังอยู่ในช่วงที่เป็นไปได้ จำนวนจริงจึงอาจไม่ต่างจากปกติ",
        "source": "ค่าอ้างอิงจากข้อมูลฝึกในช่วงเวลาเดียวกัน: ค่ากลาง (median) ของเวลา {h:02d}:00 น. ใน{d} {n:.0f} วัน ช่วง ต.ค. 2012 ถึง มี.ค. 2016 ช่วงที่มักพบคือครึ่งกลางของวันเหล่านั้น",
        "work": "วันทำงาน", "off": "วันหยุด", "work_one": "วันทำงาน", "off_one": "วันหยุด", "no_normal": "ข้อมูลอ้างอิงของเวลานี้มีไม่พอ จึงไม่แสดงการเปรียบเทียบ",
        "chart": "ปริมาณรถตลอดวัน", "actual": "ค่าจริง", "axis": "คันต่อชั่วโมง", "time": "เวลา",
        "chart_note": "เส้นประคือปริมาณรถปกติของ{d} แถบสีฟ้าคือช่วงที่ค่าจริงอาจอยู่",
        "reveal": "แสดงค่าจริงย้อนหลัง",
        "reveal_note": "เส้นสีส้มคือจำนวนรถที่นับได้จริงในอดีต ส่วนที่จางคือค่าตั้งแต่เวลา {h:02d}:00 น. เป็นต้นไป ซึ่งยังไม่มีให้ใช้ตอนที่ออกค่าคาดการณ์นี้",
        "was": "จำนวนจริงของเวลานี้คือ **{a:,.0f} คัน** ซึ่ง{where}ช่วงที่คาดไว้", "in": "อยู่ใน", "out": "อยู่นอก",
        "no_actual": "ไม่มีบันทึกจำนวนจริงของเวลานี้",
        "unavailable": "ไม่มีค่าคาดการณ์สำหรับเวลานี้",
        "why": "ข้อมูลที่ต้องใช้ขาดหายไป: {m} ระบบไม่เดาตัวเลขแทน ลองเลื่อนไปเวลาอื่น",
        "suspect": "ไม่ควรเชื่อค่าคาดการณ์นี้", "suspect_body": "ข้อมูลที่ใช้มีค่าต่ำผิดปกติ (น้อยกว่า 50 คัน) เซนเซอร์อาจมีปัญหา",
        "evidence": "ผลการทดสอบและจุดอ่อนของโมเดล", "month": "สัดส่วนที่ช่วงคาดการณ์ครอบคลุมค่าจริง แยกตามเดือน (เป้าหมาย 90%)",
        "table": "ทดสอบกับข้อมูล ต.ค. 2017 ถึง ก.ย. 2018 จำนวน {n:,} ชั่วโมง โดยเปิดชุดทดสอบครั้งเดียว ระบบนี้ใช้ {m} ซึ่งเลือกจากผล validation ก่อนเปิดชุดทดสอบ แม้ {b} จะคลาดเคลื่อนน้อยที่สุดในชุดทดสอบ",
        "cols": ["โมเดล", "คลาดเคลื่อนเฉลี่ย (MAE)", "RMSE", "ครอบคลุมจริง (%)", "ความกว้างช่วงเฉลี่ย"],
        "inputs": "แต่ละค่าคาดการณ์ใช้จำนวนรถของ 1 ชั่วโมงก่อน เวลาเดียวกันเมื่อวาน และเวลาเดียวกันสัปดาห์ก่อน ร่วมกับปฏิทิน",
        "limits": "ข้อจำกัดและที่มาข้อมูล",
        "limits_text": "- ข้อมูลมาจากจุดเดียว ทิศทางเดียว บนทางหลวงสหรัฐฯ ใช้แทน KMITL หรือลาดกระบังไม่ได้\n"
                       "- บอกได้แค่จำนวนรถต่อชั่วโมง ไม่ได้บอกเวลาเดินทางหรือเส้นทางที่ควรไป\n"
                       "- โมเดลไม่รู้เรื่องอุบัติเหตุ งานก่อสร้าง หรือสภาพอากาศ",
        "data": "ที่มาข้อมูล",
        "data_text": "- **ชุดข้อมูล:** Metro Interstate Traffic Volume ทางหลวง I-94 ขาไปทิศตะวันตก รัฐมินนิโซตา สหรัฐฯ\n"
                     "- **ช่วงเวลา:** ต.ค. 2012 – ก.ย. 2018 หน้านี้แสดงเฉพาะปีทดสอบ ต.ค. 2017 – ก.ย. 2018\n"
                     "- **อัปเดตล่าสุด:** ข้อมูลสิ้นสุดเดือน ก.ย. 2018 และไม่มีการอัปเดตเพิ่ม\n"
                     "- **ข้อมูลที่ขาด:** มี {n} ชั่วโมงในปีทดสอบที่ออกค่าคาดการณ์ไม่ได้\n"
                     "- **ข้อมูล KMITL:** ยังไม่มีในระบบนี้",
        "carbon": "ลองคำนวณ CO₂e แบบสมมติ",
        "carbon_note": "**เป็นค่าประมาณจากสถานการณ์สมมติ ไม่ใช่ค่าที่วัดจริง** และไม่ได้ใช้จำนวนรถจากค่าคาดการณ์ด้านบน เพราะนั่นคือรถในสหรัฐฯ ส่วนค่าการปล่อยนี้เป็นของรถในไทย",
        "carbon_ask": "ใส่จำนวนรถและระยะทาง (ค่าเริ่มต้นเป็นตัวเลขสมมติ แก้ได้)",
        "motorcycle": "มอเตอร์ไซค์ (คัน)", "car": "รถยนต์นั่ง (คัน)", "pickup": "กระบะ (คัน)", "bus": "รถโดยสาร (คัน)", "km": "ระยะทางต่อคัน (กม.)",
        "low_case": "ต่ำ", "base_case": "กลาง", "high_case": "สูง", "case": "CO₂e {name} · {km:g} กม.", "kg": "{v} กก.",
        "carbon_cols": ["ประเภทรถ", "กรัม CO₂e ต่อ กม.", "กก. CO₂e (กรณีกลาง)"],
        "carbon_how": "- **วิธีคิด:** จำนวนรถ × ระยะทาง × ค่าการปล่อยต่อกิโลเมตร\n"
                      "- **ต่ำและสูง:** ใช้ระยะทางครึ่งหนึ่งและ 1.5 เท่าของที่ใส่ ไม่ใช่ช่วงความเชื่อมั่น\n"
                      "- **ขอบเขต:** ไอเสียขณะวิ่งเท่านั้น (CO₂, CH₄, N₂O) ไม่รวมการสตาร์ตรถและการผลิตเชื้อเพลิง\n"
                      "- **จุดที่ไม่แน่นอน:** งานเดียวกันอ้างงานก่อนหน้าที่ได้ CO₂ ของรถยนต์นั่ง 153.8 กรัมต่อ กม. หรือราวครึ่งหนึ่งของค่าที่ใช้ (309.5) ผลจริงจึงอาจต่างได้มากกว่าช่วงที่แสดง",
        "carbon_source": "ค่าการปล่อย: Thanatrakolsri และ Sirithian (2025), Clean Technologies 7(3), 60 ข้อมูลรถไทยปีฐาน 2018",
    },
    "English": {
        "notice": "**Historical US I-94 benchmark data — not live KMITL traffic.** From 2017–2018. It cannot be used to plan a trip.",
        "intro": "Traffic forecast 1 hour ahead",
        "months": "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(),
        "loading": "Loading data and model…",
        "failed": "The forecast cannot be shown", "failed_body": "The data or model did not load. Reload the page. If it still fails, tell the person who runs this app.",
        "preparing": "First start: downloading the data and training the models. This can take several minutes…",
        "setup_body": "The data or model could not be prepared. Reload the page. If it still fails, the person who runs this app should follow the setup steps in README.md.",
        "explain": "How to read the range and the normal value",
        "explain_range": "- The real number can fall outside it, and values inside it are not equally likely.\n"
                         "- {all:.0f}% is how often the real number was in the range over a one-year test. It is not the accuracy of the forecast number and not a guarantee for this forecast.\n"
                         "- At {h:02d}:00 the range contained the real number {c:.0f}% of the time (of {n} cases).",
        "weak_list": "**Where ranges miss more often than the 90% target:** {items}", "weak_day": "US federal holidays",
        "date": "Choose a past date (Oct 2017 – Sep 2018)", "hour": "Slide to choose a time",
        "morning": "Morning", "midday": "Noon", "evening": "Evening", "night": "Night",
        "selected": "{d} {m} {y} at {h:02d}:00",
        "forecast": "Expected number of vehicles", "unit": "vehicles/hour",
        "forecast_note": "The number of vehicles the model expects in the chosen hour",
        "range": "Where the real number may be", "low": "Lower", "high": "Upper", "point": "Forecast",
        "range_alt": "Forecast {p:,.0f} vehicles. The real number may be between {lo:,.0f} and {hi:,.0f}.",
        "range_note": "The real number may be in this range, but it will not be every time.",
        "allow": "This allows about **±{w:,.0f} vehicles**, or **{r:.0f}%** of the forecast. A higher percentage means more uncertainty for the amount of traffic.",
        "coverage": "In a test on past data, ranges like this contained the real number in about {all:.0f}% of all cases.",
        "wide": "This range is very wide compared with the forecast. Treat the number with caution.",
        "weak": "This range misses more often than intended", "weak_body": "In the one-year test, {items}, below the 90% target (known only in hindsight).",
        "weak_month": "ranges in this month contained the real number only {c:.0f}% of the time",
        "weak_hour": "ranges at this hour contained the real number only {c:.0f}% of the time",
        "weak_holiday": "ranges on US federal holidays contained the real number only {c:.0f}% of the time",
        "compare": "More or less than normal?", "normal": "Normal",
        "higher": "More than normal", "lower": "Less than normal", "typical": "Close to normal",
        "more": "**{d:,.0f} vehicles** above normal ({r:+.0f}%)", "less": "**{d:,.0f} vehicles** below normal ({r:+.0f}%)",
        "usual": "Usually about {a:,.0f}–{b:,.0f} vehicles at this time",
        "same": "Almost the same as normal ({d:,.0f} vehicles apart)",
        "unsure": "The normal value is still inside the possible range, so the real number may not differ from normal.",
        "source": "Reference from training data at the same time: the median at {h:02d}:00 over {n:.0f} {d}, October 2012 to March 2016. The usual range is the middle half of those days.",
        "work": "workdays", "off": "days off", "work_one": "workday", "off_one": "day off", "no_normal": "There is too little reference data for this time, so no comparison is shown.",
        "chart": "Traffic through the day", "actual": "Actual", "axis": "Vehicles per hour", "time": "Time",
        "chart_note": "The dashed line is normal traffic on {d}. The light blue bar is where the real number may be.",
        "reveal": "Show past actual values",
        "reveal_note": "The orange line is what was really counted in the past. The faded part, from {h:02d}:00 onward, was not available when this forecast was issued.",
        "was": "The real number at this time was **{a:,.0f} vehicles**, {where} the range.", "in": "inside", "out": "outside",
        "no_actual": "The real number for this time was not recorded.",
        "unavailable": "No forecast for this time",
        "why": "Required data is missing: {m}. The system shows no number instead of guessing. Try another time.",
        "suspect": "Do not rely on this forecast", "suspect_body": "One of the readings used is unusually low (under 50 vehicles). The sensor may be faulty.",
        "evidence": "Test results and known weak spots", "month": "Share of ranges that contained the real number, by month (target 90%)",
        "table": "Tested once on {n:,} hours from October 2017 to September 2018. This app uses {m}, chosen on validation data before the test. {b} had the lowest test error.",
        "cols": ["Model", "Mean error (MAE)", "RMSE", "Actual coverage (%)", "Mean range width"],
        "inputs": "Each forecast uses the volume one hour, one day and one week earlier, plus the calendar.",
        "limits": "Limitations and data source",
        "limits_text": "- One direction at one US highway station. It does not represent KMITL or Lat Krabang.\n"
                       "- It gives vehicles per hour only, not travel time or which route to take.\n"
                       "- The model knows nothing about crashes, roadworks or weather.",
        "data": "Data source",
        "data_text": "- **Dataset:** Metro Interstate Traffic Volume, westbound Interstate 94, Minnesota, USA\n"
                     "- **Period:** October 2012 to September 2018. This page shows only the test year, October 2017 to September 2018.\n"
                     "- **Last update:** the data ends in September 2018 and is not being updated.\n"
                     "- **Missing data:** no forecast can be issued for {n} hours of the test year.\n"
                     "- **KMITL data:** none in this app yet.",
        "carbon": "Try a CO₂e scenario",
        "carbon_note": "**This is a scenario estimate, not a measurement.** It does not use the forecast above, because that counts US vehicles and these emission factors describe Thai ones.",
        "carbon_ask": "Enter vehicles and distance (the starting values are made-up assumptions; change them)",
        "motorcycle": "Motorcycles", "car": "Passenger cars", "pickup": "Pickups", "bus": "Buses", "km": "Distance per vehicle (km)",
        "low_case": "Low", "base_case": "Base", "high_case": "High", "case": "{name} CO₂e · {km:g} km", "kg": "{v} kg",
        "carbon_cols": ["Vehicle type", "g CO₂e per km", "kg CO₂e (base case)"],
        "carbon_how": "- **Method:** vehicles × distance × emissions per kilometre\n"
                      "- **Low and High:** half and 1.5 times the distance you entered. They are not a confidence interval.\n"
                      "- **Boundary:** exhaust while driving only (CO₂, CH₄, N₂O). Engine starts and fuel production are excluded.\n"
                      "- **Uncertainty:** the same paper cites an earlier study with 153.8 g CO₂ per km for passenger cars, about half the value used here (309.5). The true figure may differ by more than the range shown.",
        "carbon_source": "Emission factors: Thanatrakolsri and Sirithian (2025), Clean Technologies 7(3), 60. Thai fleet, base year 2018.",
    },
}

st.set_page_config(page_title="DeepTraffic: traffic forecast replay", layout="wide")


@st.cache_resource(show_spinner=False)
def prepare():
    """First start on a new host: get the data and train, once for all visitors.

    A failure is not cached, so the next visit tries again.
    """
    subprocess.run([sys.executable, "-m", "scripts.setup_app"], cwd=ROOT, check=True)


@st.cache_resource(show_spinner=False)
def load():
    # Imported here because PyTorch and XGBoost are slow to import. The page can
    # then show its controls and a loading message straight away.
    from deeptraffic.forecast import Forecaster

    return (data.load_volume("test"), Forecaster(), Reference(data.load_volume("train")),
            json.loads(EVIDENCE.read_text(encoding="utf-8")))


def range_chart(p, lo, hi):
    """The interval on an axis that starts at zero, so its width is honest."""
    end = hi * 1.35
    base = alt.Chart(pd.DataFrame({"p": [p], "lo": [lo], "hi": [hi], "zero": [0], "end": [end]}))
    x = lambda field: alt.X(f"{field}:Q", title=None, axis=None, scale=alt.Scale(domain=[0, end], nice=False))
    line = alt.value(48)
    text = lambda field, words, y, size, **mark: base.mark_text(fontSize=size, **mark).encode(
        x=x(field), y=alt.value(y), text=alt.value(words))
    # Bound labels sit outside the band. One near zero has no room on its left.
    left = {"align": "right", "dx": 2} if lo > 0.25 * hi else {"align": "left", "dx": 0}
    right = {"align": "left", "dx": -2}
    layers = [base.mark_rule(color="#d5d8de", strokeWidth=4, strokeCap="round").encode(x=x("zero"), x2="end:Q", y=line),
              base.mark_rule(color=BAND, strokeWidth=24).encode(x=x("lo"), x2="hi:Q", y=line)]
    for field, value, name, side in (("lo", lo, T["low"], left), ("hi", hi, T["high"], right)):
        layers += [base.mark_rule(color=FORECAST, strokeWidth=3).encode(x=x(field), y=alt.value(34), y2=alt.value(62)),
                   text(field, f"{value:,.0f}", 78, 16, fontWeight="bold", color=INK, **side),
                   text(field, name, 97, 14, color=MUTED, **side)]
    layers += [base.mark_point(size=260, filled=True, color=FORECAST, opacity=1, stroke="white", strokeWidth=2).encode(x=x("p"), y=line),
               text("p", f"{T['point']} {p:,.0f}", 18, 16, fontWeight="bold", color=FORECAST)]
    return alt.layer(*layers).properties(height=108)


def compare_chart(p, normal):
    frame = pd.DataFrame({"name": [T["point"], T["normal"]], "v": [p, normal]})
    base = alt.Chart(frame).encode(
        y=alt.Y("name:N", title=None, sort=None, axis=alt.Axis(labelFontSize=15, labelColor=INK, ticks=False, domain=False)),
        x=alt.X("v:Q", title=None, axis=None, scale=alt.Scale(domain=[0, max(p, normal) * 1.2], nice=False)))
    bars = base.mark_bar(size=24, cornerRadiusEnd=4).encode(
        color=alt.Color("name:N", legend=None, scale=alt.Scale(domain=list(frame["name"]), range=[FORECAST, NORMAL])))
    return (bars + base.mark_text(align="left", dx=6, fontSize=15, color=INK).encode(text=alt.Text("v:Q", format=",.0f"))).properties(height=90)


def day_chart(hour, p, lo, hi, normal, actual):
    """Normal traffic for the day, the chosen forecast and, on request, the past actuals."""
    lines = pd.DataFrame({"hour": range(24), "v": normal.to_numpy(), "series": T["normal"]})
    point = pd.DataFrame({"hour": [hour], "v": [p], "lo": [lo], "hi": [hi], "series": T["point"]})
    names, colors = [T["normal"], T["point"]], [NORMAL, FORECAST]
    if actual is not None:
        lines = pd.concat([lines, pd.DataFrame({"hour": range(24), "v": actual.to_numpy(), "series": T["actual"]})])
        names, colors = names + [T["actual"]], colors + [ACTUAL]
    lines["at"] = [f"{h:02d}:00" for h in lines["hour"]]
    point["at"] = f"{hour:02d}:00"
    color = alt.Color("series:N", scale=alt.Scale(domain=names, range=colors),
                      legend=alt.Legend(title=None, orient="top", columnPadding=8, labelFontSize=14, symbolType="circle"))
    x = alt.X("hour:Q", title=None, scale=alt.Scale(domain=[0, 23], nice=False),
              axis=alt.Axis(values=[0, 6, 12, 18, 23], labelExpr="(datum.value < 10 ? '0' : '') + datum.value + ':00'", grid=False, labelFontSize=14))
    y = alt.Y("v:Q", title=T["axis"], scale=alt.Scale(domain=[0, 8000]), axis=alt.Axis(tickCount=4, labelFontSize=14, titleFontSize=14))
    tip = [alt.Tooltip("series:N", title=" "), alt.Tooltip("at:N", title=T["time"]), alt.Tooltip("v:Q", title=T["axis"], format=",.0f")]
    line = alt.Chart(lines).encode(x=x, y=y, color=color, tooltip=tip)
    past = line.transform_filter(alt.datum.series == T["actual"])
    spot = alt.Chart(point)
    return (spot.mark_rule(color="#c3c7cf", strokeWidth=1).encode(x=x)
            + line.transform_filter(alt.datum.series == T["normal"]).mark_line(strokeWidth=2, strokeDash=[6, 4], point=alt.OverlayMarkDef(size=60, opacity=0))
            + past.transform_filter(alt.datum.hour < hour).mark_line(strokeWidth=2, point=alt.OverlayMarkDef(size=30))
            # Faded: not known when the forecast was issued.
            + past.transform_filter(alt.datum.hour >= hour).mark_line(strokeWidth=2, opacity=0.4, point=alt.OverlayMarkDef(size=30, opacity=0.4))
            + spot.mark_rule(strokeWidth=10, color=BAND).encode(x=x, y=alt.Y("lo:Q", title=T["axis"]), y2="hi:Q")
            + spot.mark_point(size=170, filled=True, opacity=1).encode(x=x, y=y, color=color, tooltip=tip)
            + spot.mark_text(dy=-14, fontSize=15, fontWeight="bold", color=INK).encode(
                x=x, y=alt.Y("hi:Q", title=T["axis"]), text=alt.Text("at:N"))).properties(height=280)


def show_forecast():
    """The main card: the forecast, its range and any reliability warning."""
    st.markdown(heading)
    if result["status"] == "suspect_input":
        st.error(T["suspect_body"], title=T["suspect"], icon=":material/error:")
    st.metric(f"{T['forecast']} ({T['unit']})", f"{p:,.0f}", delta=T[verdict] if verdict else None,
              delta_color="off", delta_arrow=ARROWS.get(verdict, "off"))
    st.caption(T["forecast_note"])
    st.markdown(f"**{T['range']}**")
    st.altair_chart(range_chart(p, lo, hi), width="stretch", alt=T["range_alt"].format(p=p, lo=lo, hi=hi))
    st.write(T["range_note"])
    st.write(T["allow"].format(w=hi - p, r=100 * (hi - p) / max(p, 1)))
    st.caption(T["coverage"].format(all=100 * product["interval"]["coverage"]))
    if hi - p > p / 2:
        st.info(T["wide"])
    checks = [("weak_month", product["by_month"][f"{target:%Y-%m}"]), ("weak_hour", product["by_hour"][str(hour)])]
    if calendar["holiday"]:
        checks.append(("weak_holiday", product["by_federal_holiday"]["1"]))
    weak = [T[k].format(c=100 * m["coverage"]) for k, m in checks if m["coverage"] < WEAK]
    if weak:
        st.warning(T["weak_body"].format(items=", ".join(weak)), title=T["weak"], icon=":material/warning:")


def show_comparison():
    st.markdown(f"#### {T['compare']}")
    if not verdict:
        st.info(T["no_normal"])
        return
    gap = p - now["normal"]
    percent = 100 * gap / now["normal"]
    icon = {"higher": "arrow_upward", "lower": "arrow_downward", "typical": "drag_handle"}[verdict]
    detail = T["same" if abs(percent) < 0.5 else "more" if gap > 0 else "less"].format(d=abs(gap), r=percent)
    st.markdown(f"### :material/{icon}: {T[verdict]}")
    st.write(detail)
    st.altair_chart(compare_chart(p, now["normal"]), width="stretch", alt=f"{T[verdict]}. {detail.replace('**', '')}")
    st.caption(T["usual"].format(a=now["low"], b=now["high"]))
    if verdict != "typical" and lo <= now["normal"] <= hi:
        st.caption(T["unsure"])


def show_day():
    # The toggle stays on the left: the chart's own toolbar covers the right corner.
    with st.container(horizontal=True, vertical_alignment="center", gap="medium"):
        st.markdown(f"#### {T['chart']}", width="content")
        reveal = st.toggle(T["reveal"], key="reveal")
    st.altair_chart(day_chart(hour, p, lo, hi, normal["normal"], volume.reindex(hours) if reveal else None),
                    width="stretch", alt=T["range_alt"].format(p=p, lo=lo, hi=hi))
    st.caption(T["chart_note"].format(d=day_type))
    if reveal:
        if target in volume.index:
            actual = volume[target]
            st.write(T["was"].format(a=actual, where=T["in"] if lo <= actual <= hi else T["out"]))
        else:
            st.write(T["no_actual"])
        st.caption(T["reveal_note"].format(h=hour))


def show_evidence():
    st.write(T["table"].format(n=evidence["samples"], m=NAMES[forecaster.name],
                               b=NAMES[min(evidence["models"], key=lambda n: evidence["models"][n]["point"]["mae"])]))
    rows = [[NAMES[n], round(m["point"]["mae"]), round(m["point"]["rmse"]),
             round(100 * m["interval"]["coverage"], 1), round(m["interval"]["mean_width"])]
            for n, m in evidence["models"].items()]
    st.dataframe(pd.DataFrame(rows, columns=T["cols"]), hide_index=True, width="stretch", alt=T["evidence"])
    spots = [(f"{T['months'][int(k[5:]) - 1]} {k[:4]}", v) for k, v in product["by_month"].items()]
    spots += [(T["weak_day"], product["by_federal_holiday"]["1"])]
    spots += [(f"{int(k):02d}:00", v) for k, v in product["by_hour"].items()]
    st.write(T["weak_list"].format(items=", ".join(f"{k} {100 * v['coverage']:.0f}%" for k, v in spots if v["coverage"] < WEAK)))
    st.write(T["month"])
    months = pd.DataFrame([(k, round(100 * v["coverage"], 1)) for k, v in product["by_month"].items()], columns=["month", "c"])
    bars = alt.Chart(months).mark_bar(color=FORECAST, size=20, cornerRadiusEnd=4).encode(
        x=alt.X("month:N", title=None, axis=alt.Axis(labelAngle=-45)),
        y=alt.Y("c:Q", title="%", scale=alt.Scale(domain=[0, 100])), tooltip=["month", "c"])
    labels = bars.mark_text(dy=12, fontSize=11, color="white").encode(text=alt.Text("c:Q", format=".0f"))
    st.altair_chart(bars + labels + alt.Chart(pd.DataFrame({"t": [90]})).mark_rule(strokeDash=[4, 4], color="gray").encode(y="t:Q"),
                    width="stretch", alt=T["month"])
    st.write(T["inputs"])


def show_carbon():
    """A calculator on assumed inputs. It never reads the forecast."""
    st.warning(T["carbon_note"], icon=":material/calculate:")
    st.write(T["carbon_ask"])
    with st.container().grid(5, min_column_width=150, gap="small"):
        counts = {kind: st.number_input(T[kind], 0, 1_000_000, n, step=10, key=f"n_{kind}")
                  for kind, n in carbon.DEFAULT_COUNTS.items()}
        km = st.number_input(T["km"], 0.1, 100.0, carbon.DEFAULT_KM, step=0.5, format="%.1f", key="km")
    result = carbon.scenario(counts, km)
    with st.container().grid(3, min_column_width=150, gap="small"):
        for name, by_type in result.items():
            total = sum(by_type.values())
            st.metric(T["case"].format(name=T[f"{name}_case"], km=km * carbon.SPREAD[name]),
                      T["kg"].format(v=f"{total:,.0f}" if total >= 10 else f"{total:.1f}"))
    rows = [[T[kind], round(carbon.grams_per_km(kind), 1), round(kg, 1)] for kind, kg in result["base"].items()]
    st.dataframe(pd.DataFrame(rows, columns=T["carbon_cols"]), hide_index=True, width="stretch", alt=T["carbon"])
    st.markdown(T["carbon_how"])
    st.caption(f"[{T['carbon_source']}]({carbon.SOURCE})")


start, end = data.bounds("test")
if "day" not in st.session_state:
    st.session_state.update(day=pd.Timestamp("2018-05-15").date(), hour=8)

# A larger handle and time label, so the slider is easy to use with a finger.
st.html("""<style>
.st-key-hour [data-rac]:has(> [data-testid="stSliderThumbValue"]) {width: 1.75rem; height: 1.75rem}
.st-key-hour [data-testid="stSliderThumbValue"] {transform: translateY(-0.5rem)}
.st-key-hour [data-testid="stSliderThumbValue"] p {font-size: 1.25rem; font-weight: 700}
.st-key-hour [data-testid="stWidgetLabel"] {margin-bottom: 1.5rem}
.st-key-presets button {min-height: 2.75rem; padding-inline: 0.25rem}
</style>""")
page = st.container(horizontal_alignment="center").container(width=1160)

with page.container(horizontal=True, horizontal_alignment="distribute", vertical_alignment="center"):
    with st.container(width="content", gap=None):
        st.title("DeepTraffic", width="content")
        intro = st.empty()
    T = TEXT[st.segmented_control("ภาษา / Language", list(TEXT), default="ไทย", required=True, key="language", label_visibility="collapsed")]
intro.caption(T["intro"], width="content")
page.warning(T["notice"], icon=":material/history:")

# Two rows of cards on a wide screen. On a phone they stack in reading order:
# time, forecast, comparison, day chart.
side, main = page.columns([1, 2])
with side.container(border=True, height="stretch"):
    day = st.date_input(T["date"], min_value=start.date(), max_value=(end - pd.Timedelta(days=1)).date(),
                        key="day", format="DD/MM/YYYY")
    hour = st.slider(T["hour"], 0, 23, step=1, format="%02d:00", key="hour")
    presets = st.container(key="presets").grid(4, min_column_width=44, gap="xsmall")
    for name, preset in PRESETS.items():
        presets.button(T[name], on_click=lambda h=preset: st.session_state.update(hour=h), key=name, width="stretch")

target = pd.Timestamp(day) + pd.Timedelta(hours=hour)
hours = pd.date_range(day, periods=24, freq="h")
when = T["selected"].format(d=target.day, m=T["months"][target.month - 1], y=target.year, h=hour)

with main.container(border=True, height="stretch"), st.skeleton(height=360), st.container(gap="xsmall"):
    try:
        if not (DEFAULT_CSV.is_file() and MODELS.is_file()):
            with st.spinner(T["preparing"]):
                prepare()
    except Exception:
        logging.getLogger("deeptraffic").exception("first-start setup failed")
        st.error(T["setup_body"], title=T["failed"], icon=":material/error:")
        st.stop()
    try:
        with st.spinner(T["loading"]):
            volume, forecaster, reference, evidence = load()
            result = forecaster.forecast(volume, target)
            calendar = features.build_features(volume[volume.index < target], [target]).iloc[0]
            normal = reference.normal(hours)
    except Exception:  # the reader gets a plain message, the server log gets the cause
        logging.getLogger("deeptraffic").exception("forecast failed for %s", target)
        st.error(T["failed_body"], title=T["failed"], icon=":material/error:")
        st.stop()

    product = evidence["models"][forecaster.name]
    kind = "off" if calendar["weekday"] >= 5 or calendar["holiday"] else "work"
    day_type, heading = T[kind], f"#### {when} · {T[kind + '_one']}"
    issued = result["status"] != "unavailable"
    if issued:
        p, lo, hi, now = result["forecast"], result["low"], result["high"], normal.loc[target]
        verdict = level(p, now) if pd.notna(now["normal"]) else None
        show_forecast()
    else:
        st.markdown(heading)
        st.error(T["why"].format(m=", ".join(f"{t:%d/%m/%Y %H:%M}" for t in result["missing"])),
                 title=T["unavailable"], icon=":material/block:")

if issued:
    side, main = page.columns([1, 2])
    with side.container(border=True, height="stretch"):
        show_comparison()
    with main.container(border=True, height="stretch"):
        show_day()
    with page.expander(T["explain"]):
        at_hour = product["by_hour"][str(hour)]
        st.markdown(T["explain_range"].format(h=hour, c=100 * at_hour["coverage"],
                                              n=at_hour["n"], all=100 * product["interval"]["coverage"]))
        if verdict:
            st.write(T["source"].format(h=hour, d=day_type, n=now["n"]))

scenario = page.expander(T["carbon"], key="carbon", on_change="rerun")
if scenario.open:
    with scenario:
        show_carbon()
# Built only when open, so moving the slider stays quick.
details = page.expander(T["evidence"], key="evidence", on_change="rerun")
if details.open:
    with details:
        show_evidence()
with page.expander(T["limits"]):
    st.markdown(T["limits_text"])
    st.markdown(T["data_text"].format(n=evidence["forecast_unavailable_hours"]))
    st.caption(f"{T['data']}: Hogue, J. (2019), Metro Interstate Traffic Volume, UCI Machine Learning Repository, CC BY 4.0.")
