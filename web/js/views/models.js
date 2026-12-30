import { C, MODEL_STYLE, bars, hourLines, legend } from "../charts.js";
import { MODEL_NAMES } from "../engine.js";
import { L, fill, h, int, modelName, monthName, pageHead, pct, tabs } from "../ui.js";
import { nextBand } from "../panel.js";

/** @param {any} app */
export function models(app) {
  const { evidence } = app;
  const test = evidence.test.models, config = evidence.config;
  const lead = evidence.test.mae_difference_vs_product.xgboost;
  const metrics = {
    mae: { name: "MAE", max: 400, value: (m) => m.point.mae, ci: (m) => m.mae_ci95, text: int, better: L("Average size of the error, in vehicles per hour. Lower is better.", "ขนาดความคลาดเคลื่อนเฉลี่ย หน่วยเป็นคันต่อชั่วโมง ยิ่งต่ำยิ่งดี") },
    rmse: { name: "RMSE", max: 760, value: (m) => m.point.rmse, text: int, better: L("Like MAE, but large errors count for more. Lower is better.", "คล้าย MAE แต่ให้น้ำหนักกับความผิดพลาดก้อนใหญ่มากกว่า ยิ่งต่ำยิ่งดี") },
    wape: { name: "WAPE", max: 0.12, value: (m) => m.point.wape_percent / 100, text: (v) => pct(v, 1), better: L("Total error as a share of total traffic. Lower is better. MAPE is left out because it breaks down when an hour has almost no vehicles.", "ความคลาดเคลื่อนรวมเทียบกับปริมาณรถรวม ยิ่งต่ำยิ่งดี ไม่ใช้ MAPE เพราะคำนวณไม่ได้เมื่อแทบไม่มีรถ") },
    coverage: { name: L("Coverage", "ความครอบคลุม"), max: 1, target: 0.9, value: (m) => m.interval.coverage, ci: (m) => m.coverage_ci95, text: (v) => pct(v, 1), better: L("Share of real counts inside the range. Closest to 90% is best.", "สัดส่วนค่าจริงที่อยู่ในช่วง ยิ่งใกล้ 90% ยิ่งดี") },
    width: { name: L("Range width", "ความกว้างช่วง"), max: 1600, value: (m) => m.interval.mean_width, text: int, better: L("Average width of the range, in vehicles. At equal coverage, narrower is more useful.", "ความกว้างเฉลี่ยของช่วง หน่วยเป็นคัน ถ้าครอบคลุมเท่ากัน ช่วงแคบกว่ามีประโยชน์กว่า") },
  };
  const order = [...MODEL_NAMES].sort((a, b) => test[a].point.mae - test[b].point.mae);
  const color = (name) => (name === "fcnn" ? C.royal : name === "xgboost" ? C.ink : C.normal);
  let metric = "mae";
  const slot = h("div", { class: "stack" });
  const drawMetric = () => {
    const m = metrics[metric];
    fill(slot, bars(order.map((name) => ({ label: modelName(name), value: m.value(test[name]), text: m.text(m.value(test[name])), color: color(name), ci: m.ci?.(test[name]) })),
      { max: m.max, label: m.name, target: m.target, targetLabel: L("Target 90%", "เป้าหมาย 90%") }),
      h("p", { class: "note" }, m.better, m.ci ? L(" Whiskers show the 95% interval from resampling whole weeks.", " เส้นขีดคือช่วง 95% จากการสุ่มซ้ำเป็นรายสัปดาห์") : ""));
  };
  drawMetric();

  // Error under different conditions
  const conditions = {
    hour: L("Hour", "เวลา"), month: L("Month", "เดือน"), kind: L("Day and traffic", "ประเภทวันและปริมาณรถ"),
  };
  let condition = "hour";
  const byCondition = h("div", { class: "stack" });
  const kinds = [["by_day_type", "workday", L("Workdays", "วันทำงาน")], ["by_day_type", "day_off", L("Days off", "วันหยุด")], ["by_federal_holiday", "1", L("US federal holidays", "วันหยุดราชการสหรัฐฯ")],
    ["by_forecast_regime", "low_under_1500", L("Light traffic, under 1,500", "รถน้อย ต่ำกว่า 1,500")], ["by_forecast_regime", "medium_1500_4500", L("Medium, 1,500 to 4,500", "ปานกลาง 1,500 ถึง 4,500")], ["by_forecast_regime", "high_over_4500", L("Heavy, over 4,500", "รถมาก เกิน 4,500")]];
  const grid = (rows) => h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": L("Error by condition", "ความคลาดเคลื่อนตามเงื่อนไข") }, h("table", {},
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, L("MAE, vehicles per hour", "MAE คันต่อชั่วโมง")), order.map((n) => h("th", { scope: "col", class: "n" }, modelName(n))))),
    h("tbody", {}, rows.map(([group, key, label]) => {
      const values = order.map((n) => test[n][group][key]?.mae);
      const best = Math.min(...values.filter((v) => v !== undefined));
      return h("tr", {}, h("th", { scope: "row" }, label), values.map((v) => h("td", { class: "n" }, v === undefined ? L("no cases", "ไม่มีกรณี") : v === best ? h("strong", {}, int(v)) : int(v))));
    }))));
  const drawCondition = () => {
    if (condition === "hour") {
      const lines = order.map((name) => ({ name: modelName(name), values: Array.from({ length: 24 }, (_, i) => test[name].by_hour[i].mae), ...MODEL_STYLE[name] }));
      fill(byCondition, legend(order.map((n) => ["line", MODEL_STYLE[n].color, modelName(n), MODEL_STYLE[n].dash])),
        hourLines(lines, { ticks: [0, 200, 400, 600, 800], label: L("Mean absolute error by hour of day for each model", "ค่าคลาดเคลื่อนเฉลี่ยรายชั่วโมงของแต่ละโมเดล"), height: 360 }),
        h("p", { class: "note" }, L("Both trained models err most as the morning rush builds, around 16:00 and around 22:00.", "โมเดลที่ฝึกทั้งสองตัวพลาดมากที่สุดช่วงที่รถเริ่มหนาแน่นตอนเช้า ราว 16:00 และราว 22:00")));
    } else fill(byCondition, grid(condition === "month" ? Object.keys(test.fcnn.by_month).map((k) => ["by_month", k, monthName(k)]) : kinds),
      h("p", { class: "note" }, L("Bold marks the lowest error in each row.", "ตัวหนาคือค่าคลาดเคลื่อนต่ำสุดในแต่ละแถว")));
  };
  drawCondition();

  const x = config.models.xgboost, f = config.models.fcnn;
  return [
    h("section", {}, pageHead(L("XGBoost won the test", "XGBoost ชนะการทดสอบ"),
      L(`Its average error is ${Math.abs(lead.mean).toFixed(1)} vehicles per hour lower than the PyTorch network's (95% interval ${Math.abs(lead.ci95[1]).toFixed(1)} to ${Math.abs(lead.ci95[0]).toFixed(1)}). Deep learning brought no advantage here, but both cut the error of the simple rules by about half.`,
        `ค่าคลาดเคลื่อนเฉลี่ยต่ำกว่าโครงข่าย PyTorch ${Math.abs(lead.mean).toFixed(1)} คันต่อชั่วโมง (ช่วง 95% คือ ${Math.abs(lead.ci95[1]).toFixed(1)} ถึง ${Math.abs(lead.ci95[0]).toFixed(1)}) ในงานนี้ Deep Learning ไม่ได้เปรียบ แต่ทั้งสองตัวลดความคลาดเคลื่อนของวิธีง่าย ๆ ลงราวครึ่งหนึ่ง`))),
    h("section", { class: "wrap pad-end stack" },
      tabs(L("Measure", "ตัวชี้วัด"), Object.entries(metrics).map(([k, m]) => [k, m.name]), metric, (v) => { metric = v; drawMetric(); }), slot),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("All the results", "ผลทั้งหมด")),
      h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": L("All the results", "ผลทั้งหมด") }, h("table", {},
        h("thead", {}, h("tr", {}, [L("Model", "โมเดล"), "Validation MAE", "Test MAE", "Test RMSE", "WAPE", L("Coverage", "ครอบคลุม"), L("Range width", "ความกว้างช่วง"), L("Interval score", "คะแนนช่วง")].map((c, i) => h("th", { scope: "col", class: i ? "n" : null }, c)))),
        h("tbody", {}, order.map((n) => h("tr", { class: n === "fcnn" ? "pick" : null }, h("th", { scope: "row" }, modelName(n)),
          [evidence.validation[n].mae.toFixed(1), test[n].point.mae.toFixed(1), test[n].point.rmse.toFixed(1), test[n].point.wape_percent.toFixed(1) + "%", pct(test[n].interval.coverage, 1), int(test[n].interval.mean_width), int(test[n].interval.interval_score)].map((v) => h("td", { class: "n" }, v))))))),
      h("p", { class: "note" }, L("The highlighted model runs the app. It won on validation data, and that choice was fixed before the test year was opened. Switching to XGBoost now would mean choosing a model with test data. Validation error leaves out hours the audit flagged.",
        "แถวที่เน้นคือโมเดลหลักของแอป ซึ่งชนะบนข้อมูล validation และถูกเลือกไว้ก่อนเปิดปีทดสอบ ถ้าเปลี่ยนไปใช้ XGBoost ตอนนี้ จะเท่ากับเลือกโมเดลด้วยข้อมูลทดสอบ ค่า validation ไม่รวมชั่วโมงที่การตรวจข้อมูลติดธงไว้")))),
    h("section", { class: "band" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("When each model slips", "แต่ละโมเดลพลาดเมื่อไร")),
      tabs(L("Compare by", "เทียบตาม"), Object.entries(conditions), condition, (v) => { condition = v; drawCondition(); }), byCondition)),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "title" }, L("How the test was run", "ทดสอบอย่างไร")),
      h("dl", { class: "facts" }, [
        [L("Test period", "ช่วงทดสอบ"), L(`October 2017 to September 2018, ${int(evidence.test.samples)} scored hours`, `ต.ค. 2017 ถึง ก.ย. 2018 คิดคะแนน ${int(evidence.test.samples)} ชั่วโมง`)],
        [L("Rule", "กติกา"), L("Every model gets the same hours and the same inputs. The test year was scored once.", "ทุกโมเดลใช้ชั่วโมงและข้อมูลชุดเดียวกัน ปีทดสอบถูกเปิดครั้งเดียว")],
        ["PyTorch", L(`Fully connected, 41 inputs, hidden layers of ${f.hidden.join(" and ")}, ReLU, L1 loss, Adam at ${f.learning_rate}, ${f.steps} epochs`, `Fully connected รับ 41 ค่า ชั้นซ่อน ${f.hidden.join(" และ ")} โหนด ReLU, L1 loss, Adam ที่ ${f.learning_rate}, ${f.steps} epochs`)],
        ["XGBoost", L(`${int(x.steps)} trees, depth ${x.max_depth}, learning rate ${x.learning_rate}, absolute error objective`, `ต้นไม้ ${int(x.steps)} ต้น ความลึก ${x.max_depth}, learning rate ${x.learning_rate}, เป้าหมายแบบ absolute error`)],
        [modelName("historical_average"), L("Mean of past counts for the same weekday and hour", "ค่าเฉลี่ยของวันในสัปดาห์และเวลาเดียวกันในอดีต")],
        [modelName("last_week"), L("The count from 168 hours earlier", "จำนวนรถเมื่อ 168 ชั่วโมงก่อน")],
        [L("Tuning", "การปรับค่า"), L("18 settings each for PyTorch and XGBoost, compared on validation data only", "PyTorch และ XGBoost ลองตัวละ 18 แบบ เทียบบนข้อมูล validation เท่านั้น")],
      ].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))))),
    nextBand(app, "models"),
  ];
}
