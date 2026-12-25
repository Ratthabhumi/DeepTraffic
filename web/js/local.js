// Day-ahead speed forecasts for main roads around KMITL. The rules are those of
// docs/experiments/LOCAL_SPEED_EXPERIMENT_PLAN.md: the average is fitted on hours
// before July 2025, the range width comes from July to September, and October to
// December is the test. The browser fits the average from hourly speeds, and runs
// the network saved by the model trial in docs/experiments/LOCAL_SPEED_MODEL_TRIAL.md.

const HOUR = 3600e3;
/** Simple methods, compared first. */
export const BASELINES = ["weekday_hour", "previous_day", "previous_week"];
/** The model trial, best first. */
export const TRIAL = ["fcnn", "xgboost", "weekday_hour"];
const LAG = { previous_day: 24, previous_week: 168 };

/** @typedef {{index: number, status: "ok" | "unavailable", forecast: number, low: number, high: number}} LocalForecast */

export class LocalSpeed {
  /** @param {any} data web/data/local.json */
  constructor(data) {
    this.evidence = data.baselines;
    this.trial = data.trial;
    this.quality = data.quality;
    this.nextHour = data.next_hour;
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

    /** Share of measured hours that rested on 5 to 9 vehicles, by hour of day, in the fitted months. */
    const few = new Array(24).fill(0), measured = new Array(24).fill(0);
    for (let i = this.fitted[0]; i < this.fitted[1]; i++) if (this.speed[i] !== null) { measured[i % 24]++; if (this.vehicles[i] < 10) few[i % 24]++; }
    this.fewVehicles = few.map((v, k) => v / measured[k]);

    /** @type {Map<number, number | null>} */
    this.answers = new Map();
    this.stored = this.indexOf(this.trial.xgboost_forecast.start);

    /** @type {Record<string, number>} */
    this.width = { fcnn: this.trial.network.half_width, xgboost: this.trial.models.xgboost.half_width };
    const shared = this.compared(this.months(calibration));
    for (const name of BASELINES) {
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
  point(i, name) {
    if (name === "weekday_hour") return this.table[this.slot(i)];
    if (name === "level_rule") { const level = this.recent(this.speed, i, 168); return level === null ? null : this.table[this.slot(i)] + level - this.mean; }
    if (name === "xgboost") { const v = this.trial.xgboost_forecast.speed[i - this.stored] ?? null; return v === null ? null : v / 100; }
    if (name !== "fcnn") return this.speed[i - LAG[name]] ?? null;
    let answer = this.answers.get(i);
    if (answer === undefined) this.answers.set(i, answer = this.network(i));
    return answer;
  }

  /** Mean of the hours that ended 24 hours before hour i, or null when over half are missing. @param {(number | null)[]} values @param {number} i @param {number} hours */
  recent(values, i, hours) {
    let sum = 0, n = 0;
    for (let k = i - 24; k > i - 24 - hours; k--) { const v = values[k] ?? null; if (v !== null) { sum += v; n++; } }
    return n >= hours / 2 ? sum / n : null;
  }

  /** The saved networks, averaged, added to the weekday-hour average. @param {number} i @returns {number | null} */
  network(i) {
    const { inputs, mean, sd, networks } = this.trial.network;
    const same = (/** @type {number[]} */ lags) => { const seen = lags.map((k) => this.speed[i - k] ?? null).filter((v) => v !== null); return seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : null; };
    const slot = this.slot(i), angle = (2 * Math.PI * (slot % 24)) / 24;
    /** @type {Record<string, number | null>} */
    const x = {
      speed_24h: this.speed[i - 24] ?? null, speed_168h: this.speed[i - 168] ?? null,
      same_hour_7d: same([24, 48, 72, 96, 120, 144, 168]), same_weekday_hour_4w: same([168, 336, 504, 672]),
      level_7d: this.recent(this.speed, i, 168), level_28d: this.recent(this.speed, i, 672),
      vehicles_24h: this.vehicles[i - 24] ?? null, vehicles_7d: this.recent(this.vehicles, i, 168),
      hour_sin: Math.sin(angle), hour_cos: Math.cos(angle), weekday_hour: this.table[slot],
    };
    for (let d = 0; d < 7; d++) x[`weekday_${d}`] = Math.floor(slot / 24) === d ? 1 : 0;
    /** @type {number[]} */
    const first = [];
    for (const [k, name] of inputs.entries()) {
      const v = x[name];
      if (v === null) return null;
      first.push((v - mean[k]) / sd[k]);
    }
    let sum = 0;
    for (const layers of networks) {
      let z = first;
      layers.forEach((/** @type {{weight: number[][], bias: number[]}} */ layer, /** @type {number} */ l) => {
        z = layer.weight.map((row, j) => { let v = layer.bias[j]; for (let k = 0; k < row.length; k++) v += row[k] * z[k]; return l < layers.length - 1 ? Math.max(0, v) : v; });
      });
      sum += z[0];
    }
    return this.table[slot] + sum / networks.length;
  }

  /** @param {number} i @param {string} [name] @returns {LocalForecast} */
  forecast(i, name = this.trial.selected) {
    const value = this.point(i, name);
    if (value === null) return { index: i, status: "unavailable", forecast: NaN, low: NaN, high: NaN };
    return { index: i, status: "ok", forecast: value, low: Math.max(0, value - this.width[name]), high: value + this.width[name] };
  }

  /** Hours where the speed and every named forecast exist, so all are scored alike. @param {number[]} range @param {string[]} [names] */
  compared([from, to], names = BASELINES) {
    const out = [];
    for (let i = from; i < to; i++) if (this.speed[i] !== null && names.every((name) => this.point(i, name) !== null)) out.push(i);
    return out;
  }

  /** @param {string} name @param {string[]} [names] methods that must all have a forecast */
  score(name, names = BASELINES) {
    const hours = this.compared(this.test, names);
    let absolute = 0, squared = 0, inside = 0;
    for (const i of hours) {
      const y = /** @type {number} */ (this.speed[i]), f = this.forecast(i, name), e = Math.abs(f.forecast - y);
      absolute += e; squared += e * e;
      if (e <= this.width[name]) inside++;
    }
    return { n: hours.length, mae: absolute / hours.length, rmse: Math.sqrt(squared / hours.length), coverage: inside / hours.length };
  }
}
