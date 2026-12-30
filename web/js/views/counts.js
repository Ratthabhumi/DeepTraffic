import { C, bars, hourLines, table } from "../charts.js";
import { countHistory } from "../context.js";
import { about, say } from "../panel.js";
import { L, clock, dataset, day, fill, h, int, link, pageHead, pct, tabs } from "../ui.js";

const TYPE = {
  car: () => L("Cars", "รถยนต์"), van: () => L("Vans", "รถตู้"), bus: () => L("Buses", "รถโดยสาร"),
  truck: () => L("Trucks", "รถบรรทุก"), three_wheeler: () => L("Three-wheelers", "สามล้อ"),
};
const sum = (/** @type {number[]} */ list) => list.reduce((a, b) => a + b, 0);
const long = (/** @type {string} */ date) => day(new Date(date + "T00:00Z"));
const short = (/** @type {string} */ date) => day(new Date(date + "T00:00Z"), { day: "numeric", month: "short", year: "numeric" });

/** The city's one-day counts near KMITL, next to the speed of the area on the same day. @param {any} app @param {URLSearchParams} params */
export function counts(app, params) {
  const { counts: data, local } = app, { surveys, periods, types } = data;
  const [open, close] = [periods[0][0], periods[periods.length - 1][1]];
  const key = (/** @type {any} */ s) => `${s.date}_${s.km}`;
  let survey = surveys.find((/** @type {any} */ s) => key(s) === params.get("s")) ?? surveys.find((/** @type {any} */ s) => s.date === "2025-11-19");
  let road = Math.max(0, Math.min(survey.roads.length - 1, Math.trunc(+(params.get("r") ?? 0)) || 0));

  const place = h("select", { id: "place", onchange: () => { survey = surveys[+place.value]; road = 0; update(); } },
    surveys.map((/** @type {any} */ s, /** @type {number} */ i) => h("option", { value: i }, `${say(s.site)}, ${short(s.date)}`)));
  place.value = String(surveys.indexOf(survey));
  const roads = h("div", {}), passed = h("div", { class: "stack" }), verdict = h("div", { class: "verdict on-dark", role: "status" }), speed = h("div", { class: "stack" });
  const panel = about(app, "counts", () => ({ analysis: countHistory(data, { survey, road }), live: true }));

  /** The hourly speeds of the area that day, or null outside the archive. @param {string} date */
  function speedsOn(date) {
    const start = local.indexOf(date);
    return start >= 0 && start + 24 <= local.speed.length ? /** @type {(number | null)[]} */ (local.speed.slice(start, start + 24)) : null;
  }

  function update() {
    const r = survey.roads[road], perHour = periods.map((/** @type {number[]} */ [a, b], /** @type {number} */ i) => sum(types.map((/** @type {string} */ t) => r.counts[t][i])) / (b - a));
    const span = (/** @type {number[]} */ [a, b]) => L(`${clock(a)} to ${clock(b)}`, `${clock(a)} ถึง ${clock(b)}`);
    app.keep("counts", { s: key(survey), r: road });
    fill(roads, tabs(L("Road", "ถนน"), survey.roads.map((/** @type {any} */ x, /** @type {number} */ i) => [String(i), say(x.name)]), String(road), (v) => { road = +v; update(); roads.querySelector("input:checked")?.focus(); }));
    fill(passed, h("h2", { class: "small-head" }, L("Vehicles per hour, average of each period", "จำนวนรถต่อชั่วโมง เฉลี่ยในแต่ละช่วง")),
      bars(periods.map((/** @type {number[]} */ p, /** @type {number} */ i) => ({ label: span(p), value: perHour[i], text: int(perHour[i]), color: C.ink })), { max: Math.max(...perHour, 1), label: L("Vehicles per hour by period", "จำนวนรถต่อชั่วโมงแยกตามช่วงเวลา") }),
      table(L("By type of vehicle", "แยกตามประเภทรถ"), [L("Type", "ประเภท"), ...periods.map(span), L("Total", "รวม"), L("Share", "สัดส่วน")],
        types.map((/** @type {string} */ t) => [TYPE[t](), ...r.counts[t].map(int), int(sum(r.counts[t])), pct(sum(r.counts[t]) / r.total, 1)])));
    const top = [...types].sort((a, b) => sum(r.counts[b]) - sum(r.counts[a])).slice(0, 2);
    fill(verdict, h("h2", {}, long(survey.date)),
      h("p", {}, h("span", { class: "number" }, int(r.total)), h("br"), L(`vehicles counted from ${clock(open)} to ${clock(close)}`, `คัน นับตั้งแต่ ${clock(open)} ถึง ${clock(close)}`)),
      h("p", { class: "range" }, say(r.name)),
      h("p", {}, L(`${say(survey.site)}, about ${survey.km.toFixed(1)} km from the campus.`, `${say(survey.site)} ห่างจากสถาบันราว ${survey.km.toFixed(1)} กม.`)),
      h("p", {}, top.map((t) => `${TYPE[t]()} ${pct(sum(r.counts[t]) / r.total)}`).join(L(" and ", " และ ")), "."),
      h("p", { class: "alert" }, L("Motorcycles are not in the city's table, so the real traffic was larger. One day is not a typical day.", "ตารางของ กทม. ไม่มีมอเตอร์ไซค์ รถจริงจึงมากกว่านี้ และหนึ่งวันยังไม่ใช่วันทั่วไป")));

    const that = speedsOn(survey.date), seen = that?.slice(open, close).filter((v) => v !== null) ?? [], [from, to] = local.test, at = local.indexOf(survey.date);
    fill(speed, h("h2", { class: "title" }, L("How fast the area moved that day", "วันนั้นทั้งพื้นที่วิ่งเร็วแค่ไหน")),
      that && seen.length
        ? [h("p", {}, L(`GPS-tracked vehicles averaged ${(sum(seen) / seen.length).toFixed(1)} km/h over the counted hours. This is one average for the main roads around KMITL, not the speed at this spot.`,
          `รถที่ส่งสัญญาณ GPS วิ่งเฉลี่ย ${(sum(seen) / seen.length).toFixed(1)} กม./ชม. ในชั่วโมงที่นับรถ เป็นค่าเฉลี่ยเดียวของถนนสายหลักรอบ KMITL ไม่ใช่ความเร็วตรงจุดนี้`)),
        hourLines([{ name: L("Measured", "วัดได้"), values: that, color: C.ink }], { ticks: [0, 20, 40, 60], format: (v) => `${v.toFixed(0)}`, label: L("Average speed by hour that day, km/h", "ความเร็วเฉลี่ยรายชั่วโมงของวันนั้น กม./ชม."), height: 260 }),
        h("p", { class: "note" }, L("Km/h, by hour of the day. A gap means too few vehicles were tracked.", "กม./ชม. ตามเวลาของวัน ช่วงที่ขาดคือมีรถน้อยเกินไป")),
        h("p", {}, at >= from && at < to ? h("a", { class: "button", href: link("kmitl", { d: survey.date, h: 17 }) }, L("See the forecast for this day", "ดูค่าพยากรณ์ของวันนี้"))
          : h("a", { class: "button", href: link("speeds") }, L("See two years of speeds", "ดูความเร็วทั้งสองปี")))]
        : h("p", {}, L("No speeds for this day. The speed archive on this site covers 2024 and 2025 only.", "ไม่มีข้อมูลความเร็วของวันนี้ ชุดความเร็วในเว็บนี้มีเฉพาะปี 2024 และ 2025")));
    panel.redraw();
  }
  update();

  const all = surveys.flatMap((/** @type {any} */ s) => s.roads.map((/** @type {any} */ r) => ({ s, r })));
  const latest = all.filter((/** @type {any} */ a) => a.r === a.s.roads[0] && !surveys.some((/** @type {any} */ b) => b.site.en === a.s.site.en && b.date > a.s.date)).sort((/** @type {any} */ a, /** @type {any} */ b) => b.r.total - a.r.total);
  const busiest = latest.slice(0, 8);
  return [
    h("section", { class: "mist pad-end" },
      pageHead(L("How many vehicles pass near KMITL?", "รอบ KMITL มีรถผ่านกี่คัน"), L(`Bangkok counted ${new Set(surveys.map((/** @type {any} */ s) => s.site.en)).size} places within ${data.within_km} km of the campus, on single days between 2023 and 2026. Pick one and see how fast the area moved that day.`,
        `กทม. นับรถ ${new Set(surveys.map((/** @type {any} */ s) => s.site.en)).size} จุดในระยะ ${data.within_km} กม. จากสถาบัน จุดละวันเดียวต่อครั้ง ระหว่างปี 2023 ถึง 2026 เลือกจุดแล้วดูว่าวันนั้นทั้งพื้นที่วิ่งเร็วแค่ไหน`)),
      h("div", { class: "wrap stack" }, dataset("counts"),
        h("div", { class: "field" }, h("label", { for: "place" }, L("Place and date", "จุดและวันที่")), place), roads,
        h("div", { class: "bench" }, h("div", { class: "bench-chart" }, passed), verdict))),
    h("section", { class: "band" }, h("div", { class: "wrap split" }, speed,
      h("div", { class: "stack" }, h("h2", { class: "title" }, L("The busiest places counted", "จุดที่นับรถได้มากที่สุด")),
        bars(busiest.map((/** @type {any} */ { s, r }) => ({ label: say(s.site), value: r.total, text: int(r.total), color: C.ink })), { max: busiest[0].r.total, label: L("Vehicles in 12 hours, latest count of each place", "จำนวนรถใน 12 ชั่วโมง ครั้งล่าสุดของแต่ละจุด") }),
        h("p", { class: "note" }, L("Vehicles in 12 hours on the busiest road of each place, latest count. The days differ, so a longer bar may also be a busier day.", "จำนวนรถใน 12 ชั่วโมงบนถนนที่รถมากที่สุดของแต่ละจุด ครั้งล่าสุด วันที่นับไม่ตรงกัน แท่งที่ยาวกว่าจึงอาจเป็นเพราะวันนั้นรถมากกว่า")),
        table(L("Every count", "ทุกครั้งที่นับ"), [L("Place and road", "จุดและถนน"), L("Date", "วันที่"), L("Km away", "ห่าง กม."), L("Vehicles", "จำนวนรถ")],
          all.map((/** @type {any} */ { s, r }) => [`${say(s.site)}: ${say(r.name)}`, short(s.date), s.km.toFixed(1), int(r.total)]))))),
    panel,
  ];
}
