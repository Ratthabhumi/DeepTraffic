// Chart parts. Colours follow meaning everywhere: ink is what was counted,
// royal is a forecast, sky is its range, a grey dashed line is normal traffic
// and red is a count outside the range.
import { h, s, clock, fill, int } from "./ui.js";

export const C = {
  band: "#dbe4fd", royal: "#1f3fe0", ink: "#0a1230", sky: "#c6d3ff", red: "#d92d1a", soft: "#465078",
  rule: "#cfd6ee", normal: "#6b77a6", white: "#fff", mist: "#e8edfb",
};

/** Line styles per model, so identity never rests on colour alone. */
export const MODEL_STYLE = {
  fcnn: { color: C.royal, dash: null, width: 3 },
  xgboost: { color: C.ink, dash: null, width: 2 },
  historical_average: { color: C.normal, dash: "7 4", width: 2 },
  last_week: { color: C.normal, dash: "2 4", width: 2 },
};

/** Redraw when the width changes. @param {(width: number) => any} draw @param {Record<string, any>} [attributes] */
export function chart(draw, attributes = {}) {
  const box = h("div", { class: "chart", ...attributes });
  let width = 0;
  const paint = () => { if (width) fill(box, draw(width)); };
  new ResizeObserver(([entry]) => {
    const next = Math.floor(entry.contentRect.width);
    // Drawing changes the height, so it waits a frame. Otherwise Safari reports a ResizeObserver loop.
    if (next !== width) { width = next; requestAnimationFrame(paint); }
  }).observe(box);
  box.redraw = paint;
  return box;
}

/** @param {number} d0 @param {number} d1 @param {number} r0 @param {number} r1 */
export const scale = (d0, d1, r0, r1) => (/** @type {number} */ v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);

/** A path that breaks where a value is missing. @param {([number, number] | null)[]} points */
export function path(points) {
  let pen = false;
  return points.map((p) => {
    if (!p) { pen = false; return ""; }
    const step = (pen ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1);
    pen = true;
    return step;
  }).join("");
}

/** @param {(v:number)=>number} y @param {number[]} ticks @param {number} left @param {number} right @param {(v:number)=>string} [format] */
export function yAxis(y, ticks, left, right, format = int) {
  return ticks.map((v) => [
    s("line", { x1: left, x2: right, y1: y(v), y2: y(v), stroke: C.rule }),
    s("text", { x: left - 8, y: y(v) + 5, "text-anchor": "end" }, format(v)),
  ]);
}

/** @param {string} kind @param {string} color */
/** @param {string} kind @param {string} color @param {string | null} [dash] */
function swatch(kind, color, dash = null) {
  const shape = kind === "range" ? s("rect", { x: 8, y: 0, width: 10, height: 16, fill: color })
    : kind === "dot" ? s("circle", { cx: 13, cy: 8, r: 6, fill: color })
    : kind === "square" ? s("rect", { x: 7, y: 2, width: 12, height: 12, fill: color })
    : s("line", { x1: 0, x2: 26, y1: 8, y2: 8, stroke: color, "stroke-width": 3, "stroke-dasharray": dash });
  return s("svg", { width: 26, height: 16, "aria-hidden": "true" }, shape);
}

/** @param {[string, string, string, (string | null)?][]} items kind, colour, label, dash */
export const legend = (items) => h("ul", { class: "legend" },
  items.map(([kind, color, label, dash]) => h("li", {}, swatch(kind, color, dash), label)));

/**
 * Show a tooltip for the nearest item under the pointer.
 * @param {any} box @param {(x: number, y: number) => ({x: number, y: number, content: any} | null)} find
 * @param {(x: number, y: number) => void} [pick]
 */
export function hover(box, find, pick) {
  /** @type {any} */
  let tip = null;
  const hide = () => { tip?.remove(); tip = null; };
  const at = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  box.addEventListener("pointermove", (e) => {
    const [x, y] = at(e);
    const found = find(x, y);
    if (!found) { hide(); return; }
    tip ??= h("div", { class: "tip", "aria-hidden": "true" });
    if (!tip.isConnected) box.append(tip);
    fill(tip, found.content);
    const left = Math.max(0, Math.min(found.x + 14, box.clientWidth - tip.offsetWidth));
    tip.style.left = (found.x + 14 + tip.offsetWidth > box.clientWidth ? Math.max(0, found.x - 14 - tip.offsetWidth) : left) + "px";
    tip.style.top = Math.max(0, found.y - tip.offsetHeight - 10) + "px";
  });
  box.addEventListener("pointerleave", hide);
  if (pick) {
    box.style.cursor = "pointer";
    box.addEventListener("click", (e) => { hide(); const [x, y] = at(e); pick(x, y); });
  }
  return box;
}

/**
 * Horizontal bars with a label above each, which survives narrow screens.
 * @param {{label: string, value: number, text: string, color?: string, ci?: number[]}[]} rows
 * @param {{max: number, target?: number, targetLabel?: string, label: string}} options
 */
