// The forecasting pipeline of deeptraffic/, run in the browser on the exported
// weights. Same rules: lags by exact hour, nothing imputed, no future input.
// This file has no page code, so tests run it in Node.

export const HOUR = 3600e3;
export const LAGS = [1, 24, 168];
export const MODEL_NAMES = ["fcnn", "xgboost", "historical_average", "last_week"];
const MISSING = 65535;
const NEAR_ZERO_BELOW = 50;
const DEPTH = 3;
const SPLITS = 2 ** DEPTH - 1;
const LEAVES = 2 ** DEPTH;

/** @param {string} text */
function bytes(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
}

/**
 * @typedef {{hour:number, weekday:number, month:number, holiday:boolean, off:boolean, group:number}} Calendar
 * @typedef {{status:"ok"|"suspect"|"unavailable", index:number, missing:number[], lags:number[],
 *            forecast:number, low:number, high:number}} Forecast
 */

export class Engine {
  /**
   * @param {ArrayBuffer} volume
   * @param {any} models
   * @param {any} evidence
   */
  constructor(volume, models, evidence) {
    this.volume = new Uint16Array(volume);
    this.evidence = evidence;
    this.start = Date.parse(evidence.dataset.start + "T00:00Z");
    this.holidays = new Set(evidence.holidays);
    this.product = evidence.config.product_model;
    this.history = models.historical_average.table;
    const { trees, base, feature, threshold, leaf } = models.xgboost;
    this.xgb = {
      trees, base, feature: new Uint8Array(bytes(feature)),
      threshold: new Float32Array(bytes(threshold)), leaf: new Float32Array(bytes(leaf)),
    };
    this.net = {
      ...models.fcnn,
      layers: models.fcnn.layers.map((/** @type {any} */ l) => ({
        inputs: l.inputs, outputs: l.outputs,
        weight: new Float32Array(bytes(l.weight)), bias: new Float32Array(bytes(l.bias)),
      })),
    };
    this.test = this.bounds("test");
    this.train = this.bounds("train");
  }

  /** First hour (inclusive) and last hour (exclusive) of a partition. @param {string} name */
  bounds(name) {
    const p = this.evidence.partitions[name];
    return [this.indexOf(p.start), this.indexOf(p.end)];
  }

  /** Hour index of a date and hour. @param {string} day @param {number} [hour] */
  indexOf(day, hour = 0) {
    return (Date.parse(day + "T00:00Z") - this.start) / HOUR + hour;
  }

  /** @param {number} index */
  date(index) {
    return new Date(this.start + index * HOUR);
  }

  /** @param {number} index */
  day(index) {
    return this.date(index).toISOString().slice(0, 10);
  }

  /** Recorded volume, or null when the hour was not recorded. @param {number} index */
  actual(index) {
    const v = this.volume[index];
    return v === undefined || v === MISSING ? null : v;
  }

  /** @param {number} index @returns {Calendar} */
  calendar(index) {
    const t = this.date(index);
    const hour = t.getUTCHours();
    const weekday = (t.getUTCDay() + 6) % 7; // Monday is 0, as in pandas
    const holiday = this.holidays.has(this.day(index));
    const off = weekday >= 5 || holiday;
    return { hour, weekday, month: t.getUTCMonth(), holiday, off, group: hour + (off ? 24 : 0) };
  }

  /** The 41 inputs of deeptraffic/features.py, in the same order. @param {number} index @param {number[]} lags */
  features(index, lags) {
    const c = this.calendar(index);
    const x = new Float64Array(41);
    x.set(lags);
    x[3] = c.hour;
    x[4] = c.weekday;
    x[5 + c.hour] = 1;
    x[29 + c.weekday] = 1;
    x[36] = Math.sin((2 * Math.PI * c.month) / 12);
    x[37] = Math.cos((2 * Math.PI * c.month) / 12);
    x[38] = +c.holiday;
    x[39] = +this.holidays.has(this.day(index - 24));
    x[40] = +this.holidays.has(this.day(index - 168));
    return x;
  }

  /** @param {string} model @param {number} index @param {number[]} lags */
  predict(model, index, lags) {
    if (model === "last_week") return lags[2];
    const x = this.features(index, lags);
    if (model === "historical_average") return this.history[x[4] * 24 + x[3]];
    return Math.max(0, model === "xgboost" ? this.runTrees(x) : this.runNetwork(x));
  }

