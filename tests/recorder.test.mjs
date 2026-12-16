// Integration test of the recorder with minimal Foundry stubs. Run: node --test tests/recorder.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const hooks = {};
globalThis.Hooks = { on: (n, f) => (hooks[n] ??= []).push(f), once() {} };
const fire = (n, ...a) => (hooks[n] ?? []).forEach((f) => f(...a));

function makeUser(id, isGM = false) {
  const flags = {};
  return { id, isGM, isSelf: false, flags, getFlag: (m, k) => flags[`${m}.${k}`], update: async (d) => { for (const [p, v] of Object.entries(d)) flags[p.replace(/^flags\./, "")] = v; } };
}
const alice = makeUser("alice"), bob = makeUser("bob"), gm = makeUser("gm", true);
const messages = new Map();
const settings = { countPlain: false };
globalThis.game = {
  system: { id: "impmal" }, user: alice,
  users: Object.assign([alice, bob, gm], { get: (id) => [alice, bob, gm].find((u) => u.id === id) }),
  messages: Object.assign([], { get: (id) => messages.get(id) }),
  settings: { get: (m, k) => settings[k] }
};
alice.isSelf = true;
const { registerRecorder } = await import("../scripts/recorder.mjs");
const { readStats } = await import("../scripts/store.mjs");
const { summarize } = await import("../scripts/stats.mjs");
registerRecorder();
const flush = () => new Promise((r) => setTimeout(r, 5));
const msg = (id, author, extra = {}) => { const m = { id, author, timestamp: Date.now(), type: "test", rolls: [{}], system: { result: { roll: 40 } }, ...extra }; messages.set(id, m); return m; };

test("a test message created by me counts once; someone else's creation is ignored", async () => {
  const m = msg("T1", alice);
  fire("createChatMessage", m, {}, "alice");
  fire("createChatMessage", msg("T2", bob), {}, "bob"); // seen on alice's client too, must not count for alice
  await flush();
  assert.equal(readStats(alice).r.t, 1);
  assert.equal(readStats(bob).r.t, 0); // alice's client cannot write bob; bob's own client does
});

test("ImpMal reroll counts only when the d100 changes", async () => {
  const m = msg("T3", alice);
  fire("preUpdateChatMessage", m, { system: { result: { roll: 40 } } }); // add SL / modify
  fire("preUpdateChatMessage", m, { system: { result: { roll: 77 } } }); // reroll
  await flush();
  assert.equal(readStats(alice).r.t, 2); // T1 + the reroll
});

test("ImpMal opposed: my side recorded once, recalculation replaces it", async () => {
  msg("A1", alice); msg("D1", bob);
  const opp = { id: "O1", type: "opposed", timestamp: Date.now(), system: { attackerMessageId: "A1", defenderMessageId: "D1", result: { winner: "defender" } } };
  fire("createChatMessage", opp, {}, "bob");
  await flush();
  let s = summarize(readStats(alice), Math.floor(Date.now() / 1000), 24);
  assert.deepEqual([s.oppWon, s.oppTotal], [0, 1]);
  opp.system.result.winner = "attacker"; // attacker rerolled and now wins
  fire("updateChatMessage", opp);
  await flush();
  s = summarize(readStats(alice), Math.floor(Date.now() / 1000), 24);
  assert.deepEqual([s.oppWon, s.oppTotal], [1, 1]);
  assert.equal(readStats(bob).o.t + Object.keys(readStats(bob).o.e).length, 0); // bob's own client records bob
});

test("plain chat rolls only count when enabled", async () => {
  const before = readStats(alice).r.t;
  const m = msg("P1", alice, { type: "base" });
  fire("createChatMessage", m, {}, "alice"); await flush();
  assert.equal(readStats(alice).r.t, before);
  settings.countPlain = true;
  fire("createChatMessage", msg("P2", alice, { type: "base" }), {}, "alice"); await flush();
  assert.equal(readStats(alice).r.t, before + 1);
});

test("roll values are stored: created test and reroll", async () => {
  const st = readStats(alice);
  // T1 was created with roll 40, T3's reroll recorded 77 (see earlier tests)
  assert.equal(st.r.n, 2);
  assert.equal(st.r.s, 117);
});
