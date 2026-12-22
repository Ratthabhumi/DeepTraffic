"""DeepTraffic replay: explore forecasts for the held-out test year.

    streamlit run app.py
"""

import json

import altair as alt
import pandas as pd
import streamlit as st

from deeptraffic import data, features
from deeptraffic.calibrate import MODELS
from deeptraffic.forecast import Forecaster
from deeptraffic.reference import Reference, level
from deeptraffic.select import ROOT
from scripts.audit_dataset import DEFAULT_CSV

LABEL = "Historical US I-94 benchmark data — not live KMITL traffic."
WEAK = 0.87  # warn where measured coverage fell clearly below the 90% target
FORECAST, ACTUAL, NORMAL, BAND, INK = "#1f6fd1", "#d9541e", "#6b7280", "#a9c9f2", "#31333f"
PRESETS = {"morning": 8, "midday": 12, "evening": 17, "night": 22}
NAMES = {"historical_average": "Historical average", "last_week": "Same hour last week",
         "xgboost": "XGBoost", "fcnn": "FCNN (PyTorch)"}

TEXT = {
    "ไทย": {
        "notice": "**ข้อมูลย้อนหลังของทางหลวง I-94 ในสหรัฐฯ ปี 2017–2018** ไม่ใช่ข้อมูลสด และใช้วางแผนเดินทางแถวลาดกระบังไม่ได้",
        "intro": "เลื่อนเวลาเพื่อดูว่าระบบคาดว่าจะมีรถกี่คัน และมากหรือน้อยกว่าปกติ",
        "date": "วันที่", "hour": "เลื่อนเพื่อเลือกเวลา",
        "morning": "เช้า", "midday": "กลางวัน", "evening": "เย็น", "night": "กลางคืน",
        "selected": "เวลา {t:%H:%M} น. วันที่ {t:%d/%m/%Y}",
        "forecast": "จำนวนรถที่คาดการณ์", "unit": "คัน/ชม.",
        "forecast_note": "ค่าที่โมเดลประเมินล่วงหน้า 1 ชั่วโมง ไม่ใช่จำนวนที่นับได้จริง",
        "range": "จำนวนจริงอาจเป็นเท่าไร", "low": "ขอบล่าง", "high": "ขอบบน", "point": "คาดการณ์",
        "range_alt": "คาดการณ์ {p:,.0f} คัน ช่วงที่ค่าจริงอาจอยู่ {lo:,.0f} ถึง {hi:,.0f} คัน",
        "range_note": "**ค่าจริงอาจอยู่ในช่วงนี้ แต่ไม่จำเป็นต้องอยู่ในช่วงทุกครั้ง** ช่วงนี้เผื่อไว้ราว ±{w:,.0f} คัน หรือ {r:.0f}% ของค่าคาดการณ์",
        "coverage": "จากการทดสอบย้อนหลัง ช่วงลักษณะนี้ครอบคลุมค่าจริงประมาณ {all:.0f}% ของตัวอย่างทั้งหมด "
                    "เฉพาะเวลา {h:02d}:00 น. ครอบคลุม {c:.0f}% (จาก {n} ครั้ง) เป็นผลในอดีต ไม่ใช่การรับประกันสำหรับครั้งนี้",
        "wide": "ช่วงนี้กว้างมากเมื่อเทียบกับค่าคาดการณ์ ควรใช้ตัวเลขนี้อย่างระมัดระวัง",
        "weak": "ช่วงคาดการณ์นี้พลาดบ่อยกว่าที่ตั้งเป้าไว้", "weak_body": "ผลทดสอบทั้งปีพบว่า {items} ซึ่งต่ำกว่าเป้าหมาย 90% (รู้จากการดูย้อนหลัง)",
        "weak_month": "เดือนนี้ครอบคลุมค่าจริงเพียง {c:.0f}%", "weak_hour": "เวลานี้ครอบคลุมค่าจริงเพียง {c:.0f}%",
        "weak_holiday": "วันหยุดราชการสหรัฐฯ ครอบคลุมค่าจริงเพียง {c:.0f}%",
        "compare": "มากหรือน้อยกว่าปกติ", "normal": "ค่าปกติ",
        "higher": "มากกว่าปกติ", "lower": "น้อยกว่าปกติ", "typical": "ใกล้เคียงปกติ",
        "more": "คาดว่ามากกว่าค่าปกติ {d:,.0f} คัน ({r:+.0f}%)", "less": "คาดว่าน้อยกว่าค่าปกติ {d:,.0f} คัน ({r:+.0f}%)",
        "usual": "ตามปกติเวลานี้มักมีรถราว {a:,.0f}–{b:,.0f} คัน",
        "same": "คาดว่าแทบไม่ต่างจากค่าปกติ (ต่างกัน {d:,.0f} คัน)",
        "unsure": "แต่ค่าปกติยังอยู่ในช่วงที่เป็นไปได้ จำนวนจริงจึงอาจไม่ต่างจากปกติ",
        "source": "ค่าอ้างอิงจากข้อมูลฝึกในช่วงเวลาเดียวกัน: ค่ากลาง (median) ของเวลา {h:02d}:00 น. ใน{d} {n:.0f} วัน ช่วง ต.ค. 2012 ถึง มี.ค. 2016 ช่วงที่มักพบคือครึ่งกลางของวันเหล่านั้น",
        "work": "วันทำงาน", "off": "วันหยุด", "no_normal": "ข้อมูลอ้างอิงของเวลานี้มีไม่พอ จึงไม่แสดงการเปรียบเทียบ",
        "chart": "ภาพรวมทั้งวัน", "actual": "ค่าจริงย้อนหลัง", "axis": "คันต่อชั่วโมง", "time": "เวลา",
        "chart_note": "เส้นประคือปริมาณรถปกติของ{d}แต่ละชั่วโมง จุดสีน้ำเงินคือค่าที่คาดการณ์ของเวลาที่เลือก ขีดตั้งคือช่วงที่ค่าจริงอาจอยู่",
        "reveal": "แสดงค่าจริงย้อนหลัง",
        "reveal_note": "เส้นสีส้มคือจำนวนรถที่นับได้จริงในอดีต ส่วนที่จางคือค่าตั้งแต่เวลา {h:02d}:00 น. เป็นต้นไป ซึ่งยังไม่มีให้ใช้ตอนที่ออกค่าคาดการณ์นี้",
        "was": "จำนวนจริงของเวลานี้คือ **{a:,.0f} คัน** ซึ่ง{where}ช่วงที่คาดไว้", "in": "อยู่ใน", "out": "อยู่นอก",
        "no_actual": "ไม่มีบันทึกจำนวนจริงของเวลานี้",
        "unavailable": "ไม่มีค่าคาดการณ์สำหรับเวลานี้",
        "why": "ข้อมูลที่ต้องใช้ขาดหายไป: {m} ระบบไม่เดาตัวเลขแทน ลองเลื่อนไปเวลาอื่น",
        "suspect": "ไม่ควรเชื่อค่าคาดการณ์นี้", "suspect_body": "ข้อมูลที่ใช้มีค่าต่ำผิดปกติ (น้อยกว่า 50 คัน) เซนเซอร์อาจมีปัญหา",
        "evidence": "ผลการทดสอบ", "month": "สัดส่วนที่ช่วงคาดการณ์ครอบคลุมค่าจริง แยกตามเดือน (เป้าหมาย 90%)",
        "table": "ทดสอบกับข้อมูล ต.ค. 2017 ถึง ก.ย. 2018 จำนวน {n:,} ชั่วโมง โดยเปิดชุดทดสอบครั้งเดียว ระบบนี้ใช้ {m} ซึ่งเลือกจากผล validation ก่อนเปิดชุดทดสอบ แม้ {b} จะคลาดเคลื่อนน้อยที่สุดในชุดทดสอบ",
        "cols": ["โมเดล", "คลาดเคลื่อนเฉลี่ย (MAE)", "RMSE", "ครอบคลุมจริง (%)", "ความกว้างช่วงเฉลี่ย"],
        "inputs": "แต่ละค่าคาดการณ์ใช้จำนวนรถของ 1 ชั่วโมงก่อน เวลาเดียวกันเมื่อวาน และเวลาเดียวกันสัปดาห์ก่อน ร่วมกับปฏิทิน",
        "limits": "ข้อจำกัด",
        "limits_text": "- ข้อมูลมาจากจุดเดียว ทิศทางเดียว บนทางหลวงสหรัฐฯ ใช้แทน KMITL หรือลาดกระบังไม่ได้\n"
                       "- บอกได้แค่จำนวนรถต่อชั่วโมง ไม่ได้บอกเวลาเดินทางหรือเส้นทางที่ควรไป\n"
                       "- โมเดลไม่รู้เรื่องอุบัติเหตุ งานก่อสร้าง หรือสภาพอากาศ",
        "data": "ที่มาข้อมูล",
    },
    "English": {
        "notice": "**Past data from the I-94 highway in the US, 2017–2018.** It is not live and cannot be used to plan a trip around Lat Krabang.",
        "intro": "Move the time to see how many vehicles the system expects, and whether that is more or less than normal.",
        "date": "Date", "hour": "Slide to choose a time",
        "morning": "Morning", "midday": "Midday", "evening": "Evening", "night": "Night",
        "selected": "{t:%H:%M} on {t:%d %b %Y}",
        "forecast": "Expected number of vehicles", "unit": "vehicles/h",
        "forecast_note": "The model's estimate, made one hour ahead. It is not a count.",
        "range": "What could the real number be?", "low": "Lower", "high": "Upper", "point": "Forecast",
        "range_alt": "Forecast {p:,.0f} vehicles. The real number may be between {lo:,.0f} and {hi:,.0f}.",
        "range_note": "**The real number may be in this range, but it will not be every time.** The range allows about ±{w:,.0f} vehicles, or {r:.0f}% of the forecast.",
        "coverage": "In a test on past data, ranges like this contained the real number about {all:.0f}% of the time. "
                    "At {h:02d}:00 it was {c:.0f}% (of {n} cases). This is a past result, not a guarantee for this forecast.",
        "wide": "This range is very wide compared with the forecast. Treat the number with caution.",
        "weak": "This range misses more often than intended", "weak_body": "In the one-year test, {items}, below the 90% target (known only in hindsight).",
        "weak_month": "ranges in this month contained the real number only {c:.0f}% of the time",
        "weak_hour": "ranges at this hour contained the real number only {c:.0f}% of the time",
        "weak_holiday": "ranges on US federal holidays contained the real number only {c:.0f}% of the time",
        "compare": "More or less than normal?", "normal": "Normal",
        "higher": "More than normal", "lower": "Less than normal", "typical": "Close to normal",
        "more": "Forecast is {d:,.0f} vehicles above normal ({r:+.0f}%)", "less": "Forecast is {d:,.0f} vehicles below normal ({r:+.0f}%)",
        "usual": "There are usually about {a:,.0f}–{b:,.0f} vehicles at this time",
        "same": "Forecast is almost the same as normal ({d:,.0f} vehicles apart)",
        "unsure": "The normal value is still inside the possible range, so the real number may not differ from normal.",
        "source": "Reference from training data at the same time: the median at {h:02d}:00 over {n:.0f} {d}, October 2012 to March 2016. The usual range is the middle half of those days.",
        "work": "workdays", "off": "days off", "no_normal": "There is too little reference data for this time, so no comparison is shown.",
        "chart": "The whole day", "actual": "Past actual", "axis": "Vehicles per hour", "time": "Time",
        "chart_note": "The dashed line is normal traffic for each hour on {d}. The blue dot is the forecast for the chosen time, and the bar through it is where the real number may be.",
        "reveal": "Show past actual values",
        "reveal_note": "The orange line is what was really counted in the past. The faded part, from {h:02d}:00 onward, was not available when this forecast was issued.",
        "was": "The real number at this time was **{a:,.0f} vehicles**, {where} the range.", "in": "inside", "out": "outside",
        "no_actual": "The real number for this time was not recorded.",
        "unavailable": "No forecast for this time",
        "why": "Required data is missing: {m}. The system shows no number instead of guessing. Try another time.",
        "suspect": "Do not rely on this forecast", "suspect_body": "One of the readings used is unusually low (under 50 vehicles). The sensor may be faulty.",
        "evidence": "Test results", "month": "Share of ranges that contained the real number, by month (target 90%)",
        "table": "Tested once on {n:,} hours from October 2017 to September 2018. This app uses {m}, chosen on validation data before the test. {b} had the lowest test error.",
        "cols": ["Model", "Mean error (MAE)", "RMSE", "Actual coverage (%)", "Mean range width"],
        "inputs": "Each forecast uses the volume one hour, one day and one week earlier, plus the calendar.",
        "limits": "Limitations",
        "limits_text": "- One direction at one US highway station. It does not represent KMITL or Lat Krabang.\n"
                       "- It gives vehicles per hour only, not travel time or which route to take.\n"
                       "- The model knows nothing about crashes, roadworks or weather.",
        "data": "Data source",
    },
}

