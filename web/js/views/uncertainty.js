import { C, chart, hourLines, hover, legend, scale } from "../charts.js";
import { MODEL_NAMES } from "../engine.js";
import { L, clock, fill, h, int, modelName, monthName, pct, s, tabs } from "../ui.js";
import { nextBand } from "../panel.js";
import { yearMap } from "../yearmap.js";

const WEAK = 0.87;

/** @param {any} app */
export function uncertainty(app) {
  const { engine, evidence } = app;
  const [from, to] = engine.test;
  let model = engine.product, by = "month", measure = "width";
  const headline = h("p", { class: "lede" }), map = h("div", {}), coverage = h("div", { class: "stack" }), weak = h("div", { class: "stack" }), width = h("div", { class: "stack" });

  const groups = () => {
    const m = evidence.test.models[model];
    return {
      month: Object.entries(m.by_month).map(([k, v]) => [monthName(k), v]),
      hour: Array.from({ length: 24 }, (_, i) => [clock(i), m.by_hour[i]]),
      kind: [[L("Workdays", "วันทำงาน"), m.by_day_type.workday], [L("Days off", "วันหยุด"), m.by_day_type.day_off], [L("US holidays", "วันหยุดราชการสหรัฐฯ"), m.by_federal_holiday["1"]],
        [L("Light traffic", "รถน้อย"), m.by_forecast_regime.low_under_1500], [L("Medium traffic", "รถปานกลาง"), m.by_forecast_regime.medium_1500_4500], [L("Heavy traffic", "รถมาก"), m.by_forecast_regime.high_over_4500]].filter(([, v]) => v),
    };
  };

  function drawCoverage() {
    const rows = /** @type {[string, any][]} */ (groups()[by]);
    const rolling = by === "month" && model === engine.product ? Object.values(evidence.test.rolling_recalibration_diagnostic.coverage_by_month) : null;
    let g = { x0: 0, step: 1, y: (/** @type {number} */ v) => v };
    const plot = chart((w) => {
      const left = 46, height = 330, top = 14, bottom = height - (by === "kind" && w < 720 ? 58 : 32), step = (w - left) / rows.length;
      const y = scale(0.7, 1, bottom, top);
      g = { x0: left, step, y };
      const skip = Math.ceil((by === "hour" ? 48 : 54) / step);
      return s("svg", { width: w, height, role: "img", "aria-label": rows.map(([k, v]) => `${k}: ${pct(v.coverage, 1)}`).join("; ") },
        [0.7, 0.8, 0.9, 1].map((v) => [s("line", { x1: left, x2: w, y1: y(v), y2: y(v), stroke: v === 0.9 ? C.ink : C.rule, "stroke-dasharray": v === 0.9 ? "5 5" : null }), s("text", { x: left - 8, y: y(v) + 5, "text-anchor": "end" }, pct(v))]),
        rows.map(([label, v], i) => {
          const cx = left + (i + 0.5) * step, bad = v.coverage < WEAK;
          const words = by === "kind" && w < 720 ? label.split(" ") : [label];
          return [
            s("line", { x1: cx, x2: cx, y1: y(0.9), y2: y(v.coverage), stroke: bad ? C.red : C.royal, "stroke-width": Math.min(14, step * 0.45) }),
            bad ? s("rect", { x: cx - 7, y: y(v.coverage) - 7, width: 14, height: 14, fill: C.red }) : s("circle", { cx, cy: y(v.coverage), r: 7, fill: C.royal }),
            rolling && s("circle", { cx, cy: y(rolling[i]), r: 5, fill: C.white, stroke: C.ink, "stroke-width": 2 }),
            (by === "kind" || i % skip === 0) && words.map((word, line) => s("text", { x: cx, y: bottom + 22 + line * 15, "text-anchor": "middle", class: by === "kind" && w < 720 ? "small" : null }, word)),
          ];
        }));
    });
    hover(plot, (px) => {
      const i = Math.floor((px - g.x0) / g.step);
      if (!rows[i]) return null;
      const [label, v] = rows[i];
      return { x: g.x0 + (i + 0.5) * g.step, y: g.y(v.coverage), content: [h("b", {}, label), h("div", {}, L(`${pct(v.coverage, 1)} of ${int(v.n)} hours`, `${pct(v.coverage, 1)} จาก ${int(v.n)} ชั่วโมง`)),
        rolling && h("div", {}, L(`With newer calibration ${pct(rolling[i], 1)}`, `ปรับเทียบด้วยข้อมูลใหม่กว่า ${pct(rolling[i], 1)}`))] };
    });
    fill(coverage, legend([["dot", C.royal, L("At or near target", "ถึงหรือใกล้เป้าหมาย")], ["square", C.red, L("Below 87%", "ต่ำกว่า 87%")], ...(rolling ? [/** @type {any} */ (["dot", C.ink, L("Recalibrated every month (open circle)", "ปรับเทียบใหม่ทุกเดือน (วงกลมโปร่ง)")])] : [])]), plot,
      h("p", { class: "note" }, L("Share of real counts inside the range, against the 90% target. The axis starts at 70%.", "สัดส่วนค่าจริงที่อยู่ในช่วง เทียบกับเป้าหมาย 90% แกนเริ่มที่ 70%"),
        rolling ? L(" Using the latest 12 months of errors did not repair December or January.", " การใช้ความคลาดเคลื่อน 12 เดือนล่าสุดไม่ช่วยให้เดือน ธ.ค. และ ม.ค. ดีขึ้น") : ""));
  }

  function drawWidth() {
    const total = Array.from({ length: 24 }, () => [0, 0, 0]);
    for (let i = from; i < to; i++) {
      const f = engine.forecast(i, model);
      if (f.status === "unavailable") continue;
      const cell = total[(i - from) % 24];
      cell[0] += f.high - f.low; cell[1] += f.forecast; cell[2]++;
    }
    const relative = measure === "relative";
    const values = total.map(([w, p, n]) => (relative ? w / 2 / p : w / n));
    const top = Math.max(...values), widest = clock(values.indexOf(top));
    const stepSize = relative ? (top > 0.6 ? 0.25 : 0.1) : top > 1600 ? 500 : 300;
    const ticks = Array.from({ length: Math.ceil(top / stepSize) + 1 }, (_, i) => i * stepSize);
    fill(width, hourLines([{ name: relative ? "±" : L("Width", "กว้าง"), values, color: C.royal }], { ticks, format: relative ? (v) => pct(v) : int, label: L("Range width by hour", "ความกว้างช่วงรายชั่วโมง") }),
      h("p", { class: "note" }, relative
        ? L(`Half the range as a share of the forecast. It is largest at ${widest}. A narrow range can still be a large share when there is little traffic.`, `ครึ่งหนึ่งของความกว้างช่วงเทียบกับค่าคาดการณ์ สูงสุดเวลา ${widest} ช่วงที่แคบอาจคิดเป็นสัดส่วนมากเมื่อรถมีน้อย`)
        : L(`Average distance from the lower to the upper bound, in vehicles. It is widest at ${widest}.`, `ระยะเฉลี่ยจากขอบล่างถึงขอบบน หน่วยเป็นคัน กว้างที่สุดเวลา ${widest}`)));
  }

  function draw() {
    const g = groups();
    const subject = { fcnn: "The PyTorch network", xgboost: "XGBoost", historical_average: "The historical average", last_week: "Repeating last week" }[model];
    fill(headline, L(`The target is 90 in 100. ${subject} reached ${pct(evidence.test.models[model].interval.coverage, 1)} over the test year. That average hides hours, months and holidays where it did worse.`,
      `เป้าหมายคือ 90 ใน 100 ครั้ง ${modelName(model)} ทำได้ ${pct(evidence.test.models[model].interval.coverage, 1)} ตลอดปีทดสอบ แต่ค่าเฉลี่ยนี้บังบางเวลา บางเดือน และวันหยุดที่ทำได้แย่กว่า`));
    fill(map, yearMap(app, model));
    drawCoverage();
    drawWidth();
    const list = [...g.month, ...g.hour, ...g.kind].filter(([, v]) => v.coverage < WEAK).sort((a, b) => a[1].coverage - b[1].coverage);
    fill(weak, h("h2", { class: "title" }, L("Where to be careful", "จุดที่ต้องระวัง")),
      list.length ? h("ul", { class: "weak" }, list.map(([k, v]) => h("li", {}, h("span", {}, k), h("b", {}, pct(v.coverage, 1))))) : h("p", {}, L("No group fell below 87%.", "ไม่มีกลุ่มใดต่ำกว่า 87%")),
      h("p", { class: "note" }, L("Found after the test, in the same year being replayed, so this is hindsight.", "พบหลังการทดสอบ จากปีเดียวกับที่แสดง จึงเป็นการรู้ย้อนหลัง")));
  }
  draw();

  return [
    h("section", { class: "mist pad-end" },
      h("div", { class: "wrap head" }, h("h1", { class: "display", tabindex: -1 }, L("A range, not a promise", "เป็นช่วง ไม่ใช่คำสัญญา")), headline),
      h("div", { class: "wrap stack" }, tabs(L("Model", "โมเดล"), MODEL_NAMES.map((n) => [n, modelName(n)]), model, (v) => { model = v; draw(); }),
        legend([["square", C.sky, L("Inside the range", "อยู่ในช่วง")], ["square", C.red, L("Outside the range", "อยู่นอกช่วง")], ["square", C.white, L("No forecast or no count", "ไม่มีค่าคาดการณ์หรือค่าจริง")]]), map,
        h("p", { class: "note" }, L("Every hour of the test year, forecast again in your browser just now. Select a cell to open it.", "ทุกชั่วโมงของปีทดสอบ เพิ่งคำนวณใหม่ในเบราว์เซอร์ของคุณ เลือกช่องเพื่อเปิดดู")))),
    h("section", { class: "band" }, h("div", { class: "wrap split wide-left" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("How often the range held", "ช่วงครอบคลุมค่าจริงบ่อยแค่ไหน")),
        tabs(L("Compare by", "เทียบตาม"), [["month", L("Month", "เดือน")], ["hour", L("Hour", "เวลา")], ["kind", L("Day and traffic", "ประเภทวันและปริมาณรถ")]], by, (v) => { by = v; drawCoverage(); }, true), coverage), weak)),
    h("section", { class: "band mist" }, h("div", { class: "wrap split wide-right" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Less certain is not the same as busier", "ไม่แน่นอนมาก ไม่ได้แปลว่ารถมาก")),
        h("p", {}, L("Each hour of the day has its own range width, set by how wrong the model was at that hour in the year before the test. Workdays and days off are measured apart.", "แต่ละชั่วโมงมีความกว้างช่วงของตัวเอง กำหนดจากความคลาดเคลื่อนของโมเดล ณ เวลานั้นในปีก่อนการทดสอบ โดยแยกวันทำงานกับวันหยุด")),
        tabs(L("Width as", "แสดงความกว้างเป็น"), [["width", L("Vehicles", "จำนวนคัน")], ["relative", L("Share of forecast", "สัดส่วนต่อค่าคาดการณ์")]], measure, (v) => { measure = v; drawWidth(); })),
      width)),
    h("section", { class: "band" }, h("div", { class: "wrap stack" }, h("h2", { class: "title" }, L("How to read a range", "อ่านช่วงคาดการณ์อย่างไร")),
      h("ul", { class: "bullets" },
        h("li", {}, L("The bounds are not the lowest and highest traffic possible. The real count can land outside, and did about 1 time in 10.", "ขอบบนและขอบล่างไม่ใช่ค่าต่ำสุดและสูงสุดที่เป็นไปได้ ค่าจริงหลุดออกไปได้ และเกิดขึ้นราว 1 ใน 10 ครั้ง")),
        h("li", {}, L("90% describes many forecasts together. It is not the chance that this one is right.", "90% อธิบายค่าคาดการณ์จำนวนมากรวมกัน ไม่ใช่โอกาสที่ครั้งนี้จะถูก")),
        h("li", {}, L("The method, split conformal prediction, gives a formal guarantee only when errors are interchangeable over time. Traffic errors are not, so coverage here is measured, not guaranteed.", "วิธีที่ใช้คือ split conformal prediction ซึ่งรับประกันได้เมื่อความคลาดเคลื่อนสลับลำดับเวลากันได้ แต่ข้อมูลจราจรไม่เป็นเช่นนั้น ตัวเลขที่นี่จึงเป็นค่าที่วัดได้ ไม่ใช่การรับประกัน")),
        h("li", {}, L("How uncertainty grows further ahead is not known. Only one-hour forecasts were built and tested.", "ยังไม่รู้ว่าความไม่แน่นอนเพิ่มขึ้นอย่างไรเมื่อพยากรณ์ไกลขึ้น เพราะสร้างและทดสอบเฉพาะล่วงหน้าหนึ่งชั่วโมง"))))),
    nextBand(app, "uncertainty", true),
  ];
}
