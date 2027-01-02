import { C, bars, table } from "../charts.js";
import { FEED, cameras, openWith, state } from "../live.js";
import { L, day, fill, h, int, link, pageHead, tabs } from "../ui.js";

const at = (/** @type {string} */ hour) => { const n = +hour.slice(11); return `${hour.slice(11)}:00–${String((n + 1) % 24).padStart(2, "0")}:00`; };
const date = (/** @type {string} */ hour) => day(new Date(hour.slice(0, 10) + "T00:00Z"), { day: "numeric", month: "short" });
const METHOD = {
  last_hour: () => L("It repeats the hour that just ended, because the camera does not have a week of data yet.", "ใช้ค่าของชั่วโมงที่เพิ่งจบ เพราะกล้องนี้ยังเก็บข้อมูลไม่ครบสัปดาห์"),
  same_hour_average: () => L("It is the average of the same hour on earlier days.", "เป็นค่าเฉลี่ยของชั่วโมงเดียวกันในวันก่อน ๆ"),
};

/** What each camera looks at. The roads are never added together. @type {Record<string, {tab: () => string, about: () => string, limits: () => string[]}>} */
const CAMERAS = {
  "PER-3-016": {
    tab: () => L("6 km from KMITL", "ห่างสถาบัน 6 กม."),
    about: () => L("Camera PER-3-016, outbound, about 6 km from KMITL.", "กล้อง PER-3-016 ขาออก ห่างสถาบันราว 6 กม."),
    limits: () => [
      L("At most about 5% of each hour arrives as clear video. The hourly number is scaled up from those seconds.", "ภาพที่ชัดมาถึงไม่เกินราว 5% ของแต่ละชั่วโมง จำนวนต่อชั่วโมงจึงขยายจากช่วงที่เห็น"),
      L("Its accuracy has not been measured. It misses some vehicles and may count a long truck twice.", "ยังไม่ได้วัดความแม่น ตัวนับมองข้ามรถบางคัน และอาจนับรถบรรทุกยาวเป็นสองคัน"),
      L("Its server is often down for hours. Those hours stay empty.", "เซิร์ฟเวอร์ของกล้องนี้ล่มบ่อยครั้งละหลายชั่วโมง ชั่วโมงเหล่านั้นจะเว้นว่างไว้"),
    ],
  },
  "PER-9-027": {
    tab: () => L("9 km, Min Buri", "9 กม. มีนบุรี"),
    about: () => L("Camera PER-9-027, the inbound side of Highway 304 at km 41 in Min Buri, about 9 km from KMITL.", "กล้อง PER-9-027 ทางหลวง 304 กม. 41 มีนบุรี ฝั่งขาเข้า ห่างสถาบันราว 9 กม."),
    limits: () => [
      L("Only 1.5 seconds are read about every 20 seconds or more, at most about 7% of an hour. The hourly number is scaled up from those seconds.", "อ่านภาพครั้งละ 1.5 วินาที ทุก 20 วินาทีหรือนานกว่านั้น หรือไม่เกินราว 7% ของชั่วโมง จำนวนต่อชั่วโมงจึงขยายจากช่วงที่เห็น"),
      L("On one morning its total was about 5% below a count by eye, from only 35 seconds of video. It found cars and trucks well but only about 6 in 10 motorcycles.", "เช้าวันหนึ่งนับรวมได้ต่ำกว่าการนับด้วยตาราว 5% จากวิดีโอเพียง 35 วินาที เจอรถยนต์และรถบรรทุกได้ดี แต่เจอมอเตอร์ไซค์ราว 6 ใน 10"),
      L("It has not been checked at night or in rain.", "ยังไม่ได้ตรวจตอนกลางคืนหรือตอนฝนตก"),
    ],
  },
  "PER-16-012": {
    tab: () => L("Backup, Samut Prakan", "กล้องสำรอง สมุทรปราการ"),
    about: () => L("Backup camera PER-16-012, Sukhumvit Road km 59 in Samut Prakan, about 27 km from KMITL. It is not the road near KMITL.", "กล้องสำรอง PER-16-012 ถนนสุขุมวิท กม. 59 สมุทรปราการ ห่างสถาบันราว 27 กม. ไม่ใช่ถนนใกล้สถาบัน"),
    limits: () => [
      L("Only the first 1.5 seconds of each 10-second piece are read, at most about 15% of an hour. The hourly number is scaled up from those seconds.", "อ่านเฉพาะ 1.5 วินาทีแรกของวิดีโอทุก 10 วินาที หรือไม่เกินราว 15% ของชั่วโมง จำนวนต่อชั่วโมงจึงขยายจากช่วงที่เห็น"),
      L("By day it finds most cars and trucks but few motorcycles: about 95% of 68 and about 27% of 18, counted by eye in five minutes of one morning. Together it reads about 19% low.", "กลางวันเจอรถยนต์และรถบรรทุกเกือบครบ แต่เจอมอเตอร์ไซค์น้อย คือราว 95% จาก 68 คัน และราว 27% จาก 18 คัน เทียบกับการนับด้วยตา 5 นาทีในเช้าวันเดียว รวมแล้วนับขาดราว 19%"),
      L("At night it finds about 70% of 14 vehicles counted by eye, in the same short sample used to set it up. Night numbers are too low.", "กลางคืนเจอราว 70% ของรถ 14 คันที่นับด้วยตา จากตัวอย่างสั้น ๆ ชุดเดียวกับที่ใช้ปรับค่า ตัวเลขกลางคืนจึงต่ำกว่าจริง"),
    ],
  },
};

