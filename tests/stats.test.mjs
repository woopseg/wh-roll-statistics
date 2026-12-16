// Run with: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { emptyStats, parseStats, serializeStats, addRoll, setOpposed, summarize, buildRows, KEEP_SECONDS, CAP_OPPOSED_ENTRIES } from "../scripts/stats.mjs";

const NOW = 1_800_000_000;
const H = 3600;

test("parseStats survives garbage and round-trips", () => {
  assert.deepEqual(parseStats(undefined), emptyStats());
  assert.deepEqual(parseStats("{broken"), emptyStats());
  assert.deepEqual(parseStats('{"r":{"t":"x","a":[1,"a",[2,50]]},"o":{"e":{"k":[5,true],"bad":3}}}').r, { t: 0, s: 0, n: 0, a: [[1, null], [2, 50]] });
  const s = emptyStats();
  addRoll(s, NOW);
  setOpposed(s, "k", NOW, true);
  assert.deepEqual(parseStats(serializeStats(s)), s);
});

test("rolls: window counts only recent, total counts all", () => {
  const s = emptyStats();
  addRoll(s, NOW - 30 * H); // outside 24h
  addRoll(s, NOW - 2 * H);
  addRoll(s, NOW - 1);
  const sum = summarize(s, NOW, 24);
  assert.equal(sum.rollsTotal, 3);
  assert.equal(sum.rollsWindow, 2);
  assert.equal(summarize(s, NOW, 48).rollsWindow, 3);
});

test("old timestamps are pruned but the total keeps them", () => {
  const s = emptyStats();
  addRoll(s, NOW - KEEP_SECONDS - 10 * H);
  addRoll(s, NOW);
  assert.equal(s.r.t, 2);
  assert.equal(s.r.a.length, 1);
});

test("opposed: a recalculated result replaces the old one", () => {
  const s = emptyStats();
  setOpposed(s, "w:h1:a", NOW - H, false);
  setOpposed(s, "w:h1:a", NOW, true); // attacker rerolled and won
  setOpposed(s, "i:m2:d", NOW, false);
  const sum = summarize(s, NOW, 24);
  assert.equal(sum.oppTotal, 2);
  assert.equal(sum.oppWon, 1);
});

test("opposed: overflow folds the oldest entries into totals without losing them", () => {
  const s = emptyStats();
  for (let i = 0; i < CAP_OPPOSED_ENTRIES + 5; i++) setOpposed(s, `k${i}`, NOW - 100000 + i, i % 2 === 0);
  assert.equal(Object.keys(s.o.e).length, CAP_OPPOSED_ENTRIES);
  const sum = summarize(s, NOW, 24);
  assert.equal(sum.oppTotal, CAP_OPPOSED_ENTRIES + 5);
  assert.equal(sum.oppWon, Math.ceil((CAP_OPPOSED_ENTRIES + 5) / 2));
});

test("buildRows: hides GM unless asked, sorts by total, computes percents and totals", () => {
  const a = emptyStats(); addRoll(a, NOW); addRoll(a, NOW - 40 * H); setOpposed(a, "x", NOW, true); setOpposed(a, "y", NOW - 40 * H, false);
  const b = emptyStats(); addRoll(b, NOW);
  const users = [
    { id: "b", name: "Bea", isGM: false, raw: serializeStats(b) },
    { id: "a", name: "Al", isGM: false, characterName: "Hero", raw: serializeStats(a) },
    { id: "g", name: "GM", isGM: true, raw: undefined }
  ];
  const { rows, totals } = buildRows(users, { nowSec: NOW, windowHours: 24, includeGM: false });
  assert.deepEqual(rows.map((r) => r.id), ["a", "b"]);
  assert.equal(rows[0].rollsWindow, 1);
  assert.equal(rows[0].rollsTotal, 2);
  assert.equal(rows[0].oppPct, 50);
  assert.equal(rows[0].oppWindowPct, 100);
  assert.equal(rows[1].oppPct, null);
  assert.equal(totals.rollsTotal, 3);
  assert.equal(totals.oppPct, 50);
  assert.equal(buildRows(users, { nowSec: NOW, windowHours: 24, includeGM: true }).rows.length, 3);
});

test("average roll: all time and recent window, ignoring rolls without a value", () => {
  const s = emptyStats();
  addRoll(s, NOW - 30 * H, 90); // old
  addRoll(s, NOW - 2 * H, 20);
  addRoll(s, NOW - 1, 41);
  addRoll(s, NOW - 1, null); // plain roll: counted, but has no d100 value
  const sum = summarize(s, NOW, 24);
  assert.equal(sum.rollsTotal, 4);
  assert.equal(sum.countTotal, 3);
  const row = buildRows([{ id: "a", name: "Al", raw: serializeStats(s) }], { nowSec: NOW, windowHours: 24, includeGM: false });
  assert.equal(row.rows[0].avgTotal, 50.3); // (90+20+41)/3
  assert.equal(row.rows[0].avgWindow, 30.5); // (20+41)/2
  assert.equal(row.totals.avgTotal, 50.3);
});

test("average is null when no valued rolls exist", () => {
  const s = emptyStats(); addRoll(s, NOW);
  assert.equal(buildRows([{ id: "a", name: "A", raw: serializeStats(s) }], { nowSec: NOW, windowHours: 24, includeGM: false }).rows[0].avgTotal, null);
});

test("old stored format (plain timestamps) still loads and counts in the window", () => {
  const s = parseStats('{"r":{"t":2,"a":[' + (NOW - 5) + "," + (NOW - 50 * H) + ']}}');
  assert.equal(summarize(s, NOW, 24).rollsWindow, 1);
});


test("average over the last 24 hours is separate from the configurable roll-count window", () => {
  const s = emptyStats();
  addRoll(s, NOW - 30 * H, 90);
  addRoll(s, NOW - 20 * H, 30);
  addRoll(s, NOW - 2 * H, 10);
  const result = buildRows([{ id: "a", name: "A", raw: serializeStats(s) }], {
    nowSec: NOW, windowHours: 48, includeGM: false
  });
  assert.equal(result.rows[0].avg24h, 20);
  assert.equal(result.rows[0].avgTotal, 43.3);
  assert.equal(result.totals.avg24h, 20);
  assert.equal(result.totals.avgTotal, 43.3);
});

test("opposed average uses only d100 rolls from opposed tests", () => {
  const s = emptyStats();
  setOpposed(s, "opp-a", NOW, true, 20);
  setOpposed(s, "opp-b", NOW, false, 60);
  setOpposed(s, "opp-c", NOW, true, null);
  addRoll(s, NOW, 99); // ordinary test must not affect opposed average
  const result = buildRows([{ id: "a", name: "A", raw: serializeStats(s) }], {
    nowSec: NOW, windowHours: 24, includeGM: false
  });
  assert.equal(result.rows[0].avgOpposed, 40);
  assert.equal(result.totals.avgOpposed, 40);
});

test("opposed average survives compaction of old opposed entries", () => {
  const s = emptyStats();
  for (let i = 0; i < CAP_OPPOSED_ENTRIES + 1; i++) {
    setOpposed(s, `opp-${i}`, NOW - i, i % 2 === 0, 40);
  }
  assert.equal(s.o.n, 1);
  assert.equal(s.o.s, 40);
  assert.equal(summarize(s, NOW, 24).oppRollCount, CAP_OPPOSED_ENTRIES + 1);
});
