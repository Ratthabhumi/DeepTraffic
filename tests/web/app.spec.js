import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const VIEWS = ["overview", "live", "scene", "cnns", "patterns", "counts", "speeds", "forecast", "kmitl", "evidence", "models", "uncertainty", "carbon", "method"];
const verdict = (page) => page.locator(".verdict").first();

/** Fails the test on any console error or broken request. */
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  page.on("pageerror", (error) => { throw error; });
  await page.route("**/live-data/live.json", (route) => route.fulfill({ json: feedNow() })); // never the real feed
  page.on("console", (message) => { if (message.type() === "error" && !page.url().includes("fail=1")) throw new Error(message.text()); });
});

/** What the camera counter publishes, as if it had just run. */
function feedNow() {
  const now = Date.now(), name = (/** @type {number} */ back) => new Date(now + 7 * 3600e3 - back * 3600e3).toISOString().slice(0, 13);
  const hour = (/** @type {number} */ back, /** @type {number} */ v) => ({ hour: name(back), vehicles_per_hour: v, standard_error: 250, seen_s: 150, finished: back > 0, enough: back > 0 });
  return { updated: new Date(now - 60e3).toISOString(), camera: "PER-3-016", km_from_kmitl: 6, scored: 1, mean_abs_error: 400, hours: [hour(2, 3000), hour(1, 3400), hour(0, 900)],
    forecasts: [{ hour: name(1), issued: "", vehicles_per_hour: 3000, method: "last_hour" }, { hour: name(0), issued: "", vehicles_per_hour: 3400, method: "last_hour" }] };
}

for (const locale of ["en-US", "th-TH"]) {
  test.describe(locale, () => {
    test.use({ locale });
    for (const width of [320, 375, 768, 1024, 1440]) {
      test(`no view scrolls sideways at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        for (const view of VIEWS) {
          await page.goto(`./#/${view}`);
          await expect(page.locator("main h1")).toBeVisible();
          if (view !== "evidence") await expect(page.locator("main .chart > *").first()).toBeVisible(); // that page has no chart
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), view).toBeLessThanOrEqual(0);
        }
      });
    }
    test("no accessibility violations", async ({ page }) => {
      test.setTimeout(90_000);
      for (const view of VIEWS) {
        await page.goto(`./#/${view}`);
        await expect(page.locator("main h1")).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${view}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
      }
    });
  });
}

test("date, hour and model each change the forecast", async ({ page }) => {
  await page.goto("./#/forecast");
  const number = page.locator(".verdict .number");
  await expect(number).toHaveText("6,501");
  await expect(verdict(page)).toContainText("6,137 to 6,864");
  await page.getByRole("radio", { name: "XGBoost", exact: true }).check();
  await expect(number).toHaveText("6,481");
  await page.getByLabel("One hour later").click();
  await expect(verdict(page)).toContainText("18:00");
  await expect(number).not.toHaveText("6,481");
  const before = await number.textContent();
  await page.locator("#day").fill("2018-07-04");
  await expect(verdict(page)).toContainText("US federal holiday");
  await expect(number).not.toHaveText(before ?? "");
  await expect(page).toHaveURL(/d=2018-07-04&h=18&m=xgboost/);
});

test("the real count stays hidden until it is revealed", async ({ page }) => {
  await page.goto("./#/forecast");
  await expect(verdict(page)).not.toContainText("6,548");
  await page.getByRole("button", { name: "Reveal the real count" }).click();
  await expect(verdict(page)).toContainText("Counted: 6,548. Inside the range, off by 47.");
});

test("missing history shows a reason and no number", async ({ page }) => {
  await page.goto("./#/forecast");
  await page.getByRole("button", { name: "A missing count" }).click();
  await expect(verdict(page)).toContainText("No forecast");
  await expect(page.locator(".verdict .number")).toHaveCount(0);
});

