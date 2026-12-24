import { C, bars, hourLines } from "../charts.js";
import { about } from "../panel.js";
import { L, clock, dataset, fill, h, int, pageHead, pct, tabs, weekdayName } from "../ui.js";
import { ramp, weekMap, weekdayProfile } from "../week.js";

const YEARS = ["2024", "2025"];
const one = (/** @type {number} */ v) => v.toFixed(1);

/** Recorded speeds near KMITL, before any forecasting. @param {any} app */
export function speeds(app) {
  const { local } = app, { quality } = local;
  let year = "2025", weekday = 4;
  const facts = h("span", {}), week = h("div", {}), profile = h("div", { class: "stack" }), months = h("div", { class: "stack" });
  /** @type {number[][]} */
  let cells = [];

  function collect() {
    cells = Array.from({ length: 168 }, () => []);
    const from = local.indexOf(`${year}-01-01`), to = Math.min(local.speed.length, local.indexOf(`${+year + 1}-01-01`));
    let measured = 0;
    for (let i = from; i < to; i++) if (local.speed[i] !== null) { cells[local.slot(i)].push(local.speed[i]); measured++; }
    cells.forEach((list) => list.sort((p, q) => p - q));
    fill(facts, L(`${int(measured)} hours measured in ${year}, ${pct(measured / (to - from), 1)} of the year. This is average speed, not a number of vehicles.`,
      `ปี ${year} วัดได้ ${int(measured)} ชั่วโมง คิดเป็น ${pct(measured / (to - from), 1)} ของทั้งปี เป็นความเร็วเฉลี่ย ไม่ใช่จำนวนรถ`));
  }

  const pick = (/** @type {number} */ d) => { const typed = profile.contains(document.activeElement); weekday = d; draw(); if (typed) profile.querySelector("input:checked")?.focus(); };

  function draw() {
    fill(week, weekMap(cells, { weekday, range: [25, 45], value: (v) => L(`${one(v)} km/h`, `${one(v)} กม./ชม.`), pick, describe: (medians) => {
      const slow = medians.reduce((/** @type {number} */ best, v, i) => ((v ?? 99) < (medians[best] ?? 99) ? i : best), 0);
      return L(`Median speed by weekday and hour. The slowest is ${weekdayName(Math.floor(slow / 24))} ${clock(slow % 24)} at ${one(medians[slow] ?? 0)} km/h.`, `ค่ากลางของความเร็วตามวันและเวลา ช้าที่สุดคือ${weekdayName(Math.floor(slow / 24))} ${clock(slow % 24)} ที่ ${one(medians[slow] ?? 0)} กม./ชม.`);
    } }));
    fill(profile, weekdayProfile(cells, { weekday, year, ticks: [0, 20, 40, 60], label: L("Speed through the day, km/h", "ความเร็วตลอดวัน กม./ชม."), pick, summary: (median) => {
      const slow = median.indexOf(Math.min(...median)), fast = median.indexOf(Math.max(...median));
      return L(`Slowest at ${clock(slow)} with ${one(median[slow])} km/h, fastest at ${clock(fast)} with ${one(median[fast])} km/h.`, `ช้าที่สุดเวลา ${clock(slow)} ที่ ${one(median[slow])} กม./ชม. เร็วที่สุดเวลา ${clock(fast)} ที่ ${one(median[fast])} กม./ชม.`);
    } }));
  }
  function all() { collect(); draw(); }
  all();

  const usable = Array.from({ length: 24 }, (_, i) => quality.usable_pct_by_hour[i]), worst = usable.indexOf(Math.min(...usable));
  const typical = quality.vehicles_per_hour_quantiles;
  fill(months, h("h2", { class: "title" }, L("How much was recorded", "มีข้อมูลมากแค่ไหน")),
    h("p", {}, L(`An hour counts only when at least ${quality.min_vehicles} vehicles were tracked. At ${clock(worst)} that happened on ${usable[worst].toFixed(0)}% of days. Missing hours stay missing.`, `นับเฉพาะชั่วโมงที่ติดตามรถได้อย่างน้อย ${quality.min_vehicles} คัน เวลา ${clock(worst)} ทำได้เพียง ${usable[worst].toFixed(0)}% ของวันทั้งหมด ชั่วโมงที่ขาดไม่มีการเติมค่า`)),
    hourLines([{ name: L("Measured", "วัดได้"), values: usable, color: C.ink }], { ticks: [0, 25, 50, 75, 100], format: (v) => `${v.toFixed(0)}%`, label: L("Share of days with a measured speed, by hour, 2024 and 2025", "สัดส่วนวันที่วัดความเร็วได้ แยกตามเวลา ปี 2024 และ 2025"), height: 240 }),
    h("h3", {}, L("Tracked vehicles behind one hourly average", "จำนวนรถที่ใช้คิดค่าเฉลี่ยหนึ่งชั่วโมง")),
    bars([["0.25", L("Quiet hour", "ชั่วโมงที่รถน้อย")], ["0.5", L("Typical hour", "ชั่วโมงทั่วไป")], ["0.75", L("Busy hour", "ชั่วโมงที่รถมาก")]].map(([q, label]) => ({ label, value: typical[q], text: int(typical[q]), color: C.normal })), { max: 30, label: L("Tracked vehicles per hour", "จำนวนรถที่ติดตามได้ต่อชั่วโมง") }),
    h("p", { class: "note" }, L("A quarter of hours have no more vehicles than the first bar, half no more than the second, and three quarters no more than the third.", "หนึ่งในสี่ของชั่วโมงมีรถไม่เกินแท่งแรก ครึ่งหนึ่งไม่เกินแท่งที่สอง และสามในสี่ไม่เกินแท่งที่สาม")));

  return [
    h("section", { class: "mist pad-end" },
      pageHead(L("The roads around KMITL", "ถนนรอบ KMITL"), facts),
      h("div", { class: "wrap stack" }, dataset("speeds"), tabs(L("Year", "ปี"), YEARS.map((y) => [y, y]), year, (v) => { year = v; all(); }), week,
        ramp(L("25 km/h, slower", "25 กม./ชม. ช้ากว่า"), L("45 km/h, faster", "45 กม./ชม. เร็วกว่า")),
        h("p", { class: "note" }, L("Median of hourly average speeds. Darker is faster. Select a row to see that weekday below.", "ค่ากลางของความเร็วเฉลี่ยรายชั่วโมง สีเข้มคือเร็วกว่า เลือกแถวเพื่อดูวันนั้นด้านล่าง")))),
    h("section", { class: "band" }, h("div", { class: "wrap split wide-left" }, profile, months)),
    about(app, "speeds", () => ({ analysis: app.analyses.kmitl_history })),
  ];
}
