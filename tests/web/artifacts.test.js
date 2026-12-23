// The published data files must be the accepted ones, not a silent re-export.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (/** @type {string} */ path) => readFileSync(new URL(`../../${path}`, import.meta.url));
const accepted = JSON.parse(read("configs/web_artifacts.json").toString());

test("every exported data file has its accepted SHA-256", () => {
  for (const [path, sha256] of Object.entries(accepted.exported)) assert.equal(createHash("sha256").update(read(path)).digest("hex"), sha256, path);
});
