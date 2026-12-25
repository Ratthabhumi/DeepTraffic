// The browser counter follows the rules of scripts/scene/count.py and browser_count.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TYPES, crop, detections, keep, views } from "../../web/js/count.js";

const read = (/** @type {string} */ path) => readFileSync(new URL(`../../${path}`, import.meta.url)).toString();
const car = (/** @type {number[]} */ box, confidence = 0.9, type = "car") => ({ type, confidence, box: /** @type {any} */ (box) });

test("a picture is read whole and in four overlapping quarters", () => {
  assert.deepEqual(views(1280, 720), [[0, 0, 1280, 720], [0, 0, 768, 432], [512, 0, 768, 432], [0, 288, 768, 432], [512, 288, 768, 432]]);
});

test("a crop takes the right pixels", () => {
  const rgba = Array.from({ length: 3 * 2 * 4 }, (_, i) => i);
  assert.deepEqual([...crop(rgba, 3, [1, 1, 2, 1])], [16, 17, 18, 19, 20, 21, 22, 23]);
});

test("one vehicle is counted once, and cars that hide each other stay two", () => {
  assert.equal(keep([car([0, 0, 100, 100]), car([5, 5, 100, 100], 0.95), car([300, 0, 400, 100])]).length, 2);
  assert.equal(keep([car([0, 0, 100, 100]), car([10, 10, 40, 40])]).length, 2);
  assert.equal(keep([car([0, 0, 100, 100], 0.9, "bus"), car([10, 10, 40, 40], 0.8, "bus")]).length, 1);
  assert.deepEqual(keep([car([0, 0, 9, 9], 0.5, "truck"), car([0, 0, 9, 9], 0.8)]).map((f) => f.type), ["car"]);
});

test("boxes land in the whole picture, and unsure, cut or unrelated ones are dropped", () => {
  const logits = new Float32Array(4 * 80).fill(-9), boxes = [0.5, 0.5, 0.1, 0.1, 0.5, 0.5, 0.1, 0.1, 0.02, 0.5, 0.04, 0.1, 0.5, 0.5, 0.1, 0.1];
  logits[2] = 3; logits[80 + 2] = -2; logits[160 + 7] = 3; logits[240] = 5; // a sure car, an unsure car, a truck cut by the inner edge, a person
  const found = detections(logits, boxes, [512, 288, 768, 432], 1280, 720, 0.4);
  assert.equal(found.length, 1);
  assert.equal(found[0].type, "car");
  found[0].box.forEach((v, i) => assert.ok(Math.abs(v - [857.6, 482.4, 934.4, 525.6][i]) < 1e-3));
});

test("the page shows the committed scores and the pinned model file", () => {
  assert.equal(read("web/data/counter.json"), read("results/scene/browser_counter.json"));
  const { model, samples } = JSON.parse(read("web/data/counter.json")), pinned = JSON.parse(read("configs/scene_web.json")).files[`web/${model.file}`];
  assert.deepEqual([pinned.sha256, pinned.bytes], [model.sha256, model.bytes]);
  for (const counts of Object.values(samples)) assert.deepEqual(Object.keys(counts).sort(), [...TYPES].sort());
});