st.set_page_config(page_title="DeepTraffic: traffic forecast replay", layout="centered")
if not DEFAULT_CSV.is_file() or not MODELS.is_file() or not (ROOT / "results" / "test.json").is_file():
    st.error("Dataset or model not found. Follow the setup steps in README.md first.")
    st.stop()


@st.cache_resource
def load():
    return (data.load_volume("test"), Forecaster(), Reference(data.load_volume("train")),
            json.loads((ROOT / "results" / "test.json").read_text(encoding="utf-8")))


def range_chart(p, lo, hi):
    """The interval on an axis that starts at zero, so its width is honest."""
    frame = pd.DataFrame({"p": [p], "lo": [lo], "hi": [hi], "zero": [0], "end": [hi * 1.35]})
    base = alt.Chart(frame)
    x = lambda field: alt.X(f"{field}:Q", title=None, axis=None, scale=alt.Scale(domain=[0, hi * 1.35], nice=False))
    words = lambda field, text, **mark: base.mark_text(fontSize=15, color=INK, **mark).encode(
        x=x(field), y=alt.value(55), text=alt.value(text))
    return (base.mark_rule(color="#d5d8de", strokeWidth=4, strokeCap="round").encode(x=x("zero"), x2="end:Q", y=alt.value(55))
            + base.mark_rule(color=BAND, strokeWidth=22).encode(x=x("lo"), x2="hi:Q", y=alt.value(55))
            + base.mark_point(size=260, filled=True, color=FORECAST, opacity=1, stroke="white", strokeWidth=2).encode(x=x("p"), y=alt.value(55))
            + words("p", f"{T['point']} {p:,.0f}", dy=-26, fontWeight="bold")
            # A bound near zero has no room on its left, so its label starts at the bound.
            + words("lo", f"{T['low']} {lo:,.0f}", dy=28, **({"align": "right", "dx": 12} if lo > 0.42 * hi else {"align": "left", "dx": 0}))
            + words("hi", f"{T['high']} {hi:,.0f}", dy=28, align="left", dx=-12)).properties(height=105)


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
                      legend=alt.Legend(title=None, orient="top", columns=2, labelFontSize=14, symbolType="circle"))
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
                x=x, y=alt.Y("hi:Q", title=T["axis"]), text=alt.Text("at:N"))).properties(height=300)


