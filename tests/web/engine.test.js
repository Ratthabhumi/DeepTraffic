// The browser engine against the committed Python results.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Engine, LAGS, MODEL_NAMES, scenario } from "../../web/js/engine.js";

const file = (/** @type {string} */ path) => readFileSync(new URL(`../../${path}`, import.meta.url));
const json = (/** @type {string} */ path) => JSON.parse(file(path).toString());
const results = json("results/test.json");
const load = () => new Engine(new Uint8Array(file("web/data/volume.bin")).buffer, json("web/data/models.json"), json("web/data/evidence.json"));
const engine = load();

test("every published forecast and range is reproduced, hour by hour", () => {
  const [header, ...rows] = file("results/test_predictions.csv").toString().trim().split("\n").map((line) => line.split(","));
  assert.equal(rows.length, results.samples);
  for (const row of rows) {
    const [day, time = "00:00"] = row[0].split(" ");
    const index = engine.indexOf(day, +time.slice(0, 2));
    for (const model of MODEL_NAMES) {
      const f = engine.forecast(index, model);
      for (const [column, value] of [["forecast", f.forecast], ["low", f.low], ["high", f.high]]) {
        const saved = +row[header.indexOf(`${model}_${column}`)];
        assert.ok(Math.abs(saved - Number(value)) < 0.11, `${row[0]} ${model} ${column}: ${value} against ${saved}`); // the file has one decimal
      }
    }
  }
});

test("scores match results/test.json", () => {
  for (const model of MODEL_NAMES) {
    const here = engine.score(model), saved = results.models[model];
    assert.equal(here.n, saved.point.n);
    assert.ok(Math.abs(here.mae - saved.point.mae) < 0.01);
    assert.ok(Math.abs(here.rmse - saved.point.rmse) < 0.01);
    assert.equal(here.coverage.toFixed(6), saved.interval.coverage.toFixed(6));
    assert.ok(Math.abs(here.width - saved.interval.mean_width) < 0.01);
  }
});

test("the shipped evidence is the committed evidence", () => {
  assert.deepEqual(engine.evidence.test, results);
  assert.deepEqual(engine.evidence.config, json("configs/frozen.json"));
  assert.equal(engine.evidence.models_reproduce_results, true);
});

test("the target hour and later hours never change a forecast", () => {
  const other = load(), at = engine.indexOf("2018-05-15", 17);
  other.volume.fill(0, at);
  for (const model of MODEL_NAMES) assert.deepEqual(other.forecast(at, model), engine.forecast(at, model));
});

test("a missing count gives no forecast, and a near-zero count is flagged", () => {
  const at = engine.indexOf("2018-05-15", 17);
  for (const lag of LAGS) {
    const other = load();
    other.volume[at - lag] = 65535;
    const f = other.forecast(at);
    assert.equal(f.status, "unavailable");
    assert.deepEqual(f.missing, [at - lag]);
  }
  const other = load();
  other.volume[at - 1] = 0;
  assert.equal(other.forecast(at).status, "suspect");
  assert.equal(engine.forecast(engine.indexOf("2017-12-05", 18)).status, "unavailable");
});

test("the CO2e example matches the Python calculator", () => {
  const c = engine.evidence.carbon;
  const total = Object.values(scenario(c, c.counts, c.km)).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 393.1) < 0.5);
});
