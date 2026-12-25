// Small DOM, language and formatting helpers shared by every view.

const saved = (() => { try { return localStorage.getItem("language"); } catch { return null; } })();
let language = saved ?? (navigator.language.startsWith("th") ? "th" : "en");
document.documentElement.lang = language;

export const lang = () => language;

/** @param {string} next */
export function setLang(next) {
  language = next;
  document.documentElement.lang = next;
  try { localStorage.setItem("language", next); } catch { /* private mode: the choice lasts for this visit */ }
}

/** Both languages sit side by side in the code, so neither can go missing. @param {string} en @param {string} th */
export const L = (en, th) => (language === "th" ? th : en);

/** @param {any} node @param {any[]} children */
function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
}

/** @param {any} node @param {Record<string, any>} attributes */
function assign(node, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : String(value));
  }
}

/** @param {string} tag @param {Record<string, any>} [attributes] @param {...any} children @returns {any} */
export function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  assign(node, attributes);
  append(node, children);
  return node;
}

/** @param {string} tag @param {Record<string, any>} [attributes] @param {...any} children @returns {any} */
export function s(tag, attributes = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  assign(node, attributes);
  append(node, children);
  return node;
}

/** @param {number} v */
export const int = (v) => Math.round(v).toLocaleString("en-US");
/** @param {number} v @param {number} [digits] */
export const pct = (v, digits = 0) => (100 * v).toFixed(digits) + "%";
/** @param {number} v */
export const clock = (v) => String(v).padStart(2, "0") + ":00";

/** @param {Date} date @param {Intl.DateTimeFormatOptions} [options] */
export function day(date, options = { weekday: "long", day: "numeric", month: "long", year: "numeric" }) {
  return new Intl.DateTimeFormat(language === "th" ? "th-TH-u-ca-gregory" : "en-GB", { timeZone: "UTC", ...options }).format(date);
}

/** @param {number} index Monday is 0 @param {"long"|"short"} [weekday] */
export const weekdayName = (index, weekday = "long") => day(new Date(Date.UTC(2018, 0, 1 + index)), { weekday });
/** @param {string} key such as 2018-05 */
export const monthName = (key) => day(new Date(key + "-01T00:00Z"), { month: "short", year: "2-digit" });

/** @param {string} name */
export const modelName = (name) => ({
  fcnn: L("PyTorch network", "โครงข่าย PyTorch"),
  xgboost: "XGBoost",
  historical_average: L("Historical average", "ค่าเฉลี่ยในอดีต"),
  last_week: L("Same hour last week", "เวลาเดียวกันสัปดาห์ก่อน"),
}[name] ?? name);

/** @param {string} name */
export const cnnName = (name) => ({ resnet50: "ResNet50", efficientnet_b0: "EfficientNet-B0" }[name] ?? name);
/** @param {string} key */
export const className = (key) => ({ free_flow: L("Free flow", "รถน้อย"), moderate: L("Moderate", "ปานกลาง"), heavy: L("Heavy", "หนาแน่น") }[key] ?? key);

/**
 * A single-choice control built on radio buttons, so arrow keys work.
 * @param {string} legend @param {[string, string][]} options @param {string} value
 * @param {(value: string) => void} change @param {boolean} [hideLegend]
 */
export function tabs(legend, options, value, change, hideLegend = false) {
  const name = "choice-" + tabs.count++;
  return h("fieldset", {}, h("legend", { class: hideLegend ? "sr" : null }, legend),
    h("div", { class: "tabs" }, options.map(([key, label]) =>
      h("label", {}, h("input", { type: "radio", name, value: key, checked: key === value, onchange: () => change(key) }), h("span", {}, label)))));
}
tabs.count = 0;

/** @param {string} label @param {boolean} checked @param {(on: boolean) => void} change */
export function check(label, checked, change) {
  return h("label", { class: "check" },
    h("input", { type: "checkbox", checked, onchange: (/** @type {any} */ e) => change(e.target.checked) }), label);
}

/** @param {any} node @param {...any} children */
export function fill(node, ...children) {
  node.replaceChildren();
  append(node, children);
  return node;
}

/** @param {string} title @param {any[]} lede */
export function pageHead(title, ...lede) {
  return h("div", { class: "wrap head" }, h("h1", { class: "display", tabindex: -1 }, title), h("p", { class: "lede" }, lede));
}

/** The share of the page state that belongs in a link. @param {string} view @param {Record<string, any>} [params] */
export function link(view, params) {
  const query = params ? "?" + new URLSearchParams(params) : "";
  return `#/${view}${query}`;
}

/** Which place the reader is looking at, for the same task. The two never share a chart or a unit. @param {"forecast" | "kmitl" | "patterns" | "counts" | "speeds"} current */
export function dataset(current) {
  const ahead = current === "forecast" || current === "kmitl";
  return h("nav", { class: "dataset", "aria-label": L("Dataset", "ชุดข้อมูล") }, h("ul", {}, [
    [ahead ? "forecast" : "patterns", L("US highway I-94", "ทางหลวง I-94 สหรัฐฯ"), ahead ? L("Vehicles per hour, 1 hour ahead", "จำนวนรถต่อชั่วโมง ล่วงหน้า 1 ชม.") : L("Vehicles per hour, 2012 to 2018", "จำนวนรถต่อชั่วโมง 2012 ถึง 2018")],
    [ahead ? "kmitl" : "speeds", L("Roads near KMITL", "ถนนรอบ KMITL"), ahead ? L("Average speed, 1 day ahead", "ความเร็วเฉลี่ย ล่วงหน้า 1 วัน") : L("Average speed, 2024 and 2025", "ความเร็วเฉลี่ย 2024 และ 2025")],
    ...(ahead ? [] : [["counts", L("Junctions near KMITL", "ทางแยกใกล้ KMITL"), L("Vehicles in 12 hours, single days", "จำนวนรถใน 12 ชั่วโมง เฉพาะบางวัน")]]),
  ].map(([view, name, text]) => h("li", {}, h("a", { href: link(view), "aria-current": view === current ? "true" : null }, h("b", {}, name), h("span", {}, text))))));
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
