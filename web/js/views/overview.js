import { SOURCE_TYPES } from "../context.js";
import { C, chart, path, scale } from "../charts.js";
import { period, say } from "../panel.js";
import { L, className, clock, cnnName, day, fill, h, int, link, pct, s } from "../ui.js";

/** What the site is for, then what it can do, then how far to trust it. @param {any} app */
export function overview(app) {
  const { evidence, local, analyses } = app, { site } = app.scene;
  const test = evidence.test.models, cnn = site.test.models, trial = local.trial;
  const best = (/** @type {number[]} */ p) => site.classes[p.indexOf(Math.max(...p))];
  const entries = [
    ["live", "live_estimate", L("Watch a road live", "ดูถนนสด"), L("How many vehicles pass now, and how many next hour?", "ตอนนี้มีรถผ่านกี่คัน แล้วชั่วโมงถัดไปล่ะ")],
    ["scene", "image_classified", L("Classify a picture", "จำแนกภาพถนน"), L("Does this road look free, moderate or heavy?", "ถนนในภาพนี้รถน้อย ปานกลาง หรือหนาแน่น")],
    ["patterns", "historical", L("Explore past traffic", "สำรวจข้อมูลย้อนหลัง"), L("When is a road busy, and when is it slow?", "ถนนมีรถมากเมื่อไร และวิ่งช้าเมื่อไร")],
    ["forecast", "predicted", L("Test a forecast", "ทดลองพยากรณ์"), L("What would the model have said, and was it right?", "โมเดลจะบอกว่าเท่าไร แล้วตรงกับความจริงไหม")],
  ];
  const places = [["scene", "scene"], ["i94_history", "patterns"], ["i94_forecast", "forecast"], ["kmitl_counts", "counts"], ["kmitl_history", "speeds"], ["kmitl_forecast", "kmitl"]];
  const placesName = L("Data behind each analysis", "ข้อมูลเบื้องหลังแต่ละการวิเคราะห์");
  return [
    h("section", { class: "hero on-dark" }, h("div", { class: "wrap" },
      h("h1", { tabindex: -1 }, h("span", {}, L("Make sense", "เข้าใจ")), h("span", {}, L("of traffic.", "สภาพจราจร"))),
      h("div", { class: "hero-row" },
        h("p", { class: "lede" }, L("DeepTraffic reads traffic pictures, shows how real roads behaved, and lets you check forecasts against what happened. Every result says where it comes from and how far to trust it.",
          "DeepTraffic อ่านภาพจราจร แสดงพฤติกรรมของถนนจริงในอดีต และให้คุณเทียบค่าพยากรณ์กับสิ่งที่เกิดขึ้นจริง ทุกผลบอกที่มาและบอกว่าเชื่อได้แค่ไหน")),
        h("nav", { class: "jump", "aria-label": L("Start here", "เริ่มที่นี่") }, entries.map(([view, kind, title, text]) => h("a", { href: link(view) }, h("b", {}, title), h("span", {}, text, h("small", {}, say(SOURCE_TYPES[kind]))))))))),
    h("section", { class: "band" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" },
        h("h2", { class: "display" }, L("Show it a road", "ให้ AI ดูภาพถนน")),
        h("p", { class: "lede" }, L("Upload one picture from a traffic camera. ResNet50 or EfficientNet-B0 sorts it into free flow, moderate or heavy traffic, inside your browser. The picture never leaves your device.", "อัปโหลดภาพจากกล้องจราจรหนึ่งภาพ แล้วให้ ResNet50 หรือ EfficientNet-B0 จำแนกว่ารถน้อย ปานกลาง หรือหนาแน่น โดยทำงานในเบราว์เซอร์ และภาพไม่ถูกส่งออกจากเครื่อง")),
        h("div", { class: "actions" }, h("a", { class: "button", href: link("scene") }, L("Upload a picture", "อัปโหลดภาพ")), h("a", { class: "button plain", href: link("cnns") }, L("Compare the two networks", "เทียบสองโมเดล")))),
      h("div", { class: "stack" },
        h("h3", {}, L("Or start with an example", "หรือเริ่มจากภาพตัวอย่าง")),
        h("div", { class: "samples" }, site.samples.map((/** @type {string} */ file) => {
          const key = file.replace(".jpg", ""), answers = Object.keys(site.models).map((n) => [n, best(site.models[n].samples[key])]);
          const same = answers.every(([, a]) => a === answers[0][1]);
          return h("a", { href: link("scene", { sample: key }) }, h("img", { src: `samples/${file}`, alt: "", width: 160, height: 90 }),
            h("span", {}, same ? [h("b", {}, className(answers[0][1])), L("both networks", "ทั้งสองโมเดล")] : [h("b", {}, L("They disagree", "ตอบไม่ตรงกัน")), answers.map(([n, a]) => h("i", {}, `${cnnName(n)}: `, h("em", {}, className(a))))]));
        })),
        h("p", { class: "note" }, L("Recorded answers for three Singapore cameras, 23 December 2026. The pictures have no label, so nobody can say who is right.", "คำตอบที่บันทึกไว้ของกล้องสามตัวในสิงคโปร์ 23 ธ.ค. 2026 ภาพไม่มีเฉลย จึงบอกไม่ได้ว่าโมเดลใดถูก"))))),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("Follow the roads around KMITL", "ไล่ดูถนนรอบ KMITL")),
      h("p", { class: "lede" }, L("From how many vehicles were counted, to how fast they moved, to what a forecast would have said. Each step links to the next.", "เริ่มจากมีรถกี่คัน วิ่งเร็วแค่ไหน ไปจนถึงโมเดลจะพยากรณ์ว่าอย่างไร แต่ละหน้าพาไปหน้าถัดไปได้")),
      h("nav", { class: "jump", "aria-label": L("Around KMITL", "รอบ KMITL") }, [
        ["counts", L("How many pass", "มีรถผ่านกี่คัน"), L("City counts at junctions near the campus, on single days", "จำนวนรถที่ กทม. นับตามแยกใกล้สถาบัน เฉพาะบางวัน")],
        ["speeds", L("How fast they move", "รถวิ่งเร็วแค่ไหน"), L("Average speed by weekday and hour, 2024 and 2025", "ความเร็วเฉลี่ยตามวันและเวลา ปี 2024 และ 2025")],
        ["kmitl", L("What a day-ahead forecast says", "ถ้าพยากรณ์ล่วงหน้าหนึ่งวัน"), L("Pick a past hour and compare the forecast with the measured speed", "เลือกชั่วโมงในอดีต แล้วเทียบค่าพยากรณ์กับความเร็วที่วัดได้")],
      ].map(([view, title, text]) => h("a", { href: link(view) }, h("b", {}, title), h("span", {}, text)))))),
    replay(app),
    h("section", { class: "band" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("How well does it work?", "ทำได้ดีแค่ไหน")),
      h("p", { class: "lede" }, L("Three separate tests. The figures measure different things, so they do not add up to one score.", "การทดสอบสามชุดแยกกัน ตัวเลขวัดคนละอย่าง จึงไม่นำมารวมเป็นคะแนนเดียว")),
      h("dl", { class: "doubts" }, [
        [Object.keys(cnn).map((n) => pct(cnn[n].test_new_cameras.accuracy, 1)).join(" / "), L("Pictures answered correctly, ResNet50 / EfficientNet-B0", "ภาพที่ตอบถูก ResNet50 / EfficientNet-B0"),
          L(`${int(site.dataset.splits.test_new_cameras.images)} pictures from ${site.dataset.splits.test_new_cameras.cameras} Singapore cameras the networks had never seen. Always answering “free flow” would be right ${pct(site.test.always_free_flow.test_new_cameras.accuracy, 1)} of the time.`, `ภาพ ${int(site.dataset.splits.test_new_cameras.images)} ภาพ จากกล้องสิงคโปร์ ${site.dataset.splits.test_new_cameras.cameras} มุมที่โมเดลไม่เคยเห็น ถ้าตอบ “รถน้อย” ทุกภาพจะถูก ${pct(site.test.always_free_flow.test_new_cameras.accuracy, 1)}`), "cnns"],
        [int(test.fcnn.point.mae), L("Vehicles per hour, average miss on I-94", "คันต่อชั่วโมง ค่าที่พลาดเฉลี่ยบน I-94"),
          L(`One hour ahead, over ${int(evidence.test.samples)} hours. The plain average of past weeks misses by ${int(test.historical_average.point.mae)}. XGBoost did slightly better, ${int(test.xgboost.point.mae)}.`, `ล่วงหน้าหนึ่งชั่วโมง จาก ${int(evidence.test.samples)} ชั่วโมง ค่าเฉลี่ยในอดีตพลาด ${int(test.historical_average.point.mae)} ส่วน XGBoost ดีกว่าเล็กน้อยที่ ${int(test.xgboost.point.mae)}`), "models"],
        [trial.models[trial.selected].mae.toFixed(1), L("Km/h, average miss near KMITL", "กม./ชม. ค่าที่พลาดเฉลี่ยรอบ KMITL"),
          L(`One day ahead, October to December 2025. A one-line rule that follows the last 7 days does as well, so a neural network is not shown to be needed.`, `ล่วงหน้าหนึ่งวัน ต.ค. ถึง ธ.ค. 2025 กฎบรรทัดเดียวที่ตาม 7 วันล่าสุดทำได้เท่ากัน จึงยังไม่ได้แสดงว่าจำเป็นต้องใช้โครงข่ายประสาท`), "kmitl"],
      ].map(([value, name, text, view]) => h("div", {}, h("dt", {}, h("span", { class: "figure" }, value), name), h("dd", { class: "stack" }, h("p", {}, text), h("p", {}, h("a", { href: link(view) }, L("See the evidence", "ดูหลักฐาน"), h("span", { class: "sr" }, `: ${name}`))))))))),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("Three areas, never mixed", "สามพื้นที่ ไม่นำมาปนกัน")),
      h("p", { class: "lede" }, L("Each analysis has its own place, period and unit. None of these is live, and the picture networks have not been tested on Thai roads.", "แต่ละการวิเคราะห์มีสถานที่ ช่วงเวลา และหน่วยของตัวเอง ไม่มีข้อมูลสด และโมเดลอ่านภาพยังไม่ได้ทดสอบกับถนนไทย")),
      h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": placesName }, h("table", { class: "places" },
        h("thead", {}, h("tr", {}, [L("Analysis", "การวิเคราะห์"), L("Kind of result", "ประเภทของผล"), L("Place", "สถานที่"), L("Period", "ช่วงเวลา"), L("Unit", "หน่วย")].map((c) => h("th", { scope: "col" }, c)))),
        h("tbody", {}, places.map(([study, view]) => { const a = analyses[study]; return h("tr", {}, h("th", { scope: "row" }, h("a", { href: link(view) }, say(a.title))), h("td", {}, say(SOURCE_TYPES[a.source_type])),
          h("td", {}, a.location ? say(a.location.name) : L("Your picture. Learned from Singapore cameras", "ภาพของคุณ เรียนรู้จากกล้องสิงคโปร์")), h("td", {}, period(a) ?? L("When the picture was taken", "เวลาที่ถ่ายภาพ")), h("td", {}, say(a.unit.name))); })))),
      h("h2", { class: "title part" }, L("Check the work", "ตรวจสอบงานนี้")),
      h("div", { class: "jump" }, [
        ["evidence", L("What to trust", "เชื่อได้แค่ไหน"), L("Source, test and limits of every analysis, and which results may be compared", "แหล่งข้อมูล ผลทดสอบ และข้อจำกัดของทุกการวิเคราะห์ และผลใดเทียบกันได้")],
        ["cnns", L("How the networks learned to see", "โมเดลเรียนรู้จากภาพอย่างไร"), L("Dataset, training, confusion matrices and mistakes", "ชุดข้อมูล การฝึก confusion matrix และจุดที่พลาด")],
        ["method", L("Rerun the highway test", "ทดสอบทางหลวงซ้ำ"), L(`All ${int(evidence.test.samples)} test forecasts, again, in your browser`, `คำนวณค่าทดสอบทั้ง ${int(evidence.test.samples)} ชั่วโมงใหม่ในเบราว์เซอร์ของคุณ`)],
      ].map(([view, title, text]) => h("a", { href: link(view) }, h("b", {}, title), h("span", {}, text)))))),
  ];
}

