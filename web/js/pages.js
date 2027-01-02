// Every page once: its name, what it is for, which analysis it belongs to and where a
// reader would go next. The menu, the links between pages and the tests all read this.

/** @typedef {{en: string, th: string}} Text both languages, so neither can go missing */
/** @typedef {"scene" | "i94_history" | "i94_forecast" | "kmitl_counts" | "kmitl_history" | "kmitl_forecast"} Study */
/** @typedef {{name: Text, about?: Text, study?: Study, next: string[]}} Page */

/** @param {string} en @param {string} th @returns {Text} */
export const T = (en, th) => ({ en, th });

/** @type {Record<string, Page>} */
export const PAGES = {
  overview: { name: T("Overview", "ภาพรวม"), next: [] },
  live: { name: T("Live camera", "กล้องสด"),
    about: T("A highway camera near KMITL, counted and forecast hour by hour", "กล้องทางหลวงใกล้ KMITL นับรถและพยากรณ์ทีละชั่วโมง"), next: ["scene", "counts", "kmitl"] },
  scene: { name: T("Classify a picture", "จำแนกภาพ"), study: "scene",
    about: T("Give a road picture to one of two neural networks", "ให้โครงข่ายประสาทหนึ่งในสองตัวอ่านภาพถนน"), next: ["cnns", "counts", "evidence"] },
  cnns: { name: T("Two CNNs", "เทียบ CNN"),
    about: T("How ResNet50 and EfficientNet-B0 were trained, scored and where they go wrong", "ResNet50 กับ EfficientNet-B0 ฝึกอย่างไร ได้คะแนนเท่าไร และพลาดตรงไหน"), next: ["scene", "evidence"] },
  patterns: { name: T("I-94 counts", "จำนวนรถ I-94"), study: "i94_history",
    about: T("Six years of hourly vehicle counts on a US highway", "จำนวนรถรายชั่วโมงหกปีของทางหลวงสหรัฐฯ"), next: ["forecast", "uncertainty", "speeds"] },
  counts: { name: T("KMITL counts", "จำนวนรถรอบ KMITL"), study: "kmitl_counts",
    about: T("One-day vehicle counts at junctions near the campus, by period and type", "จำนวนรถที่ กทม. นับตามแยกใกล้สถาบัน แยกตามช่วงเวลาและประเภท"), next: ["speeds", "kmitl", "scene"] },
  speeds: { name: T("KMITL speeds", "ความเร็วรอบ KMITL"), study: "kmitl_history",
    about: T("Two years of average speeds on main roads near the campus", "ความเร็วเฉลี่ยสองปีของถนนสายหลักรอบสถาบัน"), next: ["kmitl", "counts", "evidence"] },
  forecast: { name: T("I-94, next hour", "I-94 ชั่วโมงถัดไป"), study: "i94_forecast",
    about: T("Vehicles per hour on the US highway, one hour ahead", "จำนวนรถต่อชั่วโมงบนทางหลวงสหรัฐฯ ล่วงหน้า 1 ชั่วโมง"), next: ["patterns", "uncertainty", "models", "kmitl"] },
  kmitl: { name: T("KMITL, next day", "KMITL วันถัดไป"), study: "kmitl_forecast",
    about: T("Average speed near the campus, one day ahead", "ความเร็วเฉลี่ยรอบสถาบัน ล่วงหน้า 1 วัน"), next: ["speeds", "counts", "evidence", "forecast"] },
  evidence: { name: T("What to trust", "เชื่อได้แค่ไหน"),
    about: T("Source, place, period, test and limits of every analysis, side by side", "แหล่งข้อมูล สถานที่ ช่วงเวลา ผลทดสอบ และข้อจำกัดของทุกการวิเคราะห์"), next: ["cnns", "models", "uncertainty", "method"] },
  models: { name: T("I-94 models", "โมเดล I-94"),
    about: T("Four ways to forecast the highway, scored on the same year", "สี่วิธีพยากรณ์ทางหลวง ให้คะแนนบนปีเดียวกัน"), next: ["forecast", "uncertainty", "method"] },
  uncertainty: { name: T("I-94 uncertainty", "ความไม่แน่นอน I-94"),
    about: T("When the highway's forecast ranges held and when they failed", "ช่วงคาดการณ์ของทางหลวงครอบคลุมค่าจริงเมื่อไร และพลาดเมื่อไร"), next: ["forecast", "models", "patterns"] },
  method: { name: T("I-94 method", "วิธีทดสอบ I-94"),
    about: T("How the highway test was run, and a button that runs it again", "วิธีทดสอบบนทางหลวง พร้อมปุ่มให้ลองรันซ้ำ"), next: ["models", "uncertainty", "evidence"] },
  carbon: { name: T("CO₂e scenario", "สถานการณ์ CO₂e"),
    about: T("A calculator that uses only numbers you type", "เครื่องคำนวณที่ใช้เฉพาะตัวเลขที่คุณกรอก"), next: ["evidence", "patterns"] },
};

