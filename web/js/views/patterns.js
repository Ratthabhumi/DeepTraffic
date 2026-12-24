import { C, chart, scale } from "../charts.js";
import { about } from "../panel.js";
import { L, clock, dataset, day, fill, h, int, link, pct, s, tabs, weekdayName } from "../ui.js";
import { ramp, weekMap, weekdayProfile } from "../week.js";

/** @param {any} app */
export function patterns(app) {
  const { engine, evidence } = app;
  const years = ["2012", "2013", "2014", "2015", "2016", "2017", "2018"];
  let year = "2017", weekday = 4;
  const week = h("div", {}), profile = h("div", { class: "stack" }), facts = h("p", { class: "lede" }), unusual = h("div", { class: "stack" });
  const flagged = new Set(evidence.flagged_hours);

  const firstHour = engine.volume.findIndex((/** @type {number} */ _, /** @type {number} */ i) => engine.actual(i) !== null);
  const span = () => [Math.max(firstHour, engine.indexOf(`${year}-01-01`)), Math.min(engine.volume.length, engine.indexOf(`${+year + 1}-01-01`))];
  /** @type {number[][]} */
  let cells = [];

  function collect() {
    cells = Array.from({ length: 168 }, () => []);
    const [a, b] = span();
    let seen = 0, marks = 0;
    for (let i = a; i < b; i++) {
      const v = engine.actual(i);
      if (v === null) continue;
      seen++;
      if (flagged.has(i)) { marks++; continue; }
      const c = engine.calendar(i);
      cells[c.weekday * 24 + c.hour].push(v);
    }
    cells.forEach((list) => list.sort((p, q) => p - q));
    const share = seen / (b - a);
    fill(facts, L(`${int(seen)} hours recorded in ${year}, ${pct(share, 1)} of the ${year === "2012" ? "hours since 2 October" : year === "2018" ? "hours to 30 September" : "year"}. `, `ปี ${year} มีบันทึก ${int(seen)} ชั่วโมง คิดเป็น ${pct(share, 1)} ของ${year === "2012" ? "ช่วงตั้งแต่ 2 ต.ค." : year === "2018" ? "ช่วงถึง 30 ก.ย." : "ทั้งปี"} `),
      share < 0.6 ? L("With this many gaps, read the pattern with care. ", "ข้อมูลขาดมากขนาดนี้ ควรอ่านรูปแบบอย่างระมัดระวัง ") : "",
      marks ? L(`${int(marks)} hours that look like sensor faults or copied data are left out.`, `ตัดออก ${int(marks)} ชั่วโมงที่ดูเหมือนเซนเซอร์มีปัญหาหรือข้อมูลถูกคัดลอก`) : "");
  }

  const pick = (/** @type {number} */ d) => { const typed = profile.contains(document.activeElement); weekday = d; draw(); if (typed) profile.querySelector("input:checked")?.focus(); };
  function drawWeek() {
    fill(week, weekMap(cells, { weekday, range: [0, 6800], value: int, pick, describe: (medians) => {
      const peak = medians.reduce((/** @type {number} */ best, v, i) => ((v ?? 0) > (medians[best] ?? 0) ? i : best), 0);
      return L(`Median traffic by weekday and hour. The peak is ${weekdayName(Math.floor(peak / 24))} ${clock(peak % 24)} with ${int(medians[peak] ?? 0)} vehicles.`, `ค่ากลางของปริมาณรถตามวันและเวลา สูงสุดคือ${weekdayName(Math.floor(peak / 24))} ${clock(peak % 24)} ที่ ${int(medians[peak] ?? 0)} คัน`);
    } }));
  }

  function drawProfile() {
    fill(profile, weekdayProfile(cells, { weekday, year, ticks: [0, 2000, 4000, 6000, 8000], label: L("Traffic through the day, vehicles per hour", "ปริมาณรถตลอดวัน คันต่อชั่วโมง"), pick, summary: (median, low, high) => {
      const top = median.indexOf(Math.max(...median)), spread = high.map((v, i) => v - low[i]), loose = spread.indexOf(Math.max(...spread));
      return L(`Busiest at ${clock(top)} with ${int(median[top])} vehicles. Days differ most at ${clock(loose)}, where the middle half spans ${int(low[loose])} to ${int(high[loose])}.`, `รถมากที่สุดเวลา ${clock(top)} ที่ ${int(median[top])} คัน แต่ละวันต่างกันมากที่สุดเวลา ${clock(loose)} ซึ่งครึ่งกลางอยู่ระหว่าง ${int(low[loose])} ถึง ${int(high[loose])} คัน`);
    } }));
  }

  function drawUnusual() {
    const [a, b] = span();
    /** @type {{index: number, ratio: number}[]} */
    const days = [];
    for (let d = Math.ceil(a / 24) * 24; d < b; d += 24) {
      let total = 0, normal = 0, n = 0;
      for (let i = d; i < d + 24; i++) {
        const v = engine.actual(i), ref = engine.normal(i);
        if (v === null || !ref || flagged.has(i)) continue;
        total += v; normal += ref.normal; n++;
      }
      if (n >= 20) days.push({ index: d, ratio: total / normal - 1 });
    }
    days.sort((p, q) => Math.abs(q.ratio) - Math.abs(p.ratio));
    const top = days.slice(0, 8), limit = 0.8;
    const inTest = (/** @type {number} */ i) => i >= engine.test[0] && i < engine.test[1];
    fill(unusual, h("h2", { class: "title" }, L(`The strangest days of ${year}`, `วันที่ผิดปกติที่สุดของปี ${year}`)),
      h("p", { class: "note" }, L("Daily traffic against the normal for the same hours, 2012 to early 2016. Holidays are compared with other days off. The data does not say why a day was unusual.", "ปริมาณรถทั้งวันเทียบกับค่าปกติของเวลาเดียวกันในช่วงปี 2012 ถึงต้นปี 2016 วันหยุดราชการเทียบกับวันหยุดอื่น ข้อมูลไม่ได้บอกสาเหตุ")),
      top.length ? h("ul", { class: "odd" }, top.map(({ index, ratio }) => {
        const holiday = engine.calendar(index).holiday;
        const name = day(engine.date(index), { weekday: "short", day: "numeric", month: "short" }) + (holiday ? L(", US holiday", " วันหยุดสหรัฐฯ") : "");
        const bar = chart((w) => { const x = scale(-limit, limit, 0, w), v = Math.max(-limit, Math.min(limit, ratio)); return s("svg", { width: w, height: 22, "aria-hidden": "true" }, s("rect", { x: Math.min(x(0), x(v)), y: 3, width: Math.abs(x(v) - x(0)), height: 16, fill: ratio < 0 ? C.normal : C.royal }), s("line", { x1: x(0), x2: x(0), y1: 0, y2: 22, stroke: C.ink, "stroke-width": 2 })); });
        return h("li", {}, inTest(index) ? h("a", { href: link("forecast", { d: engine.day(index), h: 12, m: engine.product, show: 1 }) }, name) : h("span", {}, name), bar, h("strong", {}, `${ratio > 0 ? "+" : "−"}${pct(Math.abs(ratio))}`));
      })) : h("p", {}, L("No day has enough recorded hours.", "ไม่มีวันที่บันทึกครบพอ")),
      top.some((d) => inTest(d.index)) && h("p", { class: "note" }, L("Linked days fall in the test year and open in the forecast workspace.", "วันที่มีลิงก์อยู่ในปีทดสอบ กดเพื่อเปิดในหน้าพยากรณ์")));
  }

  function draw() { drawWeek(); drawProfile(); }
  function all() { collect(); draw(); drawUnusual(); }
  all();

  return [
    h("section", { class: "mist pad-end" },
      h("div", { class: "wrap head" }, h("h1", { class: "display", tabindex: -1 }, L("The week has a shape", "หนึ่งสัปดาห์มีจังหวะของมัน")), facts),
      h("div", { class: "wrap stack" }, dataset("patterns"), tabs(L("Year", "ปี"), years.map((y) => [y, y]), year, (v) => { year = v; all(); }), week,
        ramp(L("No traffic", "ไม่มีรถ"), L("6,800 per hour", "6,800 คันต่อชั่วโมง")),
        h("p", { class: "note" }, L("Median vehicles per hour. Select a row to see that weekday below.", "ค่ากลางของจำนวนรถต่อชั่วโมง เลือกแถวเพื่อดูวันนั้นด้านล่าง")))),
    h("section", { class: "band" }, h("div", { class: "wrap split wide-left" }, profile, unusual)),
    about(app, "patterns", () => ({ analysis: app.analyses.i94_history })),
  ];
}
