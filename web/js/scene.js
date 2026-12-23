// Traffic scene classification: the same preprocessing as deeptraffic/scene.py, and a
// thin client for the worker that runs the networks.

export const LIMITS = { types: ["image/jpeg", "image/png", "image/webp"], bytes: 10 * 1024 * 1024, smallest: 64 };

/** Triangle-filter weights for one axis, as Pillow's BILINEAR computes them. @param {number} from @param {number} to */
function filter(from, to) {
  const step = from / to, reach = Math.max(1, step);
  return Array.from({ length: to }, (_, i) => {
    const centre = (i + 0.5) * step;
    const first = Math.max(0, Math.floor(centre - reach + 0.5)), last = Math.min(from, Math.floor(centre + reach + 0.5));
    const weights = Array.from({ length: last - first }, (_, k) => Math.max(0, 1 - Math.abs((first + k + 0.5 - centre) / reach)));
    const sum = weights.reduce((a, b) => a + b, 0);
    return { first, weights: weights.map((w) => w / sum) };
  });
}

/**
 * Squeeze a whole RGBA frame into a size x size RGB square. Nothing is cropped.
 * @param {ArrayLike<number>} rgba @param {number} width @param {number} height @param {number} size
 */
export function square(rgba, width, height, size) {
  const across = filter(width, size), down = filter(height, size);
  const rows = new Float32Array(size * height * 3), out = new Float32Array(size * size * 3);
  const byte = (/** @type {number} */ v) => Math.min(255, Math.max(0, Math.round(v))); // Pillow rounds after each pass
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
    const { first, weights } = across[x];
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += weights[k] * rgba[(y * width + first + k) * 4 + c];
      rows[(y * size + x) * 3 + c] = byte(sum);
    }
  }
  for (let y = 0; y < size; y++) {
    const { first, weights } = down[y];
    for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += weights[k] * rows[((first + k) * size + x) * 3 + c];
      out[(y * size + x) * 3 + c] = byte(sum);
    }
  }
  return out;
}

/** RGB square to the network's input, one colour plane after another. @param {Float32Array} rgb @param {number} size @param {number[]} mean @param {number[]} std */
export function normalise(rgb, size, mean, std) {
  const plane = size * size, out = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) out[c * plane + i] = (rgb[i * 3 + c] / 255 - mean[c]) / std[c];
  return out;
}

/** @param {ArrayLike<number>} logits @param {number} temperature */
export function softmax(logits, temperature) {
  const z = Array.from(logits, (v) => v / temperature), top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

/** Why a chosen file cannot be used, or null. @param {{type: string, size: number}} file @returns {"type" | "size" | null} */
export function problem(file) {
  return !LIMITS.types.includes(file.type) ? "type" : file.size > LIMITS.bytes ? "size" : null;
}

/** Decode a picture to pixels in this browser. Very large photos are first reduced so phones do not run out of memory. @param {Blob} file */
export async function decode(file) {
  const bitmap = await createImageBitmap(file);
  if (Math.min(bitmap.width, bitmap.height) < LIMITS.smallest) throw new RangeError("small");
  const shrink = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * shrink);
  canvas.height = Math.round(bitmap.height * shrink);
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d", { willReadFrequently: true }));
  context.fillStyle = "#000"; // transparent areas become black, as in Pillow's RGB conversion of empty pixels
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { canvas, pixels: context.getImageData(0, 0, canvas.width, canvas.height) };
}

/** Runs the networks in a worker, so the page stays responsive. */
export class SceneModels {
  /** @param {any} site web/data/scene.json */
  constructor(site) {
    this.site = site;
    /** @type {Worker | null} */
    this.worker = null;
    /** @type {Map<number, any>} */
    this.waiting = new Map();
    this.next = 0;
  }

  /** @param {string} name @param {ImageData} pixels @param {(share: number) => void} progress @returns {Promise<{probabilities: number[], ms: number}>} */
  predict(name, pixels, progress) {
    if (!this.worker) {
      this.worker = new Worker(new URL("./scene-worker.js", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data }) => {
        const job = this.waiting.get(data.id);
        if (!job) return;
        if (data.progress !== undefined) { job.progress(data.progress); return; }
        this.waiting.delete(data.id);
        if (data.error) job.reject(new Error(data.error)); else job.resolve(data);
      };
      this.worker.onerror = (event) => {
        for (const job of this.waiting.values()) job.reject(new Error(event.message || "worker"));
        this.waiting.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    const id = this.next++, { size, mean, std, models } = this.site;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, progress });
      this.worker?.postMessage({ id, name, url: new URL(`../${models[name].file}`, import.meta.url).href, bytes: models[name].bytes, temperature: models[name].temperature, size, mean, std,
        width: pixels.width, height: pixels.height, rgba: pixels.data });
    });
  }
}
