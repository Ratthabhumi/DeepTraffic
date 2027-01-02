// The live camera line: what the counter last published. No page code, so tests run in Node.

/** @typedef {{hour: string, vehicles_per_hour: number | null, standard_error: number | null, seen_s: number, finished: boolean, enough: boolean}} Hour */
/** @typedef {{hour: string, issued: string, vehicles_per_hour: number, method: string}} Issued */
/** @typedef {{updated: string, camera: string, km_from_kmitl: number, hours: Hour[], forecasts: Issued[], scored: number, mean_abs_error: number | null, last_video?: string | null, min_buri?: Feed, backup?: Feed}} Feed */

/** Written by scripts/live/next_hour.py on the counting computer. */
export const FEED = "https://raw.githubusercontent.com/Ratthabhumi/DeepTraffic/live-data/live.json";
export const FRESH_MINUTES = 20;

/** The hour name in Bangkok, such as 2026-12-25T16. @param {number} ms */
const hourName = (ms) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 13);

/** The cameras in the file, nearest to KMITL first, each with its own road, hours and forecasts. @param {Feed} feed @returns {Feed[]} */
export const cameras = (feed) => [feed, feed.min_buri, feed.backup].filter((c) => c !== undefined);

/** The camera to open first: the first one that is counting now. @param {Feed} feed @param {number} now */
export const openWith = (feed, now) => (cameras(feed).find((c) => state(c, now).live) ?? feed).camera;

/** What to show now. An old file or a camera without new video is never called live, and an hour with too little video has no number. @param {Feed} feed @param {number} now */
export function state(feed, now) {
  const old = Math.min(Date.parse(feed.updated), Date.parse(feed.last_video ?? feed.updated));
  const minutes = Math.max(0, (now - old) / 60e3), live = minutes <= FRESH_MINUTES;
  const done = feed.hours.filter((h) => h.finished), last = [...done].reverse().find((h) => h.enough) ?? null;
  const next = feed.forecasts.find((f) => f.hour === hourName(now)) ?? null;
  const rows = done.slice(-24).map((h) => ({ hour: h.hour, seen: h.seen_s, counted: h.enough ? h.vehicles_per_hour : null, error: h.enough ? h.standard_error : null, forecast: feed.forecasts.find((f) => f.hour === h.hour)?.vehicles_per_hour ?? null }));
  return { live, minutes: Math.round(minutes), last, next: live ? next : null, rows };
}