/** The menu follows the reader's task, not the models. Each heading opens its first page. @type {{name: Text, pages: string[]}[]} */
export const GROUPS = [
  { name: T("Overview", "ภาพรวม"), pages: ["overview"] },
  { name: T("Live camera", "กล้องสด"), pages: ["live"] },
  { name: T("Analyze a picture", "วิเคราะห์ภาพ"), pages: ["scene", "cnns"] },
  { name: T("Explore past traffic", "สำรวจข้อมูลย้อนหลัง"), pages: ["patterns", "counts", "speeds"] },
  { name: T("Forecast", "พยากรณ์"), pages: ["forecast", "kmitl"] },
  { name: T("Evidence", "หลักฐาน"), pages: ["evidence", "models", "uncertainty", "method", "carbon"] },
];

const I94 = T("Past counts from one US highway, I-94 westbound in Minnesota. Data ends 30 September 2018. Not live, and not Bangkok.",
  "ข้อมูลย้อนหลังจากทางหลวงสหรัฐฯ จุดเดียว คือ I-94 ขาไปทิศตะวันตก รัฐมินนิโซตา ข้อมูลถึง 30 ก.ย. 2018 ไม่ใช่ข้อมูลสด และไม่ใช่กรุงเทพฯ");
const KMITL = T("Past speeds of GPS-tracked vehicles near KMITL, Bangkok. Data ends 31 December 2025. Not live, not a vehicle count, and not for planning a trip.",
  "ความเร็วในอดีตของรถที่ส่งสัญญาณ GPS รอบ KMITL กรุงเทพฯ ข้อมูลถึง 31 ธ.ค. 2025 ไม่ใช่ข้อมูลสด ไม่ใช่จำนวนรถ และใช้วางแผนเดินทางไม่ได้");
const COUNTS = T("One-day counts by Bangkok's traffic department near KMITL, 07:00 to 19:00, 2023 to 2026. No motorcycles, not live, and not an input of any forecast.",
  "จำนวนรถที่ กทม. นับจุดละวันเดียวใกล้ KMITL เวลา 07:00 ถึง 19:00 ปี 2023 ถึง 2026 ไม่มีมอเตอร์ไซค์ ไม่ใช่ข้อมูลสด และไม่ได้ป้อนเข้าโมเดลพยากรณ์");
const SCENE = T("Classifies single still pictures. Learned from Singapore expressway cameras. Not live, and separate from the traffic forecasts.",
  "จำแนกภาพนิ่งทีละภาพ เรียนรู้จากกล้องทางด่วนสิงคโปร์ ไม่ใช่ข้อมูลสด และแยกจากส่วนพยากรณ์จราจร");
const LIVE = T("Estimated from Department of Highways cameras on three different roads, about 6, 9 and 27 km from KMITL, shown one at a time. A trial: do not rely on the numbers.",
  "ค่าประมาณจากกล้องกรมทางหลวงบนถนนสามเส้น ห่าง KMITL ราว 6, 9 และ 27 กม. แสดงทีละกล้อง เป็นการทดลอง อย่าเพิ่งใช้อ้างอิง");
const ALL = T("Only the Live camera page is live. The pictures, the US highway counts and the KMITL-area data are from the past, from different places, and are never combined.",
  "มีเฉพาะหน้ากล้องสดที่เป็นข้อมูลสด ภาพ จำนวนรถบนทางหลวงสหรัฐฯ และข้อมูลรอบ KMITL เป็นข้อมูลในอดีตจากต่างสถานที่ และไม่นำมารวมกัน");
const TYPED = T("A what-if calculator. It uses only the numbers you type, not a measurement or a forecast.",
  "เครื่องคำนวณสถานการณ์สมมติ ใช้เฉพาะตัวเลขที่คุณกรอก ไม่ใช่ค่าที่วัดหรือค่าพยากรณ์");

/** The line under the menu: where this page's data comes from. @type {Record<string, Text>} */
export const STRIP = { overview: ALL, live: LIVE, evidence: ALL, scene: SCENE, cnns: SCENE, counts: COUNTS, speeds: KMITL, kmitl: KMITL, patterns: I94, forecast: I94, models: I94, uncertainty: I94, method: I94, carbon: TYPED };
