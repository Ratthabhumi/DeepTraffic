// The weekly rhythm of any hourly series: a map of the week and one weekday through the day.
// Each page passes its own series and unit. Two series are never drawn together.
import { C, chart, hourLines, hover, legend } from "./charts.js";
import { L, clock, fill, h, s, tabs, weekdayName } from "./ui.js";

/** @param {number[]} sorted @param {number} q */
export const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q, low = Math.floor(at);
  return sorted[low] + (at - low) * ((sorted[low + 1] ?? sorted[low]) - sorted[low]);
};
/** Light to dark royal, from the lowest value to the highest. */
const RAMP = [[232, 237, 251], [152, 171, 247], [31, 63, 224], [10, 18, 48]];
const shade = (/** @type {number} */ t) => {
  const p = Math.max(0, Math.min(0.9999, t)) * (RAMP.length - 1), i = Math.floor(p);
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (p - i) * (RAMP[i + 1][k] - c))).join(" ")})`;
};

/** The key to the map's colours. @param {string} low @param {string} high */
export const ramp = (low, high) => h("div", { class: "ramp" }, h("span", {}, low),
  chart((w) => s("svg", { width: w, height: 14, "aria-hidden": "true" }, Array.from({ length: 24 }, (_, i) => s("rect", { x: (i * w) / 24, y: 0, width: w / 24 + 0.5, height: 14, fill: shade(i / 23) })))), h("span", {}, high));

/**
 * @param {number[][]} cells sorted values for each of the 168 hours of the week, Monday 00:00 first
 * @param {{weekday: number, range: [number, number], describe: (medians: (number | null)[]) => string, value: (v: number) => string, pick: (weekday: number) => void}} options
 */
export function weekMap(cells, { weekday, range, describe, value, pick }) {
  const medians = cells.map((list) => (list.length ? quantile(list, 0.5) : null));
  let g = { left: 0, cw: 1, ch: 1, top: 0 };
  const plot = chart((w) => {
    const left = w < 560 ? 40 : 96, top = 24, ch = w < 560 ? 34 : 40, cw = (w - left) / 24;
    g = { left, cw, ch, top };
    return s("svg", { width: w, height: top + 7 * ch, role: "img", "aria-label": describe(medians) },
      Array.from({ length: 24 }, (_, i) => (i % (w < 560 ? 6 : 3) === 0 ? s("text", { x: left + i * cw, y: 14 }, clock(i)) : null)),
      Array.from({ length: 7 }, (_, d) => [
        s("text", { x: 0, y: top + d * ch + ch / 2 + 5, class: d === weekday ? "bar-value" : null }, weekdayName(d, w < 560 ? "short" : "long")),
        Array.from({ length: 24 }, (_, i) => { const v = medians[d * 24 + i]; return s("rect", { x: left + i * cw, y: top + d * ch, width: cw - 1, height: ch - 2, fill: v === null ? C.white : shade((v - range[0]) / (range[1] - range[0])) }); }),
        d === weekday && s("rect", { x: left - 1, y: top + d * ch - 1, width: 24 * cw + 1, height: ch, fill: "none", stroke: C.ink, "stroke-width": 3 }),
      ]));
  });
  return hover(plot, (x, y) => {
    const i = Math.floor((x - g.left) / g.cw), d = Math.floor((y - g.top) / g.ch);
    if (i < 0 || i > 23 || d < 0 || d > 6) return null;
    const list = cells[d * 24 + i], v = medians[d * 24 + i];
    return { x, y, content: [h("b", {}, `${weekdayName(d)} ${clock(i)}`), v === null ? L("No data", "ไม่มีข้อมูล") : L(`Median ${value(v)}, from ${list.length} days`, `ค่ากลาง ${value(v)} จาก ${list.length} วัน`)] };
  }, (_, y) => { const d = Math.floor((y - g.top) / g.ch); if (d >= 0 && d < 7) pick(d); });
}

/**
 * One weekday through the day: the median and the middle half of days.
 * @param {number[][]} cells @param {{weekday: number, year: string, ticks: number[], format?: (v: number) => string, label: string, summary: (median: number[], low: number[], high: number[]) => string, pick: (weekday: number) => void}} options
 */
export function weekdayProfile(cells, { weekday, year, ticks, format, label, summary, pick }) {
  const day = Array.from({ length: 24 }, (_, i) => cells[weekday * 24 + i]), body = h("div", { class: "stack" });
  if (!day.every((r) => r.length >= 4)) fill(body, h("p", {}, L("Too few recorded days to draw this weekday.", "มีวันที่บันทึกไว้น้อยเกินไปสำหรับวันนี้")));
  else {
    const median = day.map((r) => quantile(r, 0.5)), low = day.map((r) => quantile(r, 0.25)), high = day.map((r) => quantile(r, 0.75));
    fill(body, legend([["line", C.ink, L("Median", "ค่ากลาง")], ["range", C.sky, L("Middle half of days", "ครึ่งกลางของวันทั้งหมด")]]),
      hourLines([{ name: L("Median", "ค่ากลาง"), values: median, color: C.ink }], { ticks, format, band: { low, high }, label }), h("p", {}, summary(median, low, high)));
  }
  return [h("h2", { class: "title" }, L(`A typical ${weekdayName(weekday)} in ${year}`, `${weekdayName(weekday)}ทั่วไปในปี ${year}`)),
    tabs(L("Weekday", "วันในสัปดาห์"), Array.from({ length: 7 }, (_, d) => [String(d), weekdayName(d, "short")]), String(weekday), (v) => pick(+v), true), body];
}
