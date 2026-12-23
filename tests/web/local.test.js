// The KMITL-area speed study in the browser against the committed Python results.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOCAL_MODELS, LocalSpeed } from "../../web/js/local.js";

const data = JSON.parse(readFileSync(new URL("../../web/data/local.json", import.meta.url)).toString());
const saved = data.baselines;
const local = new LocalSpeed(data);

test("scores and range widths match baselines.json", () => {
  for (const name of LOCAL_MODELS) {
    const here = local.score(name), there = saved.test.baselines[name], range = saved.intervals[name].one_width;
    assert.equal(here.n, saved.test.hours_compared);
    assert.ok(Math.abs(here.mae - there.mae) < 1e-3, `${name} ${here.mae}`);
    assert.ok(Math.abs(here.rmse - there.rmse) < 1e-3);
    assert.ok(Math.abs(here.coverage - range.coverage) < 1e-3);
    assert.ok(Math.abs(local.width[name] - range.half_width[0]) < 1e-2);
  }
});

test("later hours never change the forecast or its range", () => {
  const cut = new LocalSpeed({ ...data, speed: data.speed.map((v, i) => (i >= local.test[0] ? 1 : v)) });
  assert.deepEqual(cut.forecast(local.test[0] + 41), local.forecast(local.test[0] + 41));
  const at = local.test[0] + 500;
  const recent = new LocalSpeed({ ...data, speed: data.speed.map((v, i) => (i > at - 24 ? 1 : v)) });
  for (const name of LOCAL_MODELS) assert.deepEqual(recent.forecast(at, name), local.forecast(at, name));
});

test("a missing input gives no forecast", () => {
  const at = data.speed.findIndex((v, i) => v === null && i > local.test[0]) + 24;
  assert.equal(local.forecast(at, "previous_day").status, "unavailable");
  assert.equal(local.forecast(at).status, "ok");
});

test("the file holds hourly totals and no vehicle identifier", () => {
  assert.deepEqual(Object.keys(data).sort(), ["baselines", "quality", "source_sha256", "speed", "start", "vehicles"]);
  assert.ok(data.speed.every((v, i) => (v === null) === (data.vehicles[i] < data.quality.min_vehicles)));
});
