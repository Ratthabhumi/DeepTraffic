import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const VIEWS = ["overview", "forecast", "kmitl", "models", "uncertainty", "patterns", "carbon", "method"];
const verdict = (page) => page.locator(".verdict");

/** Fails the test on any console error or broken request. */
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  page.on("pageerror", (error) => { throw error; });
  page.on("console", (message) => { if (message.type() === "error" && !page.url().includes("fail=1")) throw new Error(message.text()); });
});

for (const locale of ["en-US", "th-TH"]) {
  test.describe(locale, () => {
    test.use({ locale });
    for (const width of [320, 375, 768, 1024, 1440]) {
      test(`no view scrolls sideways at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        for (const view of VIEWS) {
          await page.goto(`./#/${view}`);
          await expect(page.locator("main h1")).toBeVisible();
          await expect(page.locator("main .chart > *").first()).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), view).toBeLessThanOrEqual(0);
        }
      });
    }
    test("no accessibility violations", async ({ page }) => {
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
  await expect(page.locator("main h1")).toContainText("See traffic");
});

test("hero and hour sliders work from the keyboard", async ({ page }) => {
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
  await expect(page.getByRole("link", { name: "Models", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Models", exact: true }).click();
  await expect(page.locator("main h1")).toHaveText("XGBoost won the test");
});

test("a failed download says what to do", async ({ page }) => {
  await page.route("**/data/models.json", (route) => route.abort());
  await page.goto("./?fail=1");
  await expect(page.getByRole("alert")).toContainText("Check your connection");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
