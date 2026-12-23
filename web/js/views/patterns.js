import { C, chart, hourLines, hover, legend, scale } from "../charts.js";
import { L, clock, day, fill, h, int, link, pct, s, tabs, weekdayName } from "../ui.js";

const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q, low = Math.floor(at);
  return sorted[low] + (at - low) * ((sorted[low + 1] ?? sorted[low]) - sorted[low]);
};
/** Light to dark royal, for amount of traffic. */
const RAMP = [[232, 237, 251], [152, 171, 247], [31, 63, 224], [10, 18, 48]];
const shade = (t) => {
  const p = Math.max(0, Math.min(0.9999, t)) * (RAMP.length - 1), i = Math.floor(p);
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (p - i) * (RAMP[i + 1][k] - c))).join(" ")})`;
};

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

  function drawWeek() {
    const medians = cells.map((list) => (list.length ? quantile(list, 0.5) : null));
    const peak = medians.reduce((best, v, i) => ((v ?? 0) > (medians[best] ?? 0) ? i : best), 0);
    let g = { left: 0, cw: 1, ch: 1, top: 0 };
    const plot = chart((w) => {
      const left = w < 560 ? 40 : 96, top = 24, ch = w < 560 ? 34 : 40, cw = (w - left) / 24;
      g = { left, cw, ch, top };
      return s("svg", { width: w, height: top + 7 * ch, role: "img", "aria-label": L(`Median traffic by weekday and hour. The peak is ${weekdayName(Math.floor(peak / 24))} ${clock(peak % 24)} with ${int(medians[peak] ?? 0)} vehicles.`, `ค่ากลางของปริมาณรถตามวันและเวลา สูงสุดคือ${weekdayName(Math.floor(peak / 24))} ${clock(peak % 24)} ที่ ${int(medians[peak] ?? 0)} คัน`) },
        Array.from({ length: 24 }, (_, i) => (i % (w < 560 ? 6 : 3) === 0 ? s("text", { x: left + i * cw, y: 14 }, clock(i)) : null)),
        Array.from({ length: 7 }, (_, d) => [
          s("text", { x: 0, y: top + d * ch + ch / 2 + 5, class: d === weekday ? "bar-value" : null }, weekdayName(d, w < 560 ? "short" : "long")),
          Array.from({ length: 24 }, (_, i) => { const v = medians[d * 24 + i]; return s("rect", { x: left + i * cw, y: top + d * ch, width: cw - 1, height: ch - 2, fill: v === null ? C.white : shade(v / 6800) }); }),
          d === weekday && s("rect", { x: left - 1, y: top + d * ch - 1, width: 24 * cw + 1, height: ch, fill: "none", stroke: C.ink, "stroke-width": 3 }),
        ]));
    });
    hover(plot, (x, y) => {
      const i = Math.floor((x - g.left) / g.cw), d = Math.floor((y - g.top) / g.ch);
      if (i < 0 || i > 23 || d < 0 || d > 6) return null;
      const list = cells[d * 24 + i];
      return { x, y, content: [h("b", {}, `${weekdayName(d)} ${clock(i)}`), list.length ? L(`Median ${int(medians[d * 24 + i] ?? 0)}, from ${list.length} days`, `ค่ากลาง ${int(medians[d * 24 + i] ?? 0)} จาก ${list.length} วัน`) : L("No data", "ไม่มีข้อมูล")] };
    }, (_, y) => { const d = Math.floor((y - g.top) / g.ch); if (d >= 0 && d < 7) { weekday = d; draw(); } });
    fill(week, plot);
  }

  function drawProfile() {
    const heading = h("h2", { class: "title" }, L(`A typical ${weekdayName(weekday)} in ${year}`, `${weekdayName(weekday)}ทั่วไปในปี ${year}`));
    const picker = tabs(L("Weekday", "วันในสัปดาห์"), Array.from({ length: 7 }, (_, d) => [String(d), weekdayName(d, "short")]), String(weekday), (v) => { weekday = +v; drawWeek(); drawBody(); }, true);
    const body = h("div", { class: "stack" });
    const drawBody = () => {
      const now = Array.from({ length: 24 }, (_, i) => cells[weekday * 24 + i]);
      if (!now.every((r) => r.length >= 4)) { fill(body, h("p", {}, L("Too few recorded days to draw this weekday.", "มีวันที่บันทึกไว้น้อยเกินไปสำหรับวันนี้"))); return; }
      fill(heading, L(`A typical ${weekdayName(weekday)} in ${year}`, `${weekdayName(weekday)}ทั่วไปในปี ${year}`));
      const median = now.map((r) => quantile(r, 0.5)), low = now.map((r) => quantile(r, 0.25)), high = now.map((r) => quantile(r, 0.75));
      const top = median.indexOf(Math.max(...median)), spread = high.map((v, i) => v - low[i]), loose = spread.indexOf(Math.max(...spread));
      fill(body, legend([["line", C.ink, L("Median", "ค่ากลาง")], ["range", C.sky, L("Middle half of days", "ครึ่งกลางของวันทั้งหมด")]]),
        hourLines([{ name: L("Median", "ค่ากลาง"), values: median, color: C.ink }], { ticks: [0, 2000, 4000, 6000, 8000], band: { low, high }, label: L("Traffic through the day", "ปริมาณรถตลอดวัน") }),
        h("p", {}, L(`Busiest at ${clock(top)} with ${int(median[top])} vehicles. Days differ most at ${clock(loose)}, where the middle half spans ${int(low[loose])} to ${int(high[loose])}.`, `รถมากที่สุดเวลา ${clock(top)} ที่ ${int(median[top])} คัน แต่ละวันต่างกันมากที่สุดเวลา ${clock(loose)} ซึ่งครึ่งกลางอยู่ระหว่าง ${int(low[loose])} ถึง ${int(high[loose])} คัน`)));
    };
    drawBody();
    fill(profile, heading, picker, body);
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
      h("div", { class: "wrap stack" }, tabs(L("Year", "ปี"), years.map((y) => [y, y]), year, (v) => { year = v; all(); }), week,
        h("div", { class: "ramp" }, h("span", {}, L("No traffic", "ไม่มีรถ")), chart((w) => s("svg", { width: w, height: 14, "aria-hidden": "true" }, Array.from({ length: 24 }, (_, i) => s("rect", { x: (i * w) / 24, y: 0, width: w / 24 + 0.5, height: 14, fill: shade(i / 23) })))), h("span", {}, L("6,800 per hour", "6,800 คันต่อชั่วโมง"))),
        h("p", { class: "note" }, L("Median vehicles per hour. Select a row to see that weekday below.", "ค่ากลางของจำนวนรถต่อชั่วโมง เลือกแถวเพื่อดูวันนั้นด้านล่าง")))),
    h("section", { class: "band" }, h("div", { class: "wrap split wide-left" }, profile, unusual)),
  ];
}
