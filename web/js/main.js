import { Engine } from "./engine.js";
import { LocalSpeed } from "./local.js";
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
import { SceneModels } from "./scene.js";

/** @type {Record<string, {name: () => string, draw: (app: any, params: URLSearchParams) => any}>} */
const VIEWS = {
  overview: { name: () => L("Overview", "ภาพรวม"), draw: overview },
  scene: { name: () => L("Classify a picture", "จำแนกภาพ"), draw: scene },
  cnns: { name: () => L("Two CNNs", "เทียบ CNN"), draw: cnns },
  forecast: { name: () => L("Highway I-94", "ทางหลวง I-94"), draw: forecast },
  kmitl: { name: () => L("Near KMITL", "รอบ KMITL"), draw: kmitl },
  models: { name: () => L("Models", "เทียบโมเดล"), draw: models },
  uncertainty: { name: () => L("Uncertainty", "ความไม่แน่นอน"), draw: uncertainty },
  patterns: { name: () => L("Patterns", "รูปแบบจราจร"), draw: patterns },
  carbon: { name: () => "CO₂e", draw: carbon },
  method: { name: () => L("Research & method", "งานวิจัยและวิธี"), draw: method },
};

/** The menu: each heading opens its first page. @type {[() => string, string[]][]} */
const GROUPS = [
  [() => L("Overview", "ภาพรวม"), ["overview"]],
  [() => L("Scene classification", "จำแนกภาพจราจร"), ["scene", "cnns"]],
  [() => L("Traffic forecasting", "พยากรณ์จราจร"), ["forecast", "kmitl", "models", "uncertainty", "patterns", "carbon"]],
  [() => L("Research & method", "งานวิจัยและวิธี"), ["method"]],
];

const root = /** @type {HTMLElement} */ (document.getElementById("app"));
/** @type {any} */
let app = null;

async function load() {
  const get = async (/** @type {string} */ name) => {
    const response = await fetch(new URL(`../data/${name}`, import.meta.url));
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response;
  };
  const [volume, weights, evidence, speeds, site] = await Promise.all([
    get("volume.bin").then((r) => r.arrayBuffer()),
    get("models.json").then((r) => r.json()),
    get("evidence.json").then((r) => r.json()),
    get("local.json").then((r) => r.json()),
    get("scene.json").then((r) => r.json()),
  ]);
  const engine = new Engine(volume, weights, evidence);
  /** @type {Map<string, any>} */
  const scores = new Map();
  return {
    engine, evidence, local: new LocalSpeed(speeds), scene: new SceneModels(site),
    /** Every test hour, forecast again in this browser. @param {string} model */
    score(model) {
      if (!scores.has(model)) scores.set(model, engine.score(model));
      return scores.get(model);
    },
    /** @type {(() => void)[]} work to stop when the reader leaves a view */
    leave: [],
  };
}

