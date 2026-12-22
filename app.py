"""DeepTraffic replay: forecast an hour of the held-out test year.

    streamlit run app.py
"""

import json

import altair as alt
import pandas as pd
import streamlit as st

from deeptraffic import data, features
from deeptraffic.calibrate import MODELS
from deeptraffic.forecast import Forecaster
from deeptraffic.select import ROOT
from scripts.audit_dataset import DEFAULT_CSV

LABEL = "Historical US I-94 benchmark data — not live KMITL traffic."
WEAK = 0.87  # warn where measured coverage fell clearly below the 90% target
BLUE, ORANGE = "#257de0", "#f47230"
NAMES = {"historical_average": "Historical average", "last_week": "Same hour last week",
         "xgboost": "XGBoost", "fcnn": "FCNN (PyTorch)"}

TEXT = {
    "ไทย": {
        "intro": "พยากรณ์จำนวนรถในอีก 1 ชั่วโมงข้างหน้า พร้อมช่วงที่ควรเผื่อไว้ โดยย้อนเล่นข้อมูลจริงในอดีตที่โมเดลไม่เคยเห็น",
        "date": "วันที่", "hour": "ชั่วโมงที่ต้องการพยากรณ์", "examples": "ตัวอย่าง",
        "rush": "เช้าวันทำงาน", "night": "กลางดึก", "gap": "ข้อมูลไม่ครบ",
        "issued": "พยากรณ์สำหรับ {t:%d/%m/%Y %H:%M} น. (เวลาท้องถิ่นสหรัฐฯ) ใช้ข้อมูลถึงชั่วโมงก่อนหน้าเท่านั้น โมเดล: {m}",
        "forecast": "ค่าพยากรณ์", "range": "ช่วงพยากรณ์ 90%", "unit": "คัน/ชม.",
        "meaning": "ค่าที่คาดคือประมาณ **{p:,.0f} คัน** แต่จำนวนจริงอาจอยู่ระหว่าง **{lo:,.0f} ถึง {hi:,.0f} คัน** "
                   "ช่วงแบบนี้ตั้งเป้าให้ครอบคลุมค่าจริง 9 ใน 10 ครั้ง และเมื่อทดสอบกับข้อมูล 1 ปีที่โมเดลไม่เคยเห็น "
                   "ช่วงเวลา {h:02d}:00 น. ครอบคลุมจริง **{c:.0f} ใน 100 ครั้ง** จึงมีโอกาสที่ค่าจริงจะหลุดออกนอกช่วง",
        "wide": "ช่วงนี้กว้างเมื่อเทียบกับค่าพยากรณ์ ควรใช้ตัวเลขนี้อย่างระมัดระวัง",
        "weak": "ควรระวังเป็นพิเศษ (สรุปย้อนหลังจากผลทดสอบทั้งปี): {items}",
        "weak_month": "เดือนนี้ช่วงครอบคลุมจริงเพียง {c:.0f}%", "weak_hour": "ชั่วโมงนี้ครอบคลุมจริงเพียง {c:.0f}%",
        "weak_holiday": "วันหยุดราชการสหรัฐฯ ครอบคลุมจริงเพียง {c:.0f}%",
        "unavailable": "ยังพยากรณ์ชั่วโมงนี้ไม่ได้",
        "why": "ระบบต้องใช้ข้อมูลจริงของชั่วโมงก่อนหน้า เวลาเดียวกันเมื่อวาน และเวลาเดียวกันสัปดาห์ก่อน แต่ไม่มีข้อมูลของ: {m} ระบบจะไม่เดาค่าแทน",
        "suspect": "ข้อมูลที่ใช้พยากรณ์มีค่าต่ำผิดปกติ (น้อยกว่า 50 คัน) เซนเซอร์อาจมีปัญหา ไม่ควรเชื่อค่าพยากรณ์นี้",
        "reveal": "เฉลยค่าจริง", "actual": "ค่าจริงคือ {a:,.0f} คัน ซึ่ง{where}ช่วงพยากรณ์", "in": "อยู่ใน", "out": "อยู่นอก",
        "no_actual": "ไม่มีข้อมูลจริงของชั่วโมงนี้", "observed": "ค่าที่วัดได้", "axis": "คันต่อชั่วโมง", "time": "เวลา",
        "evidence": "เชื่อถือได้แค่ไหน", "month": "สัดส่วนที่ช่วงครอบคลุมค่าจริง แยกตามเดือน (เป้าหมาย 90%)",
        "table": "ผลทดสอบกับข้อมูล ต.ค. 2017 ถึง ก.ย. 2018 จำนวน {n:,} ชั่วโมง โดยเปิดชุดทดสอบครั้งเดียว ระบบนี้ใช้ {m} ซึ่งเลือกจากผล validation ก่อนเปิดชุดทดสอบ แม้ {b} จะคลาดเคลื่อนน้อยที่สุดในชุดทดสอบ",
        "cols": ["โมเดล", "คลาดเคลื่อนเฉลี่ย (MAE)", "RMSE", "ครอบคลุมจริง (%)", "ความกว้างช่วงเฉลี่ย"],
        "limits": "ข้อจำกัด",
        "limits_text": "- ข้อมูลมาจากทางหลวงสหรัฐฯ จุดเดียว ทิศทางเดียว ใช้แทน KMITL หรือลาดกระบังไม่ได้\n"
                       "- เป็นข้อมูลปี 2017 ถึง 2018 ไม่ใช่ข้อมูลสด\n"
                       "- โมเดลไม่รู้เรื่องอุบัติเหตุ งานก่อสร้าง หรือสภาพอากาศ\n"
                       "- ช่วง 90% เป็นผลที่วัดจากอดีต ไม่ใช่การรับประกัน",
    },
    "English": {
        "intro": "Forecasts traffic one hour ahead, with the range to allow for. It replays real past data the model never saw.",
        "date": "Date", "hour": "Hour to forecast", "examples": "Examples",
        "rush": "Workday morning", "night": "Late night", "gap": "Missing data",
        "issued": "Forecast for {t:%d %b %Y, %H:%M} (US local time), using data up to the previous hour only. Model: {m}",
        "forecast": "Forecast", "range": "90% prediction interval", "unit": "vehicles/h",
        "meaning": "About **{p:,.0f} vehicles** are expected, but the real number could be anywhere from **{lo:,.0f} to {hi:,.0f}**. "
                   "Ranges like this aim to contain the real number 9 times in 10. In a one-year test on unseen data, "
                   "ranges for {h:02d}:00 contained it **{c:.0f} times in 100**, so a miss is possible.",
        "wide": "This range is wide compared with the forecast. Treat the number with caution.",
        "weak": "Take extra care here (known only in hindsight, from the full test year): {items}",
        "weak_month": "in this month, intervals contained the actual volume only {c:.0f}% of the time",
        "weak_hour": "at this hour, only {c:.0f}%", "weak_holiday": "on US federal holidays, only {c:.0f}%",
        "unavailable": "This hour cannot be forecast",
        "why": "The system needs the measured volume one hour, one day and one week earlier. Not recorded: {m}. It does not guess a replacement.",
        "suspect": "One of the readings used is unusually low (under 50 vehicles). The sensor may be faulty, so do not rely on this forecast.",
        "reveal": "Reveal the actual volume", "actual": "The actual volume was {a:,.0f} vehicles, {where} the interval.", "in": "inside", "out": "outside",
        "no_actual": "The actual volume for this hour was not recorded.", "observed": "Measured", "axis": "Vehicles per hour", "time": "Time",
        "evidence": "How reliable is it?", "month": "Share of intervals that contained the actual volume, by month (target 90%)",
        "table": "Tested once on {n:,} hours from October 2017 to September 2018. This app uses {m}, chosen on validation data before the test. {b} had the lowest test error.",
        "cols": ["Model", "Mean error (MAE)", "RMSE", "Actual coverage (%)", "Mean interval width"],
        "limits": "Limitations",
        "limits_text": "- One direction at one US highway station. It does not represent KMITL or Lat Krabang.\n"
                       "- Data from 2017 to 2018, not live.\n"
                       "- The model knows nothing about crashes, roadworks or weather.\n"
                       "- The 90% interval is a measured past result, not a guarantee.",
    },
}