  /** @param {Float64Array} input */
  runTrees(input) {
    const { trees, base, feature, threshold, leaf } = this.xgb;
    const x = Float32Array.from(input);
    let sum = base;
    for (let t = 0; t < trees; t++) {
      let node = 0;
      while (node < SPLITS) {
        const at = t * SPLITS + node;
        node = 2 * node + (x[feature[at]] < threshold[at] ? 1 : 2);
      }
      sum += leaf[t * LEAVES + node - SPLITS];
    }
    return sum;
  }

  /** @param {Float64Array} input */
  runNetwork(input) {
    const { mean, std, y_mean, y_std, layers } = this.net;
    let x = input.map((v, i) => (v - mean[i]) / std[i]);
    layers.forEach((/** @type {any} */ layer, /** @type {number} */ depth) => {
      const out = new Float64Array(layer.outputs);
      for (let o = 0; o < layer.outputs; o++) {
        let sum = layer.bias[o];
        for (let i = 0; i < layer.inputs; i++) sum += layer.weight[o * layer.inputs + i] * x[i];
        out[o] = depth < layers.length - 1 ? Math.max(0, sum) : sum; // ReLU, except on the output
      }
      x = out;
    });
    return x[0] * y_std + y_mean;
  }

  /** Calibrated half-width of the 90% range. @param {string} model @param {number} group */
  halfWidth(model, group) {
    const interval = this.evidence.intervals[model];
    return interval.by_group[group] ?? interval.global;
  }

  /**
   * One forecast for one hour, or the hours that are missing.
   * @param {number} index @param {string} [model] @returns {Forecast}
   */
  forecast(index, model = this.product) {
    const found = LAGS.map((lag) => this.actual(index - lag));
    const missing = LAGS.filter((_, i) => found[i] === null).map((lag) => index - lag);
    if (missing.length) {
      return { status: "unavailable", index, missing, lags: [], forecast: NaN, low: NaN, high: NaN };
    }
    const lags = /** @type {number[]} */ (found);
    const forecast = this.predict(model, index, lags);
    const half = this.halfWidth(model, this.calendar(index).group);
    return {
      status: lags.some((v) => v < NEAR_ZERO_BELOW) ? "suspect" : "ok",
      index, missing, lags, forecast, low: Math.max(0, forecast - half), high: forecast + half,
    };
  }

  /** Normal traffic from the training years, or null with too few samples. @param {number} index */
  normal(index) {
    return this.evidence.normal[this.calendar(index).group] ?? null;
  }

  /** Forecast every test hour again and score it. @param {string} model */
  score(model) {
    const [from, to] = this.test;
    let n = 0, absolute = 0, squared = 0, inside = 0, width = 0;
    /** 0 no forecast or no count, 1 inside the range, 2 below it, 3 above it */
    const result = new Uint8Array(to - from);
    for (let i = from; i < to; i++) {
      const y = this.actual(i);
      const f = this.forecast(i, model);
      if (y === null || f.status === "unavailable") continue;
      n++;
      absolute += Math.abs(f.forecast - y);
      squared += (f.forecast - y) ** 2;
      width += f.high - f.low;
      result[i - from] = y < f.low ? 2 : y > f.high ? 3 : 1;
      if (result[i - from] === 1) inside++;
    }
    return { n, mae: absolute / n, rmse: Math.sqrt(squared / n), coverage: inside / n, width: width / n, result };
  }
}

/**
 * CO2e scenario, as in deeptraffic/carbon.py: kg by vehicle type.
 * @param {any} carbon @param {Record<string, number>} counts @param {number} km
 */
export function scenario(carbon, counts, km) {
  /** @type {Record<string, number>} */
  const kg = {};
  for (const [kind, n] of Object.entries(counts)) kg[kind] = (n * km * gramsPerKm(carbon, kind)) / 1000;
  return kg;
}

/** @param {any} carbon @param {string} kind */
export function gramsPerKm(carbon, kind) {
  return carbon.factors[kind].reduce((/** @type {number} */ s, /** @type {number} */ g, /** @type {number} */ i) => s + g * carbon.gwp[i], 0);
}
