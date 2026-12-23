import { C, bars, chart, hover, legend, path, scale, table, yAxis } from "../charts.js";
import { LOCAL_MODELS } from "../local.js";
import { L, check, clock, day, dataset, fill, h, int, link, monthName, pageHead, pct, s, tabs } from "../ui.js";

const WEAK = 0.87; // below this, the page says so
const one = (/** @type {number} */ v) => v.toFixed(1);
/** @param {string} name */
const localName = (name) => ({
  weekday_hour: L("Weekday and hour average", "ค่าเฉลี่ยตามวันและเวลา"),
  previous_day: L("Same hour, day before", "เวลาเดียวกันเมื่อวาน"),
  previous_week: L("Same hour, week before", "เวลาเดียวกันสัปดาห์ก่อน"),
}[name] ?? name);

/** @param {any} app @param {URLSearchParams} params */
export function kmitl(app, params) {
  const { local } = app;
  const { evidence, quality } = local;
  const [from, to] = local.test, first = local.day(from), last = local.day(to - 1);
  const chosen = evidence.chosen_on_validation;
  const wanted = params.get("d") ?? "";
  const state = {
    day: /^\d{4}-\d{2}-\d{2}$/.test(wanted) && wanted >= first && wanted <= last && !Number.isNaN(Date.parse(wanted)) ? wanted : "2025-10-15",
    hour: Math.max(0, Math.min(23, Math.trunc(+(params.get("h") ?? 17)) || 0)),
    model: LOCAL_MODELS.includes(params.get("m") ?? "") ? /** @type {string} */ (params.get("m")) : chosen,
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
  let speak = 0;

  function drawVerdict() {
    const i = at(), f = local.forecast(i, state.model), v = local.speed[i], seen = local.vehicles[i];
    verdict.classList.toggle("none", f.status !== "ok");
    const heading = h("h2", {}, `${day(local.date(i))}, ${clock(state.hour)}`);
    if (f.status !== "ok") {
      fill(verdict, heading, h("p", { class: "title" }, L("No forecast", "ไม่มีค่าคาดการณ์")),
        h("p", {}, L("This method repeats an earlier hour, and too few vehicles were tracked in it. Choose the weekday and hour average.", "วิธีนี้ใช้ค่าของชั่วโมงก่อนหน้า ซึ่งมีรถน้อยเกินกว่าจะวัดได้ ลองเลือกค่าเฉลี่ยตามวันและเวลา")));
      return;
    }
    const gap = f.forecast - local.mean, inside = v !== null && v >= f.low && v <= f.high;
    const ranges = evidence.intervals[state.model].one_width;
    const weak = [[ranges.coverage_by.month[state.day.slice(0, 7)], L(`in ${monthName(state.day.slice(0, 7))}`, `ใน ${monthName(state.day.slice(0, 7))}`)], [ranges.coverage_by.hour[state.hour], L(`at ${clock(state.hour)}`, `เวลา ${clock(state.hour)}`)]].filter(([c]) => c < WEAK);
    fill(verdict, heading,
      h("p", {}, h("span", { class: "number" }, int(f.forecast)), h("br"), L("km/h on average, forecast a day ahead", "กม./ชม. โดยเฉลี่ย พยากรณ์ล่วงหน้าหนึ่งวัน")),
      h("p", { class: "range" }, L(`${int(f.low)} to ${int(f.high)} km/h`, `${int(f.low)} ถึง ${int(f.high)} กม./ชม.`)),
      h("p", {}, h("strong", {}, Math.abs(gap) < 2 ? L("A typical speed here", "ความเร็วปกติของพื้นที่นี้") : gap < 0 ? L("Slower than usual here", "ช้ากว่าปกติของพื้นที่นี้") : L("Faster than usual here", "เร็วกว่าปกติของพื้นที่นี้")), h("br"),
        L(`The average over all hours is ${int(local.mean)} km/h.`, `ค่าเฉลี่ยของทุกชั่วโมงคือ ${int(local.mean)} กม./ชม.`)),
      h("p", {}, L(`Ranges like this held the measured speed ${pct(ranges.coverage)} of the time in the test months. This one is not guaranteed.`, `ในเดือนที่ทดสอบ ช่วงแบบนี้ครอบคลุมความเร็วที่วัดได้ ${pct(ranges.coverage)} ของเวลาทั้งหมด แต่ไม่รับประกันสำหรับครั้งนี้`)),
      weak.length > 0 && h("p", { class: "alert" }, L("Take care: ranges held only ", "ระวัง: ช่วงครอบคลุมค่าจริงเพียง "), weak.map(([c, name]) => `${pct(c, 1)} ${name}`).join(L(" and ", " และ ")), L(". The target is 90%.", " เป้าหมายคือ 90%")),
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
    history.replaceState(null, "", link("kmitl", { d: state.day, h: state.hour, m: state.model, ...(state.reveal ? { show: 1 } : {}) }));
    drawing.redraw();
    drawVerdict();
    fill(numbers, table(L("This day as a table", "ตารางข้อมูลของวันนี้"),
      [L("Hour", "เวลา"), L("Forecast, km/h", "คาดการณ์ กม./ชม."), L("Lower", "ขอบล่าง"), L("Upper", "ขอบบน"), L("Measured", "วัดได้"), L("Vehicles tracked", "รถที่ติดตามได้")],
      Array.from({ length: 24 }, (_, k) => {
        const f = local.forecast(start + k, state.model), v = local.speed[start + k], none = L("none", "ไม่มี"), hidden = L("hidden", "ซ่อนไว้");
        return [clock(k), ...(f.status === "ok" ? [one(f.forecast), one(f.low), one(f.high)] : [none, none, none]), !state.reveal ? hidden : v === null ? none : one(v), state.reveal ? String(local.vehicles[start + k]) : hidden];
      })));
    clearTimeout(speak);
    speak = window.setTimeout(() => fill(live, describe(local.forecast(i, state.model))), 500);
  }

  const best = evidence.test.baselines[chosen], ranges = evidence.intervals[chosen].one_width, noise = evidence.sampling_noise_in_test_error;
  const gain = best.mae_gain_over_constant;
  const doubts = [
    [`±${one(local.width[chosen])}`, L("Forecast uncertainty, km/h", "ความไม่แน่นอนของค่าคาดการณ์ (กม./ชม.)"),
      L(`Nine in ten errors from July to September were smaller than this. From October to December the range held ${pct(ranges.coverage, 1)}.`, `ค่าคลาดเคลื่อน 9 ใน 10 ครั้งช่วง ก.ค.–ก.ย. เล็กกว่านี้ ส่วนช่วง ต.ค.–ธ.ค. ช่วงนี้ครอบคลุมค่าจริง ${pct(ranges.coverage, 1)}`)],
    [pct(noise.share), L("Sampling noise in the squared error", "สัดส่วนความคลาดเคลื่อนกำลังสองที่มาจากการสุ่มตัวอย่าง"),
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
      pageHead(L("Traffic speed near KMITL", "ความเร็วรถรอบ KMITL"), L("See how fast traffic is likely to move on the main roads around the campus, one day ahead.", "ดูว่ารถบนถนนสายหลักรอบสถาบันน่าจะวิ่งเร็วแค่ไหน ล่วงหน้าหนึ่งวัน")),
      h("div", { class: "wrap stack" },
        dataset("kmitl"),
        h("div", { class: "console" },
          h("div", { class: "field" }, h("label", { for: "day" }, L("Date", "วันที่")), date),
          h("div", { class: "field" }, hourText, h("div", { class: "hour-line" }, back, slider, ahead)), reveal),
        note,
        tabs(L("Method", "วิธีพยากรณ์"), LOCAL_MODELS.map((n) => [n, localName(n)]), state.model, (v) => { state.model = v; update(); }),
        h("div", { class: "bench" },
          h("div", { class: "bench-chart" }, legend([["line", C.royal, L("Forecast, one day ahead", "คาดการณ์ล่วงหน้า 1 วัน")], ["range", C.sky, L("90% range", "ช่วง 90%")], ["line", C.ink, L("Measured", "วัดได้จริง")], ["square", C.red, L("Measured outside the range", "ค่าที่วัดได้นอกช่วง")]]), drawing),
          verdict),
        live, numbers,
        h("dl", { class: "scope" }, [
          [L("Data", "ข้อมูล"), L("iTIC GPS probe vehicles", "รถที่ส่งสัญญาณ GPS จาก iTIC")],
          [L("Roads", "ถนน"), L("Main roads in an area of about 7 by 4 km around KMITL, without Motorway 7", "ถนนสายหลักในพื้นที่ราว 7 x 4 กม. รอบ KMITL ไม่รวมมอเตอร์เวย์สาย 7")],
          [L("Measures", "สิ่งที่วัด"), L("Hourly mean speed of moving vehicles, km/h", "ความเร็วเฉลี่ยรายชั่วโมงของรถที่กำลังวิ่ง กม./ชม.")],
          [L("Horizon", "ล่วงหน้า"), L("24 hours", "24 ชั่วโมง")],
          [L("Last data", "ข้อมูลล่าสุด"), quality.period[1].slice(0, 16)],
        ].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))))),
    h("section", { class: "band" }, h("div", { class: "wrap stack-lg" },
      h("div", { class: "stack" }, h("h2", { class: "display" }, L("Four reasons to doubt the number", "สี่เหตุผลที่ไม่ควรเชื่อตัวเลขเต็มร้อย")),
        h("p", { class: "lede" }, L("They are different problems, so they are kept apart.", "แต่ละข้อเป็นคนละปัญหา จึงแยกให้เห็นชัด"))),
      h("dl", { class: "doubts" }, doubts.map(([value, name, text]) => h("div", {}, h("dt", {}, h("span", { class: "figure" }, value), name), h("dd", {}, text)))))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("The simple average is the best method so far", "ค่าเฉลี่ยแบบง่ายยังเป็นวิธีที่ดีที่สุด")),
        h("p", {}, L(`Always guessing the overall mean misses by ${evidence.test.constant.mae.toFixed(2)} km/h. The weekday and hour average misses by ${best.mae.toFixed(2)}, which is ${gain.mean.toFixed(2)} better (95% interval ${gain.ci95[0].toFixed(2)} to ${gain.ci95[1].toFixed(2)}). Copying yesterday or last week barely helps, because one hour is noisy.`,
          `ถ้าเดาค่าเฉลี่ยรวมทุกครั้งจะพลาด ${evidence.test.constant.mae.toFixed(2)} กม./ชม. ค่าเฉลี่ยตามวันและเวลาพลาด ${best.mae.toFixed(2)} ดีกว่า ${gain.mean.toFixed(2)} (ช่วง 95% คือ ${gain.ci95[0].toFixed(2)} ถึง ${gain.ci95[1].toFixed(2)}) ส่วนการใช้ค่าเมื่อวานหรือสัปดาห์ก่อนแทบไม่ช่วย เพราะค่าของชั่วโมงเดียวแกว่งมาก`)),
        h("p", { class: "note" }, L("This page contains no machine-learning result, because no trained model has been scored on this data yet.", "หน้านี้ยังไม่มีผลของ Machine Learning เพราะยังไม่มีโมเดลที่ฝึกแล้วผ่านการทดสอบกับข้อมูลชุดนี้"))),
      h("div", { class: "stack" }, h("h3", {}, L("Mean absolute error, km/h", "ค่าคลาดเคลื่อนเฉลี่ย (MAE) กม./ชม.")),
        bars([[L("Overall mean", "ค่าเฉลี่ยรวม"), evidence.test.constant.mae], ...LOCAL_MODELS.map((n) => [localName(n), evidence.test.baselines[n].mae])].sort((a, b) => a[1] - b[1])
          .map(([label, value]) => ({ label, value, text: value.toFixed(2), color: label === localName(chosen) ? C.royal : C.normal })), { max: 4.4, label: L("Mean absolute error by method", "ค่าคลาดเคลื่อนเฉลี่ยแยกตามวิธี") }),
        h("p", { class: "note" }, L(`October to December 2025, the same ${int(evidence.test.hours_compared)} hours for every method.`, `ต.ค.–ธ.ค. 2025 ทุกวิธีใช้ ${int(evidence.test.hours_compared)} ชั่วโมงเดียวกัน`))))),
    h("section", { class: "band" }, h("div", { class: "wrap stack" },
      h("h2", { class: "title" }, L("The range weakens in December and when few vehicles report", "ช่วงคาดการณ์แม่นน้อยลงในเดือนธันวาคมและเมื่อมีรถน้อย")),
      h("p", { class: "lede" }, L("Traffic moved faster than in the earlier months the average was built on, so forecasts ran low.", "รถวิ่งเร็วกว่าช่วงก่อนหน้าที่ใช้สร้างค่าเฉลี่ย ค่าคาดการณ์จึงต่ำกว่าความจริง")),
      h("div", { class: "split" },
        h("div", { class: "stack" }, h("h3", {}, L("Measured speeds inside the range, by month", "ความเร็วจริงที่อยู่ในช่วง แยกตามเดือน")), coverage(Object.entries(m.month).map(([k, v]) => [monthName(k), v]), L("Coverage by month", "ความครอบคลุมรายเดือน"))),
        h("div", { class: "stack" }, h("h3", {}, L("By tracked vehicles in the hour", "แยกตามจำนวนรถที่ติดตามได้ในชั่วโมงนั้น")), coverage(["5-9", "10-19", "20+"].map((k) => [L(`${k.replace("-", " to ")} vehicles`, `${k.replace("-", " ถึง ")} คัน`), m.vehicles[k]]), L("Coverage by number of vehicles", "ความครอบคลุมตามจำนวนรถ")))),
      h("p", { class: "note" }, L("Red bars are below 87%.", "แท่งสีแดงคือต่ำกว่า 87%")))),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" }, h("h2", { class: "title" }, L("What this page cannot tell you", "สิ่งที่หน้านี้บอกไม่ได้")),
      h("ul", { class: "bullets" },
        h("li", {}, L("It replays the past. The archive is published months later, so nothing here is live.", "เป็นการย้อนดูอดีต ข้อมูลเผยแพร่ช้าหลายเดือน จึงไม่ใช่ข้อมูลสด")),
        h("li", {}, L("It follows tracked vehicles only, many of them for hire. It is not the speed of all traffic, and it does not count vehicles.", "ใช้เฉพาะรถที่ติดตามได้ ซึ่งหลายคันเป็นรถรับจ้าง ไม่ใช่ความเร็วของรถทั้งหมด และไม่ได้นับจำนวนรถ")),
        h("li", {}, L("It is one average for the area, not a speed for one road or one trip.", "เป็นค่าเฉลี่ยเดียวของทั้งพื้นที่ ไม่ใช่ความเร็วของถนนเส้นใดหรือการเดินทางครั้งใด")),
        h("li", {}, L("These months were explored before the forecasts were scored, so the scores are not a clean final test. That needs 2026 data.", "เคยสำรวจข้อมูลช่วงนี้ก่อนให้คะแนน ผลจึงยังไม่ใช่การทดสอบสุดท้ายที่สะอาด ต้องใช้ข้อมูลปี 2026"))))));
  update();
  return view;
}