st.set_page_config(page_title="DeepTraffic", layout="centered")
if not DEFAULT_CSV.is_file() or not MODELS.is_file() or not (ROOT / "results" / "test.json").is_file():
    st.error("Dataset or model not found. Follow the setup steps in README.md first.")
    st.stop()


@st.cache_resource
def load():
    return data.load_volume("test"), Forecaster(), json.loads((ROOT / "results" / "test.json").read_text(encoding="utf-8"))


volume, forecaster, evidence = load()
start, end = data.bounds("test")
product = evidence["models"][forecaster.name]

left, right = st.columns([3, 1], vertical_alignment="center")
left.title("DeepTraffic")
T = TEXT[right.radio("Language", list(TEXT), horizontal=True, label_visibility="collapsed")]
st.warning(LABEL)
st.write(T["intro"])


def jump(day, hour):
    st.session_state.update(day=pd.Timestamp(day).date(), hour=hour, reveal=False)


if "day" not in st.session_state:
    jump("2018-05-15", 7)
hide = lambda: st.session_state.update(reveal=False)
a, b = st.columns(2)
day = a.date_input(T["date"], min_value=start.date(), max_value=(end - pd.Timedelta(days=1)).date(), key="day", on_change=hide)
hour = b.selectbox(T["hour"], range(24), format_func=lambda h: f"{h:02d}:00", key="hour", on_change=hide)
st.caption(T["examples"])
for column, key, example in zip(st.columns(3), ("rush", "night", "gap"),
                                (("2018-05-15", 7), ("2018-05-20", 3), ("GAP", 0))):
    if example[0] == "GAP":
        grid = pd.date_range(start, end, freq="h", inclusive="left")
        gap = grid[~grid.isin(volume.index)][0] + pd.Timedelta(hours=1)
        example = (gap.date(), gap.hour)
    column.button(T[key], on_click=jump, args=example, width="stretch")