test("the model runs again on changed inputs", async ({ page }) => {
  await page.goto("./#/forecast");
  await page.getByLabel("One hour before", { exact: true }).fill("3000");
  await expect(page.getByText("These inputs are made up")).toBeVisible();
  await page.getByRole("button", { name: "Restore the real counts" }).click();
  await expect(page.getByText("6,501 vehicles, from the real inputs.")).toBeVisible();
});

test("a bad link or date is handled", async ({ page }) => {
  await page.goto("./#/forecast?d=2030-99-99&h=abc&m=nope");
  await expect(verdict(page)).toContainText("15 May 2018");
  await page.locator("#day").fill("2020-01-01");
  await expect(page.locator("#day-note")).toContainText("Choose a date from 2017-10-01 to 2018-09-30");
  await page.goto("./#/nowhere");
  await expect(page.locator("main h1")).toContainText("Make sense");
});

test("replay and hour sliders work from the keyboard", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".readout")).toContainText("6,501");
  await page.getByLabel("Hour of the day").press("ArrowLeft");
  await expect(page.locator(".readout")).toContainText("before 16:00");
  await page.goto("./#/forecast");
  await page.locator("#hour").press("ArrowRight");
  await expect(verdict(page)).toContainText("18:00");
});

test("the two studies switch without sharing a unit", async ({ page }) => {
  await page.goto("./#/forecast");
  const studies = page.getByRole("navigation", { name: "Dataset" });
  await studies.getByRole("link", { name: /Roads near KMITL/ }).click();
  await expect(page.locator("main h1")).toHaveText("Traffic speed near KMITL");
  await expect(verdict(page)).toContainText("km/h");
  await expect(verdict(page)).not.toContainText("vehicles per hour");
  await expect(page.getByText("Data ends 31 December 2025. Not live, not a vehicle count, and not for planning a trip.")).toBeVisible();
  await studies.getByRole("link", { name: /US highway/ }).click();
  await expect(verdict(page)).toContainText("vehicles per hour");
});

test("the KMITL page forecasts, reveals and explains a gap", async ({ page }) => {
  await page.goto("./#/kmitl");
  await expect(verdict(page).locator(".number")).toHaveText("30");
  await expect(verdict(page)).toContainText("24 to 36 km/h");
  await expect(verdict(page)).not.toContainText("32.9");
  await page.getByRole("button", { name: "Reveal the measured speeds" }).click();
  await expect(verdict(page)).toContainText("Measured: 32.9 km/h. Inside the range.");
  await page.locator("#day").fill("2025-12-20");
  await expect(verdict(page)).not.toContainText("in Dec 25");
  await page.getByRole("radio", { name: "Weekday and hour average" }).check({ force: true });
  await expect(verdict(page)).toContainText("85.4% in Dec 25");
  await page.locator("#day").fill("2026-01-01");
  await expect(page.locator("#day-note")).toContainText("Choose a date from 2025-10-01 to 2025-12-31");
  await page.goto("./#/kmitl?d=2025-10-16&h=0"); // 15 October 00:00 had too few vehicles
  await expect(verdict(page)).toContainText("No forecast");
});

test("an hour that usually has few vehicles carries its own warning", async ({ page }) => {
  await page.goto("./#/kmitl?d=2025-10-17&h=2");
  await expect(verdict(page)).toContainText("Few vehicles");
  await expect(verdict(page)).toContainText("81.2%, not 90%");
  await page.goto("./#/kmitl?d=2025-10-17&h=12");
  await expect(verdict(page)).toContainText("12:00");
  await expect(verdict(page)).not.toContainText("Few vehicles");
});

