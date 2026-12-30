import { C, bars, chart, legend, path, scale } from "../charts.js";
import { L, className, cnnName, fill, h, int, link, pageHead, pct, s, tabs } from "../ui.js";
import { nextBand } from "../panel.js";

const STYLE = { resnet50: { color: C.royal, dash: null }, efficientnet_b0: { color: C.ink, dash: null } };

/** The comparison of the two fine-tuned CNNs. @param {any} app */
export function cnns(app) {
  const { site } = app.scene, { test, dataset, models, train } = site;
  const names = Object.keys(models), sets = ["test", "test_new_cameras"];
  const setName = { test: L("Cameras seen in training", "กล้องที่เคยเห็นตอนฝึก"), test_new_cameras: L("New cameras", "กล้องใหม่") };
  const gap = test.resnet50_minus_efficientnet_b0;
  const clear = sets.map((k) => gap[k].ci95[0] > 0 ? "resnet50" : gap[k].ci95[1] < 0 ? "efficientnet_b0" : null);
  const ahead = sets.map((k) => (gap[k].macro_f1 > 0 ? "resnet50" : "efficientnet_b0"));

  const metrics = {
    macro_f1: { name: "Macro F1", ci: "macro_f1_ci95", note: L("Balances missed and false alarms, and counts all three classes equally. The main measure here, because most pictures show free flow.", "ถ่วงระหว่างการตอบผิดและการพลาด และให้น้ำหนักทั้งสามคลาสเท่ากัน เป็นตัวชี้วัดหลัก เพราะภาพส่วนใหญ่เป็นรถน้อย") },
    accuracy: { name: "Accuracy", ci: "accuracy_ci95", note: L("Share of pictures answered correctly.", "สัดส่วนภาพที่ตอบถูก") },
    macro_precision: { name: "Precision", note: L("When a class is answered, how often that is right. Average of the three classes.", "เมื่อตอบคลาสหนึ่ง ตอบถูกบ่อยแค่ไหน เฉลี่ยสามคลาส") },
    macro_recall: { name: "Recall", note: L("How many pictures of a class are found. Average of the three classes.", "หาภาพของแต่ละคลาสเจอครบแค่ไหน เฉลี่ยสามคลาส") },
  };
  let metric = "macro_f1";
  const slot = h("div", { class: "split" });
  const drawMetric = () => fill(slot, sets.map((k) => h("div", { class: "stack" }, h("h2", { class: "small-head" }, `${setName[k]}, ${int(dataset.splits[k].images)} ${L("pictures", "ภาพ")}`),
    bars([...names.map((n) => ({ label: cnnName(n), value: test.models[n][k][metric], text: test.models[n][k][metric].toFixed(3), color: STYLE[n].color, ci: metrics[metric].ci ? test.models[n][k][metrics[metric].ci] : undefined })),
      ...(metric in test.always_free_flow[k] ? [{ label: L("Always “free flow”", "ตอบ “รถน้อย” ทุกภาพ"), value: test.always_free_flow[k][metric], text: test.always_free_flow[k][metric].toFixed(3), color: C.normal }] : [])],
    { max: 1, label: `${metrics[metric].name}, ${setName[k]}` }))), h("p", { class: "note" }, metrics[metric].note, metrics[metric].ci ? L(" Whiskers show the 95% interval from resampling whole scenes or cameras.", " เส้นขีดคือช่วง 95% จากการสุ่มซ้ำทั้งฉากหรือทั้งกล้อง") : ""));
  drawMetric();

  /** Rows are the label, columns the answer. */
  const matrix = (name, k) => {
    const m = test.models[name][k].confusion_matrix;
    return h("table", { class: "matrix" }, h("caption", {}, cnnName(name)),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, L("Label ↓ Answer →", "เฉลย ↓ คำตอบ →")), site.classes.map((c) => h("th", { scope: "col", class: "n" }, className(c))))),
      h("tbody", {}, m.map((row, i) => { const total = row.reduce((a, b) => a + b, 0); return h("tr", {}, h("th", { scope: "row" }, className(site.classes[i])),
        row.map((v, j) => h("td", { class: `n heat${Math.round(4 * v / total)}${i === j ? " diagonal" : ""}` }, h("b", {}, int(v)), h("span", {}, pct(v / total))))); })));
  };
  let part = "test_new_cameras";
  const matrices = h("div", { class: "split" });
  const drawMatrices = () => fill(matrices, names.map((n) => matrix(n, part)));
  drawMatrices();

  const curves = chart((w) => {
    const longest = Math.max(...names.map((n) => models[n].history.length)), height = 280, x = scale(1, longest, 46, w - 12), y = scale(0.6, 1, height - 30, 10);
    return s("svg", { width: w, height, role: "img", "aria-label": names.map((n) => `${cnnName(n)}: ${L("best validation macro F1", "macro F1 สูงสุดบน validation")} ${test.models[n].validation_macro_f1.toFixed(3)}, epoch ${test.models[n].best_epoch}`).join("; ") },
      [0.6, 0.7, 0.8, 0.9, 1].map((v) => [s("line", { x1: 46, x2: w, y1: y(v), y2: y(v), stroke: C.rule }), s("text", { x: 38, y: y(v) + 5, "text-anchor": "end" }, v.toFixed(1))]),
      s("line", { x1: x(train.stage1.epochs + 0.5), x2: x(train.stage1.epochs + 0.5), y1: 10, y2: height - 30, stroke: C.normal, "stroke-dasharray": "4 4" }),
      names.map((n) => [s("path", { d: path(models[n].history.map((e) => [x(e.epoch), y(e.val_macro_f1)])), fill: "none", stroke: STYLE[n].color, "stroke-width": 3 }),
        s("circle", { cx: x(test.models[n].best_epoch), cy: y(test.models[n].validation_macro_f1), r: 7, fill: STYLE[n].color, stroke: "#fff", "stroke-width": 2 })]),
      Array.from({ length: longest }, (_, i) => i + 1).filter((e) => e % (w < 500 ? 3 : 1) === 0 || e === 1).map((e) => s("text", { x: x(e), y: height - 8, "text-anchor": "middle" }, String(e))));
  });

  const region = (label, table) => h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": label }, table);
  const head = (cells) => h("thead", {}, h("tr", {}, cells.map((c, i) => h("th", { scope: "col", class: i ? "n" : null }, c))));
  const facts = (rows) => h("dl", { class: "facts" }, rows.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
  const f = (v) => v.toFixed(3);
  const outside = (n) => test.models[n].outside_checks;
  const drops = names.map((n) => test.models[n].test.macro_f1 - test.models[n].test_new_cameras.macro_f1);
  const title = clear[0] && clear[0] === clear[1] ? L(`${cnnName(clear[0])} is the better of the two`, `${cnnName(clear[0])} ทำได้ดีกว่า`)
    : clear[0] && !clear[1] ? L(`${cnnName(clear[0])} wins on familiar cameras only`, `${cnnName(clear[0])} ชนะเฉพาะบนกล้องที่คุ้นเคย`)
    : ahead[0] === ahead[1] ? L(`${cnnName(ahead[0])} is slightly ahead`, `${cnnName(ahead[0])} นำอยู่เล็กน้อย`) : L("No clear winner", "ยังไม่มีผู้ชนะชัดเจน");
  const signed = (v) => (v > 0 ? "+" : "−") + Math.abs(v).toFixed(3);

  return [
    h("section", {}, pageHead(title,
      L(`On cameras seen in training, ResNet50 scores ${f(test.models.resnet50.test.macro_f1)} macro F1 and EfficientNet-B0 ${f(test.models.efficientnet_b0.test.macro_f1)}. On new cameras, ResNet50 scores ${f(test.models.resnet50.test_new_cameras.macro_f1)} and EfficientNet-B0 ${f(test.models.efficientnet_b0.test_new_cameras.macro_f1)}. The difference is ${signed(gap.test_new_cameras.macro_f1)} (95% interval ${signed(gap.test_new_cameras.ci95[0])} to ${signed(gap.test_new_cameras.ci95[1])})${clear[1] ? "." : ", so it could be chance."}`,
        `บนกล้องที่เคยเห็นตอนฝึก ResNet50 ได้ macro F1 ${f(test.models.resnet50.test.macro_f1)} และ EfficientNet-B0 ได้ ${f(test.models.efficientnet_b0.test.macro_f1)} ส่วนบนกล้องใหม่ ResNet50 ได้ ${f(test.models.resnet50.test_new_cameras.macro_f1)} และ EfficientNet-B0 ได้ ${f(test.models.efficientnet_b0.test_new_cameras.macro_f1)} ต่างกัน ${signed(gap.test_new_cameras.macro_f1)} (ช่วง 95% คือ ${signed(gap.test_new_cameras.ci95[0])} ถึง ${signed(gap.test_new_cameras.ci95[1])})${clear[1] ? "" : " จึงอาจเป็นความบังเอิญ"}`))),
    h("section", { class: "wrap pad-end stack" }, tabs(L("Measure", "ตัวชี้วัด"), Object.entries(metrics).map(([k, m]) => [k, m.name]), metric, (v) => { metric = v; drawMetric(); }), slot),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" }, h("h2", { class: "display" }, L("All the results", "ผลทั้งหมด")),
      region(L("All the results", "ผลทั้งหมด"), h("table", {}, head([L("Network and test", "โมเดลและชุดทดสอบ"), "Accuracy", "Precision", "Recall", "Macro F1", L("F1 free flow", "F1 รถน้อย"), L("F1 moderate", "F1 ปานกลาง"), L("F1 heavy", "F1 หนาแน่น")]),
        h("tbody", {}, sets.flatMap((k) => names.map((n) => { const r = test.models[n][k]; return h("tr", {}, h("th", { scope: "row" }, `${cnnName(n)}, ${setName[k]}`), [r.accuracy, r.macro_precision, r.macro_recall, r.macro_f1, ...site.classes.map((c) => r.per_class[c].f1)].map((v) => h("td", { class: "n" }, f(v)))); }))))),
      region(L("Cost of each network", "ต้นทุนของแต่ละโมเดล"), h("table", {}, head([L("Cost", "ต้นทุน"), ...names.map(cnnName)]), h("tbody", {}, [
        [L("Parameters", "จำนวนพารามิเตอร์"), (n) => `${(test.models[n].parameters / 1e6).toFixed(1)} M`],
        [L("Checkpoint, 32-bit", "ไฟล์โมเดล 32 บิต"), (n) => `${test.models[n].checkpoint_mb} MB`],
        [L("Browser download, 16-bit", "ดาวน์โหลดในเบราว์เซอร์ 16 บิต"), (n) => `${(models[n].bytes / 1e6).toFixed(1)} MB`],
        [L("Training time, 6-core CPU", "เวลาฝึก บน CPU 6 คอร์"), (n) => L(`${test.models[n].training_minutes.toFixed(0)} min`, `${test.models[n].training_minutes.toFixed(0)} นาที`)],
        [L("One picture, same CPU", "ต่อหนึ่งภาพ บน CPU เดียวกัน"), (n) => L(`${test.models[n].latency_ms_one_image_cpu.toFixed(0)} ms`, `${test.models[n].latency_ms_one_image_cpu.toFixed(0)} มิลลิวินาที`)],
      ].map(([label, value]) => h("tr", {}, h("th", { scope: "row" }, label), names.map((n) => h("td", { class: "n" }, /** @type {(n: string) => string} */ (value)(n)))))))))),
    h("section", { class: "band" }, h("div", { class: "wrap stack" }, h("h2", { class: "display" }, L("Where they go wrong", "พลาดตรงไหน")),
      tabs(L("Test pictures", "ภาพทดสอบ"), [...sets].reverse().map((k) => [k, setName[k]]), part, (v) => { part = v; drawMatrices(); }), matrices,
      h("p", { class: "note" }, L(`Each row adds up to 100%. Most mistakes are one step away; free flow and heavy were swapped ${names.map((n) => test.models[n].test_new_cameras.two_step_errors).join(" and ")} times on new cameras (${names.map(cnnName).join(", ")}).`,
        `แต่ละแถวรวมกันได้ 100% ส่วนใหญ่พลาดไปหนึ่งระดับ ส่วนการสลับรถน้อยกับหนาแน่นบนกล้องใหม่มี ${names.map((n) => test.models[n].test_new_cameras.two_step_errors).join(" และ ")} ครั้ง (${names.map(cnnName).join(", ")})`)))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("How they learned", "โมเดลเรียนรู้อย่างไร")), legend(names.map((n) => ["line", STYLE[n].color, cnnName(n)])), curves,
        h("p", { class: "note" }, L(`Macro F1 on validation pictures after each epoch. Left of the dashed line only the new last layer learns; right of it the later blocks do too. The dot marks the version that was kept.`, "Macro F1 บนภาพ validation หลังแต่ละ epoch ซ้ายของเส้นประฝึกเฉพาะชั้นสุดท้ายที่ใส่ใหม่ ขวาของเส้นประฝึกบล็อกท้ายของโครงข่ายด้วย จุดคือรุ่นที่เลือกเก็บไว้"))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Same rules for both", "กติกาเดียวกันทั้งคู่")), facts([
        [L("Start", "จุดเริ่ม"), L("Weights learned on ImageNet, with a new three-class last layer", "น้ำหนักจาก ImageNet และชั้นสุดท้ายใหม่สำหรับสามคลาส")],
        [L("Picture", "ภาพ"), L(`Whole frame resized to ${site.size} × ${site.size}, no crop`, `ย่อทั้งเฟรมเป็น ${site.size} × ${site.size} ไม่ตัดขอบ`)],
        [L("Stage 1", "ขั้นที่ 1"), L(`${train.stage1.epochs} epochs, last layer only, learning rate ${train.stage1.lr_head}`, `${train.stage1.epochs} epochs เฉพาะชั้นสุดท้าย learning rate ${train.stage1.lr_head}`)],
        [L("Stage 2", "ขั้นที่ 2"), L(`Up to ${train.stage2.max_epochs} epochs with the later blocks, learning rate ${train.stage2.lr_backbone}; stops after ${train.stage2.patience} epochs without gain`, `ไม่เกิน ${train.stage2.max_epochs} epochs รวมบล็อกท้าย learning rate ${train.stage2.lr_backbone} หยุดเมื่อไม่ดีขึ้น ${train.stage2.patience} epochs`)],
        [L("Loss", "Loss"), L("Cross entropy, with rare classes weighted up", "Cross entropy โดยเพิ่มน้ำหนักคลาสที่มีภาพน้อย")],
        [L("Optimiser", "Optimizer"), `AdamW, batch ${train.batch_size}, seed ${train.seed}`],
        [L("Extra variety", "เพิ่มความหลากหลาย"), L("Flips, small shifts, light and colour changes, on training pictures only", "กลับซ้ายขวา ขยับเล็กน้อย ปรับแสงและสี เฉพาะภาพที่ใช้ฝึก")],
        [L("Search", "การปรับค่า"), L("None. Settings were fixed before training", "ไม่มี กำหนดค่าทั้งหมดไว้ก่อนฝึก")]])))),
    h("section", { class: "band" }, h("div", { class: "wrap stack" }, h("h2", { class: "title" }, L("The pictures", "ชุดภาพ")),
      h("p", { class: "lede" }, L(`The published dataset had copies of the same picture in both its training and test folders, so its own split was not used. After removing copies and pictures that are not from traffic cameras, ${int(dataset.used)} of ${int(dataset.files_in_download)} remain. Near-identical frames always stay in one group, and ${dataset.splits.test_new_cameras.cameras} camera views were set aside completely.`,
        `ชุดข้อมูลเดิมมีภาพเดียวกันอยู่ทั้งในโฟลเดอร์ฝึกและทดสอบ จึงไม่ใช้การแบ่งเดิม หลังตัดภาพซ้ำและภาพที่ไม่ได้มาจากกล้องจราจร เหลือ ${int(dataset.used)} จาก ${int(dataset.files_in_download)} ภาพ เฟรมที่แทบเหมือนกันอยู่กลุ่มเดียวกันเสมอ และกันมุมกล้อง ${dataset.splits.test_new_cameras.cameras} มุมไว้ทั้งหมดเพื่อทดสอบ`)),
      region(L("Pictures in each part", "จำนวนภาพแต่ละส่วน"), h("table", {}, head([L("Part", "ส่วน"), L("Pictures", "ภาพ"), L("Camera views", "มุมกล้อง"), ...site.classes.map(className)]),
        h("tbody", {}, Object.entries(dataset.splits).map(([k, v]) => h("tr", {}, h("th", { scope: "row" }, { train: L("Training", "ฝึก"), val: "Validation" }[k] ?? `${L("Test", "ทดสอบ")}: ${setName[k]}`), [v.images, v.cameras, ...site.classes.map((c) => v.classes[c])].map((n) => h("td", { class: "n" }, int(n)))))))),
      h("p", { class: "note" }, L("Labels were given by hand by the dataset's author, without a published counting rule. Its five levels became three: Empty and Low are free flow, Medium is moderate, High and Traffic Jam are heavy.", "ผู้จัดทำชุดข้อมูลติดป้ายด้วยมือ โดยไม่ได้เผยแพร่เกณฑ์การนับ ห้าระดับเดิมถูกรวมเป็นสาม: Empty และ Low คือรถน้อย, Medium คือปานกลาง, High และ Traffic Jam คือหนาแน่น")))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Outside Singapore", "นอกสิงคโปร์")),
        h("p", {}, L("Two extra checks with pictures from other places. They are not part of the comparison above.", "ตรวจเพิ่มสองชุดด้วยภาพจากที่อื่น ไม่นับรวมในการเทียบข้างต้น")),
        region(L("Outside checks", "การตรวจนอกชุดข้อมูล"), h("table", {}, head([L("Check", "ชุดตรวจ"), ...names.map(cnnName)]), h("tbody", {},
          outside(names[0]).ucsd && h("tr", {}, h("th", { scope: "row" }, L(`One Seattle highway camera, ${outside(names[0]).ucsd.images} clips: correct`, `กล้องทางหลวงซีแอตเทิลหนึ่งตัว ${outside(names[0]).ucsd.images} คลิป: ตอบถูก`)), names.map((n) => h("td", { class: "n" }, pct(outside(n).ucsd.accuracy, 1)))),
          h("tr", {}, h("th", { scope: "row" }, L(`${outside(names[0]).web_jams.images} news-style photos of jams: called heavy`, `ภาพรถติดแบบภาพข่าว ${outside(names[0]).web_jams.images} ภาพ: ตอบว่าหนาแน่น`)), names.map((n) => h("td", { class: "n" }, pct(outside(n).web_jams.called_heavy / outside(n).web_jams.images, 1)))))))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Limits", "ข้อจำกัด")), h("ul", { class: "bullets" },
        h("li", {}, L(`Scores change by ${drops.map((d) => signed(-d)).join(" and ")} macro F1 from familiar to new cameras (${names.map(cnnName).join(", ")}). Part of what the networks know is the camera, not the traffic.`, `คะแนน macro F1 เปลี่ยน ${drops.map((d) => signed(-d)).join(" และ ")} เมื่อเปลี่ยนจากกล้องที่คุ้นเคยเป็นกล้องใหม่ (${names.map(cnnName).join(", ")}) แปลว่าส่วนหนึ่งโมเดลจำมุมกล้อง ไม่ใช่สภาพจราจร`)),
        h("li", {}, L(`The new-camera test is thin for heavy traffic: ${site.new_camera_heavy_from_one_camera} of its ${dataset.splits.test_new_cameras.classes.heavy} heavy pictures come from one camera. That is why its interval is so wide.`, `ชุดกล้องใหม่มีภาพรถหนาแน่นไม่หลากหลาย: ${site.new_camera_heavy_from_one_camera} จาก ${dataset.splits.test_new_cameras.classes.heavy} ภาพมาจากกล้องตัวเดียว ช่วง 95% จึงกว้างมาก`)),
        h("li", {}, L("The border between moderate and its neighbours is one person's judgement, so no network can score perfectly.", "เส้นแบ่งระหว่างปานกลางกับระดับข้างเคียงขึ้นกับการตัดสินของคนคนเดียว จึงไม่มีโมเดลใดได้คะแนนเต็มจริง ๆ")),
        h("li", {}, L("Pictures of standstill traffic come almost only from two cameras at the border with Malaysia.", "ภาพรถติดนิ่งเกือบทั้งหมดมาจากกล้องสองตัวที่ด่านชายแดนมาเลเซีย")),
        h("li", {}, L("Each network was trained once, with one random seed.", "ฝึกโมเดลละหนึ่งครั้ง ด้วย random seed เดียว"))),
        h("p", {}, h("a", { class: "button", href: link("scene") }, L("Try your own picture", "ลองภาพของคุณ")))))),
    nextBand(app, "cnns", true),
  ];
}
