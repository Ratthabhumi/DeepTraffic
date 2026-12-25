// Loads ONNX Runtime and model files for the workers. Nothing here sends anything anywhere.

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

/** The runtime and one network, each loaded once. A failed load can be tried again. @param {string} url @param {number} bytes @param {(share: number) => void} progress */
export async function open(url, bytes, progress) {
  runtime ??= start().catch((error) => { runtime = null; throw error; });
  const ort = await runtime;
  let session = sessions.get(url);
  if (!session) {
    session = download(url, bytes, progress).then((data) => ort.InferenceSession.create(data, { executionProviders: ["wasm"] }));
    sessions.set(url, session);
    session.catch(() => sessions.delete(url));
  }
  return { ort, network: await session };
}

/** Answer messages one at a time, in order. @param {(job: any) => Promise<any>} answer */
export function serve(answer) {
  /** @type {Promise<void>} */
  let queue = Promise.resolve();
  onmessage = ({ data }) => {
    queue = queue.then(async () => {
      try { postMessage({ id: data.id, ...(await answer(data)) }); } catch (error) { postMessage({ id: data.id, error: String(error) }); }
    });
  };
}