target = pd.Timestamp(day) + pd.Timedelta(hours=hour)
result = forecaster.forecast(volume, target)
st.divider()
st.caption(T["issued"].format(t=target, m=NAMES[forecaster.name]))

if result["status"] == "unavailable":
    st.error(f"**{T['unavailable']}**\n\n" + T["why"].format(m=", ".join(f"{t:%d/%m/%Y %H:%M}" for t in result["missing"])))
else:
    p, lo, hi = result["forecast"], result["low"], result["high"]
    if result["status"] == "suspect_input":
        st.error(T["suspect"])
    one, two = st.columns(2)
    one.metric(f"{T['forecast']} ({T['unit']})", f"{p:,.0f}")
    two.metric(f"{T['range']} ({T['unit']})", f"{lo:,.0f} – {hi:,.0f}")
    st.write(T["meaning"].format(p=p, lo=lo, hi=hi, h=hour, c=100 * product["by_hour"][str(hour)]["coverage"]))
    checks = [("weak_month", product["by_month"][f"{target:%Y-%m}"]), ("weak_hour", product["by_hour"][str(hour)])]
    if features.build_features(volume, [target])["holiday"].iloc[0]:
        checks.append(("weak_holiday", product["by_federal_holiday"]["1"]))
    weak = [T[k].format(c=100 * m["coverage"]) for k, m in checks if m["coverage"] < WEAK]
    if weak:
        st.warning(T["weak"].format(items=", ".join(weak)))
    if hi - lo > p:
        st.info(T["wide"])

    reveal = st.toggle(T["reveal"], key="reveal")
    past = volume[(volume.index >= target - pd.Timedelta(hours=24)) & (volume.index < target)]
    # Reindexing leaves missing hours as breaks in the line instead of joining them.
    past = past.reindex(pd.date_range(target - pd.Timedelta(hours=24), target, freq="h", inclusive="left"))
    history = pd.DataFrame({"time": past.index, "v": past.to_numpy(), "series": T["observed"]})
    point = pd.DataFrame({"time": [target], "v": [p], "lo": [lo], "hi": [hi], "series": T["forecast"]})
    if reveal and target in volume.index:
        history = pd.concat([history, pd.DataFrame({"time": [target], "v": [volume[target]], "series": T["observed"]})])
    color = alt.Color("series:N", scale=alt.Scale(domain=[T["observed"], T["forecast"]], range=[BLUE, ORANGE]),
                      legend=alt.Legend(title=None, orient="top"))
    tip = [alt.Tooltip("time:T", title=T["time"], format="%d/%m %H:%M"), alt.Tooltip("v:Q", title=T["axis"], format=",.0f")]
    x = alt.X("time:T", title=None, axis=alt.Axis(format="%H:%M", grid=False))
    y = alt.Y("v:Q", title=T["axis"], scale=alt.Scale(zero=True))
    st.altair_chart(
        alt.Chart(point).mark_rule(strokeWidth=6, opacity=0.35).encode(x=x, y=alt.Y("lo:Q", title=T["axis"]), y2="hi:Q", color=color)
        + alt.Chart(history).mark_line(strokeWidth=2, point=alt.OverlayMarkDef(size=30)).encode(x=x, y=y, color=color, tooltip=tip)
        + alt.Chart(point).mark_point(size=110, filled=True, shape="diamond", opacity=1).encode(x=x, y=y, color=color, tooltip=tip),
        width="stretch")
    if reveal:
        if target in volume.index:
            actual = volume[target]
            st.write(T["actual"].format(a=actual, where=T["in"] if lo <= actual <= hi else T["out"]))
        else:
            st.write(T["no_actual"])

