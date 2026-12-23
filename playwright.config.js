import { defineConfig } from "@playwright/test";

const live = process.env.SITE_URL; // set it to check a published copy instead of the local files
export default defineConfig({
  testDir: "tests/web",
  testMatch: "*.spec.js",
  fullyParallel: true,
  use: { baseURL: live ?? "http://127.0.0.1:8124/", locale: "en-US" },
  webServer: live ? undefined : { command: "python3 -m http.server 8124 --bind 127.0.0.1 --directory web", stderr: "ignore", url: "http://127.0.0.1:8124/" },
});
