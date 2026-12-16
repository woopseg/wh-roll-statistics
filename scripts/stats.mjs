/**
 * Pure statistics logic (no Foundry globals) so it can be unit-tested in Node.
 *
 * Each user's statistics are one small object, stored as a JSON string in a user flag:
 *   r.t        total rolls ever
 *   r.s / r.n  sum and count of the d100 values of all rolls whose value is known (for the average)
 *   r.a        recent rolls [timestampSeconds, value|null], for the "last N hours" columns
 *   o.t / o.w  opposed tests / won, folded in from old entries
 *   o.e        recent opposed tests: { key: [timestampSeconds, won(1|0)] }
 * Opposed tests are keyed so that a recalculated result replaces the old one instead of counting twice.
 */

export const KEEP_SECONDS = 7 * 24 * 3600; // longest selectable window
export const CAP_RECENT_ROLLS = 5000;
export const CAP_OPPOSED_ENTRIES = 3000;

export const emptyStats = () => ({ r: { t: 0, s: 0, n: 0, a: [] }, o: { t: 0, w: 0, s: 0, n: 0, e: {} } });

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Accepts a JSON string, an object or garbage; always returns a well-formed stats object. */
export function parseStats(raw) {
  const out = emptyStats();
  let s = raw;
  if (typeof raw === "string") {
    try {
      s = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (!s || typeof s !== "object") return out;
  out.r.t = num(s.r?.t);
  out.r.s = num(s.r?.s);
  out.r.n = num(s.r?.n);
  // Entries are [ts, value|null]; plain numbers (timestamps only) are accepted too.
  out.r.a = (Array.isArray(s.r?.a) ? s.r.a : [])
    .map((e) => (Array.isArray(e) ? e : [e, null]))
    .filter((e) => Number.isFinite(e[0]))
    .map((e) => [e[0], Number.isFinite(e[1]) ? e[1] : null]);
  out.o.t = num(s.o?.t);
  out.o.w = num(s.o?.w);
  out.o.s = num(s.o?.s);
  out.o.n = num(s.o?.n);
  if (s.o?.e && typeof s.o.e === "object") {
    for (const [k, v] of Object.entries(s.o.e)) {
      if (Array.isArray(v) && Number.isFinite(v[0])) out.o.e[k] = [v[0], v[1] ? 1 : 0, Number.isFinite(v[2]) ? v[2] : null];
    }
  }
  return out;
}

export const serializeStats = (stats) => JSON.stringify(stats);

/** Counts one roll made at `ts` (seconds). `value` is the d100 result when known (null for plain dice rolls). */
export function addRoll(stats, ts, value = null) {
  const v = Number.isFinite(value) ? value : null;
  stats.r.t += 1;
  if (v !== null) {
    stats.r.s += v;
    stats.r.n += 1;
  }
  stats.r.a.push([ts, v]);
  const newest = Math.max(...stats.r.a.map((e) => e[0]));
  stats.r.a = stats.r.a.filter((e) => e[0] >= newest - KEEP_SECONDS);
  if (stats.r.a.length > CAP_RECENT_ROLLS) stats.r.a = stats.r.a.slice(-CAP_RECENT_ROLLS);
  return stats;
}

/** Records (or replaces) the outcome of one side of an opposed test. */
export function setOpposed(stats, key, ts, won, roll = null) {
  const value = Number.isFinite(roll) ? roll : null;
  stats.o.e[key] = [ts, won ? 1 : 0, value];
  const keys = Object.keys(stats.o.e);
  if (keys.length > CAP_OPPOSED_ENTRIES) {
    const oldest = keys.sort((a, b) => stats.o.e[a][0] - stats.o.e[b][0]).slice(0, keys.length - CAP_OPPOSED_ENTRIES);
    for (const k of oldest) {
      stats.o.t += 1;
      stats.o.w += stats.o.e[k][1];
      if (Number.isFinite(stats.o.e[k][2])) {
        stats.o.s += stats.o.e[k][2];
        stats.o.n += 1;
      }
      delete stats.o.e[k];
    }
  }
  return stats;
}

/** Numbers shown in the table for one user. */
export function summarize(stats, nowSec, windowHours) {
  const cutoff = nowSec - windowHours * 3600;
  const entries = Object.values(stats.o.e);
  const recent = entries.filter(([ts]) => ts >= cutoff);
  const sum = (list) => list.reduce((n, [, w]) => n + w, 0);
  const opposedValues = entries.filter(([, , v]) => Number.isFinite(v));
  const recentRolls = stats.r.a.filter(([ts]) => ts >= cutoff);
  const valued = recentRolls.filter(([, v]) => v !== null);
  const last24h = stats.r.a.filter(([ts]) => ts >= nowSec - 24 * 3600);
  const valued24h = last24h.filter(([, v]) => v !== null);
  return {
    rollsWindow: recentRolls.length,
    rollsTotal: stats.r.t,
    sumTotal: stats.r.s,
    countTotal: stats.r.n,
    sumWindow: valued.reduce((n, [, v]) => n + v, 0),
    countWindow: valued.length,
    sum24h: valued24h.reduce((n, [, v]) => n + v, 0),
    count24h: valued24h.length,
    oppTotal: stats.o.t + entries.length,
    oppWon: stats.o.w + sum(entries),
    oppRollSum: stats.o.s + opposedValues.reduce((n, [, , v]) => n + v, 0),
    oppRollCount: stats.o.n + opposedValues.length,
    oppWindowTotal: recent.length,
    oppWindowWon: sum(recent)
  };
}

const pct = (won, total) => (total ? Math.round((won / total) * 100) : null);
/** Average with one decimal, or null when there is nothing to average. */
const avg = (sum, count) => (count ? Math.round((sum / count) * 10) / 10 : null);

const KEYS = ["rollsWindow", "rollsTotal", "oppTotal", "oppWon", "oppWindowTotal", "oppWindowWon", "sumTotal", "countTotal", "sumWindow", "countWindow", "sum24h", "count24h", "oppRollSum", "oppRollCount"];

/**
 * Table rows for the window.
 * @param {Array<{id,name,color,isGM,characterName,raw}>} users `raw` is the stored flag value
 */
export function buildRows(users, { nowSec, windowHours, includeGM }) {
  const rows = users
    .filter((u) => includeGM || !u.isGM)
    .map((u) => {
      const s = summarize(parseStats(u.raw), nowSec, windowHours);
      return { id: u.id, name: u.name, color: u.color, character: u.characterName ?? "", ...s, oppPct: pct(s.oppWon, s.oppTotal), oppWindowPct: pct(s.oppWindowWon, s.oppWindowTotal), avgTotal: avg(s.sumTotal, s.countTotal), avg24h: avg(s.sum24h, s.count24h), avgWindow: avg(s.sumWindow, s.countWindow), avgOpposed: avg(s.oppRollSum, s.oppRollCount) };
    })
    .sort((a, b) => b.rollsTotal - a.rollsTotal || a.name.localeCompare(b.name));

  const t = rows.reduce(
    (acc, r) => {
      for (const k of KEYS) acc[k] += r[k];
      return acc;
    },
    Object.fromEntries(KEYS.map((k) => [k, 0]))
  );
  return {
    rows,
    totals: { ...t, oppPct: pct(t.oppWon, t.oppTotal), oppWindowPct: pct(t.oppWindowWon, t.oppWindowTotal), avgTotal: avg(t.sumTotal, t.countTotal), avg24h: avg(t.sum24h, t.count24h), avgWindow: avg(t.sumWindow, t.countWindow), avgOpposed: avg(t.oppRollSum, t.oppRollCount) }
  };
}
