import { C, chart, hover, legend, path, scale, table, yAxis } from "../charts.js";
import { MODEL_NAMES } from "../engine.js";
import { L, check, clock, dataset, day, fill, h, int, link, modelName, pageHead, pct, s, tabs } from "../ui.js";

const WEAK = 0.87; // the same warning threshold as the Release 1 app
const WINDOWS = { "1": 0, "3": 2, "7": 6 };

/** @param {any} app @param {URLSearchParams} params */
export function forecast(app, params) {
  const { engine, evidence } = app;
  const [from, to] = engine.test;
  const lastDay = engine.day(to - 1), firstDay = engine.day(from);
  const wanted = params.get("d") ?? "";
  const validDay = /^\d{4}-\d{2}-\d{2}$/.test(wanted) && wanted >= firstDay && wanted <= lastDay && !Number.isNaN(Date.parse(wanted));
  const state = {
    day: validDay ? wanted : "2018-05-15",
    hour: Math.max(0, Math.min(23, Math.trunc(+(params.get("h") ?? 17)) || 0)),
    model: MODEL_NAMES.includes(params.get("m") ?? "") ? /** @type {string} */ (params.get("m")) : engine.product,
    window: "1", ribbon: true, reveal: params.get("show") === "1",
  };
  let timer = 0;
  const target = () => engine.indexOf(state.day, state.hour);

  // Controls
  const date = h("input", { type: "date", min: firstDay, max: lastDay, value: state.day, id: "day", "aria-describedby": "day-note",
    onchange: () => { if (date.value && date.validity.valid) { stop(); state.day = date.value; update(); } else dateNote(); } });
  const note = h("p", { class: "sr", id: "day-note", role: "status" });
  const dateNote = () => {
    note.className = "alert";
    fill(note, L(`Choose a date from ${firstDay} to ${lastDay}.`, `เลือกวันที่ระหว่าง ${firstDay} ถึง ${lastDay}`));
  };
  const slider = h("input", { type: "range", min: 0, max: 23, value: state.hour, id: "hour", oninput: () => { stop(); state.hour = +slider.value; update(); } });
  const hourText = h("label", { for: "hour" });
  const shift = (/** @type {number} */ by) => {
    const next = target() + by;
    if (next < from || next >= to) return false;
    state.day = engine.day(next); state.hour = engine.calendar(next).hour;
    update();
    return true;
  };
  const step = (by, text, label) => h("button", { class: "step", type: "button", "aria-label": label, onclick: () => { stop(); shift(by); } }, text);
  const back = step(-1, "−", L("One hour earlier", "ย้อนหนึ่งชั่วโมง")), ahead = step(1, "+", L("One hour later", "ถัดไปหนึ่งชั่วโมง"));
  const playButton = h("button", { class: "button plain", type: "button", onclick: () => (timer ? stop() : play()) });
  const playText = () => fill(playButton, timer ? L("Pause", "หยุด") : L("Play the hours", "เล่นทีละชั่วโมง"));
  function stop() { clearInterval(timer); timer = 0; playText(); }
  function play() { timer = window.setInterval(() => { if (!shift(1)) stop(); }, 900); playText(); }
  app.leave.push(() => clearInterval(timer));
  playText();

  const modelSlot = h("div", {}), windowSlot = h("div", {});
  const drawModels = () => fill(modelSlot, tabs(L("Model", "โมเดล"), MODEL_NAMES.map((n) => [n, modelName(n)]), state.model, (v) => { state.model = v; update(); }));
  fill(windowSlot, tabs(L("History shown", "ช่วงที่แสดง"), [["1", L("Day", "วันนี้")], ["3", L("3 days", "3 วัน")], ["7", L("Week", "สัปดาห์")]], state.window, (v) => { state.window = v; update(); }, true));

  const revealBox = check(L("Reveal the real count", "เฉลยจำนวนจริง"), state.reveal, (on) => { state.reveal = on; update(); });

  /** @param {string} name @param {() => [string, number]} choose */
  const example = (name, choose) => h("button", { class: "button plain", type: "button", onclick: () => { stop(); [state.day, state.hour] = choose(); update(); } }, name);
  const largestMiss = () => {
    let worst = from, size = 0;
    for (let i = from; i < to; i++) {
      const f = engine.forecast(i, state.model), y = engine.actual(i);
      if (y !== null && f.status !== "unavailable" && Math.abs(f.forecast - y) > size) { worst = i; size = Math.abs(f.forecast - y); }
    }
    return /** @type {[string, number]} */ ([engine.day(worst), engine.calendar(worst).hour]);
  };

  // Main chart
  /** @type {any} */
  let geometry = null;
  const drawing = chart((width) => {
    const height = Math.max(300, Math.min(460, width * 0.52));
    const start = engine.indexOf(state.day) - 24 * WINDOWS[state.window], end = engine.indexOf(state.day) + 23;
    const t = target();
    const left = 50, right = width - 10, top = 26, bottom = height - 30;
    const x = scale(start - 0.5, end + 0.5, left, right), y = scale(0, 8000, bottom, top);
    geometry = { start, end, left, right, x, y };
    const slot = x(1) - x(0);
    const indices = Array.from({ length: end - start + 1 }, (_, i) => start + i);
    const past = state.ribbon ? indices.filter((i) => i < t).map((i) => engine.forecast(i, state.model)).filter((f) => f.status !== "unavailable") : [];
    const f = engine.forecast(t, state.model), actual = engine.actual(t);
    const points = (/** @type {number[]} */ list) => list.map((i) => { const v = engine.actual(i); return v === null ? null : /** @type {[number, number]} */ ([x(i), y(v)]); });
    const normal = indices.map((i) => { const n = engine.normal(i); return n ? /** @type {[number, number]} */ ([x(i), y(n.normal)]) : null; });
    const missed = (g) => { const v = engine.actual(g.index); return v !== null && (v < g.low || v > g.high); };
    const thick = Math.max(12, Math.min(26, slot * 0.8));
    const dayTicks = state.window === "1" ? null : indices.filter((i) => engine.calendar(i).hour === 0);
    const every = width < 520 ? 6 : 3;
    return s("svg", { width, height, role: "img", "aria-label": describe(f) },
      yAxis(y, [0, 2000, 4000, 6000, 8000], left, right),
      s("text", { x: 0, y: 13 }, L("Vehicles per hour", "คันต่อชั่วโมง")),
      dayTicks
        ? dayTicks.map((i) => [s("line", { x1: x(i - 0.5), x2: x(i - 0.5), y1: top, y2: bottom, stroke: C.rule }), s("text", { x: x(i - 0.5) + 4, y: height - 8 }, day(engine.date(i), width < 520 && state.window === "7" ? { day: "numeric" } : { weekday: "short", day: "numeric" }))])
        : indices.filter((i) => (i - start) % every === 0).map((i) => s("text", { x: x(i), y: height - 8, "text-anchor": "middle" }, clock(i - start))),
      past.map((g) => s("rect", { x: x(g.index) - slot / 2, y: y(g.high), width: slot + 0.3, height: y(g.low) - y(g.high), fill: C.band })),
      s("path", { d: path(normal), fill: "none", stroke: C.normal, "stroke-width": 1.5, "stroke-dasharray": "5 5" }),
      state.ribbon && s("path", { d: path(indices.filter((i) => i < t).map((i) => { const g = engine.forecast(i, state.model); return g.status === "unavailable" ? null : /** @type {[number, number]} */ ([x(i), y(g.forecast)]); })), fill: "none", stroke: C.royal, "stroke-width": 1.75 }),
      s("path", { d: path(points(indices.filter((i) => i < t))), fill: "none", stroke: C.ink, "stroke-width": 3, "stroke-linejoin": "round" }),
      state.reveal && s("path", { d: path(points(indices.filter((i) => i >= t - 1))), fill: "none", stroke: C.ink, "stroke-width": 2, opacity: 0.4 }),
      past.filter(missed).map((g) => s("rect", { x: x(g.index) - 5, y: y(engine.actual(g.index)) - 5, width: 10, height: 10, fill: C.red, stroke: C.white, "stroke-width": 2 })),
      s("line", { x1: x(t - 0.5), x2: x(t - 0.5), y1: top, y2: bottom, stroke: C.ink, "stroke-width": 1.5 }),
      width >= 520 && s("text", { x: x(t - 0.5) - 6, y: 13, "text-anchor": x(t) > width * 0.45 ? "end" : "start", fill: C.ink, class: "now" }, L("Forecast made here", "ออกค่าคาดการณ์ตรงนี้")),
      f.status !== "unavailable" && [
        s("rect", { x: x(t) - thick / 2, y: y(f.high), width: thick, height: y(f.low) - y(f.high), fill: C.sky, stroke: C.royal, "stroke-width": 1.5 }),
        s("circle", { cx: x(t), cy: y(f.forecast), r: 7, fill: C.royal, stroke: C.white, "stroke-width": 2 }),
      ],
      state.reveal && actual !== null && s("rect", { x: x(t) - 6, y: y(actual) - 6, width: 12, height: 12, fill: f.status !== "unavailable" && missed(f) ? C.red : C.ink, stroke: C.white, "stroke-width": 2 }));
  });
  hover(drawing, (px, py) => {
    if (!geometry || px < geometry.left) return null;
    const i = Math.round(geometry.start - 0.5 + ((px - geometry.left) / (geometry.right - geometry.left)) * (geometry.end - geometry.start + 1));
    if (i < geometry.start || i > geometry.end) return null;
    const f = engine.forecast(i, state.model), y = engine.actual(i), n = engine.normal(i), t = target();
    const known = i < t || state.reveal;
    return { x: geometry.x(i), y: Math.max(py, 60), content: [
      h("b", {}, `${day(engine.date(i), { weekday: "short", day: "numeric", month: "short" })} ${clock(engine.calendar(i).hour)}`),
      h("div", {}, !known ? L("Count not known yet", "ยังไม่รู้จำนวนจริง") : y === null ? L("Count not recorded", "ไม่มีบันทึก") : L(`Counted ${int(y)}`, `จริง ${int(y)}`)),
      i <= t && f.status !== "unavailable" && h("div", {}, L(`Forecast ${int(f.forecast)} (${int(f.low)} to ${int(f.high)})`, `คาดการณ์ ${int(f.forecast)} (${int(f.low)} ถึง ${int(f.high)})`)),
      n && h("div", {}, L(`Normal ${int(n.normal)}`, `ปกติ ${int(n.normal)}`))] };
  }, (px) => {
    if (!geometry) return;
    const i = Math.round(geometry.start - 0.5 + ((px - geometry.left) / (geometry.right - geometry.left)) * (geometry.end - geometry.start + 1));
    if (i >= Math.max(from, geometry.start) && i <= geometry.end) { stop(); state.day = engine.day(i); state.hour = engine.calendar(i).hour; update(); }
  });

  function describe(f) {
    const when = `${day(engine.date(f.index))} ${clock(state.hour)}`;
    return f.status === "unavailable" ? L(`No forecast for ${when}.`, `ไม่มีค่าคาดการณ์ของ ${when}`)
      : L(`${when}. Forecast ${int(f.forecast)} vehicles, range ${int(f.low)} to ${int(f.high)}.`, `${when} คาดการณ์ ${int(f.forecast)} คัน ช่วง ${int(f.low)} ถึง ${int(f.high)} คัน`);
  }

  // Parts that follow the forecast
  const verdict = h("div", { class: "verdict on-dark" });
  const live = h("p", { class: "sr", role: "status" });
  const chartLegend = h("div", {});
  const comparison = h("div", { class: "stack" }), whatIf = h("div", { class: "stack" }), numbers = h("div", {});
  let speak = 0;

  function update() {
    const t = target(), f = engine.forecast(t, state.model), calendar = engine.calendar(t), n = engine.normal(t), y = engine.actual(t);
    date.value = state.day; slider.value = String(state.hour);
    note.className = "sr"; fill(note);
    slider.setAttribute("aria-valuetext", clock(state.hour));
    fill(hourText, L("Hour to forecast: ", "ชั่วโมงที่จะพยากรณ์: "), h("strong", {}, clock(state.hour)));
    back.disabled = t <= from; ahead.disabled = t >= to - 1;
    history.replaceState(null, "", link("forecast", { d: state.day, h: state.hour, m: state.model, ...(state.reveal ? { show: 1 } : {}) }));
    fill(chartLegend, legend([
      ["line", C.ink, L("Counted", "นับได้จริง")],
      ...(state.ribbon ? [/** @type {any} */ (["line", C.royal, L("Forecast, one hour ahead", "คาดการณ์ล่วงหน้า 1 ชม.")])] : [["dot", C.royal, L("Forecast", "คาดการณ์")]]),
      ["range", C.sky, L("90% range", "ช่วง 90%")],
      ["line", C.normal, L("Normal traffic", "ปริมาณปกติ"), "5 5"],
      ["square", C.red, L("Count outside the range", "ค่าจริงนอกช่วง")],
    ]));
    drawing.redraw();
    drawVerdict(f, calendar, n, y);
    drawComparison(t, y);
    drawWhatIf(t, f);
    drawNumbers(t);
    clearTimeout(speak);
    speak = window.setTimeout(() => fill(live, describe(f)), 500); // one announcement after the slider rests
  }

  function drawVerdict(f, calendar, n, y) {
    verdict.classList.toggle("none", f.status === "unavailable");
    const kind = calendar.holiday ? L("US federal holiday", "วันหยุดราชการสหรัฐฯ") : calendar.off ? L("weekend", "วันหยุดสุดสัปดาห์") : L("workday", "วันทำงาน");
    const heading = h("h2", {}, `${day(engine.date(f.index))}, ${clock(state.hour)}`, h("br"), kind);
    if (f.status === "unavailable") {
      const when = f.missing.map((i) => `${day(engine.date(i), { day: "numeric", month: "short", year: "numeric" })} ${clock(engine.calendar(i).hour)}`).join(", ");
      fill(verdict, heading, h("p", { class: "title" }, L("No forecast", "ไม่มีค่าคาดการณ์")),
        h("p", {}, L(`The model needs a count that was never recorded: ${when}. It does not guess. Move to another hour.`, `ข้อมูลที่โมเดลต้องใช้ไม่ได้ถูกบันทึกไว้: ${when} ระบบไม่เดาตัวเลขแทน ลองเลื่อนไปเวลาอื่น`)));
      return;
    }
    const gap = n && f.forecast - n.normal, percent = n && (100 * gap) / n.normal;
    const compare = !n ? null : f.forecast > n.high ? L("Busier than normal", "มากกว่าปกติ") : f.forecast < n.low ? L("Quieter than normal", "น้อยกว่าปกติ") : L("Close to normal", "ใกล้เคียงปกติ");
    const m = evidence.test.models[state.model];
    const weak = [
      [m.by_month[state.day.slice(0, 7)], L("this month", "เดือนนี้")], [m.by_hour[state.hour], L("this hour", "เวลานี้")],
      ...(calendar.holiday ? [[m.by_federal_holiday["1"], L("US holidays", "วันหยุดราชการสหรัฐฯ")]] : []),
    ].filter(([v]) => v.coverage < WEAK);
    const inside = y !== null && y >= f.low && y <= f.high;
    fill(verdict, heading,
      h("p", {}, h("span", { class: "number" }, int(f.forecast)), h("br"), L("vehicles per hour, ", "คันต่อชั่วโมง โดย "), modelName(state.model)),
      h("p", { class: "range" }, L(`${int(f.low)} to ${int(f.high)}`, `${int(f.low)} ถึง ${int(f.high)}`)),
      h("p", {}, L(`Ranges like this held the real count ${pct(m.interval.coverage)} of the time over the test year. This one is not guaranteed.`, `ตลอดปีทดสอบ ช่วงแบบนี้ครอบคลุมค่าจริง ${pct(m.interval.coverage)} ของทั้งหมด แต่ไม่รับประกันสำหรับครั้งนี้`)),
      compare && h("p", {}, h("strong", {}, compare), h("br"), L(`${int(Math.abs(gap))} ${gap >= 0 ? "above" : "below"} the usual ${int(n.normal)} (${percent >= 0 ? "+" : "−"}${Math.abs(percent).toFixed(0)}%)`, `${gap >= 0 ? "สูงกว่า" : "ต่ำกว่า"}ค่าปกติ ${int(n.normal)} อยู่ ${int(Math.abs(gap))} คัน (${percent >= 0 ? "+" : "−"}${Math.abs(percent).toFixed(0)}%)`)),
      f.status === "suspect" && h("p", { class: "alert" }, L("An input is under 50 vehicles, so the sensor may have failed. Do not rely on this forecast.", "ข้อมูลที่ใช้มีค่าต่ำกว่า 50 คัน เซนเซอร์อาจมีปัญหา ไม่ควรเชื่อค่าคาดการณ์นี้")),
      weak.length > 0 && h("p", { class: "alert" }, L("Take care: ", "ระวัง: "), weak.map(([v, name]) => L(`${name} held only ${pct(v.coverage)}`, `${name}ครอบคลุมค่าจริงเพียง ${pct(v.coverage)}`)).join(", "), L(". Target 90%, known in hindsight.", " เป้าหมายคือ 90% (รู้จากการดูย้อนหลัง)")),
      h("div", { class: "push" }, state.reveal
        ? h("p", { class: y !== null && !inside ? "miss" : "held" }, y === null ? L("The real count was never recorded.", "ไม่มีบันทึกจำนวนจริง")
          : L(`Counted: ${int(y)}. ${inside ? "Inside" : "Outside"} the range, off by ${int(Math.abs(y - f.forecast))}.`, `จำนวนจริง ${int(y)} คัน อยู่${inside ? "ใน" : "นอก"}ช่วง คลาดเคลื่อน ${int(Math.abs(y - f.forecast))} คัน`))
        : h("button", { class: "button", type: "button", onclick: () => { state.reveal = true; revealBox.querySelector("input").checked = true; update(); revealBox.querySelector("input").focus(); } }, L("Reveal the real count", "เฉลยจำนวนจริง"))));
  }

  function drawComparison(t, y) {
    const rows = MODEL_NAMES.map((name) => ({ name, f: engine.forecast(t, name) }));
    fill(comparison, h("h2", { class: "title" }, L("The same hour, four ways", "ชั่วโมงเดียวกัน สี่วิธี")));
    if (rows[0].f.status === "unavailable") { comparison.append(h("p", { class: "note" }, L("No model can forecast this hour.", "ไม่มีโมเดลใดออกค่าคาดการณ์ของชั่วโมงนี้ได้"))); return; }
    const values = rows.flatMap((r) => [r.f.low, r.f.high]).concat(state.reveal && y !== null ? [y] : []);
    const low = Math.max(0, Math.floor((Math.min(...values) - 200) / 500) * 500), high = Math.ceil((Math.max(...values) + 200) / 500) * 500;
    comparison.append(chart((width) => {
      const step = 62, height = rows.length * step + 30, x = scale(low, high, 8, width - 8);
      return s("svg", { width, height, role: "img", "aria-label": rows.map((r) => `${modelName(r.name)}: ${int(r.f.forecast)} (${int(r.f.low)}–${int(r.f.high)})`).join("; ") },
        rows.map((r, i) => {
          const top = i * step + 32;
          return [
            s("text", { x: 8, y: top - 10, fill: C.ink, "font-weight": r.name === state.model ? 700 : 500, class: "bar-label" }, `${modelName(r.name)}  ${int(r.f.forecast)}`),
            s("line", { x1: 8, x2: width - 8, y1: top + 7, y2: top + 7, stroke: C.rule }),
            s("rect", { x: x(r.f.low), y: top, width: x(r.f.high) - x(r.f.low), height: 14, fill: C.sky }),
            s("circle", { cx: x(r.f.forecast), cy: top + 7, r: 7, fill: r.name === state.model ? C.royal : C.white, stroke: C.royal, "stroke-width": 3 }),
          ];
        }),
        state.reveal && y !== null && s("line", { x1: x(y), x2: x(y), y1: 24, y2: height - 24, stroke: C.ink, "stroke-width": 2 }),
        state.reveal && y !== null && s("text", { x: Math.min(Math.max(x(y), 50), width - 50), y: height - 4, "text-anchor": "middle", fill: C.ink, "font-weight": 700, class: "bar-value" }, L(`Counted ${int(y)}`, `จริง ${int(y)}`)),
        s("text", { x: 8, y: height - 4 }, state.reveal && y !== null && x(y) < 130 ? "" : int(low)),
        s("text", { x: width - 8, y: height - 4, "text-anchor": "end" }, state.reveal && y !== null && x(y) > width - 130 ? "" : int(high)));
    }), h("p", { class: "note" }, L("Dots are forecasts and bars are 90% ranges. The scale does not start at zero.", "จุดคือค่าคาดการณ์ แถบคือช่วง 90% สเกลไม่ได้เริ่มจากศูนย์")));
  }

  function drawWhatIf(t, f) {
    const names = [L("One hour before", "1 ชั่วโมงก่อน"), L("Same hour yesterday", "เวลาเดียวกันเมื่อวาน"), L("Same hour last week", "เวลาเดียวกันสัปดาห์ก่อน")];
    fill(whatIf, h("h2", { class: "title" }, L("Change what the model sees", "ลองเปลี่ยนสิ่งที่โมเดลเห็น")),
      h("p", { class: "note" }, L("A forecast reads three earlier counts and the calendar, nothing else. Move a count and the model runs again.", "ค่าคาดการณ์ใช้จำนวนรถก่อนหน้า 3 ค่ากับปฏิทินเท่านั้น เลื่อนค่าใดค่าหนึ่ง แล้วโมเดลจะคำนวณใหม่ทันที")));
    if (f.status === "unavailable") { whatIf.append(h("p", {}, L("One of the three counts is missing for this hour.", "ชั่วโมงนี้ขาดข้อมูลบางค่าจากสามค่านี้"))); return; }
    const lags = [...f.lags];
    const answer = h("p", { class: "lede", role: "status" });
    const run = () => {
      const p = engine.predict(state.model, t, lags), change = p - f.forecast, touched = lags.some((v, i) => v !== f.lags[i]);
      fill(answer, h("strong", {}, L(`${int(p)} vehicles`, `${int(p)} คัน`)), touched
        ? L(`, ${int(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} than the real inputs gave. These inputs are made up, so no range is shown.`, ` ${change >= 0 ? "มากกว่า" : "น้อยกว่า"}ผลจากข้อมูลจริง ${int(Math.abs(change))} คัน ข้อมูลนี้สมมติขึ้น จึงไม่แสดงช่วงคาดการณ์`)
        : L(", from the real inputs.", " จากข้อมูลจริง"));
    };
    const sliders = lags.map((v, i) => {
      const out = h("output", {}, int(v));
      const input = h("input", { type: "range", min: 0, max: 7300, step: 1, value: v, "aria-label": names[i], oninput: () => { lags[i] = +input.value; fill(out, int(lags[i])); run(); } });
      return { input, out, node: h("div", { class: "field" }, h("span", {}, names[i]), out, input) };
    });
    run();
    whatIf.append(h("div", { class: "inputs" }, sliders.map((x) => x.node)), answer,
      h("p", {}, h("button", { class: "button plain", type: "button", onclick: () => { sliders.forEach((x, i) => { lags[i] = f.lags[i]; x.input.value = String(f.lags[i]); fill(x.out, int(f.lags[i])); }); run(); } }, L("Restore the real counts", "กลับไปใช้ค่าจริง"))));
    if (state.model === "historical_average" || state.model === "last_week") {
      whatIf.append(h("p", { class: "note" }, state.model === "last_week" ? L("This baseline only repeats last week's count.", "วิธีนี้ใช้เพียงจำนวนรถของสัปดาห์ก่อนเท่านั้น") : L("This baseline reads only the weekday and hour, so the counts change nothing.", "วิธีนี้ดูเพียงวันและเวลา การเปลี่ยนจำนวนรถจึงไม่มีผล")));
    }
  }

  function drawNumbers(t) {
    const first = engine.indexOf(state.day);
    fill(numbers, table(L("This day as a table", "ตารางข้อมูลของวันนี้"),
      [L("Hour", "เวลา"), L("Forecast", "คาดการณ์"), L("Lower", "ขอบล่าง"), L("Upper", "ขอบบน"), L("Counted", "นับได้จริง"), L("Normal", "ปกติ")],
      Array.from({ length: 24 }, (_, i) => {
        const f = engine.forecast(first + i, state.model), y = engine.actual(first + i), hidden = first + i > t, n = engine.normal(first + i);
        const dash = L("none", "ไม่มี"), later = L("later", "ยังไม่ถึง"), none = f.status === "unavailable";
        return [clock(i), hidden ? later : none ? dash : int(f.forecast), hidden ? later : none ? dash : int(f.low), hidden ? later : none ? dash : int(f.high),
          first + i >= t && !state.reveal ? later : y === null ? dash : int(y), n ? int(n.normal) : dash];
      })));
  }

  drawModels();
  const view = h("div", {},
    h("section", { class: "mist pad-end" },
      pageHead(L("Forecast an hour", "พยากรณ์หนึ่งชั่วโมง"), L("Pick an hour from the test year. The model sees only what was known one hour earlier.", "เลือกชั่วโมงจากปีทดสอบ โมเดลจะเห็นเฉพาะข้อมูลที่รู้ก่อนหน้านั้นหนึ่งชั่วโมง")),
      h("div", { class: "wrap stack" },
        dataset("forecast"),
        h("div", { class: "console" },
          h("div", { class: "field" }, h("label", { for: "day" }, L("Date", "วันที่")), date),
          h("div", { class: "field" }, hourText, h("div", { class: "hour-line" }, back, slider, ahead)),
          playButton),
        note, modelSlot,
        h("div", { class: "bench" },
          h("div", { class: "bench-chart" },
            h("div", { class: "row" }, windowSlot,
              check(L("Every hour's forecast", "ค่าคาดการณ์ทุกชั่วโมง"), state.ribbon, (on) => { state.ribbon = on; update(); }), revealBox),
            h("br"), chartLegend, drawing),
          verdict),
        live,
        h("div", { class: "row" }, h("strong", {}, L("Go to", "ไปที่")),
          example(L("An ordinary evening", "เย็นวันธรรมดา"), () => ["2018-05-15", 17]),
          example(L("Christmas morning", "เช้าวันคริสต์มาส"), () => ["2017-12-25", 6]),
          example(L("A missing count", "ข้อมูลขาดหาย"), () => ["2017-12-05", 18]),
          example(L("This model's worst miss", "ครั้งที่พลาดมากที่สุด"), largestMiss)),
        numbers)),
    h("section", { class: "band" }, h("div", { class: "wrap split" }, whatIf, comparison)),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "title" }, L("What this forecast cannot do", "ข้อจำกัดของค่าคาดการณ์นี้")),
      h("ul", { class: "bullets" },
        h("li", {}, L("It looks one hour ahead. The models were trained and tested for that horizon only, so no other horizon is offered.", "พยากรณ์ล่วงหน้าหนึ่งชั่วโมงเท่านั้น เพราะโมเดลถูกฝึกและทดสอบที่ระยะนี้ จึงไม่มีระยะอื่นให้เลือก")),
        h("li", {}, L("It counts vehicles. It knows nothing about speed, travel time or the best route.", "บอกจำนวนรถเท่านั้น ไม่รู้ความเร็ว เวลาเดินทาง หรือเส้นทางที่ควรใช้")),
        h("li", {}, L("It cannot see crashes, roadworks or weather.", "มองไม่เห็นอุบัติเหตุ งานก่อสร้าง หรือสภาพอากาศ"))))));
  update();
  return view;
}
