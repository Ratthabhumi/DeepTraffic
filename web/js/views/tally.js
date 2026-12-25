import { TYPES } from "../count.js";
import { L, fill, h, int, link, pct } from "../ui.js";

const TYPE = { car: () => L("Cars and vans", "รถยนต์และรถตู้"), motorcycle: () => L("Motorcycles", "มอเตอร์ไซค์"), bus: () => L("Buses", "รถโดยสาร"), truck: () => L("Trucks", "รถบรรทุก") };

/**
 * Count the vehicles in the picture above. The count belongs to that picture: it is not vehicles per hour and no forecast reads it.
 * @param {any} app @param {any} now the picture kept in memory by the picture page @param {() => boolean} isOpen
 */
export function tally(app, now, isOpen) {
  const { model, test } = app.counter.site, mb = (model.bytes / 1e6).toFixed(0), missed = Math.round(1 / (1 - test.other_views.found)), wrong = Math.round(1 / (1 - test.other_views.boxes_right));
  const preview = h("div", { class: "preview" }), verdict = h("div", { class: "verdict", role: "status" }), status = h("p", {});
  const button = h("button", { class: "button", type: "button", onclick: run }, L("Count vehicles", "นับรถ"));
  const progress = () => (now.countShare < 0 ? L("Preparing the counter…", "กำลังเตรียมตัวนับ…")
    : now.countShare < 1 ? L(`Downloading the counter once: ${pct(now.countShare)} of ${mb} MB`, `กำลังดาวน์โหลดตัวนับครั้งแรก ${pct(now.countShare)} จาก ${mb} MB`)
      : L(`Reading the picture: part ${Math.min(5, 1 + Math.round((now.countShare - 1) * 5))} of 5`, `กำลังอ่านภาพ ส่วนที่ ${Math.min(5, 1 + Math.round((now.countShare - 1) * 5))} จาก 5`));

  async function run() {
    const { picture, turn } = now;
    if (!picture || now.counting) return;
    now.counting = true; now.countShare = -1; now.count = null;
    now.drawCount();
    /** @type {any} */
    let answer = { failed: true };
    try {
      answer = await app.counter.count(picture.pixels, (/** @type {number} */ share) => { now.countShare = share; now.tickCount(); });
    } catch (error) { console.warn(error); }
    if (turn === now.turn) now.count = answer;
    now.counting = false;
    now.drawCount();
  }

  /** The picture with a box around every vehicle found. @param {any[]} found */
  function boxes(found) {
    const { canvas } = now.picture, copy = document.createElement("canvas"), pen = /** @type {CanvasRenderingContext2D} */ (copy.getContext("2d"));
    copy.width = canvas.width; copy.height = canvas.height;
    pen.drawImage(canvas, 0, 0);
    const line = Math.max(1, canvas.width / 500);
    for (const { box: [l, t, r, b] } of found) for (const [color, width] of /** @type {[string, number][]} */ ([["#fff", 3 * line], ["#1f3fe0", 1.5 * line]])) {
      pen.strokeStyle = color; pen.lineWidth = width;
      pen.strokeRect(l, t, r - l, b - t);
    }
    copy.setAttribute("role", "img");
    copy.setAttribute("aria-label", L(`The picture with ${found.length} vehicles marked`, `ภาพที่มีกรอบรอบรถ ${found.length} คัน`));
    return copy;
  }

  function draw() {
    const { picture, count } = now;
    button.disabled = !picture || now.counting;
    fill(preview, count && !count.failed ? boxes(count.found) : h("p", {}, L("The marked vehicles appear here.", "ภาพพร้อมกรอบรอบรถจะแสดงที่นี่")));
    verdict.classList.toggle("none", !count || !!count.failed);
    if (now.counting) fill(verdict, h("h2", {}, L("Counting", "กำลังนับ")), fill(status, progress()));
    else if (!picture) fill(verdict, h("h2", {}, L("Choose a picture first", "เลือกรูปภาพก่อน")), h("p", {}, L("Use the box at the top of this page.", "ใช้ช่องเลือกภาพด้านบนของหน้านี้")));
    else if (!count) fill(verdict, h("h2", {}, L("Ready to count", "พร้อมนับ")), h("p", {}, L(`The first count downloads ${mb} MB. Each picture then takes from a few seconds to a minute, depending on your device.`, `การนับครั้งแรกจะดาวน์โหลด ${mb} MB จากนั้นแต่ละภาพใช้เวลาตั้งแต่ไม่กี่วินาทีถึงหนึ่งนาที แล้วแต่เครื่อง`)));
    else if (count.failed) fill(verdict, h("h2", {}, L("The counter did not run", "ตัวนับทำงานไม่สำเร็จ")), h("p", {}, L("Check your connection, then press Count vehicles again. A phone with little memory may not manage it.", "ตรวจสอบอินเทอร์เน็ตแล้วกด “นับรถ” อีกครั้ง โทรศัพท์หน่วยความจำน้อยอาจรันไม่ได้")));
    else fill(verdict, h("h2", {}, L("Vehicles found in this picture", "จำนวนรถที่พบในภาพนี้")), h("p", {}, h("span", { class: "number" }, int(count.found.length))),
      h("ul", { class: "shares" }, TYPES.map((t) => h("li", {}, h("span", {}, TYPE[t]()), h("b", {}, int(count.found.filter((/** @type {any} */ f) => f.type === t).length))))),
      h("p", { class: "alert" }, L(`A rough count of one moment, not vehicles per hour. When tested it missed about one vehicle in ${missed}, mostly distant ones, and one box in ${wrong} was not a marked vehicle. Check the boxes.`, `เป็นจำนวนคร่าว ๆ ของภาพเดียว ไม่ใช่จำนวนรถต่อชั่วโมง ตอนทดสอบมองข้ามรถไปราว 1 ใน ${missed} คัน ส่วนใหญ่เป็นรถที่อยู่ไกล และราว 1 ใน ${wrong} กรอบไม่ตรงกับรถที่คนระบุ ลองดูกรอบในภาพด้วย`)));
  }
  now.drawCount = draw;
  now.tickCount = () => { if (now.counting && isOpen()) fill(status, progress()); };
  draw();

  const t = test.other_views;
  return h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
    h("h2", { class: "display" }, L("Count the vehicles", "นับรถในภาพ")),
    h("p", { class: "lede" }, L("A second, separate network puts a box around each vehicle in the same picture. It also runs on your device.", "โครงข่ายอีกตัวที่แยกจากกัน จะตีกรอบรถแต่ละคันในภาพเดียวกัน และทำงานในเครื่องของคุณเช่นกัน")),
    h("p", {}, button), h("div", { class: "bench" }, preview, verdict),
    h("p", { class: "note" }, L(`Checked by one person on Singapore pictures. In ${t.pictures} pictures from camera views not used for tuning, it found ${pct(t.found)} of ${int(t.vehicles)} marked vehicles and was off by ${t.mean_abs_error.toFixed(1)} per picture on average. Over all ${test.all.pictures} pictures it found ${pct(test.all.motorcycles_found)} of ${test.all.motorcycles} motorcycles. Its accuracy on Thai roads has not been measured.`,
      `ตรวจโดยคนหนึ่งคนกับภาพในสิงคโปร์ ในภาพ ${t.pictures} ภาพจากมุมกล้องที่ไม่ได้ใช้ปรับค่า ตัวนับพบรถ ${pct(t.found)} จาก ${int(t.vehicles)} คันที่คนระบุ และนับพลาดเฉลี่ยภาพละ ${t.mean_abs_error.toFixed(1)} คัน เมื่อรวมทั้ง ${test.all.pictures} ภาพ พบมอเตอร์ไซค์ ${pct(test.all.motorcycles_found)} จาก ${test.all.motorcycles} คัน ยังไม่เคยวัดความแม่นบนถนนไทย`)),
    h("p", {}, L("To know how many vehicles pass in an hour, a fixed camera must follow them over time. ", "ถ้าจะรู้ว่ามีรถผ่านชั่วโมงละกี่คัน ต้องใช้กล้องที่ตั้งอยู่กับที่และติดตามรถต่อเนื่อง "), h("a", { href: link("counts") }, L("See what the city counted near KMITL", "ดูจำนวนที่ กทม. นับจริงใกล้ KMITL")))));
}
