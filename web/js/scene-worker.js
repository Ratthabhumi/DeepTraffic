// Loads ONNX Runtime and the requested network, then answers with probabilities.
// The picture stays in this browser: nothing here sends it anywhere.
import { normalise, softmax, square } from "./scene.js";

/** @type {Promise<any> | null} */
let runtime = null;
/** @type {Map<string, Promise<any>>} */
const sessions = new Map();

async function start() {
  const base = new URL("../vendor/", import.meta.url).href;
  const ort = await import(base + "ort.wasm.min.mjs");
  ort.env.wasm.wasmPaths = base;
  ort.env.wasm.numThreads = 1; // more threads need cross-origin isolation, which this site does not use
  return ort;
}

/** @param {string} url @param {number} bytes @param {(share: number) => void} progress */
async function download(url, bytes, progress) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`model: ${response.status}`);
  const data = new Uint8Array(bytes), reader = response.body.getReader();
  let at = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    data.set(part.value, at);
    at += part.value.length;
    progress(at / bytes);
  }
  if (at !== bytes) throw new Error("model: incomplete download");
  return data;
}

/** @param {any} job */
async function answer(job) {
  runtime ??= start().catch((error) => { runtime = null; throw error; });
  const ort = await runtime;
  let session = sessions.get(job.name);
  if (!session) {
    session = download(job.url, job.bytes, (share) => postMessage({ id: job.id, progress: share }))
      .then((data) => ort.InferenceSession.create(data, { executionProviders: ["wasm"] }));
    sessions.set(job.name, session);
    session.catch(() => sessions.delete(job.name));
  }
  const network = await session;
  const input = normalise(square(job.rgba, job.width, job.height, job.size), job.size, job.mean, job.std);
  const began = performance.now();
  const { logits } = await network.run({ image: new ort.Tensor("float32", input, [1, 3, job.size, job.size]) });
  return { probabilities: softmax(logits.data, job.temperature), ms: performance.now() - began };
}

/** Requests are answered in order. @type {Promise<void>} */
let queue = Promise.resolve();
onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try { postMessage({ id: data.id, ...(await answer(data)) }); } catch (error) { postMessage({ id: data.id, error: String(error) }); }
  });
};
