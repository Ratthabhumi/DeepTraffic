// The live page never calls old numbers live and never fills an unseen hour.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cameras, openWith, state } from "../../web/js/live.js";

const hour = (/** @type {string} */ name, /** @type {any} */ more = {}) => ({ hour: name, vehicles_per_hour: 3000, standard_error: 200, seen_s: 150, finished: true, enough: true, ...more });
const feed = { updated: "2026-12-25T18:05:00+07:00", camera: "PER-3-016", km_from_kmitl: 6, scored: 1, mean_abs_error: 400,
  hours: [hour("2026-12-25T15", { enough: false, seen_s: 20 }), hour("2026-12-25T16"), hour("2026-12-25T17", { vehicles_per_hour: 3400 }), hour("2026-12-25T18", { finished: false, enough: false })],
  forecasts: [{ hour: "2026-12-25T17", issued: "", vehicles_per_hour: 3000, method: "last_hour" }, { hour: "2026-12-25T18", issued: "", vehicles_per_hour: 3400, method: "last_hour" }] };

test("the last finished hour and the forecast of the running hour are shown", () => {
  const s = state(feed, Date.parse("2026-12-25T18:10:00+07:00"));
  assert.deepEqual([s.live, s.minutes, s.last?.hour, s.next?.hour], [true, 5, "2026-12-25T17", "2026-12-25T18"]);
  assert.deepEqual(s.rows.map((r) => [r.hour.slice(11), r.counted, r.forecast]), [["15", null, null], ["16", 3000, null], ["17", 3400, 3000]]);
});

test("an old file is not live and gives no forecast", () => {
  const s = state(feed, Date.parse("2026-12-25T18:40:00+07:00"));
  assert.deepEqual([s.live, s.next], [false, null]);
});

test("a camera without new video is not live, even when the file is new", () => {
  const s = state({ ...feed, last_video: "2026-12-25T17:20:00+07:00" }, Date.parse("2026-12-25T18:10:00+07:00"));
  assert.deepEqual([s.live, s.minutes, s.next], [false, 50, null]);
});

test("the page opens on the camera that is counting and keeps the two apart", () => {
  const now = Date.parse("2026-12-25T18:10:00+07:00"), backup = { ...feed, camera: "PER-16-012", last_video: "2026-12-25T18:04:00+07:00" };
  assert.equal(openWith({ ...feed, backup }, now), "PER-3-016");
  assert.equal(openWith({ ...feed, last_video: "2026-12-25T12:00:00+07:00", backup }, now), "PER-16-012");
  assert.equal(openWith({ ...feed, last_video: null, updated: "2026-12-25T12:00:00+07:00" }, now), "PER-3-016");
  assert.deepEqual(cameras({ ...feed, backup }).map((c) => c.camera), ["PER-3-016", "PER-16-012"]);
  const min_buri = { ...backup, camera: "PER-9-027" }, all = { ...feed, last_video: "2026-12-25T12:00:00+07:00", backup, min_buri };
  assert.deepEqual(cameras(all).map((c) => c.camera), ["PER-3-016", "PER-9-027", "PER-16-012"]);
  assert.equal(openWith(all, now), "PER-9-027"); // the nearest one that is counting
});
