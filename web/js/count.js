// Counting vehicles in one picture: the same rules as scripts/scene/browser_count.py, and a
// thin client for the worker that runs the detector. A count belongs to one picture. It is
// never vehicles per hour and never an input of a forecast.

/** @typedef {[number, number, number, number]} Box left, top, right, bottom in pixels */
/** @typedef {{type: string, confidence: number, box: Box}} Found */

export const TYPES = ["car", "motorcycle", "bus", "truck"];
const COCO = { 2: "car", 3: "motorcycle", 5: "bus", 7: "truck" }, CLASSES = 80;
const QUARTER = 0.6, EDGE = 3, SAME = 0.5, PART = 0.85;

/** The whole picture and four overlapping quarters, as x, y, width, height. Small vehicles are larger in a quarter. @param {number} width @param {number} height @returns {Box[]} */
export function views(width, height) {
  const w = Math.trunc(width * QUARTER), h = Math.trunc(height * QUARTER);
  return [[0, 0, width, height], [0, 0, w, h], [width - w, 0, w, h], [0, height - h, w, h], [width - w, height - h, w, h]];
}

/** @param {ArrayLike<number>} rgba @param {number} width of the whole picture @param {Box} view */
export function crop(rgba, width, [x, y, w, h]) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) for (let i = 0; i < w * 4; i++) out[r * w * 4 + i] = rgba[((y + r) * width + x) * 4 + i];
  return out;
}

const area = (/** @type {Box} */ b) => (b[2] - b[0]) * (b[3] - b[1]);
const shared = (/** @type {Box} */ a, /** @type {Box} */ b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** One vehicle drawn twice, or a part of it. Cars hide each other, so a car inside another stays. @param {Found} a @param {Found} b */
export function same(a, b) {
  const s = shared(a.box, b.box);
  return (a.type === b.type && a.type !== "car" && s > PART * Math.min(area(a.box), area(b.box))) || s / (area(a.box) + area(b.box) - s) > SAME;
}

/**
 * The sure vehicles in one view, in pixels of the whole picture. One that is cut by an inner edge is left to the view that shows all of it.
 * @param {ArrayLike<number>} logits @param {ArrayLike<number>} boxes centre and size, as shares of the view @param {Box} view
 * @param {number} width @param {number} height @param {number} confidence @returns {Found[]}
 */
export function detections(logits, boxes, [x, y, w, h], width, height, confidence) {
  /** @type {Found[]} */
  const out = [];
  for (let q = 0; q < boxes.length / 4; q++) for (const [c, type] of Object.entries(COCO)) {
    const sure = 1 / (1 + Math.exp(-logits[q * CLASSES + +c]));
    if (sure < confidence) continue;
    const [cx, cy, bw, bh] = [0, 1, 2, 3].map((k) => boxes[q * 4 + k]);
    /** @type {Box} */
    const box = [x + (cx - bw / 2) * w, y + (cy - bh / 2) * h, x + (cx + bw / 2) * w, y + (cy + bh / 2) * h];
    const cut = (x > 0 && box[0] < x + EDGE) || (y > 0 && box[1] < y + EDGE) || (x + w < width && box[2] > x + w - EDGE) || (y + h < height && box[3] > y + h - EDGE);
    if (!cut) out.push({ type, confidence: sure, box });
  }
  return out;
}

/** Each vehicle once, the surest box first. @param {Found[]} all */
export function keep(all) {
  /** @type {Found[]} */
  const out = [];
  for (const one of [...all].sort((a, b) => b.confidence - a.confidence)) if (!out.some((o) => same(one, o))) out.push(one);
  return out;
}

/** Runs the detector in its own worker, apart from the classifiers. */
export class Counter {
  /** @param {any} site web/data/counter.json */
  constructor(site) {
    this.site = site;
    /** @type {Worker | null} */
    this.worker = null;
  }

  /** One picture at a time. Progress up to 1 is the download, from 1 to 2 the reading. @param {ImageData} pixels @param {(share: number) => void} progress @returns {Promise<{found: Found[], ms: number}>} */
  count(pixels, progress) {
    const worker = this.worker ??= new Worker(new URL("./count-worker.js", import.meta.url), { type: "module" });
    const { file, bytes, size, confidence } = this.site.model;
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.progress !== undefined) progress(data.progress);
        else if (data.error) reject(new Error(data.error)); else resolve(data);
      };
      worker.onerror = (event) => { worker.terminate(); this.worker = null; reject(new Error(event.message || "worker")); };
      worker.postMessage({ id: 0, url: new URL(`../${file}`, import.meta.url).href, bytes, size, confidence, width: pixels.width, height: pixels.height, rgba: pixels.data });
    });
  }
}
