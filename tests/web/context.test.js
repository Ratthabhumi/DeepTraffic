// Every result is introduced with the same facts, taken from the published files, and results that do not belong together are kept apart.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REASONS, SAMPLES, SOURCE_TYPES, analyses, comparable, sceneAnalysis, countHistory, speedForecast, volumeForecast } from "../../web/js/context.js";
import { Engine } from "../../web/js/engine.js";
import { LocalSpeed } from "../../web/js/local.js";
import { GROUPS, PAGES, STRIP } from "../../web/js/pages.js";

const file = (/** @type {string} */ name) => readFileSync(new URL(`../../web/data/${name}`, import.meta.url));
const json = (/** @type {string} */ name) => JSON.parse(file(name).toString());
const volume = file("volume.bin");
const engine = new Engine(volume.buffer.slice(volume.byteOffset, volume.byteOffset + volume.byteLength), json("models.json"), json("evidence.json"));
const local = new LocalSpeed(json("local.json")), site = json("scene.json"), counts = json("counts.json");
const all = analyses({ engine, local, scene: { site }, counts });
const FIELDS = ["analysis_type", "source_type", "title", "source", "location", "observed_at", "coverage_period", "measurement", "unit", "model", "result", "uncertainty", "evidence_reference", "limitations"].sort();

/** Fails on any text that lacks a language or shows a broken value. @param {any} value @param {string} path */
function readable(value, path) {
  if (Array.isArray(value)) value.forEach((v, i) => readable(v, `${path}[${i}]`));
  else if (value && typeof value === "object") {
    if ("en" in value || "th" in value) for (const language of ["en", "th"]) assert.match(value[language] ?? "", /\S/, `${path} in ${language}`);
    for (const [k, v] of Object.entries(value)) readable(v, `${path}.${k}`);
  } else if (typeof value === "string") assert.doesNotMatch(value, /undefined|NaN|null|\[object/, path);
}

test("every analysis has every field, in both languages", () => {
  for (const [key, a] of Object.entries(all)) {
    assert.equal(a.analysis_type, key);
    assert.deepEqual(Object.keys(a).sort(), FIELDS, key);
    assert.ok(SOURCE_TYPES[a.source_type]);
    assert.ok(a.limitations.length >= 3 && a.evidence_reference.page in PAGES);
    readable(a, key);
  }
});

test("volume and speed keep their own place, unit and period", () => {
  for (const a of [all.i94_history, all.i94_forecast]) assert.deepEqual([a.location?.id, a.unit.id], ["us-i94-westbound", "vehicles_per_hour"]);
  for (const a of [all.kmitl_history, all.kmitl_forecast]) assert.deepEqual([a.location?.id, a.unit.id], ["th-kmitl-main-roads", "km_per_hour"]);
  assert.deepEqual(all.i94_forecast.coverage_period, { from: "2017-10-01", to: "2018-09-30" });
  assert.deepEqual(all.kmitl_history.coverage_period, { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(all.kmitl_forecast.coverage_period, { from: "2025-10-01", to: "2025-12-31" });
});

test("only the same place, measure and period may be compared", () => {
  const pairs = [];
  for (const [i, a] of Object.entries(all)) for (const [j, b] of Object.entries(all)) {
    assert.deepEqual(comparable(a, b).reasons, comparable(b, a).reasons);
    if (i < j && comparable(a, b).ok) pairs.push(`${i} ${j}`);
  }
  assert.deepEqual(pairs, ["i94_forecast i94_history", "kmitl_forecast kmitl_history"]);
  // City counts stand apart from both the area's speeds and the US highway.
  assert.deepEqual(comparable(all.kmitl_counts, all.kmitl_history).reasons, ["place", "measure"]);
  assert.deepEqual(comparable(all.kmitl_counts, all.i94_history).reasons, ["place", "measure", "time"]);
  assert.deepEqual(comparable(all.i94_history, all.kmitl_history).reasons, ["place", "measure", "time"]);
  // Even at the same place and time, a picture is not a speed.
  const picture = { ...sceneAnalysis(site, { sample: "light" }), location: all.kmitl_history.location, observed_at: "2025-06-01T08:00" };
  assert.deepEqual(comparable(picture, all.kmitl_history).reasons, ["measure"]);
  for (const reason of Object.values(REASONS)) readable(reason, "reason");
});

test("a count on screen carries its own place, day and total", () => {
  const survey = counts.surveys.find((/** @type {any} */ s) => s.date === "2025-11-19"), a = countHistory(counts, { survey, road: 0 });
  assert.deepEqual([a.result?.en, a.coverage_period], ["29,731 vehicles in 12 hours", { from: "2025-11-19", to: "2025-11-19" }]);
  assert.match(a.location?.name.en ?? "", /Chalong Krung at: Chao Khun Thahan and Chalong Krung/);
  readable(a, "count");
});

test("an uploaded picture claims no place, time or source", () => {
  const a = sceneAnalysis(site, { model: "resnet50", probabilities: [0.2, 0.7, 0.1] });
  assert.deepEqual([a.location, a.observed_at, a.coverage_period, a.source], [null, null, null, null]);
  assert.equal(a.result?.en, "Moderate");
  assert.match(a.uncertainty?.en ?? "", /70\.0%/);
  assert.deepEqual(comparable(a, a).reasons, ["place_unknown", "time_unknown"]);
});

test("every example picture has a recorded camera and time", () => {
  assert.deepEqual(Object.keys(SAMPLES).map((k) => `${k}.jpg`).sort(), [...site.samples].sort());
  for (const sample of Object.keys(SAMPLES)) assert.ok(sceneAnalysis(site, { sample }).location && sceneAnalysis(site, { sample }).observed_at);
});

test("a forecast on screen carries its own hour, and a missing one carries no number", () => {
  const index = engine.indexOf("2018-05-15", 17), shown = volumeForecast(engine, { index, model: "fcnn" });
  assert.equal(shown.observed_at, "2018-05-15T17:00");
  assert.equal(shown.result?.en, "6,501 vehicles");
  assert.match(shown.uncertainty?.en ?? "", /6,137 to 6,864/);
  const speed = speedForecast(local, { index: local.indexOf("2025-10-15", 17), model: "fcnn" });
  assert.equal(speed.result?.en, "30 km/h");
  const gap = speedForecast(local, { index: local.indexOf("2025-10-16", 0), model: "fcnn" });
  assert.deepEqual([gap.result, gap.uncertainty], [null, null]);
});

test("every page is in the menu once, has a source line and leads somewhere real", () => {
  assert.deepEqual(GROUPS.flatMap((g) => g.pages).sort(), Object.keys(PAGES).sort());
  assert.deepEqual(Object.keys(STRIP).sort(), Object.keys(PAGES).sort());
  readable([PAGES, GROUPS, STRIP], "pages");
  for (const [key, page] of Object.entries(PAGES)) {
    assert.ok(key === "overview" || page.next.length, key);
    for (const next of page.next) assert.ok(next !== key && PAGES[next]?.about, `${key} to ${next}`);
  }
});