export function bars(rows, options) {
  return chart((width) => {
    const wide = width > 560;
    const left = wide ? Math.max(190, 9 * Math.max(...rows.map((r) => r.label.length))) : 0, step = wide ? 52 : 66, right = 84, top = options.target ? 26 : 4;
    const x = scale(0, options.max, left, width - right);
    const height = top + rows.length * step;
    return s("svg", { width, height, role: "img", "aria-label": `${options.label}. ${rows.map((r) => `${r.label}: ${r.text}`).join("; ")}` },
      rows.map((r, i) => {
        const y = top + i * step + (wide ? 10 : 26), end = x(Math.max(r.value, r.ci?.[1] ?? 0));
        const line = options.target ? x(options.target) : -99, beside = line >= end && line < end + 62 ? line : end; // keep the value clear of the target line
        return [
          s("text", { x: 0, y: wide ? y + 21 : y - 8, fill: C.ink, "font-weight": 600, "font-size": 16, class: "bar-label" }, r.label),
          s("rect", { x: left, y, width: Math.max(1, x(r.value) - left), height: 30, fill: r.color ?? C.royal }),
          r.ci && s("path", { d: `M${x(r.ci[0])} ${y + 15}H${x(r.ci[1])}M${x(r.ci[0])} ${y + 9}v12M${x(r.ci[1])} ${y + 9}v12`, stroke: C.white, "stroke-width": 6, fill: "none" }),
          r.ci && s("path", { d: `M${x(r.ci[0])} ${y + 15}H${x(r.ci[1])}M${x(r.ci[0])} ${y + 9}v12M${x(r.ci[1])} ${y + 9}v12`, stroke: C.ink, "stroke-width": 2 }),
          s("text", { x: beside + 10, y: y + 21, "font-weight": 700, class: "bar-value" }, r.text),
        ];
      }),
      options.target && [
        s("line", { x1: x(options.target), x2: x(options.target), y1: 20, y2: height, stroke: C.ink, "stroke-dasharray": "4 4" }),
        s("text", { x: x(options.target), y: 14, "text-anchor": "end" }, options.targetLabel ?? ""),
      ]);
  });
}

/**
 * Lines over the 24 hours of a day.
 * @param {{name: string, values: (number|null)[], color: string, dash?: string | null, width?: number}[]} lines
 * @param {{ticks: number[], label: string, format?: (v: number) => string, band?: {low: number[], high: number[]}, height?: number}} options
 */
export function hourLines(lines, options) {
  const format = options.format ?? int;
  const height = options.height ?? 320;
  /** @type {any} */
  let geometry = null;
  const box = chart((width) => {
    const left = 54, right = width - 12, top = 12, bottom = height - 30;
    const x = scale(0, 23, left, right);
    const y = scale(options.ticks[0], options.ticks[options.ticks.length - 1], bottom, top);
    geometry = { x, y, left, right };
    const every = width < 520 ? 6 : 3;
    const area = options.band && `M${options.band.high.map((v, i) => `${x(i)} ${y(v)}`).join("L")}L${options.band.low.map((v, i) => `${x(i)} ${y(v)}`).reverse().join("L")}Z`;
    return s("svg", { width, height, role: "img", "aria-label": options.label },
      yAxis(y, options.ticks, left, right, format),
      Array.from({ length: Math.floor(23 / every) + 1 }, (_, i) => s("text", { x: x(i * every), y: height - 6, "text-anchor": "middle" }, clock(i * every))),
      area && s("path", { d: area, fill: C.sky }),
      lines.map((l) => s("path", { d: path(l.values.map((v, i) => (v === null ? null : [x(i), y(v)]))), fill: "none", stroke: l.color, "stroke-width": l.width ?? 3, "stroke-dasharray": l.dash, "stroke-linejoin": "round" })));
  });
  return hover(box, (px) => {
    if (!geometry) return null;
    const i = Math.max(0, Math.min(23, Math.round(((px - geometry.left) / (geometry.right - geometry.left)) * 23)));
    const seen = lines.filter((l) => l.values[i] !== null);
    if (!seen.length) return null;
    return { x: geometry.x(i), y: geometry.y(Math.max(...seen.map((l) => /** @type {number} */ (l.values[i])))),
      content: [h("b", {}, clock(i)), seen.map((l) => h("div", {}, `${l.name} ${format(/** @type {number} */ (l.values[i]))}`))] };
  });
}

/** A data table behind a disclosure, for readers who want or need the numbers. */
export function table(caption, columns, rows, open = false) {
  const body = h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": caption },
    h("table", {}, h("thead", {}, h("tr", {}, columns.map((c, i) => h("th", { scope: "col", class: i ? "n" : null }, c)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => (i ? h("td", { class: "n" }, c) : h("th", { scope: "row" }, c))))))));
  return open ? body : h("details", {}, h("summary", {}, caption), body);
}
