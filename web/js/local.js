// Day-ahead speed forecasts for main roads around KMITL. The rules are those of
// docs/experiments/LOCAL_SPEED_EXPERIMENT_PLAN.md: the average is fitted on hours
// before July 2025, the range width comes from July to September, and October to
// December is the test. The browser does the fitting, from hourly averages.

const HOUR = 3600e3;
export const LOCAL_MODELS = ["weekday_hour", "previous_day", "previous_week"];
const LAG = { previous_day: 24, previous_week: 168 };

/** @typedef {{index: number, status: "ok" | "unavailable", forecast: number, low: number, high: number}} LocalForecast */

export class LocalSpeed {
  /** @param {any} data web/data/local.json */
  constructor(data) {
    this.evidence = data.baselines;
    this.quality = data.quality;
    this.origin = Date.parse(data.start + "T00:00Z");
    /** @type {(number | null)[]} */
    this.speed = data.speed.map((/** @type {number | null} */ v) => (v === null ? null : v / 100));
    /** @type {number[]} */
    this.vehicles = data.vehicles;
    const { train, validation, calibration, test } = this.evidence.splits;
    this.test = this.months(test);
    this.fitted = [this.months(train)[0], this.months(validation)[1]];

    const sum = new Array(168).fill(0), count = new Array(168).fill(0);
    let total = 0, n = 0;
    for (let i = this.fitted[0]; i < this.fitted[1]; i++) {
      const v = this.speed[i];
      if (v === null) continue;
      sum[this.slot(i)] += v; count[this.slot(i)]++; total += v; n++;
    }
    this.table = sum.map((v, k) => v / count[k]);
    this.mean = total / n;

    /** @type {Record<string, number>} */
    this.width = {};
    const shared = this.compared(this.months(calibration));
    for (const name of LOCAL_MODELS) {
      const errors = shared.map((i) => Math.abs(/** @type {number} */ (this.point(i, name)) - /** @type {number} */ (this.speed[i]))).sort((a, b) => a - b);
      this.width[name] = errors[Math.ceil((errors.length + 1) * this.evidence.level) - 1]; // split conformal
    }
  }

  /** First hour and the hour after the last. @param {[string, string]} range */
  months([first, last]) {
    const [y, m] = last.split("-").map(Number);
    return [this.indexOf(first + "-01"), Math.min(this.speed.length, (Date.UTC(y, m, 1) - this.origin) / HOUR)];
  }

  /** @param {string} day @param {number} [hour] */
  indexOf(day, hour = 0) { return (Date.parse(day + "T00:00Z") - this.origin) / HOUR + hour; }
  /** @param {number} i */
  date(i) { return new Date(this.origin + i * HOUR); }
  /** @param {number} i */
  day(i) { return this.date(i).toISOString().slice(0, 10); }
  /** Weekday and hour, Monday 00:00 first. @param {number} i */
  slot(i) { const d = this.date(i); return ((d.getUTCDay() + 6) % 7) * 24 + d.getUTCHours(); }

  /** @param {number} i @param {string} name @returns {number | null} */
  point(i, name) { return name === "weekday_hour" ? this.table[this.slot(i)] : this.speed[i - LAG[name]] ?? null; }

  /** @param {number} i @param {string} [name] @returns {LocalForecast} */
  forecast(i, name = this.evidence.chosen_on_validation) {
    const value = this.point(i, name);
    if (value === null) return { index: i, status: "unavailable", forecast: NaN, low: NaN, high: NaN };
    return { index: i, status: "ok", forecast: value, low: Math.max(0, value - this.width[name]), high: value + this.width[name] };
  }

  /** Hours where the speed and every baseline exist, so all are scored alike. @param {number[]} range */
  compared([from, to]) {
    const out = [];
    for (let i = from; i < to; i++) if (this.speed[i] !== null && LOCAL_MODELS.every((name) => this.point(i, name) !== null)) out.push(i);
    return out;
  }

  /** @param {string} name */
  score(name) {
    const hours = this.compared(this.test);
    let absolute = 0, squared = 0, inside = 0;
    for (const i of hours) {
      const y = /** @type {number} */ (this.speed[i]), f = this.forecast(i, name), e = Math.abs(f.forecast - y);
      absolute += e; squared += e * e;
      if (e <= this.width[name]) inside++;
    }
    return { n: hours.length, mae: absolute / hours.length, rmse: Math.sqrt(squared / hours.length), coverage: inside / hours.length };
  }
}
