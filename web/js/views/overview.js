import { C, bars, chart, hourLines, legend, path, scale } from "../charts.js";
import { L, clock, cnnName, day, fill, h, int, link, modelName, pct, reducedMotion, s } from "../ui.js";
import { yearMap } from "../yearmap.js";

/** @param {any} app */
export function overview(app) {
  const { engine, evidence, local } = app;
  const score = app.score(engine.product);
  const test = evidence.test.models;
  const missed = Math.round(score.n * (1 - score.coverage));
  const order = ["xgboost", "fcnn", "historical_average", "last_week"];
  return [
    hero(app),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" },
        h("h2", { class: "display" }, L("Show it a road", "ให้ AI ดูภาพถนน")),
        h("p", { class: "lede" }, L("Upload one picture from a traffic camera. ResNet50 or EfficientNet-B0 sorts it into free flow, moderate or heavy traffic, inside your browser.", "อัปโหลดภาพจากกล้องจราจรหนึ่งภาพ แล้วให้ ResNet50 หรือ EfficientNet-B0 จำแนกว่ารถน้อย ปานกลาง หรือหนาแน่น โดยทำงานในเบราว์เซอร์ของคุณ")),
        h("div", { class: "actions" }, h("a", { class: "button", href: link("scene") }, L("Classify a picture", "จำแนกภาพ")), h("a", { class: "button plain", href: link("cnns") }, L("See how the two compare", "ดูผลเทียบสองโมเดล")))),
      h("div", { class: "stack" },
        h("h3", {}, L("Correct answers on cameras never seen before", "สัดส่วนที่ตอบถูก บนกล้องที่ไม่เคยเห็น")),
        bars(Object.keys(app.scene.site.models).map((name, i) => { const r = app.scene.site.test.models[name].test_new_cameras; return { label: cnnName(name), value: r.accuracy, text: pct(r.accuracy, 1), color: i ? C.ink : C.royal, ci: r.accuracy_ci95 }; }),
          { max: 1, label: L("Correct answers on cameras never seen before", "สัดส่วนที่ตอบถูก บนกล้องที่ไม่เคยเห็น") }),
        h("p", { class: "note" }, L("Learned from Singapore expressway cameras. A separate study from the forecasts on this site.", "เรียนรู้จากกล้องทางด่วนสิงคโปร์ เป็นการศึกษาแยกจากส่วนพยากรณ์ในเว็บนี้"))))),
    h("section", { class: "band stack" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("How far should you trust it?", "เชื่อได้แค่ไหน")),
      h("p", { class: "lede" }, L(
        `Every forecast comes with a range built to hold the real count 9 times in 10. Over the test year the count landed inside ${int(score.n - missed)} of ${int(score.n)} ranges, or ${pct(score.coverage, 1)}. It missed ${int(missed)} times, and the misses cluster in winter and the early morning.`,
        `ทุกค่าคาดการณ์มาพร้อมช่วงที่ตั้งเป้าให้ครอบคลุมจำนวนรถจริง 9 ใน 10 ครั้ง ตลอดปีทดสอบ ค่าจริงอยู่ในช่วง ${int(score.n - missed)} จาก ${int(score.n)} ครั้ง หรือ ${pct(score.coverage, 1)} ส่วนที่พลาด ${int(missed)} ครั้งมักเกิดในฤดูหนาวและช่วงเช้ามืด`)),
      legend([["square", C.sky, L("Inside the range", "อยู่ในช่วง")], ["square", C.red, L("Outside the range", "อยู่นอกช่วง")]]),
      yearMap(app, engine.product),
      h("p", { class: "note" }, L("One cell is one hour: days run across, midnight is at the top. Select a cell to open that forecast.", "หนึ่งช่องคือหนึ่งชั่วโมง วันเรียงจากซ้ายไปขวา เที่ยงคืนอยู่บนสุด เลือกช่องเพื่อเปิดดูค่าคาดการณ์ของชั่วโมงนั้น")))),
    h("section", { class: "band mist" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" },
        h("h2", { class: "display" }, L("Half the error of a simple rule", "คลาดเคลื่อนราวครึ่งเดียวของวิธีง่าย ๆ")),
        h("p", { class: "lede" }, L(
          `XGBoost had the lowest test error. The PyTorch network, trained from scratch for this project, came ${int(test.fcnn.point.mae - test.xgboost.point.mae)} vehicles per hour behind and still runs the app, because it was chosen before the test year was opened.`,
          `XGBoost คลาดเคลื่อนน้อยที่สุดในการทดสอบ ส่วนโครงข่าย PyTorch ที่สร้างเองในโครงการนี้ตามหลังอยู่ ${int(test.fcnn.point.mae - test.xgboost.point.mae)} คันต่อชั่วโมง แต่ยังเป็นโมเดลหลักของแอป เพราะเลือกไว้ก่อนเปิดข้อมูลปีทดสอบ`)),
        h("p", {}, h("a", { class: "button", href: link("models") }, L("Compare the models", "เทียบโมเดล")))),
      h("div", { class: "stack" },
        h("h3", {}, L("Mean absolute error, vehicles per hour", "ค่าคลาดเคลื่อนเฉลี่ย (MAE) คันต่อชั่วโมง")),
        bars(order.map((name) => ({ label: modelName(name), value: test[name].point.mae, text: int(test[name].point.mae), color: name === "fcnn" ? C.royal : name === "xgboost" ? C.ink : C.normal })),
          { max: 380, label: L("Mean absolute error by model", "ค่าคลาดเคลื่อนเฉลี่ยแยกตามโมเดล") }),
        h("p", { class: "note" }, L(`Test period October 2017 to September 2018, ${int(evidence.test.samples)} hours, scored once.`, `ช่วงทดสอบ ต.ค. 2017 ถึง ก.ย. 2018 จำนวน ${int(evidence.test.samples)} ชั่วโมง เปิดทดสอบครั้งเดียว`))))),
    h("section", { class: "band" }, h("div", { class: "wrap split wide-right" },
      h("div", { class: "stack" },
        h("h2", { class: "display" }, L("Closer to home: roads near KMITL", "ใกล้บ้าน: ถนนรอบ KMITL")),
        h("p", { class: "lede" }, L("A second study uses its own neural network to forecast how fast traffic moves on the main roads around the campus, one day ahead. It measures speed, not the number of vehicles, so the two are never mixed.", "การศึกษาที่สองใช้โครงข่ายประสาทอีกตัวพยากรณ์ว่ารถบนถนนสายหลักรอบสถาบันจะวิ่งเร็วแค่ไหน ล่วงหน้าหนึ่งวัน วัดความเร็ว ไม่ใช่จำนวนรถ จึงไม่นำสองชุดมาปนกัน")),
        h("p", {}, h("a", { class: "button", href: link("kmitl") }, L("See speeds near KMITL", "ดูความเร็วรอบ KMITL")))),
      h("div", { class: "stack" }, legend([["line", C.royal, L("Wednesday", "วันพุธ")], ["line", C.normal, L("Sunday", "วันอาทิตย์"), "7 4"]]),
        hourLines([
          { name: L("Wednesday", "วันพุธ"), values: local.table.slice(48, 72), color: C.royal, width: 4 },
          { name: L("Sunday", "วันอาทิตย์"), values: local.table.slice(144, 168), color: C.normal, dash: "7 4" },
        ], { ticks: [0, 20, 40, 60], label: L("Average speed by hour on a Wednesday and a Sunday", "ความเร็วเฉลี่ยรายชั่วโมงของวันพุธและวันอาทิตย์"), format: (v) => v.toFixed(0) }),
        h("p", { class: "note" }, L("Average speed in km/h of GPS-tracked vehicles, January 2024 to June 2025.", "ความเร็วเฉลี่ย (กม./ชม.) ของรถที่ส่งสัญญาณ GPS ม.ค. 2024 ถึง มิ.ย. 2025"))))),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "title" }, L("Look closer", "ดูให้ลึกขึ้น")),
      h("div", { class: "jump" }, [
        ["uncertainty", L("Where the ranges fail", "ช่วงคาดการณ์พลาดตรงไหน"), L("Coverage by month, hour, holiday and traffic level", "สัดส่วนที่ครอบคลุมค่าจริง แยกตามเดือน เวลา วันหยุด และปริมาณรถ")],
        ["patterns", L("How the highway breathes", "จังหวะของทางหลวง"), L("Six years of daily and weekly rhythm, with the gaps left visible", "รูปแบบรายวันและรายสัปดาห์ตลอดหกปี โดยไม่ปิดบังข้อมูลที่ขาด")],
        ["carbon", L("Traffic to CO₂e", "จากจำนวนรถสู่ CO₂e"), L("A scenario calculator with its assumptions in the open", "เครื่องคำนวณสถานการณ์สมมติที่เปิดเผยทุกสมมติฐาน")],
        ["method", L("Check the work", "ตรวจสอบงานนี้"), L("Rerun all 8,665 test forecasts in your browser", "คำนวณค่าทดสอบทั้ง 8,665 ชั่วโมงใหม่ในเบราว์เซอร์ของคุณ")],
      ].map(([view, title, text]) => h("a", { href: link(view) }, h("b", {}, title), h("span", {}, text)))))),
  ];
}