function route() {
  const [name, query] = location.hash.replace(/^#\//, "").split("?");
  return { name: VIEWS[name] ? name : "overview", params: new URLSearchParams(query) };
}

function shell(current) {
  const mark = (/** @type {string} */ key) => (key === current ? "page" : null);
  const nav = h("nav", { class: "nav", id: "nav", "aria-label": L("Main", "เมนูหลัก") }, h("ul", {},
    GROUPS.map(([name, pages]) => h("li", { class: pages.includes(current) ? "here" : null }, h("a", { class: "group", href: link(pages[0]), "aria-current": pages.length > 1 && pages.includes(current) ? "true" : mark(pages[0]) }, name()),
      pages.length > 1 && h("ul", { class: "inner" }, pages.map((key) => h("li", {}, h("a", { href: link(key), "aria-current": mark(key) }, VIEWS[key].name()))))))));
  const section = GROUPS.find(([, pages]) => pages.includes(current))?.[1] ?? [];
  const local = section.length > 1 && h("nav", { class: "section-nav", "aria-label": L("In this section", "ในหมวดนี้") }, h("ul", { class: "wrap" },
    section.map((key) => h("li", {}, h("a", { href: link(key), "aria-current": mark(key) }, VIEWS[key].name())))));
  const menu = h("button", { class: "top-button menu", type: "button", "aria-expanded": "false", "aria-controls": "nav",
    onclick: () => menu.setAttribute("aria-expanded", String(nav.classList.toggle("open"))) }, L("Menu", "เมนู"));
  const other = lang() === "th" ? "en" : "th";
  return [
    h("a", { class: "skip", href: "#main", onclick: (/** @type {Event} */ e) => { e.preventDefault(); focusHeading(); } }, L("Skip to content", "ข้ามไปที่เนื้อหา")),
    h("header", {}, h("div", { class: "top" }, h("div", { class: "wrap" },
      h("a", { class: "brand", href: link("overview") }, "DeepTraffic"), nav,
      h("button", { class: "top-button", type: "button", lang: other, onclick: () => { setLang(other); draw(); } }, other === "th" ? "ไทย" : "English"), menu)), local,
    h("div", { class: "source" }, h("div", { class: "wrap" }, h("p", {}, current === "scene" || current === "cnns"
      ? L("Classifies single still pictures. Learned from Singapore expressway cameras. Not live, and separate from the traffic forecasts.",
        "จำแนกภาพนิ่งทีละภาพ เรียนรู้จากกล้องทางด่วนสิงคโปร์ ไม่ใช่ข้อมูลสด และแยกจากส่วนพยากรณ์จราจร")
      : current === "kmitl"
      ? L("Past speeds of GPS-tracked vehicles near KMITL, Bangkok. Data ends 31 December 2025. Not live, not a vehicle count, and not for planning a trip.",
        "ความเร็วในอดีตของรถที่ส่งสัญญาณ GPS รอบ KMITL กรุงเทพฯ ข้อมูลถึง 31 ธ.ค. 2025 ไม่ใช่ข้อมูลสด ไม่ใช่จำนวนรถ และใช้วางแผนเดินทางไม่ได้")
      : current === "overview" ? L("All data here is historical, not live. The first chart is a US highway, I-94 in Minnesota, not Bangkok.",
        "ข้อมูลทั้งหมดเป็นข้อมูลย้อนหลัง ไม่ใช่ข้อมูลสด กราฟแรกคือทางหลวง I-94 รัฐมินนิโซตา สหรัฐฯ ไม่ใช่กรุงเทพฯ")
      : L("Past counts from one US highway, I-94 westbound in Minnesota. Data ends 30 September 2018. Not live, and not Bangkok.",
        "ข้อมูลย้อนหลังจากทางหลวงสหรัฐฯ จุดเดียว คือ I-94 ขาไปทิศตะวันตก รัฐมินนิโซตา ข้อมูลถึง 30 ก.ย. 2018 ไม่ใช่ข้อมูลสด และไม่ใช่กรุงเทพฯ"))))),
  ];
}

function footer() {
  return h("footer", { class: "foot on-dark" }, h("div", { class: "wrap" },
    h("div", { class: "stack" }, h("p", {}, L("Highway data: ", "ข้อมูลทางหลวง: "), h("a", { href: "https://doi.org/10.24432/C5X60B" }, "Hogue, J. (2019), Metro Interstate Traffic Volume"),
      L(", UCI Machine Learning Repository, CC BY 4.0. Collapsed here to one count per hour.", ", UCI Machine Learning Repository, CC BY 4.0 เว็บนี้รวมข้อมูลเป็นหนึ่งค่าต่อชั่วโมง")),
      h("p", {}, L("Speeds near KMITL: ", "ความเร็วรอบ KMITL: "), h("a", { href: "https://itic.longdo.com/opendata/probe-data/" }, "iTIC Foundation"),
        L(", CC BY 4.0, reduced here to hourly averages. Roads: © OpenStreetMap contributors, ODbL.", ", CC BY 4.0 เว็บนี้ใช้เฉพาะค่าเฉลี่ยรายชั่วโมง ถนน: © OpenStreetMap contributors, ODbL")),
      h("p", {}, L("Camera pictures: ", "ภาพจากกล้อง: "), h("a", { href: "https://www.kaggle.com/datasets/rahat52/traffic-density-singapore" }, "Traffic Density Singapore"), L(", GFDL 1.3; Land Transport Authority, Singapore, ", ", GFDL 1.3; Land Transport Authority สิงคโปร์, "), h("a", { href: "https://data.gov.sg/open-data-licence" }, "Open Data Licence"), ".")),
    h("p", {}, h("a", { href: "https://github.com/Ratthabhumi/DeepTraffic" }, L("Source code", "ซอร์สโค้ด")), " · ", h("a", { href: "https://github.com/Ratthabhumi/DeepTraffic/blob/main/THIRD_PARTY_NOTICES.md" }, L("Licences", "สัญญาอนุญาต")))));
}

function focusHeading() {
  /** @type {HTMLElement | null} */ (root.querySelector("main h1"))?.focus();
}

function draw() {
  const { name, params } = route();
  app.leave.splice(0).forEach((/** @type {() => void} */ stop) => stop());
  const main = h("main", { id: "main" }, VIEWS[name].draw(app, params));
  fill(root, shell(name), main, footer());
  document.title = name === "overview" ? L("DeepTraffic: see traffic before it happens", "DeepTraffic: เห็นปริมาณรถก่อนรถมาถึง") : `${VIEWS[name].name()} | DeepTraffic`;
}

async function start() {
  try {
    app = await load();
  } catch (error) {
    console.error(error);
    fill(root, h("main", { class: "boot" }, h("h1", { class: "title" }, L("The forecast data did not load", "โหลดข้อมูลพยากรณ์ไม่สำเร็จ")),
      h("p", { role: "alert" }, L("Check your connection, then try again.", "ตรวจสอบอินเทอร์เน็ต แล้วลองอีกครั้ง")),
      h("p", {}, h("button", { class: "button", type: "button", onclick: () => location.reload() }, L("Try again", "ลองอีกครั้ง")))));
    return;
  }
  addEventListener("hashchange", () => { draw(); scrollTo(0, 0); focusHeading(); });
  draw();
}

start();
