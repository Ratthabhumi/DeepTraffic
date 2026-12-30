// One description for every result on the site, whichever engine made it. The engines stay
// separate; only the way a result is introduced is shared. Values come from the published
// data files. What is not known is null and the page says so. No page code, so tests run in Node.
import { T } from "./pages.js";

/** @typedef {import("./pages.js").Text} Text */
/** @typedef {{from: string, to: string}} Period both ends included */
/** @typedef {{id: string, name: Text}} Named */
/**
 * @typedef {{
 *   analysis_type: import("./pages.js").Study,
 *   source_type: "image_classified" | "historical" | "predicted",
 *   title: Text,
 *   source: {name: string, url: string, licence: string} | null,
 *   location: Named | null,
 *   observed_at: string | null,
 *   coverage_period: Period | null,
 *   measurement: Named,
 *   unit: Named,
 *   model: Text,
 *   result: Text | null,
 *   uncertainty: Text | null,
 *   evidence_reference: {text: Text, page: string},
 *   limitations: Text[],
 * }} Analysis
 */

/** What kind of value a reader is looking at. */
export const SOURCE_TYPES = {
  live_estimate: T("Estimated live from a camera", "ประมาณสดจากกล้อง"),
  image_classified: T("Read from a picture", "อ่านจากภาพ"),
  historical: T("Recorded in the past", "บันทึกในอดีต"),
  predicted: T("Forecast, replayed on past data", "ค่าพยากรณ์ ทดลองกับข้อมูลในอดีต"),
};

/** The example pictures: real cameras and a real time, and no label. */
export const SAMPLES = {
  light: { camera: "4712", observed_at: "2026-12-23T18:11" },
  medium: { camera: "4799", observed_at: "2026-12-23T18:11" },
  dense: { camera: "2704", observed_at: "2026-12-23T18:11" },
};

const PLACES = {
  i94: { id: "us-i94-westbound", name: T("I-94 westbound, one station in Minnesota, USA", "I-94 ขาไปทิศตะวันตก หนึ่งจุดในรัฐมินนิโซตา สหรัฐฯ") },
  junctions: { id: "th-kmitl-junctions", name: T("Junctions and roadsides within 5 km of KMITL, Bangkok", "ทางแยกและริมถนนในระยะ 5 กม. จาก KMITL กรุงเทพฯ") },
  kmitl: { id: "th-kmitl-main-roads", name: T("Main roads in an area of about 7 by 4 km around KMITL, Bangkok, without Motorway 7", "ถนนสายหลักในพื้นที่ราว 7 x 4 กม. รอบ KMITL กรุงเทพฯ ไม่รวมมอเตอร์เวย์สาย 7") },
};
const VOLUME = { measurement: { id: "vehicle_volume", name: T("Number of vehicles", "จำนวนรถ") }, unit: { id: "vehicles_per_hour", name: T("vehicles per hour", "คันต่อชั่วโมง") } };
const SURVEY = { measurement: VOLUME.measurement, unit: { id: "vehicles_per_12_hours", name: T("vehicles from 07:00 to 19:00", "คันตั้งแต่ 07:00 ถึง 19:00") } };
const SPEED = { measurement: { id: "mean_speed", name: T("Average speed of moving, GPS-tracked vehicles", "ความเร็วเฉลี่ยของรถที่กำลังวิ่งและส่งสัญญาณ GPS") }, unit: { id: "km_per_hour", name: T("km/h", "กม./ชม.") } };
const DENSITY = { measurement: { id: "visual_density", name: T("How dense the traffic looks", "ความหนาแน่นของรถที่เห็นในภาพ") }, unit: { id: "three_classes", name: T("one of three classes", "หนึ่งในสามระดับ") } };

const share = (/** @type {number} */ v, digits = 1) => (100 * v).toFixed(digits) + "%";
const whole = (/** @type {number} */ v) => Math.round(v).toLocaleString("en-US");
const CNN = { resnet50: "ResNet50", efficientnet_b0: "EfficientNet-B0" };
const CLASS = { free_flow: T("Free flow", "รถน้อย"), moderate: T("Moderate", "ปานกลาง"), heavy: T("Heavy", "หนาแน่น") };

