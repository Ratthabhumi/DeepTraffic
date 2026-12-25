import { Engine } from "./engine.js";
import { LocalSpeed } from "./local.js";
import { analyses } from "./context.js";
import { GROUPS, PAGES, STRIP } from "./pages.js";
import { say } from "./panel.js";
import { L, fill, h, lang, link, setLang } from "./ui.js";
import { overview } from "./views/overview.js";
import { forecast } from "./views/forecast.js";
import { kmitl } from "./views/kmitl.js";
import { models } from "./views/models.js";
import { uncertainty } from "./views/uncertainty.js";
import { patterns } from "./views/patterns.js";
import { carbon } from "./views/carbon.js";
import { method } from "./views/method.js";
import { scene } from "./views/scene.js";
import { cnns } from "./views/cnns.js";
import { speeds } from "./views/speeds.js";
import { counts } from "./views/counts.js";
import { live } from "./views/live.js";
import { evidence } from "./views/evidence.js";
import { Counter } from "./count.js";
import { SceneModels } from "./scene.js";

/** What draws each page in pages.js. @type {Record<string, (app: any, params: URLSearchParams) => any>} */
const VIEWS = { overview, live, scene, cnns, patterns, counts, speeds, forecast, kmitl, evidence, models, uncertainty, method, carbon };

const root = /** @type {HTMLElement} */ (document.getElementById("app"));
/** @type {any} */
let app = null;

async function load() {
  const get = async (/** @type {string} */ name) => {
    const response = await fetch(new URL(`../data/${name}`, import.meta.url));
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response;
  };
  const [volume, weights, published, recorded, site, junctions, counter] = await Promise.all([
    get("volume.bin").then((r) => r.arrayBuffer()),
    get("models.json").then((r) => r.json()),
    get("evidence.json").then((r) => r.json()),
    get("local.json").then((r) => r.json()),
    get("scene.json").then((r) => r.json()),
    get("counts.json").then((r) => r.json()),
    get("counter.json").then((r) => r.json()),
  ]);
  const engine = new Engine(volume, weights, published);
  /** @type {Map<string, any>} */
  const scores = new Map();
  /** @type {any} */
  const loaded = {
    engine, evidence: published, local: new LocalSpeed(recorded), scene: new SceneModels(site), counts: junctions, counter: new Counter(counter),
    /** Every test hour, forecast again in this browser. @param {string} model */
    score(model) {
      if (!scores.has(model)) scores.set(model, engine.score(model));
      return scores.get(model);
    },
    /** @type {(() => void)[]} work to stop when the reader leaves a view */
    leave: [],
    /** @type {Record<string, Record<string, any>>} the hour last shown on each page, for this visit only */
    seen: {},
    /** Keep the state of a page in its address, so a refresh or a shared link shows the same hour. @param {string} view @param {Record<string, any>} state */
    keep(view, state) {
      loaded.seen[view] = state;
      if (route().name === view) history.replaceState(null, "", link(view, state));
    },
  };
  loaded.analyses = analyses(loaded);
  return loaded;
}

