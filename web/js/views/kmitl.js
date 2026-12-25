import { C, bars, chart, hover, legend, path, scale, table, yAxis } from "../charts.js";
import { speedForecast } from "../context.js";
import { BASELINES, TRIAL } from "../local.js";
import { about } from "../panel.js";
import { L, check, clock, day, dataset, fill, h, int, monthName, pageHead, pct, s, tabs } from "../ui.js";

const WEAK = 0.87; // below this, the page says so
const FEW = 0.25; // share of past hours with 5 to 9 vehicles that earns a warning before the hour is known
const one = (/** @type {number} */ v) => v.toFixed(1);
/** @param {string} name */
const localName = (name) => ({
  fcnn: L("Neural network", "โครงข่ายประสาท"),
  xgboost: "XGBoost",
  level_rule: L("Average + last 7 days", "ค่าเฉลี่ย + 7 วันล่าสุด"),
  weekday_hour: L("Weekday and hour average", "ค่าเฉลี่ยตามวันและเวลา"),
  previous_day: L("Same hour, day before", "เวลาเดียวกันเมื่อวาน"),
  previous_week: L("Same hour, week before", "เวลาเดียวกันสัปดาห์ก่อน"),
}[name] ?? name);

/** @param {any} app @param {URLSearchParams} params */
export function kmitl(app, params) {
  const { local } = app;
  const { evidence, quality, trial } = local;
  const [from, to] = local.test, first = local.day(from), last = local.day(to - 1);
  const wanted = params.get("d") ?? "";
  const state = {
    day: /^\d{4}-\d{2}-\d{2}$/.test(wanted) && wanted >= first && wanted <= last && !Number.isNaN(Date.parse(wanted)) ? wanted : "2025-10-15",
    hour: Math.max(0, Math.min(23, Math.trunc(+(params.get("h") ?? 17)) || 0)),
    model: TRIAL.includes(params.get("m") ?? "") ? /** @type {string} */ (params.get("m")) : trial.selected,
    reveal: params.get("show") === "1",
  };
  const at = () => local.indexOf(state.day, state.hour);

  const date = h("input", { type: "date", min: first, max: last, value: state.day, id: "day", "aria-describedby": "day-note",
    onchange: () => {
      if (date.value && date.validity.valid) { state.day = date.value; update(); return; }
      note.className = "alert";
      fill(note, L(`Choose a date from ${first} to ${last}.`, `เลือกวันที่ระหว่าง ${first} ถึง ${last}`));
    } });
  const note = h("p", { class: "sr", id: "day-note", role: "status" });
  const slider = h("input", { type: "range", min: 0, max: 23, value: state.hour, id: "hour", oninput: () => { state.hour = +slider.value; update(); } });
  const hourText = h("label", { for: "hour" });
  const shift = (/** @type {number} */ by) => { const next = at() + by; if (next >= from && next < to) { state.day = local.day(next); state.hour = local.date(next).getUTCHours(); update(); } };
  const back = h("button", { class: "step", type: "button", "aria-label": L("One hour earlier", "ย้อนหนึ่งชั่วโมง"), onclick: () => shift(-1) }, "−");
  const ahead = h("button", { class: "step", type: "button", "aria-label": L("One hour later", "ถัดไปหนึ่งชั่วโมง"), onclick: () => shift(1) }, "+");
  const reveal = check(L("Reveal the measured speeds", "เฉลยความเร็วที่วัดได้"), state.reveal, (on) => { state.reveal = on; update(); });

  /** @type {any} */
  let geometry = null;
  const drawing = chart((width) => {
    const height = Math.max(300, Math.min(520, width * 0.55)), left = 40, right = width - 10, top = 26, bottom = height - 30;
    const start = local.indexOf(state.day), hours = Array.from({ length: 24 }, (_, i) => i), slot = (right - left) / 24;
    const x = scale(-0.5, 23.5, left, right), y = scale(0, 70, bottom, top);
    geometry = { x, y, left, right, start };
    const f = hours.map((i) => local.forecast(start + i, state.model));
    const real = hours.map((i) => local.speed[start + i]);
    const point = (/** @type {number | null} */ v, /** @type {number} */ i) => (v === null || Number.isNaN(v) ? null : /** @type {[number, number]} */ ([x(i), y(v)]));
    const every = width < 520 ? 6 : 3;
    return s("svg", { width, height, role: "img", "aria-label": describe(f[state.hour]) },
      yAxis(y, [0, 20, 40, 60], left, right),
      s("text", { x: 0, y: 13 }, L("Average speed, km/h", "ความเร็วเฉลี่ย กม./ชม.")),
      hours.filter((i) => i % every === 0).map((i) => s("text", { x: x(i), y: height - 8, "text-anchor": "middle" }, clock(i))),
      f.map((g, i) => g.status === "ok" && s("rect", { x: x(i) - slot / 2, y: y(g.high), width: slot + 0.3, height: y(g.low) - y(g.high), fill: i === state.hour ? C.sky : C.band })),
      s("rect", { x: x(state.hour) - slot / 2, y: top, width: slot, height: bottom - top, fill: "none", stroke: C.ink, "stroke-width": 1.5 }),
      state.model !== "weekday_hour" && s("path", { d: path(hours.map((i) => point(local.point(start + i, "weekday_hour"), i))), fill: "none", stroke: C.normal, "stroke-width": 2.5, "stroke-dasharray": "7 4" }),
      s("path", { d: path(f.map((g, i) => point(g.forecast, i))), fill: "none", stroke: C.royal, "stroke-width": 3, "stroke-linejoin": "round" }),
      state.reveal && s("path", { d: path(real.map(point)), fill: "none", stroke: C.ink, "stroke-width": 2.5, "stroke-linejoin": "round" }),
      state.reveal && real.map((v, i) => v !== null && s("circle", { cx: x(i), cy: y(v), r: 3, fill: C.ink })), // an hour between two gaps still shows
      state.reveal && real.map((v, i) => v !== null && f[i].status === "ok" && (v < f[i].low || v > f[i].high)
        && s("rect", { x: x(i) - 5, y: y(Math.min(v, 69)) - 5, width: 10, height: 10, fill: C.red, stroke: C.white, "stroke-width": 2 })),
      f[state.hour].status === "ok" && s("circle", { cx: x(state.hour), cy: y(f[state.hour].forecast), r: 7, fill: C.royal, stroke: C.white, "stroke-width": 2 }));
  });
  const under = (/** @type {number} */ px) => {
    if (!geometry || px < geometry.left) return null;
    const i = Math.round(-0.5 + ((px - geometry.left) / (geometry.right - geometry.left)) * 24);
    return i >= 0 && i <= 23 ? i : null;
  };
  hover(drawing, (px, py) => {
    const i = under(px);
    if (i === null) return null;
    const f = local.forecast(geometry.start + i, state.model), v = local.speed[geometry.start + i];
    return { x: geometry.x(i), y: Math.max(py, 60), content: [h("b", {}, clock(i)),
      h("div", {}, f.status === "ok" ? L(`Forecast ${one(f.forecast)} (${one(f.low)} to ${one(f.high)})`, `คาดการณ์ ${one(f.forecast)} (${one(f.low)} ถึง ${one(f.high)})`) : L("No forecast", "ไม่มีค่าคาดการณ์")),
      state.reveal && h("div", {}, v === null ? L("Too few vehicles to measure", "มีรถน้อยเกินไป วัดไม่ได้") : L(`Measured ${one(v)}, from ${local.vehicles[geometry.start + i]} vehicles`, `วัดได้ ${one(v)} จากรถ ${local.vehicles[geometry.start + i]} คัน`))] };
  }, (px) => { const i = under(px); if (i !== null) { state.hour = i; update(); } });

  /** @param {any} f */
  function describe(f) {
    const when = `${day(local.date(f.index))} ${clock(state.hour)}`;
    return f.status === "ok" ? L(`${when}. Forecast ${one(f.forecast)} km/h, range ${one(f.low)} to ${one(f.high)}.`, `${when} คาดการณ์ ${one(f.forecast)} กม./ชม. ช่วง ${one(f.low)} ถึง ${one(f.high)}`)
      : L(`No forecast for ${when}.`, `ไม่มีค่าคาดการณ์ของ ${when}`);
  }

  const verdict = h("div", { class: "verdict on-dark" }), live = h("p", { class: "sr", role: "status" }), numbers = h("div", {});
  const panel = about(app, "kmitl", () => ({ analysis: speedForecast(local, { index: at(), model: state.model }), live: true }));
  let speak = 0;

  function drawVerdict() {
    const i = at(), f = local.forecast(i, state.model), v = local.speed[i], seen = local.vehicles[i];
    verdict.classList.toggle("none", f.status !== "ok");
    const heading = h("h2", {}, `${day(local.date(i))}, ${clock(state.hour)}`);
    if (f.status !== "ok") {
      fill(verdict, heading, h("p", { class: "title" }, L("No forecast", "ไม่มีค่าคาดการณ์")),
        h("p", {}, L("This method needs the speeds of earlier hours, and too few vehicles were tracked in one of them. Choose the weekday and hour average.", "วิธีนี้ต้องใช้ความเร็วของชั่วโมงก่อนหน้า ซึ่งบางชั่วโมงมีรถน้อยเกินกว่าจะวัดได้ ลองเลือกค่าเฉลี่ยตามวันและเวลา")));
      return;
    }
    const gap = f.forecast - local.mean, inside = v !== null && v >= f.low && v <= f.high;
    const ranges = trial.models[state.model].range;
    const weak = [[ranges.coverage_by.month[state.day.slice(0, 7)], L(`in ${monthName(state.day.slice(0, 7))}`, `ใน ${monthName(state.day.slice(0, 7))}`)], [ranges.coverage_by.hour[state.hour], L(`at ${clock(state.hour)}`, `เวลา ${clock(state.hour)}`)]].filter(([c]) => c < WEAK);
    const thin = v !== null && state.reveal ? seen < 10 : local.fewVehicles[state.hour] >= FEW, held = pct(ranges.coverage_by.vehicles["5-9"], 1);
    fill(verdict, heading,
      h("p", {}, h("span", { class: "number" }, int(f.forecast)), h("br"), L("km/h on average, forecast a day ahead", "กม./ชม. โดยเฉลี่ย พยากรณ์ล่วงหน้าหนึ่งวัน")),
      h("p", { class: "range" }, L(`${int(f.low)} to ${int(f.high)} km/h`, `${int(f.low)} ถึง ${int(f.high)} กม./ชม.`)),
      h("p", {}, h("strong", {}, Math.abs(gap) < 2 ? L("A typical speed here", "ความเร็วปกติของพื้นที่นี้") : gap < 0 ? L("Slower than usual here", "ช้ากว่าปกติของพื้นที่นี้") : L("Faster than usual here", "เร็วกว่าปกติของพื้นที่นี้")), h("br"),
        L(`The average over all hours is ${int(local.mean)} km/h.`, `ค่าเฉลี่ยของทุกชั่วโมงคือ ${int(local.mean)} กม./ชม.`)),
      h("p", {}, L(`Ranges like this held the measured speed ${pct(ranges.coverage)} of the time in the test months. This one is not guaranteed.`, `ในเดือนที่ทดสอบ ช่วงแบบนี้ครอบคลุมความเร็วที่วัดได้ ${pct(ranges.coverage)} ของเวลาทั้งหมด แต่ไม่รับประกันสำหรับครั้งนี้`)),
      weak.length > 0 && h("p", { class: "alert" }, L("Take care: ranges held only ", "ระวัง: ช่วงครอบคลุมค่าจริงเพียง "), weak.map(([c, name]) => `${pct(c, 1)} ${name}`).join(L(" and ", " และ ")), L(". The target is 90%.", " เป้าหมายคือ 90%")),
      thin && h("p", { class: "alert" }, state.reveal && v !== null
        ? L(`Few vehicles: this hour rests on only ${seen}. In hours with 5 to 9, ranges held ${held}, not 90%.`, `มีรถน้อย: ชั่วโมงนี้มีรถเพียง ${seen} คัน ชั่วโมงที่มีรถ 5 ถึง 9 คัน ช่วงครอบคลุมค่าจริง ${held} ไม่ใช่ 90%`)
        : L(`Few vehicles: ${pct(local.fewVehicles[state.hour])} of measured hours at ${clock(state.hour)} had only 5 to 9. In such hours, ranges held ${held}, not 90%.`, `มีรถน้อย: ${pct(local.fewVehicles[state.hour])} ของชั่วโมงที่วัดได้ในเวลา ${clock(state.hour)} มีรถเพียง 5 ถึง 9 คัน ชั่วโมงแบบนี้ช่วงครอบคลุมค่าจริง ${held} ไม่ใช่ 90%`)),
      h("div", { class: "push stack" }, state.reveal
        ? [h("p", { class: v !== null && !inside ? "miss" : "held" }, v === null ? L(`Only ${seen} vehicles were tracked, too few to measure a speed.`, `มีรถที่ติดตามได้เพียง ${seen} คัน น้อยเกินกว่าจะวัดความเร็ว`)
          : L(`Measured: ${one(v)} km/h. ${inside ? "Inside" : "Outside"} the range.`, `วัดได้ ${one(v)} กม./ชม. อยู่${inside ? "ใน" : "นอก"}ช่วง`)),
        v !== null && h("p", {}, L(`That average rests on ${seen} tracked vehicles.`, `ค่าเฉลี่ยนี้มาจากรถที่ติดตามได้ ${seen} คัน`))]
        : h("button", { class: "button", type: "button", onclick: () => { state.reveal = true; const box = reveal.querySelector("input"); box.checked = true; update(); box.focus(); } }, L("Reveal the measured speeds", "เฉลยความเร็วที่วัดได้"))));
  }

  function update() {
    const i = at(), start = local.indexOf(state.day);
    date.value = state.day; slider.value = String(state.hour);
    slider.setAttribute("aria-valuetext", clock(state.hour));
    note.className = "sr"; fill(note);
    fill(hourText, L("Hour to read: ", "เวลาที่ต้องการดู: "), h("strong", {}, clock(state.hour)));
    back.disabled = i <= from; ahead.disabled = i >= to - 1;
    app.keep("kmitl", { d: state.day, h: state.hour, m: state.model, ...(state.reveal ? { show: 1 } : {}) });
    drawing.redraw();
    drawVerdict();
    panel.redraw();
    fill(numbers, table(L("This day as a table", "ตารางข้อมูลของวันนี้"),
      [L("Hour", "เวลา"), L("Forecast, km/h", "คาดการณ์ กม./ชม."), L("Lower", "ขอบล่าง"), L("Upper", "ขอบบน"), L("Measured", "วัดได้"), L("Vehicles tracked", "รถที่ติดตามได้")],
      Array.from({ length: 24 }, (_, k) => {
        const f = local.forecast(start + k, state.model), v = local.speed[start + k], none = L("none", "ไม่มี"), hidden = L("hidden", "ซ่อนไว้");
        return [clock(k), ...(f.status === "ok" ? [one(f.forecast), one(f.low), one(f.high)] : [none, none, none]), !state.reveal ? hidden : v === null ? none : one(v), state.reveal ? String(local.vehicles[start + k]) : hidden];
      })));
    clearTimeout(speak);
    speak = window.setTimeout(() => fill(live, describe(local.forecast(i, state.model))), 500);
  }

  const best = trial.models[trial.selected], ranges = best.range, gain = best.mae_gain_over_baseline;
  const noise = Math.sqrt(evidence.sampling_noise_in_test_error.sampling_variance);
  const soon = local.nextHour.test;
  const doubts = [
    [`±${one(best.half_width)}`, L("Forecast uncertainty, km/h", "ความไม่แน่นอนของค่าคาดการณ์ (กม./ชม.)"),
      L(`Nine in ten errors from July to September were smaller than this. From October to December the range held ${pct(ranges.coverage, 1)}.`, `ค่าคลาดเคลื่อน 9 ใน 10 ครั้งช่วง ก.ค.–ก.ย. เล็กกว่านี้ ส่วนช่วง ต.ค.–ธ.ค. ช่วงนี้ครอบคลุมค่าจริง ${pct(ranges.coverage, 1)}`)],
    [one(noise), L("Sampling noise in a typical hour, km/h", "ความแกว่งจากการสุ่มตัวอย่างในชั่วโมงทั่วไป (กม./ชม.)"),
      L(`Half of all hours have ${quality.vehicles_per_hour_quantiles["0.5"]} tracked vehicles or fewer, so the measured average jumps around by itself. No model can remove that part.`, `ครึ่งหนึ่งของชั่วโมงทั้งหมดมีรถที่ติดตามได้ไม่เกิน ${quality.vehicles_per_hour_quantiles["0.5"]} คัน ค่าเฉลี่ยที่วัดได้จึงแกว่งเอง ไม่มีโมเดลใดลดส่วนนี้ได้`)],
    [`+${one(-quality.with_stops_difference)}`, L("Measurement bias, km/h", "ความเอนเอียงของการวัด (กม./ชม.)"),
      L("Zero speeds are left out to remove parked vehicles, which also removes cars waiting in a queue. Speeds here therefore read high, most of all around 17:00. The numbers are not corrected.", "ตัดความเร็วศูนย์ออกเพื่อไม่นับรถจอด แต่รถที่ติดอยู่ในคิวก็ถูกตัดไปด้วย ความเร็วในหน้านี้จึงสูงกว่าความจริง โดยเฉพาะราว 17:00 และไม่ได้ปรับแก้ตัวเลข")],
    [pct(1 - quality.usable_pct / 100, 1), L("Hours with no measurement", "ชั่วโมงที่วัดไม่ได้"),
      L(`An hour needs at least ${quality.min_vehicles} vehicles. ${int(quality.hours - quality.usable_hours)} of ${int(quality.hours)} hours had fewer, mostly between 01:00 and 04:00. They are never filled in.`, `แต่ละชั่วโมงต้องมีรถอย่างน้อย ${quality.min_vehicles} คัน มี ${int(quality.hours - quality.usable_hours)} จาก ${int(quality.hours)} ชั่วโมงที่ไม่ถึง ส่วนใหญ่อยู่ระหว่าง 01:00 ถึง 04:00 และไม่มีการเติมค่า`)],
  ];
  const coverage = (/** @type {[string, number][]} */ rows, /** @type {string} */ label) => bars(rows.map(([name, v]) => ({ label: name, value: v, text: pct(v, 1), color: v < WEAK ? C.red : C.royal })),
    { max: 1, target: 0.9, targetLabel: L("Target 90%", "เป้าหมาย 90%"), label });
  const m = ranges.coverage_by;

  const view = h("div", {},
    h("section", { class: "mist pad-end" },
      pageHead(L("Traffic speed near KMITL", "ความเร็วรถรอบ KMITL"), L("Pick an hour from October to December 2025 and see the average speed the model would have forecast a day before.", "เลือกชั่วโมงในเดือนตุลาคมถึงธันวาคม 2025 แล้วดูว่าโมเดลจะพยากรณ์ความเร็วเฉลี่ยล่วงหน้าหนึ่งวันไว้เท่าไร")),
      h("div", { class: "wrap stack" },
        dataset("kmitl"),
        h("div", { class: "console" },
          h("div", { class: "field" }, h("label", { for: "day" }, L("Date", "วันที่")), date),
          h("div", { class: "field" }, hourText, h("div", { class: "hour-line" }, back, slider, ahead)), reveal),
        note,
        tabs(L("Method", "วิธีพยากรณ์"), TRIAL.map((n) => [n, localName(n)]), state.model, (v) => { state.model = v; update(); }),
        h("div", { class: "bench" },
          h("div", { class: "bench-chart" }, legend([["line", C.royal, L("Forecast, one day ahead", "คาดการณ์ล่วงหน้า 1 วัน")], ["range", C.sky, L("90% range", "ช่วง 90%")], ["line", C.normal, localName("weekday_hour"), "7 4"], ["line", C.ink, L("Measured", "วัดได้จริง")], ["square", C.red, L("Measured outside the range", "ค่าที่วัดได้นอกช่วง")]]), drawing),
          verdict),
        live, numbers)),
    h("section", { class: "band" }, h("div", { class: "wrap stack-lg" },
      h("div", { class: "stack" }, h("h2", { class: "display" }, L("Four reasons to doubt the number", "สี่เหตุผลที่ไม่ควรเชื่อตัวเลขเต็มร้อย")),
        h("p", { class: "lede" }, L("They are different problems, so they are kept apart.", "แต่ละข้อเป็นคนละปัญหา จึงแยกให้เห็นชัด"))),
      h("dl", { class: "doubts" }, doubts.map(([value, name, text]) => h("div", {}, h("dt", {}, h("span", { class: "figure" }, value), name), h("dd", {}, text)))))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("The network won, but a one-line rule does as well", "โครงข่ายประสาทชนะ แต่กฎบรรทัดเดียวก็ทำได้เท่ากัน")),
        h("p", {}, L(`The neural network misses by ${best.mae.toFixed(2)} km/h on average, ${gain.pct.toFixed(1)}% less than the weekday and hour average (95% interval ${gain.ci95[0].toFixed(2)} to ${gain.ci95[1].toFixed(2)} km/h better). XGBoost is level with it.`,
          `โครงข่ายประสาทพลาดเฉลี่ย ${best.mae.toFixed(2)} กม./ชม. น้อยกว่าค่าเฉลี่ยตามวันและเวลา ${gain.pct.toFixed(1)}% (ดีกว่า ${gain.ci95[0].toFixed(2)} ถึง ${gain.ci95[1].toFixed(2)} กม./ชม. ที่ช่วง 95%) ส่วน XGBoost ทำได้พอกัน`)),
        h("p", {}, L("Most of the gain comes in November and December, from noticing that traffic had sped up. Shifting the average by the level of the last 7 days does that too, and scores the same. So this trial does not show that a neural network is needed.",
          "ส่วนที่ดีขึ้นอยู่ในเดือนพฤศจิกายนและธันวาคมเป็นหลัก เพราะโมเดลจับได้ว่ารถวิ่งเร็วขึ้น แต่แค่ปรับค่าเฉลี่ยตามระดับของ 7 วันล่าสุดก็ได้ผลเท่ากัน การทดลองนี้จึงไม่ได้แสดงว่าจำเป็นต้องใช้โครงข่ายประสาท")),
        h("p", { class: "note" }, L("The network was chosen by rules fixed before training. The 7-day rule was thought of after the scores were seen, so it could not be chosen here.", "เลือกโครงข่ายประสาทตามเกณฑ์ที่กำหนดไว้ก่อนฝึก ส่วนกฎ 7 วันคิดขึ้นหลังเห็นคะแนนแล้ว จึงเลือกใช้ในรอบนี้ไม่ได้"))),
      h("div", { class: "stack" }, h("h3", {}, L("Mean absolute error, km/h", "ค่าคลาดเคลื่อนเฉลี่ย (MAE) กม./ชม.")),
        bars(/** @type {[string, number, string][]} */ ([[localName("level_rule"), trial.gain_check.test.level_rule_7d_mae, C.ink], ...TRIAL.map((n) => [localName(n), trial.models[n].mae, n === trial.selected ? C.royal : C.normal]),
          ...BASELINES.slice(1).map((n) => [localName(n), evidence.test.baselines[n].mae, C.normal]), [L("Overall mean", "ค่าเฉลี่ยรวม"), evidence.test.constant.mae, C.normal]]).sort((a, b) => a[1] - b[1])
          .map(([label, value, color]) => ({ label, value, text: value.toFixed(2), color })), { max: 4.4, label: L("Mean absolute error by method", "ค่าคลาดเคลื่อนเฉลี่ยแยกตามวิธี") }),
        h("p", { class: "note" }, L(`October to December 2025, the same ${int(trial.hours_compared)} hours for every method.`, `ต.ค.–ธ.ค. 2025 ทุกวิธีใช้ ${int(trial.hours_compared)} ชั่วโมงเดียวกัน`))))),
    h("section", { class: "band" }, h("div", { class: "wrap stack" },
      h("h2", { class: "title" }, L("The range weakens when few vehicles report", "ช่วงคาดการณ์แม่นน้อยลงเมื่อมีรถน้อย")),
      h("p", { class: "lede" }, L(`In hours with 5 to 9 tracked vehicles, the network's range held only ${pct(m.vehicles["5-9"], 1)} of measured speeds. Nobody knows that number a day ahead, so the range cannot widen for it.`, `ในชั่วโมงที่มีรถ 5 ถึง 9 คัน ช่วงของโครงข่ายประสาทครอบคลุมความเร็วจริงเพียง ${pct(m.vehicles["5-9"], 1)} และไม่มีใครรู้จำนวนรถล่วงหน้าหนึ่งวัน จึงขยายช่วงรอไว้ไม่ได้`)),
      h("div", { class: "split" },
        h("div", { class: "stack" }, h("h3", {}, L("Measured speeds inside the range, by tracked vehicles", "ความเร็วจริงที่อยู่ในช่วง แยกตามจำนวนรถ")), coverage(["5-9", "10-19", "20+"].map((k) => [L(`${k.replace("-", " to ")} vehicles`, `${k.replace("-", " ถึง ")} คัน`), m.vehicles[k]]), L("Coverage by number of vehicles", "ความครอบคลุมตามจำนวนรถ"))),
        h("div", { class: "stack" }, h("h3", {}, L("By month", "แยกตามเดือน")), coverage(Object.entries(m.month).map(([k, v]) => [monthName(k), v]), L("Coverage by month", "ความครอบคลุมรายเดือน")))),
      h("p", { class: "note" }, L("Red bars are below 87%.", "แท่งสีแดงคือต่ำกว่า 87%")))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Why there is no hourly forecast yet", "ทำไมยังไม่มีพยากรณ์รายชั่วโมง")),
        h("p", {}, L(`We tried it on the same months. Knowing the hour just past cuts the average miss by ${soon.gain_of_selected_over_day_ahead_fcnn.pct.toFixed(1)}%. The bar set before the trial was 5%, so the page keeps the day-ahead forecast.`,
          `เราลองแล้วกับเดือนชุดเดียวกัน การรู้ความเร็วของชั่วโมงที่เพิ่งผ่านไปลดค่าที่พลาดเฉลี่ยได้ ${soon.gain_of_selected_over_day_ahead_fcnn.pct.toFixed(1)}% แต่เกณฑ์ที่ตั้งไว้ก่อนทดลองคือ 5% หน้านี้จึงยังใช้การพยากรณ์ล่วงหน้าหนึ่งวัน`)),
        h("p", {}, L("It would also need speeds as they happen. The archive arrives months later, so today an hourly forecast could only replay the past.", "อีกอย่างคือต้องมีความเร็วแบบทันเวลา แต่ข้อมูลชุดนี้เผยแพร่ช้าหลายเดือน ตอนนี้พยากรณ์รายชั่วโมงจึงทำได้แค่ย้อนดูอดีต"))),
      h("div", { class: "stack" }, h("h3", {}, L("Mean absolute error, km/h", "ค่าคลาดเคลื่อนเฉลี่ย (MAE) กม./ชม.")),
        bars([[L("Network, one hour ahead", "โครงข่าย ล่วงหน้า 1 ชม."), soon.mae.fcnn_next_hour, C.ink], [L("One-line rule, one hour ahead", "กฎบรรทัดเดียว ล่วงหน้า 1 ชม."), soon.mae.rule_next_hour, C.ink], [L("Network, one day ahead", "โครงข่าย ล่วงหน้า 1 วัน"), soon.mae.fcnn_day_ahead, C.royal]]
          .map(([label, value, color]) => ({ label, value, text: value.toFixed(2), color })), { max: 4.4, label: L("Mean absolute error, one hour and one day ahead", "ค่าคลาดเคลื่อนเฉลี่ย ล่วงหน้า 1 ชั่วโมงและ 1 วัน") }),
        h("p", { class: "note" }, L(`The ${int(soon.hours)} hours from October to December 2025 that every method could forecast. Slightly fewer than in the chart above, so the day-ahead figure differs a little.`, `${int(soon.hours)} ชั่วโมงใน ต.ค.–ธ.ค. 2025 ที่ทุกวิธีพยากรณ์ได้ จำนวนไม่เท่ากราฟด้านบน ตัวเลขล่วงหน้าหนึ่งวันจึงต่างกันเล็กน้อย`))))),
    panel);
  update();
  return view;
}