/**
 * A picture and, once a network has read it, the answer.
 * @param {any} site web/data/scene.json
 * @param {{model?: string, sample?: string | null, probabilities?: number[] | null}} [now]
 * @returns {Analysis}
 */
export function sceneAnalysis(site, { model, sample = null, probabilities = null } = {}) {
  const known = sample ? SAMPLES[sample] : null;
  const names = model ? [model] : Object.keys(site.models);
  const tests = names.map((n) => site.test.models[n].test_new_cameras), part = site.dataset.splits.test_new_cameras;
  const best = probabilities ? probabilities.indexOf(Math.max(...probabilities)) : -1;
  const each = (/** @type {(r: any) => string} */ f) => names.map((n, i) => `${CNN[n]} ${f(tests[i])}`).join(", ");
  return {
    analysis_type: "scene", source_type: "image_classified", ...DENSITY,
    title: T("Traffic in one picture", "สภาพจราจรในหนึ่งภาพ"),
    source: known ? { name: "Land Transport Authority, data.gov.sg", url: "https://data.gov.sg/datasets/d_6cdb6b405b25aaaacbaf7689bcc6fae0/view", licence: "Open Data Licence 1.0" } : null,
    location: known ? { id: `sg-camera-${known.camera}`, name: T(`Camera ${known.camera}, a Singapore expressway`, `กล้อง ${known.camera} ทางด่วนสิงคโปร์`) } : null,
    observed_at: known ? known.observed_at : null,
    coverage_period: null,
    model: model ? T(`${CNN[model]}, fine-tuned on Singapore camera pictures`, `${CNN[model]} ฝึกต่อด้วยภาพกล้องในสิงคโปร์`)
      : T("ResNet50 or EfficientNet-B0, fine-tuned on Singapore camera pictures", "ResNet50 หรือ EfficientNet-B0 ฝึกต่อด้วยภาพกล้องในสิงคโปร์"),
    result: best < 0 || !probabilities ? null : CLASS[site.classes[best]],
    uncertainty: probabilities ? T(`Confidence ${share(probabilities[best])}. It is the network's own estimate, not the chance of being right on your road.`, `ความมั่นใจ ${share(probabilities[best])} เป็นค่าที่โมเดลประเมินเอง ไม่ใช่โอกาสที่จะถูกบนถนนของคุณ`)
      : T("Each answer comes with the network's confidence in all three classes.", "ทุกคำตอบมาพร้อมความมั่นใจของโมเดลในทั้งสามระดับ"),
    evidence_reference: { page: "cnns", text: T(`Correct on ${whole(part.images)} test pictures from ${part.cameras} new Singapore cameras: ${each((r) => share(r.accuracy))}. Always answering “free flow”: ${share(site.test.always_free_flow.test_new_cameras.accuracy)}.`,
      `ตอบถูกบนภาพทดสอบ ${whole(part.images)} ภาพ จาก ${part.cameras} มุมกล้องใหม่ในสิงคโปร์: ${each((r) => share(r.accuracy))} ถ้าตอบ “รถน้อย” ทุกภาพจะถูก ${share(site.test.always_free_flow.test_new_cameras.accuracy)}`) },
    limitations: [
      T("A still picture cannot show speed, number of vehicles, travel time, or how long a jam lasts and why.", "ภาพนิ่งบอกความเร็ว จำนวนรถ เวลาเดินทาง ระยะเวลาหรือสาเหตุที่รถติดไม่ได้"),
      T("It always gives one of the three answers, even for a photo of a cat.", "โมเดลจะเลือกหนึ่งในสามคำตอบเสมอ แม้เป็นรูปแมว"),
      T("It learned from Singapore expressways and has not been tested on Thai roads.", "โมเดลเรียนจากทางด่วนสิงคโปร์ และยังไม่ได้ทดสอบกับถนนไทย"),
      T("The forecasts on this site use other data and never take this answer as input.", "ค่าพยากรณ์ในเว็บนี้ใช้ข้อมูลคนละชุด และไม่ได้รับคำตอบนี้ไปใช้"),
    ],
  };
}