function route() {
  const [name, query] = location.hash.replace(/^#\//, "").split("?");
  return { name: VIEWS[name] ? name : "overview", params: new URLSearchParams(query) };
}

function shell(current) {
  const mark = (/** @type {string} */ key) => (key === current ? "page" : null);
  const nav = h("nav", { class: "nav", id: "nav", "aria-label": L("Main", "เมนูหลัก") }, h("ul", {},
    GROUPS.map(({ name, pages }) => h("li", { class: pages.includes(current) ? "here" : null }, h("a", { class: "group", href: link(pages[0]), "aria-current": pages.length > 1 && pages.includes(current) ? "true" : mark(pages[0]) }, say(name)),
      pages.length > 1 && h("ul", { class: "inner" }, pages.map((key) => h("li", {}, h("a", { href: link(key), "aria-current": mark(key) }, say(PAGES[key].name)))))))));
  const section = GROUPS.find(({ pages }) => pages.includes(current))?.pages ?? [];
  const local = section.length > 1 && h("nav", { class: "section-nav", "aria-label": L("In this section", "ในหมวดนี้") }, h("ul", { class: "wrap" },
    section.map((key) => h("li", {}, h("a", { href: link(key), "aria-current": mark(key) }, say(PAGES[key].name))))));
  const menu = h("button", { class: "top-button menu", type: "button", "aria-expanded": "false", "aria-controls": "nav",
    onclick: () => menu.setAttribute("aria-expanded", String(nav.classList.toggle("open"))) }, L("Menu", "เมนู"));
  const other = lang() === "th" ? "en" : "th";
  return [
    h("a", { class: "skip", href: "#main", onclick: (/** @type {Event} */ e) => { e.preventDefault(); focusHeading(); } }, L("Skip to content", "ข้ามไปที่เนื้อหา")),
    h("header", {}, h("div", { class: "top" }, h("div", { class: "wrap" },
      h("a", { class: "brand", href: link("overview") }, "DeepTraffic"), nav,
      h("button", { class: "top-button", type: "button", lang: other, onclick: () => { setLang(other); draw(); } }, other === "th" ? "ไทย" : "English"), menu)), local,
    h("div", { class: "source" }, h("div", { class: "wrap" }, h("p", {}, say(STRIP[current]))))),
  ];
}

function footer() {
  return h("footer", { class: "foot on-dark" }, h("div", { class: "wrap" },
    h("div", { class: "stack" }, h("p", {}, L("Highway data: ", "ข้อมูลทางหลวง: "), h("a", { href: "https://doi.org/10.24432/C5X60B" }, "Hogue, J. (2019), Metro Interstate Traffic Volume"),
      L(", UCI Machine Learning Repository, CC BY 4.0. Collapsed here to one count per hour.", ", UCI Machine Learning Repository, CC BY 4.0 เว็บนี้รวมข้อมูลเป็นหนึ่งค่าต่อชั่วโมง")),
      h("p", {}, L("Speeds near KMITL: ", "ความเร็วรอบ KMITL: "), h("a", { href: "https://itic.longdo.com/opendata/probe-data/" }, "iTIC Foundation"),
        L(", CC BY 4.0, reduced here to hourly averages. Roads: © OpenStreetMap contributors, ODbL.", ", CC BY 4.0 เว็บนี้ใช้เฉพาะค่าเฉลี่ยรายชั่วโมง ถนน: © OpenStreetMap contributors, ODbL")),
      h("p", {}, L("Counts near KMITL: ", "จำนวนรถใกล้ KMITL: "), h("a", { href: "https://data.bangkok.go.th/dataset/traffic_volume2568" }, L("Traffic and Transportation Department, Bangkok", "สำนักการจราจรและขนส่ง กรุงเทพมหานคร")), "."),
      h("p", {}, L("Camera pictures: ", "ภาพจากกล้อง: "), h("a", { href: "https://www.kaggle.com/datasets/rahat52/traffic-density-singapore" }, "Traffic Density Singapore"), L(", GFDL 1.3; Land Transport Authority, Singapore, ", ", GFDL 1.3; Land Transport Authority สิงคโปร์, "), h("a", { href: "https://data.gov.sg/open-data-licence" }, "Open Data Licence"), ".")),
    h("p", {}, h("a", { href: "https://github.com/Ratthabhumi/DeepTraffic" }, L("Source code", "ซอร์สโค้ด")), " · ", h("a", { href: "https://github.com/Ratthabhumi/DeepTraffic/blob/main/THIRD_PARTY_NOTICES.md" }, L("Licences", "สัญญาอนุญาต")))));
}

function focusHeading() {
  /** @type {HTMLElement | null} */ (root.querySelector("main h1"))?.focus();
}

function draw() {
  const { name, params: asked } = route();
  const params = asked.size || !app.seen[name] ? asked : new URLSearchParams(app.seen[name]);
  app.leave.splice(0).forEach((/** @type {() => void} */ stop) => stop());
  const main = h("main", { id: "main" }, VIEWS[name](app, params));
  fill(root, shell(name), main, footer());
  document.title = name === "overview" ? L("DeepTraffic: make sense of traffic", "DeepTraffic: เข้าใจสภาพจราจร") : `${say(PAGES[name].name)} | DeepTraffic`;
}

async function start() {
  try {
    app = await load();
  } catch (error) {
    console.error(error);
    fill(root, h("main", { class: "boot" }, h("h1", { class: "title" }, L("DeepTraffic did not load", "โหลด DeepTraffic ไม่สำเร็จ")),
      h("p", { role: "alert" }, L("Check your connection, then try again.", "ตรวจสอบอินเทอร์เน็ต แล้วลองอีกครั้ง")),
      h("p", {}, h("button", { class: "button", type: "button", onclick: () => location.reload() }, L("Try again", "ลองอีกครั้ง")))));
    return;
  }
  addEventListener("hashchange", () => { draw(); scrollTo(0, 0); focusHeading(); });
  draw();
}

start();