/** One road from camera to forecast: seen, counted, forecast, checked. @param {any} app */
export function live(app) {
  const verdict = h("div", { class: "verdict on-dark", role: "status" }), hours = h("div", { class: "stack" }), checked = h("div", { class: "stack" });
  const choice = h("div", {}), about = h("p", {}), limits = h("ul", { class: "bullets" });
  let open = true, camera = "";

  async function update() {
    /** @type {any} */
    let feed = null;
    try {
      const response = await fetch(FEED, { cache: "no-cache" });
      if (response.ok) feed = await response.json();
    } catch (error) { console.warn(error); }
    if (open) draw(feed);
  }

  function draw(/** @type {any} */ feed) {
    if (!feed) {
      fill(verdict, h("h2", {}, L("The camera counter is not publishing", "ตัวนับจากกล้องยังไม่ส่งข้อมูล")), h("p", {}, L("It runs on one computer and stops when that computer is off. Try again later.", "ตัวนับทำงานบนคอมพิวเตอร์เครื่องเดียว และหยุดเมื่อปิดเครื่อง ลองใหม่ภายหลัง")));
      fill(choice); fill(about); fill(hours); fill(checked); limit("PER-3-016"); camera = "";
      return;
    }
    const all = cameras(feed).filter((c) => CAMERAS[c.camera]);
    if (!all.some((c) => c.camera === camera)) camera = openWith(feed, Date.now());
    if (all.length > 1 && !choice.firstChild) fill(choice, tabs(L("Camera", "กล้อง"), all.map((c) => [c.camera, CAMERAS[c.camera].tab()]), camera, (v) => { camera = v; show(latest); }));
    latest = feed;
    show(feed);
  }

  /** @type {any} */
  let latest = null;
  const limit = (/** @type {string} */ name) => fill(limits, [...CAMERAS[name].limits(), L("It is one direction of one highway, not the roads at KMITL.", "เป็นทางหลวงเส้นเดียวและทิศทางเดียว ไม่ใช่ถนนหน้าสถาบัน")].map((t) => h("li", {}, t)));

  function show(/** @type {any} */ whole) {
    const feed = cameras(whole).find((c) => c.camera === camera) ?? whole, s = state(feed, Date.now());
    fill(about, CAMERAS[feed.camera].about());
    limit(feed.camera);
    fill(verdict,
      h("h2", {}, s.live ? L(`Live, updated ${s.minutes} min ago`, `ข้อมูลสด อัปเดต ${s.minutes} นาทีที่แล้ว`) : L("Not live right now", "ตอนนี้ไม่ใช่ข้อมูลสด")),
      !s.live && h("p", { class: "alert" }, L(`No new video has been counted for ${int(s.minutes)} minutes. The camera or the counter is down.`, `ไม่มีภาพใหม่ให้นับมา ${int(s.minutes)} นาทีแล้ว กล้องหรือตัวนับหยุดอยู่`)),
      s.last ? [h("p", {}, h("span", { class: "number" }, int(s.last.vehicles_per_hour ?? 0)), h("br"), L(`vehicles an hour, estimated for ${date(s.last.hour)}, ${at(s.last.hour)}`, `คันต่อชั่วโมง ประมาณจากวันที่ ${date(s.last.hour)} ช่วง ${at(s.last.hour)}`))]
        : h("p", {}, L("No full hour has been counted yet.", "ยังไม่มีชั่วโมงที่นับครบ")),
      s.next && [h("p", { class: "range" }, L(`Forecast for ${at(s.next.hour)}: ${int(s.next.vehicles_per_hour)}`, `พยากรณ์ช่วง ${at(s.next.hour)}: ${int(s.next.vehicles_per_hour)} คัน`)), h("p", {}, METHOD[s.next.method]())]);
    const counted = s.rows.filter((r) => r.counted !== null), max = Math.max(1, ...counted.map((r) => (r.counted ?? 0) + (r.error ?? 0)));
    fill(hours, h("h2", { class: "small-head" }, L("Vehicles per hour, estimated", "จำนวนรถต่อชั่วโมง ค่าประมาณ")),
      counted.length ? bars(counted.slice(-12).map((r) => ({ label: `${date(r.hour)} ${at(r.hour)}`, value: r.counted ?? 0, text: int(r.counted ?? 0), color: C.ink, ci: /** @type {[number, number]} */ ([Math.max(0, (r.counted ?? 0) - (r.error ?? 0)), (r.counted ?? 0) + (r.error ?? 0)]) })), { max, label: L("Vehicles per hour", "จำนวนรถต่อชั่วโมง") })
        : h("p", {}, L("The first bar appears after the first full hour.", "แท่งแรกจะขึ้นเมื่อนับครบชั่วโมงแรก")),
      h("p", { class: "note" }, L("The thin line is one standard error, from the short time the camera could be seen. It leaves out vehicles the counter missed.", "เส้นบางคือหนึ่งค่าคลาดเคลื่อนมาตรฐาน ซึ่งมาจากเวลาที่เห็นภาพได้สั้น ยังไม่รวมรถที่ตัวนับมองข้าม")));
    fill(checked, h("h2", { class: "title" }, L("Was the forecast right?", "พยากรณ์ตรงไหม")),
      h("p", {}, feed.scored ? L(`${feed.scored} forecasts checked so far. They missed by ${int(feed.mean_abs_error ?? 0)} vehicles an hour on average.`, `ตรวจแล้ว ${feed.scored} ครั้ง พลาดเฉลี่ย ${int(feed.mean_abs_error ?? 0)} คันต่อชั่วโมง`)
        : L("No forecast has been checked yet. Each one is compared once its hour is over.", "ยังไม่มีพยากรณ์ที่ตรวจได้ แต่ละครั้งจะเทียบเมื่อชั่วโมงนั้นจบลง")),
      s.rows.length > 0 && table(L("Hour by hour", "ทีละชั่วโมง"), [L("Hour", "ชั่วโมง"), L("Forecast", "พยากรณ์"), L("Counted", "นับได้"), L("Seconds seen", "วินาทีที่เห็น")],
        s.rows.map((r) => [`${date(r.hour)} ${at(r.hour)}`, r.forecast === null ? "–" : int(r.forecast), r.counted === null ? L("too little video", "ภาพไม่พอ") : int(r.counted), int(r.seen)])));
  }

  fill(verdict, h("h2", {}, L("Asking the camera counter", "กำลังถามตัวนับจากกล้อง")));
  update();
  const timer = setInterval(update, 120e3);
  app.leave.push(() => { open = false; clearInterval(timer); });
  return [
    h("section", { class: "mist pad-end" },
      pageHead(L("One road, from camera to forecast", "ถนนหนึ่งเส้น จากกล้องถึงพยากรณ์"), L("A highway camera is watched, its vehicles are counted, the count becomes a forecast, and the forecast is checked an hour later.", "ดูภาพจากกล้องทางหลวง นับรถ นำจำนวนที่นับได้ไปพยากรณ์ชั่วโมงถัดไป แล้วตรวจคำตอบเมื่อชั่วโมงนั้นจบ")),
      h("div", { class: "wrap stack" }, choice, about, h("div", { class: "bench" }, h("div", { class: "bench-chart" }, hours), verdict))),
    h("section", { class: "band" }, h("div", { class: "wrap split" }, checked,
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("What it cannot tell you", "สิ่งที่หน้านี้บอกไม่ได้")),
        limits,
        h("p", {}, L("The same detector counts vehicles in your own picture. ", "ตัวตรวจจับเดียวกันนี้นับรถในภาพของคุณได้ด้วย "), h("a", { href: link("scene") }, L("Try it", "ลองดู")))))),
  ];
}
