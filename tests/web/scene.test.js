// The browser must prepare a picture exactly as the training code did.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LIMITS, normalise, problem, softmax, square } from "../../web/js/scene.js";

const read = (/** @type {string} */ path) => JSON.parse(readFileSync(new URL(path, import.meta.url)).toString());
const fixture = read("./scene-resize.json"); // written by tests/test_scene.py from Pillow
const site = read("../../web/data/scene.json");

test("resizing matches Pillow, shrinking and enlarging", () => {
  for (const { width, height, size, rgb, expected } of fixture) {
    const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) rgba[i * 4 + c] = rgb[i * 3 + c];
    const worst = Math.max(...Array.from(square(rgba, width, height, size), (v, i) => Math.abs(v - expected[i])));
    assert.ok(worst <= 1, `${width}x${height}: off by ${worst}`);
  }
});

test("normalising puts colour planes in order", () => {
  const out = normalise(Float32Array.from([255, 0, 0]), 1, site.mean, site.std);
  assert.ok(Math.abs(out[0] - (1 - 0.485) / 0.229) < 1e-6 && Math.abs(out[1] + 0.456 / 0.224) < 1e-6);
});

test("probabilities add up and a higher temperature is less sure", () => {
  const sharp = softmax([3, 1, 0], 1), soft = softmax([3, 1, 0], 2);
  assert.ok(Math.abs(sharp.reduce((a, b) => a + b) - 1) < 1e-12);
  assert.ok(soft[0] < sharp[0] && soft[0] > soft[1]);
});

test("wrong and oversized files are refused", () => {
  assert.equal(problem({ type: "image/jpeg", size: 1000 }), null);
  assert.equal(problem({ type: "image/gif", size: 1000 }), "type");
  assert.equal(problem({ type: "application/pdf", size: 1000 }), "type");
  assert.equal(problem({ type: "image/png", size: LIMITS.bytes + 1 }), "size");
});

test("the published scores follow from the published confusion matrices", () => {
  for (const [name, model] of Object.entries(site.test.models)) for (const part of ["test", "test_new_cameras"]) {
    const m = model[part].confusion_matrix, total = m.flat().reduce((a, b) => a + b);
    const f1 = m.map((row, i) => 2 * row[i] / (row.reduce((a, b) => a + b) + m.reduce((a, r) => a + r[i], 0)));
    assert.equal(total, site.dataset.splits[part].images, name);
    assert.ok(Math.abs(m.reduce((a, row, i) => a + row[i], 0) / total - model[part].accuracy) < 1e-9, name);
    assert.ok(Math.abs(f1.reduce((a, b) => a + b) / 3 - model[part].macro_f1) < 1e-9, name);
  }
});