test("every control shows keyboard focus and is large enough to tap", async ({ page }) => {
  for (const view of VIEWS) {
    await page.goto(`./#/${view}`);
    await expect(page.locator("main h1")).toBeVisible();
    const small = await page.evaluate(() => [...document.querySelectorAll("main button, main input:not([type=checkbox]), main select, main .tabs label, main .check, header a:not(.skip), header button")]
      .filter((e) => e.checkVisibility()).map((e) => ({ name: e.textContent || e.id, box: e.getBoundingClientRect() })).filter(({ box }) => box.height < 40 || box.width < 24).map(({ name }) => name));
    expect(small, view).toEqual([]);
  }
  await page.goto("./#/forecast");
  for (const target of [page.locator("#day"), page.locator("#hour"), page.getByRole("button", { name: "One hour later" })]) {
    await page.keyboard.press("Tab");
    await target.focus();
    expect(await target.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("solid");
  }
});

test("model comparison controls change the chart", async ({ page }) => {
  await page.goto("./#/models");
  for (const [tab, value] of [["RMSE", "236"], ["WAPE", "4.4%"], ["Coverage", "91.7%"], ["Range width", "684"]]) {
    await page.getByRole("radio", { name: tab, exact: true }).check();
    await expect(page.locator(".bar-value").first()).toHaveText(value);
  }
  await page.getByRole("radio", { name: "Month", exact: true }).check();
  await expect(page.getByRole("cell").first()).toBeVisible();
});

test("the year map opens the hour that was selected", async ({ page }) => {
  await page.goto("./#/uncertainty");
  await page.locator("canvas").click({ position: { x: 200, y: 60 } });
  await expect(page.locator("main h1")).toHaveText("Forecast an hour");
  await expect(verdict(page)).toBeVisible();
});

test("year and weekday change the patterns", async ({ page }) => {
  await page.goto("./#/patterns");
  await page.getByRole("radio", { name: "2015", exact: true }).check();
  await expect(page.getByText("41.0% of the year")).toBeVisible();
  await page.getByRole("radio", { name: "Sun", exact: true }).check();
  await expect(page.getByRole("heading", { name: "A typical Sunday in 2015" })).toBeVisible();
});

test("the calculator updates, rejects bad input and resets", async ({ page }) => {
  await page.goto("./#/carbon");
  const base = page.locator(".totals b").nth(1);
  await expect(base).toHaveText("393 kg");
  await page.getByLabel("Km per vehicle").fill("4");
  await expect(base).toHaveText("786 kg");
  await page.getByRole("spinbutton", { name: "Buses" }).fill("-1");
  await expect(page.getByRole("alert")).toContainText("Enter counts from 0");
  await expect(base).toHaveCount(0);
  await page.getByRole("button", { name: "Reset the example" }).click();
  await expect(base).toHaveText("393 kg");
});

test("the test rerun in the browser matches the published results", async ({ page }) => {
  await page.goto("./#/method");
  await page.getByRole("button", { name: "Rerun the test" }).click();
  await expect(page.getByText("Every result matches the published ones.")).toBeVisible({ timeout: 20000 });
});

test("language switch keeps the page and is remembered", async ({ page }) => {
  await page.goto("./#/models");
  await page.getByRole("button", { name: "ไทย" }).click();
  await expect(page.locator("main h1")).toHaveText("XGBoost ชนะการทดสอบ");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "th");
});

test("the phone menu opens and navigates", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./");
  await expect(page.getByRole("link", { name: "I-94 models", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "I-94 models", exact: true }).click();
  await expect(page.locator("main h1")).toHaveText("XGBoost won the test");
});

