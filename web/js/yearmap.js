import { C, chart, hover } from "./charts.js";
import { L, clock, day, h, int, link } from "./ui.js";

/**
 * Every hour of the test year as one cell: days run across, hours run down.
 * Narrow screens fold the year into shorter strips. A click opens that hour.
 * @param {any} app @param {string} model
 */
export function yearMap(app, model) {
  const { engine } = app;
  const [from, to] = engine.test;
  const days = (to - from) / 24;
  const { result, n, coverage } = app.score(model);
  const LABEL = 22, GAP = 14;
  let g = { cell: 3, strips: 1, per: days, rowHeight: 4, left: 0 };

  const box = chart((width) => {
    const strips = width > 1000 ? 1 : width > 620 ? 2 : 4;
    const per = Math.ceil(days / strips);
    const cell = width / per;
    const rowHeight = Math.max(4, Math.min(8, cell * 1.6));
    g = { cell, strips, per, rowHeight, left: 0 };
    const height = strips * (LABEL + 24 * rowHeight) + (strips - 1) * GAP;
    const ratio = Math.min(3, devicePixelRatio || 1);
    const canvas = h("canvas", { width: Math.round(width * ratio), height: Math.round(height * ratio), role: "img",
      "aria-label": L(`Each hour of the test year. ${int(n * (1 - coverage))} of ${int(n)} counts fell outside the range.`,
        `ทุกชั่วโมงของปีทดสอบ จำนวนรถจริงอยู่นอกช่วง ${int(n * (1 - coverage))} จาก ${int(n)} ชั่วโมง`) });
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    ctx.scale(ratio, ratio);
    ctx.font = `600 14px ${getComputedStyle(document.body).fontFamily}`;
    const top = (/** @type {number} */ strip) => strip * (LABEL + 24 * rowHeight + GAP);
    for (let d = 0; d < days; d++) {
      const strip = Math.floor(d / per);
      const x = (d % per) * cell;
      const date = engine.date(from + d * 24);
      if (date.getUTCDate() === 1 && x < width - 40) {
        ctx.fillStyle = C.soft;
        ctx.fillText(day(date, { month: "short" }), x, top(strip) + 14);
      }
      for (let hour = 0; hour < 24; hour++) {
        const r = result[d * 24 + hour];
        ctx.fillStyle = r === 0 ? C.white : r === 1 ? C.sky : C.red;
        // Misses are drawn a little larger, or single hours vanish on a dense map.
        const grow = r > 1 ? Math.max(0, 3 - cell) / 2 : 0;
        ctx.fillRect(x - grow, top(strip) + LABEL + hour * rowHeight, Math.max(cell - (cell > 5 ? 1 : 0.25), 0.5) + 2 * grow, rowHeight - 0.5);
      }
    }
    return canvas;
  });

  const locate = (/** @type {number} */ x, /** @type {number} */ y) => {
    const span = LABEL + 24 * g.rowHeight + GAP;
    const strip = Math.floor(y / span);
    const hour = Math.floor((y - strip * span - LABEL) / g.rowHeight);
    const d = strip * g.per + Math.floor(x / g.cell);
    return hour < 0 || hour > 23 || d < 0 || d >= days ? null : from + d * 24 + hour;
  };
  return hover(box, (x, y) => {
    const index = locate(x, y);
    if (index === null) return null;
    const f = engine.forecast(index, model), actual = engine.actual(index);
    const state = [L("No forecast or no count", "ไม่มีค่าคาดการณ์หรือไม่มีค่าจริง"), L("Inside the range", "อยู่ในช่วง"),
      L("Below the range", "ต่ำกว่าช่วง"), L("Above the range", "สูงกว่าช่วง")][result[index - from]];
    return { x, y, content: [h("b", {}, `${day(engine.date(index), { day: "numeric", month: "short", year: "numeric" })} ${clock(index % 24)}`), h("div", {}, state),
      f.status !== "unavailable" && actual !== null && h("div", {}, L(`Forecast ${int(f.forecast)}, counted ${int(actual)}`, `คาดการณ์ ${int(f.forecast)} จริง ${int(actual)}`))] };
  }, (x, y) => {
    const index = locate(x, y);
    if (index !== null) location.hash = link("forecast", { d: engine.day(index), h: index % 24, m: model, show: 1 });
  });
}
