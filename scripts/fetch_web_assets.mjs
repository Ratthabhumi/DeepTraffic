// Download the files web/ needs but Git does not hold: the two image models and ONNX Runtime.
//   node scripts/fetch_web_assets.mjs
// Every file is pinned by SHA-256 in configs/scene_web.json. Files already in place are kept.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const root = new URL("../", import.meta.url);
const { files } = JSON.parse(await readFile(new URL("configs/scene_web.json", root), "utf8"));
const hash = (/** @type {Uint8Array} */ data) => createHash("sha256").update(data).digest("hex");

for (const [path, { url, sha256 }] of Object.entries(files)) {
  const target = new URL(path, root);
  const present = await readFile(target).catch(() => null);
  if (present && hash(present) === sha256) { console.log(`ok       ${path}`); continue; }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const data = new Uint8Array(await response.arrayBuffer());
  if (hash(data) !== sha256) throw new Error(`${url}: the file is not the accepted one`);
  await mkdir(dirname(decodeURIComponent(target.pathname).replace(/^\/([A-Za-z]:)/, "$1")), { recursive: true });
  await writeFile(target, data);
  console.log(`fetched  ${path}`);
}
