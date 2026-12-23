import { defineConfig, devices } from "@playwright/test";

const live = process.env.SITE_URL; // set it to check a published copy instead of the local files
export default defineConfig({
  testDir: "tests/web",
  testMatch: "*.spec.js",
  fullyParallel: true,
  use: { baseURL: live ?? "http://127.0.0.1:8124/", locale: "en-US" },
  // CI also runs the Firefox and WebKit (Safari) engines. Locally, install them first and set ALL_BROWSERS=1.
  projects: (process.env.CI || process.env.ALL_BROWSERS ? ["Desktop Chrome", "Desktop Firefox", "Desktop Safari"] : ["Desktop Chrome"]).map((name) => ({ name, use: { browserName: devices[name].defaultBrowserType } })),
  webServer: live ? undefined : { command: "python3 -m http.server 8124 --bind 127.0.0.1 --directory web", stderr: "ignore", url: "http://127.0.0.1:8124/" },
});