/** The opening instrument: drag through a real day and watch each forecast being made. */
function hero(app) {
  const { engine } = app;
  let first = engine.indexOf("2018-05-15");
  let hour = reducedMotion() ? 17 : 5;
  let timer = 0;
  const readout = h("div", { class: "readout" });
  const label = h("p", {});
  const slider = h("input", { type: "range", min: 0, max: 23, step: 1, value: hour, "aria-label": L("Hour of the day", "ชั่วโมงของวัน"),
    oninput: () => { stop(); hour = +slider.value; update(); } });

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
    const every = width < 600 ? 6 : 3;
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
      s("text", { x: x(hour - 0.5) + (hour > 17 ? -10 : 10), y: 20, "text-anchor": hour > 17 ? "end" : "start", "font-weight": 650 }, hour > 17 ? L("Known so far", "ที่รู้แล้ว") : L("Not yet known", "ยังไม่รู้")),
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
  const stop = () => { clearInterval(timer); timer = 0; };
  const play = () => {
    stop();
    if (reducedMotion()) return;
    timer = window.setInterval(() => { if (hour >= 17) stop(); else { hour++; update(); } }, 420);
  };
  app.leave.push(stop);
  update();
  play();

  return h("section", { class: "hero on-dark" },
    h("div", { class: "wrap" },
      h("h1", { tabindex: -1 }, h("span", {}, L("See traffic", "เห็นปริมาณรถ")), h("span", {}, L("before it happens.", "ก่อนรถมาถึง"))),
      h("div", { class: "hero-row" },
        h("div", {}, h("p", { class: "lede" }, L("Deep learning forecasts of highway traffic one hour ahead, with measured uncertainty and test results you can check.", "พยากรณ์ปริมาณรถล่วงหน้าหนึ่งชั่วโมงด้วย Deep Learning พร้อมความไม่แน่นอนที่วัดผลแล้ว และผลทดสอบที่ตรวจสอบเองได้")),
          h("div", { class: "actions" },
            h("a", { class: "button", href: link("forecast") }, L("Make a forecast", "ลองพยากรณ์")),
            h("button", { class: "button plain", type: "button", onclick: () => {
              const [from, to] = engine.test;
              first = from + 24 * Math.floor(Math.random() * ((to - from) / 24));
              hour = reducedMotion() ? 17 : 0;
              update(); play();
            } }, L("Try another day", "ลองวันอื่น")))),
        h("div", {}, label, readout))),
    h("div", { class: "instrument" }, drawing, slider),
    h("div", { class: "source" }, h("div", { class: "wrap" }, h("p", {},
      L("Drag the line through the day. White is what was counted, the block is the forecast range, dashes are normal traffic. A red square marks a count outside its range.",
        "ลากเส้นเพื่อเลื่อนเวลา เส้นขาวคือจำนวนที่นับได้จริง แท่งคือช่วงคาดการณ์ เส้นประคือปริมาณปกติ สี่เหลี่ยมแดงคือค่าจริงที่หลุดนอกช่วง")))));
}
