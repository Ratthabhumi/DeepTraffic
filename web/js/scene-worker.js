// Runs the requested picture network and answers with probabilities.
// The picture stays in this browser: nothing here sends it anywhere.
import { open, serve } from "./ort.js";
import { normalise, softmax, square } from "./scene.js";

serve(async (job) => {
  const { ort, network } = await open(job.url, job.bytes, (share) => postMessage({ id: job.id, progress: share }));
  const input = normalise(square(job.rgba, job.width, job.height, job.size), job.size, job.mean, job.std);
  const began = performance.now();
  const { logits } = await network.run({ image: new ort.Tensor("float32", input, [1, 3, job.size, job.size]) });
  return { probabilities: softmax(logits.data, job.temperature), ms: performance.now() - began };
});
