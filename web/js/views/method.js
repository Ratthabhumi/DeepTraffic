import { C, chart, path, scale } from "../charts.js";
import { MODEL_NAMES } from "../engine.js";
import { L, fill, h, int, modelName, pageHead, pct, s } from "../ui.js";
import { nextBand } from "../panel.js";

/** @param {any} app */
export function method(app) {
  const { engine, evidence } = app;
  const parts = evidence.partitions, config = evidence.config, test = evidence.test;
  const names = { train: L("Train", "ฝึก"), validation: L("Validate", "เลือกโมเดล"), calibration: L("Calibrate", "ปรับเทียบช่วง"), test: L("Test", "ทดสอบ") };
  const jobs = { train: L("Fit the models", "ฝึกโมเดล"), validation: L("Choose settings and the model", "เลือกค่าตั้งและโมเดล"), calibration: L("Set the range widths", "กำหนดความกว้างช่วง"), test: L("Score once", "ให้คะแนนครั้งเดียว") };

  // One column per week: how many hours were recorded.
  const timeline = chart((w) => {
    const weeks = Math.floor(engine.volume.length / 168), height = 150, top = 26, bottom = height - 26, x = scale(0, weeks, 0, w);
    const tone = { train: C.normal, validation: C.sky, calibration: C.royal, test: C.ink };
    return s("svg", { width: w, height, role: "img", "aria-label": Object.keys(parts).map((k) => `${names[k]}: ${parts[k].start} – ${parts[k].end}, ${pct(parts[k].coverage, 1)}`).join("; ") },
      Array.from({ length: weeks }, (_, i) => {
        let seen = 0;
        for (let j = i * 168; j < (i + 1) * 168; j++) if (engine.actual(j) !== null) seen++;
        const part = Object.keys(parts).findLast((k) => engine.indexOf(parts[k].start) <= i * 168 + 84) ?? "train";
        const tall = (seen / 168) * (bottom - top);
        return seen ? s("rect", { x: x(i), y: bottom - tall, width: Math.max(0.8, w / weeks - (w > 700 ? 1 : 0.3)), height: tall, fill: tone[part] }) : null;
      }),
      s("line", { x1: 0, x2: w, y1: bottom, y2: bottom, stroke: C.ink }),
      ["2013", "2014", "2015", "2016", "2017", "2018"].map((y) => s("text", { x: x(engine.indexOf(y + "-01-01") / 168), y: height - 6 }, y)),
      w > 760 && Object.keys(parts).map((k) => s("text", { x: x(engine.indexOf(parts[k].start) / 168), y: 14, class: "bar-value" }, names[k])));
  });

  const network = chart((w) => {
    const layers = [[41, L("inputs", "ค่านำเข้า")], ...config.models.fcnn.hidden.map((n) => [n, "ReLU"]), [1, L("forecast", "ค่าคาดการณ์")]];
    const height = 270, x = scale(0, 3, 46, w - 46), shown = [9, 13, 10, 1];
    const y = (count, i) => height / 2 - 16 + (i - (count - 1) / 2) * (190 / 12);
    return s("svg", { width: w, height, role: "img", "aria-label": L(`Network: 41 inputs, ${config.models.fcnn.hidden.join(", ")} hidden units, one output`, `โครงข่าย: 41 ค่านำเข้า ชั้นซ่อน ${config.models.fcnn.hidden.join(", ")} โหนด หนึ่งผลลัพธ์`) },
      shown.slice(0, 3).map((n, l) => s("path", { d: Array.from({ length: n * shown[l + 1] }, (_, k) => `M${x(l)} ${y(n, k % n)}L${x(l + 1)} ${y(shown[l + 1], Math.floor(k / n))}`).join(""), stroke: C.sky, "stroke-width": 0.75, fill: "none" })),
      shown.map((n, l) => Array.from({ length: n }, (_, i) => s("circle", { cx: x(l), cy: y(n, i), r: l === 3 ? 10 : 5, fill: l === 3 ? C.royal : C.ink }))),
      layers.map(([n, label], l) => [s("text", { x: x(l), y: height - 24, "text-anchor": "middle", class: "bar-label" }, String(n)), s("text", { x: x(l), y: height - 6, "text-anchor": "middle" }, label)]));
  });

  const curve = chart((w) => {
    const points = evidence.training_curve, height = 200, x = scale(1, points.length, 40, w - 10), y = scale(140, 260, height - 28, 10), best = config.models.fcnn.steps;
    return s("svg", { width: w, height, role: "img", "aria-label": L(`Validation error over ${points.length} epochs, best at epoch ${best}`, `ค่าคลาดเคลื่อน validation ตลอด ${points.length} epochs ดีที่สุดที่ epoch ${best}`) },
      [150, 200, 250].map((v) => [s("line", { x1: 40, x2: w, y1: y(v), y2: y(v), stroke: C.rule }), s("text", { x: 32, y: y(v) + 5, "text-anchor": "end" }, String(v))]),
      s("path", { d: path(points.map(([e, v]) => [x(e), y(v)])), fill: "none", stroke: C.royal, "stroke-width": 2.5 }),
      s("circle", { cx: x(best), cy: y(points[best - 1][1]), r: 6, fill: C.ink }),
      s("text", { x: x(best), y: height - 6, "text-anchor": "middle" }, `epoch ${best}`));
  });

  // The proof: score the published models again, here.
  const outcome = h("div", { class: "stack", role: "status" });
  const button = h("button", { class: "button", type: "button", onclick: async () => {
    button.disabled = true;
    fill(outcome, h("p", {}, L("Running the models…", "กำลังคำนวณ…")));
    await new Promise((r) => setTimeout(r, 60)); // let the message paint first
    const began = performance.now();
    const rows = MODEL_NAMES.map((name) => ({ name, here: engine.score(name), there: test.models[name] }));
    const seconds = (performance.now() - began) / 1000;
    const same = rows.every(({ here, there }) => here.n === there.point.n && Math.abs(here.mae - there.point.mae) < 0.05 && Math.abs(here.coverage - there.interval.coverage) < 5e-4);
    fill(outcome, h("p", { class: "lede" }, h("strong", {}, same ? L("Every result matches the published ones.", "ทุกค่าตรงกับผลที่เผยแพร่") : L("Some results differ from the published ones.", "บางค่าไม่ตรงกับผลที่เผยแพร่")),
      L(` ${int(rows.length * rows[0].here.n)} forecasts in ${seconds.toFixed(1)} seconds.`, ` คำนวณ ${int(rows.length * rows[0].here.n)} ค่าใน ${seconds.toFixed(1)} วินาที`)),
      h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": L("Check results", "ผลการตรวจ") }, h("table", {}, h("thead", {}, h("tr", {}, [L("Model", "โมเดล"), L("MAE here", "MAE ที่นี่"), L("MAE published", "MAE ที่เผยแพร่"), L("Coverage here", "ครอบคลุมที่นี่"), L("Coverage published", "ครอบคลุมที่เผยแพร่")].map((c, i) => h("th", { scope: "col", class: i ? "n" : null }, c)))),
        h("tbody", {}, rows.map(({ name, here, there }) => h("tr", {}, h("th", { scope: "row" }, modelName(name)), [here.mae.toFixed(2), there.point.mae.toFixed(2), pct(here.coverage, 2), pct(there.interval.coverage, 2)].map((v) => h("td", { class: "n" }, v))))))));
    button.disabled = false;
  } }, L("Rerun the test", "ทดสอบซ้ำ"));

  const facts = (rows) => h("dl", { class: "facts" }, rows.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
  const repo = "https://github.com/Ratthabhumi/DeepTraffic";
  return [
    h("section", {}, pageHead(L("Check the work", "ตรวจสอบงานนี้"), L("Can a small neural network forecast the next hour of highway traffic, and say honestly how sure it is? This page shows how that was tested.", "โครงข่ายประสาทเทียมขนาดเล็กพยากรณ์รถในชั่วโมงถัดไปได้ไหม และบอกความมั่นใจอย่างตรงไปตรงมาได้หรือไม่ หน้านี้อธิบายวิธีทดสอบ"))),
    h("section", { class: "band proof on-dark" }, h("div", { class: "wrap stack" }, h("h2", { class: "display" }, L("Don't take our word for it", "ไม่ต้องเชื่อเรา ลองเอง")),
      h("p", { class: "lede" }, L(`The models on this site are the ones that were tested. Run all four on all ${int(test.samples)} test hours, in your browser, and compare.`, `โมเดลบนเว็บนี้คือตัวเดียวกับที่ใช้ทดสอบ ลองรันทั้งสี่ตัวกับทั้ง ${int(test.samples)} ชั่วโมงในเบราว์เซอร์ของคุณ แล้วเทียบผล`)), button, outcome)),
    h("section", { class: "band" }, h("div", { class: "wrap stack" }, h("h2", { class: "title" }, L("Time only runs forward", "เวลาเดินไปข้างหน้าเท่านั้น")),
      h("p", { class: "lede" }, L("The years are split in order, so no model learns from hours that come after its test. Each column is one week, and its height is the share of hours recorded.", "แบ่งข้อมูลตามลำดับเวลา จึงไม่มีโมเดลใดเรียนรู้จากอนาคต แต่ละแท่งคือหนึ่งสัปดาห์ ความสูงคือสัดส่วนชั่วโมงที่มีบันทึก")), timeline,
      h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": L("Data split", "การแบ่งข้อมูล") }, h("table", {}, h("thead", {}, h("tr", {}, [L("Part", "ส่วน"), L("Job", "หน้าที่"), L("From", "เริ่ม"), L("Up to", "ก่อนวันที่"), L("Recorded", "มีบันทึก"), L("Usable hours", "ใช้ได้ (ชั่วโมง)")].map((c, i) => h("th", { scope: "col", class: i > 3 ? "n" : null }, c)))),
        h("tbody", {}, Object.entries(parts).map(([k, p]) => h("tr", {}, h("th", { scope: "row" }, names[k]), h("td", {}, jobs[k]), h("td", {}, p.start), h("td", {}, p.end), h("td", { class: "n" }, pct(p.coverage, 1)), h("td", { class: "n" }, int(p.samples))))))),
      h("p", { class: "note" }, L("A usable hour has its own count and the counts from 1, 24 and 168 hours before. Missing counts are never filled in.", "ชั่วโมงที่ใช้ได้ต้องมีจำนวนรถของตัวเอง และของ 1, 24 และ 168 ชั่วโมงก่อนหน้า ไม่มีการเติมค่าที่ขาด")))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("The network", "โครงข่าย")), network,
        h("p", { class: "note" }, L("Three earlier counts plus 38 calendar inputs. The drawing shows a sample of the nodes.", "จำนวนรถก่อนหน้า 3 ค่า และข้อมูลปฏิทิน 38 ค่า ภาพแสดงเพียงบางโหนด"))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("When to stop training", "หยุดฝึกเมื่อไร")), curve,
        h("p", {}, L(`Validation error stopped improving after epoch ${config.models.fcnn.steps}, so training length was fixed there. The model was then fitted once more on the training and validation years together.`, `ค่าคลาดเคลื่อนบน validation ไม่ดีขึ้นอีกหลัง epoch ${config.models.fcnn.steps} จึงกำหนดความยาวการฝึกไว้ตรงนั้น จากนั้นฝึกอีกครั้งด้วยข้อมูลฝึกและ validation รวมกัน`)),
        h("p", { class: "note" }, L("Validation MAE, vehicles per hour. The axis starts at 140.", "Validation MAE คันต่อชั่วโมง แกนเริ่มที่ 140"))))),
    h("section", { class: "band" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Limits", "ข้อจำกัด")), h("ul", { class: "bullets" },
        h("li", {}, L("One direction at one US station. Nothing here applies to Bangkok or KMITL without local data and new tests.", "ข้อมูลมาจากจุดเดียว ทิศทางเดียวในสหรัฐฯ ใช้กับกรุงเทพฯ หรือ KMITL ไม่ได้ถ้าไม่มีข้อมูลท้องถิ่นและการทดสอบใหม่")),
        h("li", {}, L(`${test.forecast_unavailable_hours} of ${int(test.calendar_hours)} test hours have no forecast because a needed count is missing.`, `มี ${test.forecast_unavailable_hours} จาก ${int(test.calendar_hours)} ชั่วโมงทดสอบที่ออกค่าคาดการณ์ไม่ได้ เพราะขาดข้อมูลที่ต้องใช้`)),
        h("li", {}, L("The test year has now been used. A fair score for any improved model needs new data.", "ปีทดสอบถูกใช้ไปแล้ว ถ้าปรับปรุงโมเดล ต้องใช้ข้อมูลใหม่จึงจะวัดผลได้ยุติธรรม")),
        h("li", {}, L("The validation months run from April to September, so winter was not used to choose the model.", "ช่วง validation อยู่ระหว่างเดือนเมษายนถึงกันยายน จึงไม่ได้ใช้ฤดูหนาวในการเลือกโมเดล")),
        h("li", {}, L("Normal traffic comes from 2012 to early 2016 and may lag later changes.", "ค่าปกติมาจากปี 2012 ถึงต้นปี 2016 อาจไม่ทันการเปลี่ยนแปลงหลังจากนั้น")))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Reproduce it", "ทำซ้ำ")), facts([
        [L("Dataset", "ชุดข้อมูล"), h("a", { href: "https://doi.org/10.24432/C5X60B" }, "UCI Metro Interstate Traffic Volume")],
        [L("File check", "ตรวจไฟล์"), `SHA-256 ${evidence.dataset.sha256.slice(0, 16)}…`],
        [L("Unique hours", "ชั่วโมงที่ไม่ซ้ำ"), int(evidence.dataset.hours)],
        [L("Random seed", "Random seed"), String(config.seed)],
        [L("Ranges", "ช่วงคาดการณ์"), L("Split conformal on absolute errors, by hour and day type", "Split conformal จากค่าคลาดเคลื่อนสัมบูรณ์ แยกตามเวลาและประเภทวัน")],
        [L("Tested at commit", "ทดสอบที่ commit"), h("a", { href: `${repo}/commit/${test.evaluated_at_commit}` }, test.evaluated_at_commit.slice(0, 7))],
        [L("Steps and audit", "ขั้นตอนและผลตรวจ"), h("a", { href: repo }, L("In the repository", "ใน repository"))],
      ])))),
    nextBand(app, "method"),
  ];
}
