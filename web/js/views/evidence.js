import { comparable } from "../context.js";
import { PAGES } from "../pages.js";
import { facts, limits, nextBand, relation, say } from "../panel.js";
import { L, h, link, pageHead } from "../ui.js";

/** Every analysis described in the same words, and which of them may be compared. @param {any} app */
export function evidence(app) {
  /** @type {[string, import("../context.js").Analysis][]} */
  const all = Object.entries(app.analyses);
  const pageOf = (/** @type {string} */ study) => /** @type {string} */ (Object.keys(PAGES).find((key) => PAGES[key].study === study));
  return [
    h("section", {}, pageHead(L("What stands behind each result", "อะไรอยู่เบื้องหลังแต่ละผล"),
      L("Five analyses from three places. Each one is described the same way, so you can see what it is, how well it was tested and where it stops.", "การวิเคราะห์ห้าแบบจากสามแห่ง อธิบายด้วยรูปแบบเดียวกัน เพื่อให้เห็นว่าคืออะไร ทดสอบมาดีแค่ไหน และใช้ได้ถึงตรงไหน"))),
    h("section", { class: "wrap pad-end stack-lg" }, all.map(([study, a]) => h("article", { class: "study stack", id: `about-${study}` },
      h("h2", { class: "title" }, say(a.title)),
      facts(a, { unknown: L("Depends on the picture you give it", "ขึ้นกับภาพที่คุณใส่") }),
      h("details", {}, h("summary", {}, L("What it cannot tell you", "สิ่งที่ผลนี้บอกไม่ได้")), limits(a)),
      h("p", { class: "row" }, h("a", { href: link(pageOf(study)) }, L("Open: ", "เปิดหน้า: "), say(PAGES[pageOf(study)].name)),
        a.evidence_reference.page !== pageOf(study) && h("a", { href: link(a.evidence_reference.page) }, L("Full evidence: ", "หลักฐานเต็ม: "), say(PAGES[a.evidence_reference.page].name)))))),
    h("section", { class: "band mist" }, h("div", { class: "wrap stack" },
      h("h2", { class: "display" }, L("What may be compared", "อะไรเทียบกันได้")),
      h("p", { class: "lede" }, L("Two results can stand side by side only when they share a place and a measure, and their periods overlap. The site checks this for every pair.", "ผลสองอย่างจะเทียบกันได้ก็ต่อเมื่อเป็นสถานที่และสิ่งที่วัดเดียวกัน และช่วงเวลาซ้อนกัน เว็บนี้ตรวจให้ทุกคู่")),
      h("dl", { class: "facts pairs" }, all.map(([study, a]) => {
        const others = all.filter(([k]) => k !== study), yes = others.filter(([, b]) => comparable(a, b).ok), no = others.filter(([, b]) => !comparable(a, b).ok);
        return h("div", {}, h("dt", {}, say(a.title)), h("dd", { class: "stack" },
          h("p", {}, h("strong", {}, L("May be compared with: ", "เทียบได้กับ: ")), yes.length ? yes.map(([, b]) => say(b.title)).join(", ") : L("nothing else here", "ไม่มีผลอื่นในเว็บนี้")),
          h("ul", { class: "bullets" }, no.map(([, b]) => h("li", {}, say(b.title), ". ", relation(a, b))))));
      })))),
    h("section", { class: "band" }, h("div", { class: "wrap split" },
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("Confidence, on a picture", "ความมั่นใจ ของภาพ")),
        h("p", {}, L("The network's own estimate for one answer. It was checked on Singapore cameras only. A high number can still be wrong, and it is not a promise.", "เป็นค่าที่โมเดลประเมินเองสำหรับคำตอบหนึ่งครั้ง ตรวจสอบกับกล้องในสิงคโปร์เท่านั้น ตัวเลขสูงก็ยังผิดได้ และไม่ใช่คำสัญญา"))),
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("A 90% range, on a forecast", "ช่วง 90% ของค่าพยากรณ์")),
        h("p", {}, L("Built from past errors to hold the real value 9 times in 10 over many forecasts. It says nothing certain about one hour, and it failed more often in winter, on holidays and when few vehicles reported.", "สร้างจากความคลาดเคลื่อนในอดีต ให้ครอบคลุมค่าจริง 9 ใน 10 ครั้งเมื่อรวมหลายครั้ง ไม่ได้รับรองชั่วโมงใดชั่วโมงหนึ่ง และพลาดบ่อยกว่าในฤดูหนาว วันหยุด และเมื่อมีรถรายงานน้อย"))))),
    nextBand(app, "evidence", true),
  ];
}