volume, forecaster, reference, evidence = load()
start, end = data.bounds("test")
product = evidence["models"][forecaster.name]

left, right = st.columns([3, 1], vertical_alignment="center")
left.title("DeepTraffic")
T = TEXT[right.radio("Language", list(TEXT), horizontal=True, label_visibility="collapsed")]
st.warning(f"{T['notice']}\n\n{LABEL}", icon=":material/history:")
st.write(T["intro"])

if "day" not in st.session_state:
    st.session_state.update(day=pd.Timestamp("2018-05-15").date(), hour=8)
day = st.date_input(T["date"], min_value=start.date(), max_value=(end - pd.Timedelta(days=1)).date(),
                    key="day", format="DD/MM/YYYY", width=220)
# A larger handle and time label, so the slider is easy to use with a finger.
st.html("""<style>
.st-key-hour [data-rac]:has(> [data-testid="stSliderThumbValue"]) {width: 1.75rem; height: 1.75rem}
.st-key-hour [data-testid="stSliderThumbValue"] {transform: translateY(-0.5rem)}
.st-key-hour [data-testid="stSliderThumbValue"] p {font-size: 1.25rem; font-weight: 700}
.st-key-hour [data-testid="stWidgetLabel"] {margin-bottom: 1.5rem}
</style>""")
hour = st.slider(T["hour"], 0, 23, step=1, format="%02d:00", key="hour")
presets = st.grid(4, min_column_width=60, gap="xsmall")
for name, preset in PRESETS.items():
    presets.button(T[name], on_click=lambda h=preset: st.session_state.update(hour=h), key=name, width="stretch")

