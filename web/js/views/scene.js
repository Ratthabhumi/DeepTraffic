import { C, bars } from "../charts.js";
import { SAMPLES, sceneAnalysis } from "../context.js";
import { about } from "../panel.js";
import { LIMITS, decode, problem } from "../scene.js";
import { tally } from "./tally.js";
import { L, className, cnnName, fill, h, int, link, pageHead, pct, tabs } from "../ui.js";

const REPO = "https://github.com/Ratthabhumi/DeepTraffic";

/** What each answer means, from the labels the networks learned. */
const MEANING = {
  free_flow: () => L("The road looks empty or has few vehicles.", "ถนนว่างหรือมีรถน้อย"),
  moderate: () => L("A steady stream of vehicles with room between them.", "มีรถต่อเนื่อง แต่ยังมีช่องว่างระหว่างคัน"),
  heavy: () => L("Many vehicles close together, up to a standstill.", "รถหนาแน่นชิดกัน ไปจนถึงติดนิ่ง"),
};

/** Upload one picture and let either network classify it. @param {any} app @param {URLSearchParams} params */
export function scene(app, params) {
  const { site } = app.scene, names = Object.keys(site.models);
  const keys = site.samples.map((/** @type {string} */ file) => file.replace(".jpg", ""));
  // The picture and its answers live in memory, so visiting another page or changing the language keeps them. A refresh forgets them.
  /** @type {{model: string, picture: {canvas: HTMLCanvasElement, pixels: ImageData, name: string, sample: string | null} | null, answers: Record<string, any>, running: string | null, share: number, turn: number, draw: () => void, tick: () => void, count: any, counting: boolean, countShare: number, drawCount: () => void, tickCount: () => void}} */
  const now = app.picture ??= { model: "efficientnet_b0", picture: null, answers: {}, running: null, share: -1, turn: 0, draw() {}, tick() {}, count: null, counting: false, countShare: -1, drawCount() {}, tickCount() {} }; // the smaller download first
  let open = true;
  app.leave.push(() => { open = false; now.draw = now.tick = now.drawCount = now.tickCount = () => {}; });

  const input = h("input", { type: "file", id: "picture", accept: LIMITS.types.join(","), "aria-describedby": "picture-note", onchange: () => { if (input.files[0]) take(input.files[0], input.files[0].name); } });
  const drop = h("label", { class: "drop", for: "picture",
    ondragover: (e) => { e.preventDefault(); drop.classList.add("over"); },
    ondragleave: () => drop.classList.remove("over"),
    ondrop: (e) => { e.preventDefault(); drop.classList.remove("over"); const file = e.dataTransfer.files[0]; if (file) take(file, file.name); } },
    h("b", {}, L("Choose a picture", "เลือกรูปภาพ")), h("span", {}, L("or drop it here", "หรือลากมาวางที่นี่")), input);
  const complaint = h("div", { role: "alert" });
  const preview = h("div", { class: "preview" });
  const verdict = h("div", { class: "verdict", role: "status" });
  const both = h("div", { class: "stack" });
  const button = h("button", { class: "button", type: "button", onclick: run }, L("Predict", "ทำนาย"));

  const cameraName = (/** @type {string} */ key) => (SAMPLES[key] ? L(`Camera ${SAMPLES[key].camera}`, `กล้อง ${SAMPLES[key].camera}`) : key);
  /** @param {string} key */
  async function example(key) {
    const mine = ++now.turn;
    try {
      const response = await fetch(new URL(`../../samples/${key}.jpg`, import.meta.url));
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      if (mine === now.turn) take(blob, cameraName(key), key);
    } catch { if (mine === now.turn) complain(L("The example did not load. Check your connection and try again.", "โหลดภาพตัวอย่างไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง")); }
  }
  const samples = h("div", { class: "samples" }, keys.map((/** @type {string} */ key) =>
    h("button", { type: "button", onclick: () => example(key) }, h("img", { src: `samples/${key}.jpg`, alt: "", width: 160, height: 90, loading: "lazy" }), h("span", {}, cameraName(key)))));

  /** @param {string} text */
  function complain(text) { fill(complaint, h("p", { class: "alert" }, text)); }

  /** @param {Blob} file @param {string} name @param {string | null} [sample] */
  async function take(file, name, sample = null) {
    const mine = ++now.turn;
    input.value = ""; // choosing the same file again must still count as a change
    const wrong = problem(file);
    if (wrong) {
      complain(wrong === "type" ? L("This file type is not supported. Choose a JPG, PNG or WebP picture.", "ไม่รองรับไฟล์ชนิดนี้ เลือกรูป JPG, PNG หรือ WebP")
        : L("This file is larger than 10 MB. Choose a smaller picture.", "ไฟล์ใหญ่เกิน 10 MB เลือกรูปที่เล็กกว่านี้"));
      return;
    }
    try {
      const next = await decode(file);
      if (mine !== now.turn) return; // a newer choice won
      now.picture = { ...next, name, sample };
      now.answers = {};
      now.count = null;
      if (open) history.replaceState(null, "", link("scene", sample ? { sample } : undefined));
      fill(complaint);
    } catch (error) {
      if (mine !== now.turn) return;
      complain(error instanceof RangeError ? L("This picture is too small. Each side needs at least 64 pixels.", "รูปเล็กเกินไป แต่ละด้านต้องมีอย่างน้อย 64 พิกเซล")
        : L("This picture could not be opened. The file may be damaged.", "เปิดรูปนี้ไม่ได้ ไฟล์อาจเสียหาย"));
      return;
    }
    now.draw();
    now.drawCount();
  }

  async function run() {
    const { picture, model, turn } = now;
    if (!picture || now.running) return;
    now.running = model;
    now.share = -1;
    now.draw();
    /** @type {any} */
    let answer = { failed: true };
    try {
      answer = await app.scene.predict(model, picture.pixels, (/** @type {number} */ share) => { now.share = share; now.tick(); });
    } catch (error) { console.warn(error); }
    if (turn === now.turn) now.answers[model] = answer;
    now.running = null;
    now.draw();
  }

  /** @param {string} name */
  const progress = (name) => (now.share < 0 ? L("Preparing the network…", "กำลังเตรียมโมเดล…")
    : now.share < 1 ? L(`Downloading the network once: ${pct(now.share)} of ${(site.models[name].bytes / 1e6).toFixed(0)} MB`, `กำลังดาวน์โหลดโมเดลครั้งแรก ${pct(now.share)} จาก ${(site.models[name].bytes / 1e6).toFixed(0)} MB`)
      : L("Reading the picture…", "กำลังอ่านภาพ…"));
  const status = h("p", {});

  /** @param {any} answer */
  const winner = (answer) => answer.probabilities.indexOf(Math.max(...answer.probabilities));

  const panel = about(app, "scene", () => {
    const answer = now.answers[now.model];
    return { live: true, analysis: sceneAnalysis(site, { model: now.model, sample: now.picture?.sample ?? null, probabilities: answer && !answer.failed ? answer.probabilities : null }),
      unknown: now.picture ? L("Not known. Only the pixels of your picture are read, on this device", "ไม่ทราบ ระบบอ่านเฉพาะพิกเซลของภาพ และทำงานในเครื่องของคุณ") : L("No picture chosen yet", "ยังไม่ได้เลือกภาพ") };
  });

  function draw() {
    const { picture, answers, model } = now;
    button.disabled = !picture || !!now.running;
    panel.redraw();
    if (picture) {
      picture.canvas.setAttribute("role", "img");
      picture.canvas.setAttribute("aria-label", picture.sample ? L(`Example picture: ${cameraName(picture.sample)}`, `ภาพตัวอย่าง: ${cameraName(picture.sample)}`) : L(`Your picture: ${picture.name}`, `ภาพของคุณ: ${picture.name}`));
      fill(preview, picture.canvas);
    } else fill(preview, h("p", {}, L("Your picture appears here.", "ภาพของคุณจะแสดงที่นี่")));
    if (now.running) {
      verdict.classList.add("none");
      fill(verdict, h("h2", {}, cnnName(now.running)), fill(status, progress(now.running)));
      return;
    }
    const answer = answers[model];
    verdict.classList.toggle("none", !answer || !!answer.failed);
    if (!picture) fill(verdict, h("h2", {}, L("Choose a picture to start", "เลือกรูปภาพเพื่อเริ่ม")), h("p", {}, L("Use a photo of a road from above, like a traffic camera sees it, or one of the examples.", "ใช้ภาพถนนจากมุมสูงแบบกล้องจราจร หรือลองภาพตัวอย่าง")));
    else if (!answer) fill(verdict, h("h2", {}, L("Ready", "พร้อมแล้ว")), h("p", {}, L(`Press Predict to run ${cnnName(model)} on this picture.`, `กด “ทำนาย” เพื่อให้ ${cnnName(model)} อ่านภาพนี้`)));
    else if (answer.failed) fill(verdict, h("h2", {}, L("The network did not run", "โมเดลทำงานไม่สำเร็จ")), h("p", {}, L("Check your connection, then press Predict again. An old browser or a phone with little memory may not manage it; EfficientNet-B0 needs the least.", "ตรวจสอบอินเทอร์เน็ตแล้วกด “ทำนาย” อีกครั้ง เบราว์เซอร์เก่าหรือโทรศัพท์หน่วยความจำน้อยอาจรันไม่ได้ EfficientNet-B0 ใช้ทรัพยากรน้อยที่สุด")));
    else {
      const best = winner(answer), sure = answer.probabilities[best], key = site.classes[best];
      fill(verdict, h("h2", {}, L(`${cnnName(model)} says`, `${cnnName(model)} ตอบว่า`)),
        h("p", { class: "answer" }, className(key)),
        h("p", { class: "range" }, L(`Confidence ${pct(sure, 1)}`, `ความมั่นใจ ${pct(sure, 1)}`)),
        h("p", {}, L("The network's own estimate, checked on Singapore cameras only. It can be sure and still wrong.", "เป็นค่าที่โมเดลประเมินเอง ตรวจสอบกับกล้องในสิงคโปร์เท่านั้น โมเดลมั่นใจสูงก็ยังผิดได้")),
        h("p", {}, MEANING[key]()),
        h("ul", { class: "shares" }, site.classes.map((/** @type {string} */ c, /** @type {number} */ i) => h("li", {}, h("span", {}, className(c)), h("b", {}, pct(answer.probabilities[i], 1)),
          h("meter", { min: 0, max: 1, value: answer.probabilities[i], "aria-label": className(c) })))),
        sure < 0.6 && h("p", { class: "alert" }, L("Not a clear case: the network is close to another answer.", "ภาพนี้ไม่ชัดเจน โมเดลลังเลกับคำตอบอื่น")));
    }
    const done = names.filter((n) => answers[n] && !answers[n].failed);
    if (!done.length) fill(both);
    else fill(both, h("h2", { class: "title" }, L("This picture, both networks", "ภาพนี้ เทียบสองโมเดล")),
      h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": L("This picture, both networks", "ภาพนี้ เทียบสองโมเดล") }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, L("Network", "โมเดล")), h("th", { scope: "col" }, L("Answer", "คำตอบ")), site.classes.map((/** @type {string} */ c) => h("th", { scope: "col", class: "n" }, className(c))), h("th", { scope: "col", class: "n" }, L("Time here", "เวลาที่ใช้")))),
        h("tbody", {}, names.map((n) => {
          const a = done.includes(n) ? answers[n] : null;
          return h("tr", {}, h("th", { scope: "row" }, cnnName(n)), h("td", {}, a ? className(site.classes[winner(a)]) : L("not run yet", "ยังไม่ได้รัน")),
            site.classes.map((/** @type {string} */ _, /** @type {number} */ i) => h("td", { class: "n" }, a ? pct(a.probabilities[i], 1) : "–")), h("td", { class: "n" }, a ? L(`${int(a.ms)} ms`, `${int(a.ms)} มิลลิวินาที`) : "–"));
        })))),
      done.length === 2 && h("p", {}, winner(answers[names[0]]) === winner(answers[names[1]])
        ? L("Both networks agree. Agreement does not prove the answer: both learned from the same pictures.", "ทั้งสองโมเดลตอบตรงกัน แต่ไม่ได้แปลว่าถูกแน่นอน เพราะเรียนจากภาพชุดเดียวกัน")
        : L("The networks disagree, so treat this picture as uncertain.", "สองโมเดลตอบไม่ตรงกัน ให้ถือว่าภาพนี้ยังไม่แน่ชัด")));
  }
  now.draw = draw;
  now.tick = () => { if (now.running) fill(status, progress(now.running)); };
  const wanted = params.get("sample") ?? "";
  if (keys.includes(wanted) && now.picture?.sample !== wanted) example(wanted);
  draw();

  const test = site.test.models, parts = site.dataset.splits;
  const off = (/** @type {string} */ n) => (100 * test[n].test_new_cameras.calibration_error).toFixed(1);
  return [
    h("section", {}, pageHead(L("How busy is this road?", "ถนนนี้รถเยอะแค่ไหน"),
      L("Give the site one picture of a road. A neural network sorts it into free flow, moderate or heavy traffic. The picture never leaves your device.", "ใส่ภาพถนนหนึ่งภาพ แล้วโครงข่ายประสาทเทียมจะจำแนกเป็น รถน้อย ปานกลาง หรือหนาแน่น ภาพของคุณไม่ถูกส่งออกจากเครื่อง"))),
    h("section", { class: "wrap pad-end stack" },
      h("div", { class: "intake" },
        h("div", { class: "stack" }, drop, h("p", { class: "note", id: "picture-note" }, L("JPG, PNG or WebP, up to 10 MB.", "JPG, PNG หรือ WebP ไม่เกิน 10 MB")), complaint),
        h("div", { class: "stack" }, h("h2", { class: "small-head" }, L("No picture at hand? Try an example", "ไม่มีรูป? ลองภาพตัวอย่าง")), samples,
          h("p", { class: "note" }, L("Singapore expressway cameras, 23 December 2026, 18:11. Newer than the training pictures and not labelled.", "กล้องทางด่วนสิงคโปร์ 23 ธ.ค. 2026 เวลา 18:11 ใหม่กว่าภาพที่ใช้ฝึก และไม่มีเฉลย")))),
      h("div", { class: "row run" }, tabs(L("Network", "โมเดล"), names.map((n) => [n, cnnName(n)]), now.model, (v) => { now.model = v; draw(); }), button),
      h("div", { class: "bench" }, preview, verdict), both),
    tally(app, now, () => open),
    panel,
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "display" }, L("How often is it right?", "ตอบถูกบ่อยแค่ไหน")),
        h("p", { class: "lede" }, L(`On ${int(parts.test_new_cameras.images)} test pictures from ${parts.test_new_cameras.cameras} cameras it had never seen, which is the closest match to your own picture.`, `วัดจากภาพทดสอบ ${int(parts.test_new_cameras.images)} ภาพ จาก ${parts.test_new_cameras.cameras} มุมกล้องที่โมเดลไม่เคยเห็น ซึ่งใกล้เคียงกับการใช้ภาพของคุณเองที่สุด`)),
        h("h3", {}, L("What it can tell you", "บอกอะไรได้")), h("ul", { class: "bullets" },
        h("li", {}, L("How dense the traffic looks in one still picture, in three steps.", "ภาพนิ่งหนึ่งภาพดูมีรถหนาแน่นแค่ไหน แบ่งเป็นสามระดับ")),
        h("li", {}, L(`Roughly how sure the network is. On new Singapore cameras the confidence differed from the share of correct answers by ${off("resnet50")} points on average for ResNet50 and ${off("efficientnet_b0")} for EfficientNet-B0. Elsewhere it has not been measured.`, `โมเดลมั่นใจแค่ไหนโดยประมาณ บนกล้องใหม่ในสิงคโปร์ ค่าความมั่นใจต่างจากสัดส่วนที่ตอบถูกจริงเฉลี่ย ${off("resnet50")} จุดเปอร์เซ็นต์สำหรับ ResNet50 และ ${off("efficientnet_b0")} สำหรับ EfficientNet-B0 ที่อื่นยังไม่เคยวัด`))),
        h("p", {}, h("a", { class: "button", href: link("cnns") }, L("Compare the two networks", "เทียบสองโมเดล")))),
      h("div", { class: "stack" }, h("h3", {}, L("Correct answers, cameras never seen before", "สัดส่วนที่ตอบถูก กล้องที่ไม่เคยเห็น")),
        bars([...names.map((n, i) => ({ label: cnnName(n), value: test[n].test_new_cameras.accuracy, text: pct(test[n].test_new_cameras.accuracy, 1), color: i ? C.ink : C.royal, ci: test[n].test_new_cameras.accuracy_ci95 })),
          { label: L("Always “free flow”", "ตอบ “รถน้อย” ทุกภาพ"), value: site.test.always_free_flow.test_new_cameras.accuracy, text: pct(site.test.always_free_flow.test_new_cameras.accuracy, 1), color: C.normal }],
        { max: 1, label: L("Correct answers on cameras never seen before", "สัดส่วนที่ตอบถูก กล้องที่ไม่เคยเห็น") }),
        h("p", { class: "note" }, L("Whiskers show the 95% interval from resampling whole cameras.", "เส้นขีดคือช่วง 95% จากการสุ่มซ้ำทีละกล้อง"))))),
    h("section", { class: "band" }, h("div", { class: "wrap stack" }, h("p", { class: "note" },
      L("Trained on ", "ฝึกด้วย "), h("a", { href: site.dataset.source }, "Traffic Density Singapore"), L(" (Kaggle, rahat52, GFDL 1.3). Example pictures contain information from ", " (Kaggle, rahat52, GFDL 1.3) ภาพตัวอย่างมีข้อมูลจาก "),
      h("a", { href: "https://data.gov.sg/datasets/d_6cdb6b405b25aaaacbaf7689bcc6fae0/view" }, "Traffic Images"), L(", Land Transport Authority, accessed on 24 December 2026 from data.gov.sg under the ", " ของ Land Transport Authority เข้าถึงเมื่อ 24 ธ.ค. 2026 จาก data.gov.sg ภายใต้ "),
      h("a", { href: "https://data.gov.sg/open-data-licence" }, "Open Data Licence 1.0"), L(". They were reduced in size. ", " โดยย่อขนาดลง "), h("a", { href: REPO }, L("Code and records", "โค้ดและบันทึกการทดลอง")))))];
}
