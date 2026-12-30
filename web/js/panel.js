// The same "About this result" panel and "Where next" links under every analysis.
import { REASONS, SOURCE_TYPES, comparable } from "./context.js";
import { PAGES } from "./pages.js";
import { L, clock, day, fill, h, link } from "./ui.js";

/** @typedef {import("./context.js").Analysis} Analysis */

/** @param {import("./pages.js").Text} text */
export const say = (text) => L(text.en, text.th);
const date = (/** @type {string} */ iso) => day(new Date(iso.slice(0, 10) + "T00:00Z"), { day: "numeric", month: "long", year: "numeric" });

/** @param {Analysis} a */
export const period = (a) => (a.coverage_period ? a.coverage_period.from === a.coverage_period.to ? date(a.coverage_period.from) : L(`${date(a.coverage_period.from)} to ${date(a.coverage_period.to)}`, `${date(a.coverage_period.from)} ถึง ${date(a.coverage_period.to)}`) : null);

/** Whether two results can stand side by side, in words. @param {Analysis} a @param {Analysis} b */
export function relation(a, b) {
  const { ok, reasons } = comparable(a, b);
  return ok ? L("Same place and measure, and the periods overlap", "สถานที่และสิ่งที่วัดเดียวกัน และช่วงเวลาซ้อนกัน")
    : L("Do not compare: ", "ห้ามนำมาเทียบกัน: ") + reasons.map((r) => say(REASONS[r])).join(", ");
}

/**
 * The facts behind one analysis. A missing fact is named as missing.
 * @param {Analysis} a @param {{unknown?: string, live?: boolean}} [options] unknown: what to say instead of a missing place, time or source; live: a result is on screen
 */
export function facts(a, { unknown = L("Not known", "ไม่ทราบ"), live = false } = {}) {
  const time = a.observed_at ? `${date(a.observed_at)}, ${clock(+a.observed_at.slice(11, 13)).slice(0, 3)}${a.observed_at.slice(14, 16)}` : null;
  const rows = [
    [L("Kind of result", "ประเภทของผล"), say(SOURCE_TYPES[a.source_type])],
    live && [L("Result", "ผลลัพธ์"), a.result ? say(a.result) : L("None yet", "ยังไม่มี")],
    [L("Place", "สถานที่"), a.location ? say(a.location.name) : unknown],
    [live && a.source_type === "predicted" ? L("Hour forecast", "ชั่วโมงที่พยากรณ์") : a.source_type === "image_classified" ? L("Picture taken", "เวลาที่ถ่ายภาพ") : L("Period", "ช่วงเวลา"), time ?? period(a) ?? unknown],
    [L("Measures", "สิ่งที่วัด"), `${say(a.measurement.name)}, ${say(a.unit.name)}`],
    [L("Method", "วิธีที่ใช้"), say(a.model)],
    [L("Uncertainty", "ความไม่แน่นอน"), a.uncertainty ? say(a.uncertainty) : L("None given, because there is no result", "ไม่มี เพราะไม่มีผลลัพธ์")],
    [L("Evidence", "หลักฐาน"), say(a.evidence_reference.text)],
    [L("Source", "แหล่งข้อมูล"), a.source ? [h("a", { href: a.source.url }, a.source.name), `, ${a.source.licence}`] : unknown],
  ];
  return h("dl", { class: "context" }, rows.filter(Boolean).map((row) => { const [k, v] = /** @type {any[]} */ (row); return h("div", {}, h("dt", {}, k), h("dd", {}, v)); }));
}

/** @param {Analysis} a */
export const limits = (a) => h("ul", { class: "bullets" }, a.limitations.map((t) => h("li", {}, say(t))));

/** Links to the pages that follow from this one. A link to another analysis says whether the two may be compared. @param {any} app @param {string} view @param {Analysis | null} [now] */
export function next(app, view, now = null) {
  return h("nav", { class: "jump", "aria-label": L("Where next", "ไปต่อที่ไหนดี") }, PAGES[view].next.map((key) => {
    const page = PAGES[key], other = page.study && app.analyses[page.study];
    return h("a", { href: link(key) }, h("b", {}, say(page.name)), h("span", {}, page.about && say(page.about), now && other && h("small", {}, relation(now, other))));
  }));
}

/** A closing band with the links, for pages that are not one analysis. @param {any} app @param {string} view @param {boolean} [mist] */
export const nextBand = (app, view, mist = false) => h("section", { class: mist ? "band mist next" : "band next" }, h("div", { class: "wrap stack" }, h("h2", { class: "title" }, L("Where next", "ไปต่อที่ไหนดี")), next(app, view)));

/**
 * The whole panel for a page that shows one analysis. Call redraw() when the result changes.
 * @param {any} app @param {string} view @param {() => {analysis: Analysis, live?: boolean, unknown?: string}} get
 */
export function about(app, view, get) {
  const top = h("div", {}), low = h("div", {}), links = h("div", {});
  const node = h("section", { class: "band about" }, h("div", { class: "wrap stack-lg" },
    h("div", { class: "stack" }, h("h2", { class: "title" }, L("About this result", "เกี่ยวกับผลนี้")), top),
    h("div", { class: "split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("What it cannot tell you", "สิ่งที่ผลนี้บอกไม่ได้")), low),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Where next", "ไปต่อที่ไหนดี")), links))));
  node.redraw = () => {
    const { analysis, ...options } = get();
    fill(top, facts(analysis, options)); fill(low, limits(analysis)); fill(links, next(app, view, analysis));
  };
  node.redraw();
  return node;
}