target = pd.Timestamp(day) + pd.Timedelta(hours=hour)
hours = pd.date_range(day, periods=24, freq="h")
result = forecaster.forecast(volume, target)
calendar = features.build_features(volume[volume.index < target], [target]).iloc[0]
day_type = T["off"] if calendar["weekday"] >= 5 or calendar["holiday"] else T["work"]
st.subheader(T["selected"].format(t=target), divider="gray")

if result["status"] == "unavailable":
    st.error(T["why"].format(m=", ".join(f"{t:%d/%m/%Y %H:%M}" for t in result["missing"])),
             title=T["unavailable"], icon=":material/block:")
else:
    p, lo, hi = result["forecast"], result["low"], result["high"]
    normal = reference.normal(hours)
    now = normal.loc[target]
    if result["status"] == "suspect_input":
        st.error(T["suspect_body"], title=T["suspect"], icon=":material/error:")

    known = pd.notna(now["normal"])
    if known:
        gap, verdict = p - now["normal"], level(p, now)
        percent = 100 * gap / now["normal"]
    st.metric(f"{T['forecast']} ({T['unit']})", f"{p:,.0f}", delta=f"{T[verdict]} ({percent:+.0f}%)" if known else None,
              delta_color="off", delta_arrow={"higher": "up", "lower": "down", "typical": "off"}[verdict] if known else "off")
    st.caption(T["forecast_note"])

    st.markdown(f"#### {T['range']}")
    st.altair_chart(range_chart(p, lo, hi), width="stretch", alt=T["range_alt"].format(p=p, lo=lo, hi=hi))
    st.write(T["range_note"].format(w=hi - p, r=100 * (hi - p) / p))
    if hi - p > p / 2:
        st.info(T["wide"])
    checks = [("weak_month", product["by_month"][f"{target:%Y-%m}"]), ("weak_hour", product["by_hour"][str(hour)])]
    if calendar["holiday"]:
        checks.append(("weak_holiday", product["by_federal_holiday"]["1"]))
    weak = [T[k].format(c=100 * m["coverage"]) for k, m in checks if m["coverage"] < WEAK]
    if weak:
        st.warning(T["weak_body"].format(items=", ".join(weak)), title=T["weak"], icon=":material/warning:")
    at_hour = product["by_hour"][str(hour)]
    st.caption(T["coverage"].format(all=100 * product["interval"]["coverage"], h=hour, c=100 * at_hour["coverage"], n=at_hour["n"]))

    st.markdown(f"#### {T['compare']}")
    if not known:
        st.info(T["no_normal"])
    else:
        icon = {"higher": "arrow_upward", "lower": "arrow_downward", "typical": "drag_handle"}[verdict]
        detail = T["same" if abs(percent) < 0.5 else "more" if gap > 0 else "less"].format(d=abs(gap), r=percent)
        st.markdown(f"### :material/{icon}: {T[verdict]}")
        st.write(f"{detail}  \n{T['usual'].format(a=now['low'], b=now['high'])}")
        st.altair_chart(compare_chart(p, now["normal"]), width="stretch", alt=f"{T[verdict]}. {detail}")
        if verdict != "typical" and lo <= now["normal"] <= hi:
            st.write(T["unsure"])
        st.caption(T["source"].format(h=hour, d=day_type, n=now["n"]))

    st.markdown(f"#### {T['chart']}")
    st.write(T["chart_note"].format(d=day_type))
    reveal = st.toggle(T["reveal"], key="reveal")
    st.altair_chart(day_chart(hour, p, lo, hi, normal["normal"], volume.reindex(hours) if reveal else None),
                    width="stretch", alt=T["range_alt"].format(p=p, lo=lo, hi=hi))
    if reveal:
        st.write(T["reveal_note"].format(h=hour))
        if target in volume.index:
            actual = volume[target]
            st.write(T["was"].format(a=actual, where=T["in"] if lo <= actual <= hi else T["out"]))
        else:
            st.write(T["no_actual"])

