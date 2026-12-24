import { bars } from "../charts.js";
import { gramsPerKm, scenario } from "../engine.js";
import { L, fill, h, int, pageHead } from "../ui.js";
import { nextBand } from "../panel.js";

/** @param {any} app */
export function carbon(app) {
  const data = app.evidence.carbon;
  const names = { motorcycle: L("Motorcycles", "มอเตอร์ไซค์"), car: L("Passenger cars", "รถยนต์นั่ง"), pickup: L("Pickups", "กระบะ"), bus: L("Buses", "รถโดยสาร") };
  const input = { ...data.counts, km: data.km };
  const result = h("div", { class: "stack-lg" }), problem = h("p", { role: "alert" });
  const kg = (/** @type {number} */ v) => (v >= 10 ? int(v) : v.toFixed(1)) + L(" kg", " กก.");

  function field(key, label, max, step) {
    const node = h("input", { type: "number", min: key === "km" ? 0.1 : 0, max, step, value: input[key], inputmode: "decimal", oninput: () => {
      input[key] = node.value === "" ? NaN : +node.value;
      node.setAttribute("aria-invalid", String(!valid(key)));
      update();
    } });
    fields.set(key, node);
    return h("label", { class: "field" }, h("span", {}, label), node);
  }
  const fields = new Map();
  const limits = { motorcycle: 1e6, car: 1e6, pickup: 1e6, bus: 1e6, km: 100 };
  const valid = (key) => Number.isFinite(input[key]) && input[key] >= (key === "km" ? 0.1 : 0) && input[key] <= limits[key];

  function update() {
    const wrong = Object.keys(limits).filter((k) => !valid(k));
    if (wrong.length) {
      problem.className = "alert";
      fill(problem, L("Enter counts from 0 to 1,000,000 and a distance from 0.1 to 100 km.", "ใส่จำนวนรถ 0 ถึง 1,000,000 คัน และระยะทาง 0.1 ถึง 100 กม."));
      fill(result);
      return;
    }
    problem.className = ""; fill(problem);
    const { km, ...counts } = input;
    const by = Object.fromEntries(Object.entries(data.spread).map(([name, k]) => [name, scenario(data, counts, km * k)]));
    const total = (/** @type {Record<string, number>} */ o) => Object.values(o).reduce((a, b) => a + b, 0);
    const cases = { low: L("Low", "ต่ำ"), base: L("Base", "กลาง"), high: L("High", "สูง") };
    const most = Math.max(...Object.values(by.base), 0.001);
    fill(result,
      h("div", { class: "totals" }, Object.keys(cases).map((k) => h("div", {}, h("span", {}, cases[k]), h("b", {}, kg(total(by[k]))), h("span", { class: "note" }, L(`CO₂e at ${+(km * data.spread[k]).toFixed(2)} km each`, `CO₂e ที่ ${+(km * data.spread[k]).toFixed(2)} กม. ต่อคัน`))))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Who emits it, in the base case", "มาจากรถประเภทใด (กรณีกลาง)")),
        bars(Object.entries(by.base).map(([kind, v]) => ({ label: names[kind], value: v, text: kg(v) })), { max: most * 1.02, label: L("CO₂e by vehicle type", "CO₂e แยกตามประเภทรถ") })));
  }
  const form = h("div", { class: "inputs five" }, Object.keys(names).map((k) => field(k, names[k], 1e6, 10)), field("km", L("Km per vehicle", "กม. ต่อคัน"), 100, 0.1));
  update();

  return [
    h("section", { class: "mist pad-end" },
      pageHead(L("If this traffic drove here", "ถ้ารถจำนวนนี้วิ่งที่นี่"), L("A what-if estimate of exhaust CO₂e from vehicle counts and distance you choose. Nothing here is measured, and nothing comes from the forecast.", "ประมาณ CO₂e จากไอเสียตามจำนวนรถและระยะทางที่คุณกำหนดเอง ไม่ใช่ค่าที่วัดจริง และไม่ได้มาจากค่าคาดการณ์")),
      h("div", { class: "wrap stack-lg" },
        h("div", { class: "stack" }, form, problem, h("div", { class: "row" },
          h("button", { class: "button plain", type: "button", onclick: () => { Object.assign(input, data.counts, { km: data.km }); fields.forEach((node, k) => { node.value = input[k]; node.removeAttribute("aria-invalid"); }); update(); } }, L("Reset the example", "กลับไปค่าเริ่มต้น")),
          h("p", { class: "note" }, L("The starting numbers are made up, not a survey of any road.", "ตัวเลขเริ่มต้นเป็นค่าสมมติ ไม่ใช่ผลสำรวจถนนจริง")))),
        result)),
    h("section", { class: "band" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Assumed, calculated, measured", "สมมติ คำนวณ วัดจริง")),
        h("dl", { class: "facts" }, [
          [L("Assumed", "สมมติ"), L("Vehicle counts and distance, by you", "จำนวนรถและระยะทาง โดยคุณ")],
          [L("Published", "งานตีพิมพ์"), h("a", { href: data.source }, "Thanatrakolsri & Sirithian (2025), Clean Technologies 7(3), 60")],
          [L("Calculated", "คำนวณ"), L("Vehicles × km × grams CO₂e per km", "จำนวนรถ × กม. × กรัม CO₂e ต่อ กม.")],
          [L("Measured", "วัดจริง"), L("Nothing", "ไม่มี")],
        ].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))),
        h("ul", { class: "bullets" },
          h("li", {}, L("The forecast counts US vehicles without types. These factors describe Thai vehicles. Multiplying them would describe no real place, so the two stay apart.", "ค่าคาดการณ์นับรถในสหรัฐฯ โดยไม่แยกประเภท แต่ค่าการปล่อยเป็นของรถไทย ถ้านำมาคูณกันจะไม่ตรงกับที่ใดเลย จึงแยกออกจากกัน")),
          h("li", {}, L("Low and High use half and 1.5 times your distance. They are not a confidence interval.", "กรณีต่ำและสูงใช้ระยะทางครึ่งหนึ่งและ 1.5 เท่า ไม่ใช่ช่วงความเชื่อมั่น")),
          h("li", {}, L("Only exhaust while driving is counted. Engine starts and fuel production are left out.", "นับเฉพาะไอเสียขณะวิ่ง ไม่รวมการสตาร์ตเครื่องและการผลิตเชื้อเพลิง")),
          h("li", {}, L("The same paper cites an older study with about half the car factor used here, 153.8 against 309.5 g CO₂ per km. The true figure may lie outside Low to High.", "งานเดียวกันอ้างงานก่อนหน้าที่ได้ค่าของรถยนต์นั่งราวครึ่งหนึ่ง คือ 153.8 เทียบกับ 309.5 กรัม CO₂ ต่อ กม. ค่าจริงจึงอาจอยู่นอกช่วงต่ำถึงสูง")))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Emission factors", "ค่าการปล่อย")),
        h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": L("Emission factors", "ค่าการปล่อย") }, h("table", {}, h("thead", {}, h("tr", {}, [L("Grams per km", "กรัมต่อ กม."), "CO₂", "CH₄", "N₂O", "CO₂e"].map((c, i) => h("th", { scope: "col", class: i ? "n" : null }, c)))),
          h("tbody", {}, Object.keys(names).map((k) => h("tr", {}, h("th", { scope: "row" }, names[k]), data.factors[k].map((v, i) => h("td", { class: "n" }, k === "motorcycle" && i === 2 ? L("not given", "ไม่ระบุ") : v.toFixed(i ? 3 : 1))), h("td", { class: "n" }, h("strong", {}, gramsPerKm(data, k).toFixed(1)))))))),
        h("p", { class: "note" }, L(`Thai fleet, base year 2018. CO₂e uses 100-year values: CO₂ ${data.gwp[0]}, CH₄ ${data.gwp[1]}, N₂O ${data.gwp[2]}.`, `รถในไทย ปีฐาน 2018 คิด CO₂e ด้วยค่า 100 ปี: CO₂ ${data.gwp[0]}, CH₄ ${data.gwp[1]}, N₂O ${data.gwp[2]}`))))),
    nextBand(app, "carbon"),
  ];
}