const UCI = { name: "Hogue, J. (2019), UCI Metro Interstate Traffic Volume", url: "https://doi.org/10.24432/C5X60B", licence: "CC BY 4.0" };
const ITIC = { name: "iTIC Foundation probe data", url: "https://itic.longdo.com/opendata/probe-data/", licence: "CC BY 4.0" };
const stamp = (/** @type {Date} */ date) => date.toISOString().slice(0, 16);

/** @param {any} engine @returns {Analysis} */
export function volumeHistory(engine) {
  const seen = (/** @type {number} */ i) => engine.actual(i) !== null;
  let first = 0, last = engine.volume.length - 1, hours = 0;
  while (!seen(first)) first++;
  while (!seen(last)) last--;
  for (let i = first; i <= last; i++) if (seen(i)) hours++;
  const recorded = hours / (last - first + 1);
  return {
    analysis_type: "i94_history", source_type: "historical", ...VOLUME, location: PLACES.i94, source: UCI,
    title: T("Highway counts", "จำนวนรถบนทางหลวง"),
    observed_at: null, coverage_period: { from: engine.day(first), to: engine.day(last) },
    model: T("None. Medians of the recorded counts", "ไม่มี ใช้ค่ากลางของจำนวนที่บันทึกไว้"),
    result: T(`${whole(hours)} hours with a count`, `มีบันทึก ${whole(hours)} ชั่วโมง`),
    uncertainty: T(`${share(1 - recorded)} of hours in the period have no count. They are left empty, not filled in.`, `${share(1 - recorded)} ของชั่วโมงในช่วงนี้ไม่มีบันทึก และไม่มีการเติมค่า`),
    evidence_reference: { page: "method", text: T(`${whole(engine.evidence.flagged_hours.length)} hours that look like sensor faults or copies were flagged by the data audit.`, `การตรวจข้อมูลติดธงไว้ ${whole(engine.evidence.flagged_hours.length)} ชั่วโมงที่ดูเหมือนเซนเซอร์มีปัญหาหรือข้อมูลถูกคัดลอก`) },
    limitations: [
      T("One direction at one station. It says nothing about other roads.", "ข้อมูลทิศทางเดียวจากจุดเดียว ใช้บอกถนนอื่นไม่ได้"),
      T("It counts vehicles, not their speed.", "เป็นจำนวนรถ ไม่ใช่ความเร็ว"),
      T("The data does not say why a day was unusual.", "ข้อมูลไม่ได้บอกว่าทำไมบางวันจึงผิดปกติ"),
    ],
  };
}

const VOLUME_MODEL = {
  fcnn: T("PyTorch fully connected network", "โครงข่าย Fully Connected ด้วย PyTorch"), xgboost: T("XGBoost", "XGBoost"),
  historical_average: T("Average of the same weekday and hour", "ค่าเฉลี่ยของวันและเวลาเดียวกัน"), last_week: T("The count one week earlier", "จำนวนรถเมื่อสัปดาห์ก่อน"),
};