/** The replay: drag through a real day and watch each forecast being made. */
function replay(app) {
  const { engine } = app;
  let first = engine.indexOf("2018-05-15");
  let hour = 17;
  const readout = h("div", { class: "readout" });
  const label = h("p", {});
  const slider = h("input", { type: "range", min: 0, max: 23, step: 1, value: hour, "aria-label": L("Hour of the day", "ชั่วโมงของวัน"),
    oninput: () => { hour = +slider.value; update(); } });

  const drawing = chart((width) => {
    const height = Math.max(230, Math.min(380, width * 0.3));
    const top = 34, bottom = height - 34;
    // Half an hour of padding on each side puts hour h under a full-width slider thumb.
    const x = scale(-0.5, 23.5, 0, width), y = scale(0, 7400, bottom, top);
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const f = engine.forecast(first + hour);
    const issued = f.status !== "unavailable";
    const known = hours.map((i) => { const v = i < hour ? engine.actual(first + i) : null; return v === null ? null : /** @type {[number, number]} */ ([x(i), y(v)]); });
    const normal = hours.map((i) => /** @type {[number, number]} */ ([x(i), y(engine.normal(first + i).normal)]));
    const band = Math.max(24, width / 40);
    const misses = hours.filter((i) => i < hour).filter((i) => { const p = engine.forecast(first + i), a = engine.actual(first + i); return a !== null && p.status !== "unavailable" && (a < p.low || a > p.high); });
    const every = width < 600 ? 6 : 3, flip = width - x(hour - 0.5) < 120; // no room for the label right of the line
    return s("svg", { width, height, "aria-hidden": "true" },
      s("rect", { x: x(hour - 0.5), y: 0, width: width - x(hour - 0.5), height, fill: "#1730b4" }),
      s("path", { d: path(normal), fill: "none", stroke: "#9db0ff", "stroke-width": 2, "stroke-dasharray": "3 7" }),
      s("path", { d: path(known), fill: "none", stroke: "#fff", "stroke-width": width < 600 ? 4 : 6, "stroke-linejoin": "round", "stroke-linecap": "round" }),
      misses.map((i) => s("rect", { x: x(i) - 8, y: y(engine.actual(first + i)) - 8, width: 16, height: 16, fill: C.red, stroke: "#fff", "stroke-width": 3 })),
      issued && [
        s("rect", { x: x(hour) - band / 2, y: y(f.high), width: band, height: y(f.low) - y(f.high), fill: C.sky }),
        s("circle", { cx: x(hour), cy: y(f.forecast), r: width < 600 ? 7 : 9, fill: C.royal, stroke: "#fff", "stroke-width": 3 }),
      ],
      s("line", { x1: x(hour - 0.5), x2: x(hour - 0.5), y1: 0, y2: height, stroke: "#fff", "stroke-width": 2 }),
      s("text", { x: x(hour - 0.5) + (flip ? -10 : 10), y: 20, "text-anchor": flip ? "end" : "start", "font-weight": 650 }, flip ? L("Known so far", "ที่รู้แล้ว") : L("Not yet known", "ยังไม่รู้")),
      hours.filter((i) => i % every === 0).map((i) => s("text", { x: x(i), y: height - 10, "text-anchor": i ? "middle" : "start" }, clock(i))));
  });

  function update() {
    const index = first + hour, f = engine.forecast(index), actual = engine.actual(index);
    slider.value = String(hour);
    slider.setAttribute("aria-valuetext", f.status === "unavailable" ? clock(hour) : L(`${clock(hour)}, forecast ${int(f.forecast)} vehicles`, `${clock(hour)} คาดการณ์ ${int(f.forecast)} คัน`));
    fill(label, day(engine.date(first)));
    fill(readout, f.status === "unavailable"
      ? h("p", {}, L(`No forecast for ${clock(hour)}: an earlier count it needs was never recorded.`, `ไม่มีค่าคาดการณ์ของเวลา ${clock(hour)} เพราะข้อมูลก่อนหน้าที่ต้องใช้ไม่ได้ถูกบันทึกไว้`))
      : [L(`One hour before ${clock(hour)}, the network expects`, `ก่อนถึงเวลา ${clock(hour)} หนึ่งชั่วโมง โมเดลคาดว่าจะมี`),
        h("b", {}, int(f.forecast)),
        L(`vehicles, probably between ${int(f.low)} and ${int(f.high)}. `, `คัน น่าจะอยู่ระหว่าง ${int(f.low)} ถึง ${int(f.high)} คัน `),
        actual === null ? L("The real count was never recorded.", "ไม่มีบันทึกจำนวนจริง") : L(`${int(actual)} came.`, `มาจริง ${int(actual)} คัน`)]);
    drawing.redraw();
  }
  update();

  return h("section", { class: "replay on-dark" },
    h("div", { class: "wrap hero-row" },
      h("div", { class: "stack" }, h("h2", { class: "display" }, L("Check a forecast against the real day", "เทียบค่าพยากรณ์กับวันจริง")),
        h("p", { class: "lede" }, L("A US highway, one hour ahead. Drag through the day: the network sees only what came before the line.", "ทางหลวงในสหรัฐฯ ล่วงหน้าหนึ่งชั่วโมง ลากไปตามเวลาของวัน โมเดลเห็นเฉพาะข้อมูลก่อนเส้นแบ่ง")),
        h("div", { class: "actions" },
          h("a", { class: "button", href: link("forecast") }, L("Forecast an hour", "ลองพยากรณ์")),
          h("a", { class: "button plain", href: link("kmitl") }, L("Speeds near KMITL", "ความเร็วรอบ KMITL")),
          h("button", { class: "button plain", type: "button", onclick: () => {
            const [from, to] = engine.test;
            first = from + 24 * Math.floor(Math.random() * ((to - from) / 24));
            update();
          } }, L("Try another day", "ลองวันอื่น")))),
      h("div", {}, label, readout)),
    h("div", { class: "instrument" }, drawing, slider),
    h("div", { class: "source" }, h("div", { class: "wrap" }, h("p", {},
      L("White is what was counted, the block is the forecast range, dashes are normal traffic. A red square marks a count outside its range.",
        "เส้นขาวคือจำนวนที่นับได้จริง แท่งคือช่วงคาดการณ์ เส้นประคือปริมาณปกติ สี่เหลี่ยมแดงคือค่าจริงที่หลุดนอกช่วง")))));
}
