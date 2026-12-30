// Finds the vehicles in one picture with a detector. The picture stays in this browser.
import { crop, detections, keep, views } from "./count.js";
import { open, serve } from "./ort.js";
import { square } from "./scene.js";

serve(async (job) => {
  const { ort, network } = await open(job.url, job.bytes, (share) => postMessage({ id: job.id, progress: share }));
  const { width, height, size } = job, parts = views(width, height), began = performance.now();
  /** @type {import("./count.js").Found[]} */
  const all = [];
  for (const [i, view] of parts.entries()) {
    postMessage({ id: job.id, progress: 1 + i / parts.length }); // above one: the download is done and the views are being read
    const rgb = square(crop(job.rgba, width, view), view[2], view[3], size), plane = size * size, input = new Float32Array(plane * 3);
    for (let p = 0; p < plane; p++) for (let c = 0; c < 3; c++) input[c * plane + p] = rgb[p * 3 + c] / 255;
    const out = await network.run({ pixel_values: new ort.Tensor("float32", input, [1, 3, size, size]) });
    all.push(...detections(out.logits.data, out.pred_boxes.data, view, width, height, job.confidence));
  }
  return { found: keep(all), ms: performance.now() - began };
});