/** @param {any} engine @param {{index: number, model: string} | null} [now] the hour on screen @returns {Analysis} */
export function volumeForecast(engine, now = null) {
  const model = now?.model ?? engine.product, test = engine.evidence.test.models[model], [from, to] = engine.test;
  const f = now && engine.forecast(now.index, model), issued = f && f.status !== "unavailable";
  return {
    analysis_type: "i94_forecast", source_type: "predicted", ...VOLUME, location: PLACES.i94, source: UCI,
    title: T("Highway forecast, one hour ahead", "พยากรณ์ทางหลวง ล่วงหน้า 1 ชั่วโมง"),
    observed_at: now ? stamp(engine.date(now.index)) : null,
    coverage_period: { from: engine.day(from), to: engine.day(to - 1) },
    model: VOLUME_MODEL[model],
    result: issued ? T(`${whole(f.forecast)} vehicles`, `${whole(f.forecast)} คัน`) : null,
    uncertainty: issued ? T(`90% range ${whole(f.low)} to ${whole(f.high)} vehicles. Not a guarantee for this hour.`, `ช่วง 90% คือ ${whole(f.low)} ถึง ${whole(f.high)} คัน ไม่รับประกันสำหรับชั่วโมงนี้`)
      : now ? null : T("Every forecast comes with a range that aims to hold the real count 9 times in 10.", "ทุกค่าพยากรณ์มาพร้อมช่วงที่ตั้งเป้าให้ครอบคลุมค่าจริง 9 ใน 10 ครั้ง"),
    evidence_reference: { page: "models", text: T(`Over ${whole(test.point.n)} test hours it missed by ${whole(test.point.mae)} vehicles on average, and ranges held ${share(test.interval.coverage)}.`,
      `ในการทดสอบ ${whole(test.point.n)} ชั่วโมง พลาดเฉลี่ย ${whole(test.point.mae)} คัน และช่วงครอบคลุมค่าจริง ${share(test.interval.coverage)}`) },
    limitations: [
      T("It looks one hour ahead. The models were trained and tested for that horizon only, so no other horizon is offered.", "พยากรณ์ล่วงหน้าหนึ่งชั่วโมงเท่านั้น เพราะโมเดลถูกฝึกและทดสอบที่ระยะนี้ จึงไม่มีระยะอื่นให้เลือก"),
      T("It counts vehicles. It knows nothing about speed, travel time or the best route.", "บอกจำนวนรถเท่านั้น ไม่รู้ความเร็ว เวลาเดินทาง หรือเส้นทางที่ควรใช้"),
      T("It cannot see crashes, roadworks or weather.", "มองไม่เห็นอุบัติเหตุ งานก่อสร้าง หรือสภาพอากาศ"),
    ],
  };
}

/**
 * @param {any} data web/data/counts.json @param {{survey: any, road: number} | null} [now] the count on screen
 * @returns {Analysis}
 */
export function countHistory(data, now = null) {
  const dates = data.surveys.map((/** @type {any} */ s) => s.date).sort(), roads = data.surveys.flatMap((/** @type {any} */ s) => s.roads), road = now?.survey.roads[now.road];
  const at = now && { id: `${PLACES.junctions.id}-${now.survey.date}-${now.survey.km}`, name: T(`${road.name.en} at: ${now.survey.site.en}, Bangkok`, `${road.name.th} จุด: ${now.survey.site.th} กรุงเทพฯ`) };
  return {
    analysis_type: "kmitl_counts", source_type: "historical", ...SURVEY, location: at ?? PLACES.junctions,
    source: { ...data.source, licence: "no licence stated by the portal" },
    title: T("Vehicle counts near KMITL", "จำนวนรถใกล้ KMITL"),
    observed_at: null, coverage_period: now ? { from: now.survey.date, to: now.survey.date } : { from: dates[0], to: dates[dates.length - 1] },
    model: T("None. Counts published by the city, shown as they are", "ไม่มี แสดงจำนวนที่ กทม. เผยแพร่ตามเดิม"),
    result: road ? T(`${whole(road.total)} vehicles in 12 hours`, `${whole(road.total)} คันใน 12 ชั่วโมง`) : T(`${roads.length} road counts on ${new Set(dates).size} days`, `นับถนน ${roads.length} ครั้ง ใน ${new Set(dates).size} วัน`),
    uncertainty: T("The city gives no error for these counts, and one day cannot show how much days differ.", "กทม. ไม่ได้ระบุความคลาดเคลื่อน และข้อมูลวันเดียวบอกไม่ได้ว่าแต่ละวันต่างกันแค่ไหน"),
    evidence_reference: { page: "counts", text: T("In every row used here, the periods and vehicle types add up to the published total.", "ทุกแถวที่ใช้ ผลรวมของทุกช่วงเวลาและทุกประเภทรถตรงกับยอดรวมที่เผยแพร่") },
    limitations: [
      T("Motorcycles are missing from the source. They are not zero.", "ต้นทางไม่มีข้อมูลมอเตอร์ไซค์ ไม่ได้แปลว่าไม่มีมอเตอร์ไซค์"),
      T("Each count covers one day, 07:00 to 19:00. Nights, weekends and other days may differ.", "แต่ละครั้งนับวันเดียว 07:00 ถึง 19:00 กลางคืน วันหยุด และวันอื่นอาจต่างไป"),
      T("A few days cannot train or test a forecast, so no forecast on this site uses these counts.", "ข้อมูลไม่กี่วันใช้ฝึกหรือทดสอบโมเดลไม่ได้ จึงไม่มีค่าพยากรณ์ใดในเว็บนี้ใช้จำนวนเหล่านี้"),
    ],
  };
}