with st.expander(T["evidence"]):
    st.write(T["table"].format(n=evidence["samples"], m=NAMES[forecaster.name],
                               b=NAMES[min(evidence["models"], key=lambda n: evidence["models"][n]["point"]["mae"])]))
    rows = [[NAMES[n], round(m["point"]["mae"]), round(m["point"]["rmse"]),
             round(100 * m["interval"]["coverage"], 1), round(m["interval"]["mean_width"])]
            for n, m in evidence["models"].items()]
    st.dataframe(pd.DataFrame(rows, columns=T["cols"]), hide_index=True, width="stretch")
    st.write(T["month"])
    months = pd.DataFrame([(k, round(100 * v["coverage"], 1)) for k, v in product["by_month"].items()], columns=["month", "c"])
    bars = alt.Chart(months).mark_bar(color=BLUE, size=22, cornerRadiusEnd=4).encode(
        x=alt.X("month:N", title=None, axis=alt.Axis(labelAngle=-45)),
        y=alt.Y("c:Q", title="%", scale=alt.Scale(domain=[0, 100])), tooltip=["month", "c"])
    labels = bars.mark_text(dy=12, fontSize=11, color="white").encode(text=alt.Text("c:Q", format=".0f"))
    st.altair_chart(bars + labels + alt.Chart(pd.DataFrame({"t": [90]})).mark_rule(strokeDash=[4, 4], color="gray").encode(y="t:Q"),
                    width="stretch")
with st.expander(T["limits"], expanded=True):
    st.markdown(T["limits_text"])
st.caption("Data: Hogue, J. (2019), Metro Interstate Traffic Volume, UCI Machine Learning Repository, CC BY 4.0.")