test("a failed download says what to do", async ({ page }) => {
  await page.route("**/data/models.json", (route) => route.abort());
  await page.goto("./?fail=1");
  await expect(page.getByRole("alert")).toContainText("Check your connection", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

const site = JSON.parse(readFileSync(new URL("../../web/data/scene.json", import.meta.url), "utf8"));
const CLASS_NAMES = { free_flow: "Free flow", moderate: "Moderate", heavy: "Heavy" };
const sample = (/** @type {string} */ file) => new URL(`../../web/samples/${file}`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");

test("an uploaded picture gets the recorded answer from both networks", async ({ page }) => {
  test.setTimeout(180_000);
  const posts = [];
  page.on("request", (request) => { if (request.method() !== "GET") posts.push(request.url()); });
  await page.goto("./#/scene");
  const predict = page.getByRole("button", { name: "Predict" });
  await expect(predict).toBeDisabled();
  const file = site.samples[0];
  await page.locator("#picture").setInputFiles(sample(file));
  await expect(page.locator(".preview canvas")).toBeVisible();
  for (const [name, label] of [["efficientnet_b0", "EfficientNet-B0"], ["resnet50", "ResNet50"]]) {
    await page.getByRole("radio", { name: label, exact: true }).check({ force: true });
    await expect(verdict(page)).toContainText(`Press Predict to run ${label}`);
    await predict.click();
    await expect(verdict(page).locator(".answer")).toBeVisible({ timeout: 120_000 });
    const expected = site.models[name].samples[file.replace(".jpg", "")], shown = await verdict(page).locator(".shares b").allTextContents();
    await expect(verdict(page).locator(".answer")).toHaveText(CLASS_NAMES[site.classes[expected.indexOf(Math.max(...expected))]]);
    // Browsers decode a JPEG with small differences from Python, so allow three points.
    expected.forEach((/** @type {number} */ p, /** @type {number} */ i) => expect(Math.abs(parseFloat(shown[i]) - 100 * p)).toBeLessThan(3));
  }
  await expect(page.getByText(/Both networks agree|The networks disagree/)).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze(); // the result panel exists only after a prediction
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  expect(posts).toEqual([]); // the picture stays on the device
});

const counter = JSON.parse(readFileSync(new URL("../../web/data/counter.json", import.meta.url), "utf8"));

test("the vehicles in a picture are counted on the device, close to the recorded count", async ({ page }) => {
  test.setTimeout(240_000);
  const posts = [];
  page.on("request", (request) => { if (request.method() !== "GET") posts.push(request.url()); });
  await page.goto("./#/scene?sample=dense");
  const button = page.getByRole("button", { name: "Count vehicles" });
  await expect(button).toBeEnabled();
  await button.click();
  const shown = page.locator(".verdict").nth(1);
  await expect(shown.locator(".number")).toBeVisible({ timeout: 200_000 });
  const recorded = Object.values(counter.samples.dense).reduce((/** @type {number} */ a, /** @type {any} */ b) => a + b, 0);
  expect(Math.abs(Number(await shown.locator(".number").textContent()) - recorded)).toBeLessThanOrEqual(2); // browsers decode a JPEG a little differently
  await expect(shown).toContainText("not vehicles per hour");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  expect(posts).toEqual([]);
});

test("the live page shows the count, the forecast and its check, and says when it is old", async ({ page }) => {
  await page.goto("./#/live");
  await expect(verdict(page)).toContainText("Live, updated 1 min ago");
  await expect(verdict(page)).toContainText("Forecast for");
  await expect(page.getByText("missed by 400 vehicles an hour")).toBeVisible();
  const old = { ...feedNow(), updated: new Date(Date.now() - 90 * 60e3).toISOString() };
  await page.route("**/live-data/live.json", (route) => route.fulfill({ json: old }));
  await page.reload();
  await expect(verdict(page)).toContainText("Not live right now");
  await expect(verdict(page)).not.toContainText("Forecast for");
  await page.route("**/live-data/live.json", (route) => route.fulfill({ status: 404 }));
  await page.goto("./?fail=1#/live"); // the browser logs the 404
  await expect(verdict(page)).toContainText("not publishing");
});

test("the live page opens on the backup camera when the first one is down, and keeps them apart", async ({ page }) => {
  const now = feedNow(), backup = { ...now, camera: "PER-16-012", km_from_kmitl: 27, last_video: now.updated, scored: 0, mean_abs_error: null, hours: now.hours.map((x) => ({ ...x, vehicles_per_hour: 70 })), forecasts: [] };
  const feed = { ...now, last_video: new Date(Date.now() - 90 * 60e3).toISOString(), backup };
  await page.route("**/live-data/live.json", (route) => route.fulfill({ json: feed }));
  await page.goto("./#/live");
  await expect(page.getByRole("radio", { name: "Backup, Samut Prakan" })).toBeChecked();
  await expect(verdict(page).locator(".number")).toHaveText("70");
  await expect(page.getByText("about 27 km from KMITL. It is not the road near KMITL.")).toBeVisible();
  await page.getByRole("radio", { name: "6 km from KMITL", exact: true }).click();
  await expect(verdict(page)).toContainText("Not live right now");
  await expect(verdict(page).locator(".number")).toHaveText("3,400");
  await expect(page.getByText("missed by 400 vehicles an hour")).toBeVisible();
});

test("the live page offers the Min Buri camera with its own numbers and fits a narrow phone", async ({ page }) => {
  const now = feedNow(), other = (/** @type {string} */ camera, /** @type {number} */ km, /** @type {number} */ n) => ({ ...now, camera, km_from_kmitl: km, last_video: now.updated, hours: now.hours.map((x) => ({ ...x, vehicles_per_hour: n })), forecasts: [] });
  const feed = { ...now, last_video: new Date(Date.now() - 90 * 60e3).toISOString(), min_buri: other("PER-9-027", 9, 1900), backup: other("PER-16-012", 27, 70) };
  await page.route("**/live-data/live.json", (route) => route.fulfill({ json: feed }));
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("./#/live");
  await expect(page.getByRole("radio", { name: "9 km, Min Buri" })).toBeChecked();
  await expect(verdict(page).locator(".number")).toHaveText("1,900");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("radio", { name: "Backup, Samut Prakan" }).click();
  await expect(verdict(page).locator(".number")).toHaveText("70");
});

test("unsuitable files are refused with a reason", async ({ page }) => {
  await page.goto("./#/scene");
  const picker = page.locator("#picture"), alert = page.locator("main [role=alert]");
  for (const [name, mimeType, buffer, message] of [
    ["notes.txt", "text/plain", Buffer.from("hello"), "This file type is not supported"],
    ["huge.jpg", "image/jpeg", Buffer.alloc(10 * 1024 * 1024 + 1), "larger than 10 MB"],
    ["broken.jpg", "image/jpeg", Buffer.from("not a picture"), "could not be opened"],
    ["dot.png", "image/png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), "too small"],
  ]) {
    await picker.setInputFiles({ name, mimeType, buffer });
    await expect(alert).toContainText(message);
    await expect(page.getByRole("button", { name: "Predict" })).toBeDisabled();
  }
  await picker.setInputFiles(sample(site.samples[0]));
  await expect(alert).toHaveText("");
  await expect(page.getByRole("button", { name: "Predict" })).toBeEnabled();
});

test("a network that cannot be downloaded says so and can be retried", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("./?fail=1#/scene");
  await page.route("**/models/*.onnx", (route) => route.abort());
  await page.getByRole("button", { name: /Camera/ }).first().click();
  const predict = page.getByRole("button", { name: "Predict" });
  await predict.click();
  await expect(verdict(page)).toContainText("The network did not run");
  await page.unroute("**/models/*.onnx");
  await predict.click();
  await expect(verdict(page).locator(".answer")).toBeVisible({ timeout: 90_000 });
});

test("the CNN comparison switches measure and test set", async ({ page }) => {
  await page.goto("./#/cnns");
  const seen = site.test.models.resnet50;
  await expect(page.locator(".bar-value").first()).toHaveText(seen.test.macro_f1.toFixed(3));
  await page.getByRole("radio", { name: "Accuracy", exact: true }).check({ force: true });
  await expect(page.locator(".bar-value").first()).toHaveText(seen.test.accuracy.toFixed(3));
  const cell = page.locator(".matrix td b").first();
  await expect(cell).toHaveText(String(seen.test_new_cameras.confusion_matrix[0][0]));
  await page.getByRole("radio", { name: "Cameras seen in training", exact: true }).check({ force: true });
  await expect(cell).toHaveText(String(seen.test.confusion_matrix[0][0]));
});

const about = (page) => page.locator(".about .context");

test("the first page leads to all three jobs and tells the places apart", async ({ page }) => {
  await page.goto("./");
  const start = page.getByRole("navigation", { name: "Start here" });
  for (const [name, heading] of [[/Classify a picture/, "How busy is this road?"], [/Explore past traffic/, /./], [/Test a forecast/, "Forecast an hour"]]) {
    await start.getByRole("link", { name }).click();
    await expect(page.locator("main h1")).toHaveText(heading);
    await page.goBack();
    await expect(page.locator("main h1")).toContainText("Make sense");
  }
  const rows = page.locator(".places tbody tr");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(1)).toContainText("Minnesota, USA");
  await expect(rows.nth(1)).toContainText("vehicles per hour");
  await expect(rows.nth(3)).toContainText("vehicles from 07:00 to 19:00");
  await expect(rows.nth(4)).toContainText("KMITL, Bangkok");
  await expect(rows.nth(4)).toContainText("km/h");
});

test("every analysis states its place, unit, source and limits", async ({ page }) => {
  for (const [view, place, unit, source] of [
    ["patterns", "Minnesota, USA", "vehicles per hour", "Hogue"], ["forecast", "Minnesota, USA", "vehicles per hour", "Hogue"],
    ["speeds", "KMITL, Bangkok", "km/h", "iTIC"], ["kmitl", "KMITL, Bangkok", "km/h", "iTIC"], ["scene", "No picture chosen yet", "one of three classes", "No picture chosen yet"],
  ]) {
    await page.goto(`./#/${view}`);
    for (const text of [place, unit, source]) await expect(about(page), view).toContainText(text);
    await expect(page.locator(".about .bullets li").nth(2), view).toBeVisible();
    if (unit === "vehicles per hour") await expect(about(page)).not.toContainText("km/h");
    if (unit === "km/h") await expect(about(page)).not.toContainText("vehicles per hour");
  }
});

test("the facts follow the hour on screen", async ({ page }) => {
  await page.goto("./#/forecast");
  await expect(about(page)).toContainText("15 May 2018, 17:00");
  await expect(about(page)).toContainText("6,501 vehicles");
  await page.getByLabel("One hour later").click();
  await expect(about(page)).toContainText("15 May 2018, 18:00");
  await expect(about(page)).not.toContainText("6,501 vehicles");
  await page.goto("./#/kmitl?d=2025-10-16&h=0");
  await expect(about(page)).toContainText("None yet");
});

test("links to another place say not to compare, links to the same place do not", async ({ page }) => {
  await page.goto("./#/forecast");
  const next = page.getByRole("navigation", { name: "Where next" });
  await expect(next.getByRole("link", { name: /KMITL, next day/ })).toContainText("Do not compare: different places, different measures");
  await expect(next.getByRole("link", { name: /I-94 models/ })).not.toContainText("compare");
  await page.goto("./#/evidence");
  await expect(page.locator(".study")).toHaveCount(6);
  await expect(page.locator(".pairs > div").first()).toContainText("nothing else here");
  await expect(page.locator(".pairs > div").nth(1)).toContainText("May be compared with: Highway forecast, one hour ahead");
});

test("a junction count leads to the speed and the forecast of the same day", async ({ page }) => {
  await page.goto("./#/counts");
  await expect(verdict(page).locator(".number")).toHaveText("29,731");
  await expect(verdict(page)).toContainText("Motorcycles are not in the city's table");
  await page.getByRole("radio", { name: "Chao Khun Thahan", exact: true }).check({ force: true });
  await expect(verdict(page).locator(".number")).toHaveText("20,047");
  await expect(about(page)).toContainText("20,047 vehicles in 12 hours");
  await page.getByRole("link", { name: "See the forecast for this day" }).click();
  await expect(verdict(page)).toContainText("19 November 2025, 17:00");
  await page.goto("./#/counts?s=2026-05-15_1.17");
  await expect(page.getByText("No speeds for this day.")).toBeVisible();
  await page.getByLabel("Place and date").selectOption({ label: "KMITL, central library, 30 Apr 2024" });
  await expect(verdict(page).locator(".number")).toHaveText("11,022");
  await expect(page.getByRole("link", { name: "See two years of speeds" })).toBeVisible();
});

test("the recorded speeds change with year and weekday", async ({ page }) => {
  await page.goto("./#/speeds");
  await expect(page.getByText("8,626 hours measured in 2025")).toBeVisible();
  await page.getByRole("radio", { name: "2024", exact: true }).check({ force: true });
  await expect(page.getByText("8,299 hours measured in 2024")).toBeVisible();
  await page.getByRole("radio", { name: "Mon", exact: true }).check({ force: true });
  await expect(page.getByRole("heading", { name: "A typical Monday in 2024" })).toBeVisible();
});

test("the hour survives a refresh and a visit to another page", async ({ page }) => {
  await page.goto("./#/forecast?d=2018-03-02&h=8&m=xgboost");
  await expect(verdict(page)).toContainText("08:00");
  const number = await page.locator(".verdict .number").textContent() ?? "";
  await page.reload();
  await expect(page.locator(".verdict .number")).toHaveText(number);
  const section = page.getByRole("navigation", { name: "In this section" });
  await section.getByRole("link", { name: "KMITL, next day" }).click();
  await expect(verdict(page)).toContainText("km/h");
  await section.getByRole("link", { name: "I-94, next hour" }).click();
  await expect(page).toHaveURL(/d=2018-03-02&h=8&m=xgboost/);
  await expect(page.locator(".verdict .number")).toHaveText(number);
});

test("an example opens from the first page and its answer survives other pages and a language change", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("./");
  await page.locator(".samples a").first().click();
  await expect(page).toHaveURL(/#\/scene\?sample=/);
  await expect(page.locator(".preview canvas")).toBeVisible();
  await expect(about(page)).toContainText("a Singapore expressway");
  await expect(about(page)).toContainText("23 December 2026, 18:11");
  await page.getByRole("button", { name: "Predict" }).click();
  await expect(verdict(page).locator(".answer")).toBeVisible({ timeout: 120_000 });
  await expect(about(page)).toContainText("Confidence");
  await page.getByRole("navigation", { name: "In this section" }).getByRole("link", { name: "Two CNNs" }).click();
  await expect(page.locator(".matrix").first()).toBeVisible();
  await page.goBack();
  await expect(verdict(page).locator(".answer")).toBeVisible();
  await page.getByRole("button", { name: "ไทย" }).click();
  await expect(page.locator(".preview canvas")).toBeVisible();
  await expect(verdict(page).locator(".answer")).toHaveText(/รถน้อย|ปานกลาง|หนาแน่น/);
  await page.locator("#picture").setInputFiles(sample(site.samples[1]));
  await expect(page).toHaveURL(/#\/scene$/);
  await expect(about(page)).toContainText("ไม่ทราบ"); // an upload claims no place or time
  await expect(about(page)).not.toContainText("สิงคโปร์ 23");
});

test("the fill behind a hovered link row is one straight box over both dividers", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./#/overview");
  for (const nav of [page.locator(".hero .jump"), page.locator("main .band .jump")]) {
    for (const row of await nav.locator("a").all()) {
      await row.hover();
      const seen = await row.evaluate((a) => {
        const fill = getComputedStyle(a, "::before"), box = a.getBoundingClientRect(), nav = a.parentElement;
        const first = a === nav?.firstElementChild, above = first ? parseFloat(getComputedStyle(/** @type {Element} */ (nav)).borderTopWidth) : 1;
        return { shadow: getComputedStyle(a).boxShadow, color: fill.backgroundColor, top: parseFloat(fill.top) + above, bottom: parseFloat(fill.bottom) + parseFloat(getComputedStyle(a).borderBottomWidth), wider: parseFloat(fill.width) - box.width };
      });
      expect(seen.shadow).toBe("none");
      expect(seen.color).not.toBe("rgba(0, 0, 0, 0)");
      expect([seen.top, seen.bottom]).toEqual([0, 0]);
      expect(seen.wider).toBeGreaterThan(30);
    }
  }
});