const SPEED_LIMITS = [
  T("It replays the past. The archive is published months later, so nothing here is live.", "เป็นการย้อนดูอดีต ข้อมูลเผยแพร่ช้าหลายเดือน จึงไม่ใช่ข้อมูลสด"),
  T("It follows tracked vehicles only, many of them for hire. It is not the speed of all traffic, and it does not count vehicles.", "ใช้เฉพาะรถที่ติดตามได้ ซึ่งหลายคันเป็นรถรับจ้าง ไม่ใช่ความเร็วของรถทั้งหมด และไม่ได้นับจำนวนรถ"),
  T("It is one average for the area, not a speed for one road or one trip.", "เป็นค่าเฉลี่ยเดียวของทั้งพื้นที่ ไม่ใช่ความเร็วของถนนเส้นใดหรือการเดินทางครั้งใด"),
];

/** @param {any} local @returns {Analysis} */
export function speedHistory(local) {
  const { quality } = local;
  return {
    analysis_type: "kmitl_history", source_type: "historical", ...SPEED, location: PLACES.kmitl, source: ITIC,
    title: T("Speeds near KMITL", "ความเร็วรอบ KMITL"),
    observed_at: null, coverage_period: { from: quality.period[0].slice(0, 10), to: quality.period[1].slice(0, 10) },
    model: T("None. Medians of hourly average speeds", "ไม่มี ใช้ค่ากลางของความเร็วเฉลี่ยรายชั่วโมง"),
    result: T(`${whole(quality.usable_hours)} hours with a speed`, `มีความเร็ว ${whole(quality.usable_hours)} ชั่วโมง`),
    uncertainty: T(`A typical hourly value is off by ${quality.sampling_error.typical_error_kmh.toFixed(1)} km/h because few vehicles are tracked, and speeds read about ${(-quality.with_stops_difference).toFixed(1)} km/h high because standing vehicles are left out.`,
      `ค่าของแต่ละชั่วโมงคลาดเคลื่อนราว ${quality.sampling_error.typical_error_kmh.toFixed(1)} กม./ชม. เพราะมีรถที่ติดตามได้น้อย และสูงกว่าจริงราว ${(-quality.with_stops_difference).toFixed(1)} กม./ชม. เพราะไม่รวมรถที่จอดนิ่ง`),
    evidence_reference: { page: "kmitl", text: T(`${quality.usable_pct.toFixed(1)}% of ${whole(quality.hours)} hours had the ${quality.min_vehicles} vehicles needed for an average.`, `${quality.usable_pct.toFixed(1)}% จาก ${whole(quality.hours)} ชั่วโมงมีรถครบ ${quality.min_vehicles} คันตามเกณฑ์`) },
    limitations: SPEED_LIMITS,
  };
}

const SPEED_MODEL = { fcnn: T("Neural network", "โครงข่ายประสาท"), xgboost: T("XGBoost", "XGBoost"), weekday_hour: T("Average of the same weekday and hour", "ค่าเฉลี่ยของวันและเวลาเดียวกัน") };

