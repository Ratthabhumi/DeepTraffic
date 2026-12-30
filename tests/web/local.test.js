// The KMITL-area speed study in the browser against the committed Python results.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BASELINES, LocalSpeed, TRIAL } from "../../web/js/local.js";

const data = JSON.parse(readFileSync(new URL("../../web/data/local.json", import.meta.url)).toString());
const saved = data.baselines, trial = data.trial;
const local = new LocalSpeed(data);

test("scores and range widths match baselines.json", () => {
  for (const name of BASELINES) {
    const here = local.score(name), there = saved.test.baselines[name], range = saved.intervals[name].one_width;
    assert.equal(here.n, saved.test.hours_compared);
    assert.ok(Math.abs(here.mae - there.mae) < 1e-3, `${name} ${here.mae}`);
    assert.ok(Math.abs(here.rmse - there.rmse) < 1e-3);
    assert.ok(Math.abs(here.coverage - range.coverage) < 1e-3);
    assert.ok(Math.abs(local.width[name] - range.half_width[0]) < 1e-2);
  }
});

test("the saved network and the other trial methods reach the scores in models.json", () => {
  for (const name of TRIAL) {
    const here = local.score(name, TRIAL), there = trial.models[name];
    assert.equal(here.n, trial.hours_compared);
    for (const key of ["mae", "rmse"]) assert.ok(Math.abs(here[key] - there[key]) < 1e-3, `${name} ${key} ${here[key]}`);
    assert.ok(Math.abs(here.coverage - there.range.coverage) < 1e-3);
    assert.ok(Math.abs(local.width[name] - there.half_width) < 1e-2);
  }
  assert.ok(Math.abs(local.score("level_rule", TRIAL).mae - trial.gain_check.test.level_rule_7d_mae) < 1e-3);
});

test("later hours never change the forecast or its range", () => {
  const cut = new LocalSpeed({ ...data, speed: data.speed.map((v, i) => (i >= local.test[0] ? 1 : v)) });
  assert.deepEqual(cut.forecast(local.test[0] + 41, "weekday_hour"), local.forecast(local.test[0] + 41, "weekday_hour"));
  const at = local.test[0] + 500;
  const recent = new LocalSpeed({ ...data, speed: data.speed.map((v, i) => (i > at - 24 ? 1 : v)), vehicles: data.vehicles.map((v, i) => (i > at - 24 ? 99 : v)) });
  for (const name of [...BASELINES, "fcnn", "level_rule"]) assert.deepEqual(recent.forecast(at, name), local.forecast(at, name));
});

test("a missing input gives no forecast", () => {
  const at = data.speed.findIndex((v, i) => v === null && i > local.test[0]) + 24;
  assert.equal(local.forecast(at, "previous_day").status, "unavailable");
  assert.equal(local.forecast(at).status, "unavailable");
  assert.equal(local.forecast(at, "weekday_hour").status, "ok");
});

test("the file holds hourly totals and no vehicle identifier", () => {
  assert.deepEqual(Object.keys(data).sort(), ["baselines", "next_hour", "quality", "source_sha256", "speed", "start", "trial", "vehicles"]);
  assert.ok(data.speed.every((v, i) => (v === null) === (data.vehicles[i] < data.quality.min_vehicles)));
});