with st.expander(T["evidence"]):
    st.write(T["table"].format(n=evidence["samples"], m=NAMES[forecaster.name],
                               b=NAMES[min(evidence["models"], key=lambda n: evidence["models"][n]["point"]["mae"])]))
    rows = [[NAMES[n], round(m["point"]["mae"]), round(m["point"]["rmse"]),
             round(100 * m["interval"]["coverage"], 1), round(m["interval"]["mean_width"])]
            for n, m in evidence["models"].items()]
    st.dataframe(pd.DataFrame(rows, columns=T["cols"]), hide_index=True, width="stretch", alt=T["evidence"])
    st.write(T["month"])
    months = pd.DataFrame([(k, round(100 * v["coverage"], 1)) for k, v in product["by_month"].items()], columns=["month", "c"])
    bars = alt.Chart(months).mark_bar(color=FORECAST, size=22, cornerRadiusEnd=4).encode(
        x=alt.X("month:N", title=None, axis=alt.Axis(labelAngle=-45)),
        y=alt.Y("c:Q", title="%", scale=alt.Scale(domain=[0, 100])), tooltip=["month", "c"])
    labels = bars.mark_text(dy=12, fontSize=11, color="white").encode(text=alt.Text("c:Q", format=".0f"))
    st.altair_chart(bars + labels + alt.Chart(pd.DataFrame({"t": [90]})).mark_rule(strokeDash=[4, 4], color="gray").encode(y="t:Q"),
                    width="stretch", alt=T["month"])
    st.write(T["inputs"])

st.markdown(f"#### {T['limits']}")
st.markdown(T["limits_text"])
st.caption(f"{T['data']}: Hogue, J. (2019), Metro Interstate Traffic Volume, UCI Machine Learning Repository, CC BY 4.0.")