/** @param {any} local @param {{index: number, model: string} | null} [now] the hour on screen @returns {Analysis} */
export function speedForecast(local, now = null) {
  const model = now?.model ?? local.trial.selected, test = local.trial.models[model], [from, to] = local.test;
  const f = now && local.forecast(now.index, model), issued = f && f.status === "ok";
  return {
    analysis_type: "kmitl_forecast", source_type: "predicted", ...SPEED, location: PLACES.kmitl, source: ITIC,
    title: T("Speed forecast near KMITL, one day ahead", "พยากรณ์ความเร็วรอบ KMITL ล่วงหน้า 1 วัน"),
    observed_at: now ? stamp(local.date(now.index)) : null,
    coverage_period: { from: local.day(from), to: local.day(to - 1) },
    model: SPEED_MODEL[model],
    result: issued ? T(`${whole(f.forecast)} km/h`, `${whole(f.forecast)} กม./ชม.`) : null,
    uncertainty: issued ? T(`90% range ${whole(f.low)} to ${whole(f.high)} km/h. Not a guarantee for this hour.`, `ช่วง 90% คือ ${whole(f.low)} ถึง ${whole(f.high)} กม./ชม. ไม่รับประกันสำหรับชั่วโมงนี้`)
      : now ? null : T("Every forecast comes with a range that aims to hold the measured speed 9 times in 10.", "ทุกค่าพยากรณ์มาพร้อมช่วงที่ตั้งเป้าให้ครอบคลุมความเร็วที่วัดได้ 9 ใน 10 ครั้ง"),
    evidence_reference: { page: "kmitl", text: T(`Over ${whole(local.trial.hours_compared)} test hours it missed by ${test.mae.toFixed(2)} km/h on average, and ranges held ${share(test.range.coverage)}. A one-line rule that follows the last 7 days misses by ${local.trial.gain_check.test.level_rule_7d_mae.toFixed(2)}.`,
      `ในการทดสอบ ${whole(local.trial.hours_compared)} ชั่วโมง พลาดเฉลี่ย ${test.mae.toFixed(2)} กม./ชม. และช่วงครอบคลุมค่าจริง ${share(test.range.coverage)} ส่วนกฎบรรทัดเดียวที่ตาม 7 วันล่าสุดพลาด ${local.trial.gain_check.test.level_rule_7d_mae.toFixed(2)}`) },
    limitations: [...SPEED_LIMITS,
      T("These months were explored before the forecasts were scored, so the scores are not a clean final test. That needs 2026 data.", "เคยสำรวจข้อมูลช่วงนี้ก่อนให้คะแนน ผลจึงยังไม่ใช่การทดสอบสุดท้ายที่สะอาด ต้องใช้ข้อมูลปี 2026")],
  };
}

/** Every analysis the site offers, described without a particular result. @param {any} app @returns {Record<import("./pages.js").Study, Analysis>} */
export function analyses(app) {
  return {
    scene: sceneAnalysis(app.scene.site),
    i94_history: volumeHistory(app.engine), i94_forecast: volumeForecast(app.engine),
    kmitl_counts: countHistory(app.counts), kmitl_history: speedHistory(app.local), kmitl_forecast: speedForecast(app.local),
  };
}

/** Why two results may not be put side by side. */
export const REASONS = {
  place_unknown: T("place not known", "ไม่ทราบสถานที่"),
  place: T("different places", "คนละสถานที่"),
  measure: T("different measures", "วัดคนละอย่าง"),
  time_unknown: T("time not known", "ไม่ทราบเวลา"),
  time: T("different times", "คนละช่วงเวลา"),
};

/** The days a result speaks about. @param {Analysis} a @returns {Period | null} */
const days = (a) => (a.observed_at ? { from: a.observed_at.slice(0, 10), to: a.observed_at.slice(0, 10) } : a.coverage_period);

/**
 * Two results may be compared only for the same place, the same measure and overlapping days.
 * An unknown place or time never passes. @param {Analysis} a @param {Analysis} b
 * @returns {{ok: boolean, reasons: (keyof typeof REASONS)[]}}
 */
export function comparable(a, b) {
  /** @type {(keyof typeof REASONS)[]} */
  const reasons = [];
  if (!a.location || !b.location) reasons.push("place_unknown");
  else if (a.location.id !== b.location.id) reasons.push("place");
  if (a.measurement.id !== b.measurement.id || a.unit.id !== b.unit.id) reasons.push("measure");
  const p = days(a), q = days(b);
  if (!p || !q) reasons.push("time_unknown");
  else if (p.from > q.to || q.from > p.to) reasons.push("time");
  return { ok: !reasons.length, reasons };
}
