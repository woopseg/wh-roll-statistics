import test from "node:test";
import assert from "node:assert/strict";
import { rollKind, rollValue, isImpmalReroll, opposedFromMessage, opposedEntries } from "../scripts/extract.mjs";

const authors = { A1: "alice", D1: "bob", A2: "alice2" };
const lookup = (id) => authors[id];
const messages = {
  A1: { type: "test", system: { result: { roll: 23 } } },
  D1: { type: "test", system: { testData: { result: { roll: 71 } } } },
  A2: { type: "test", system: { result: { roll: 42 } } }
};
const getMessage = (id) => messages[id];

test("rollKind", () => {
  assert.equal(rollKind({ type: "test" }), "test");
  assert.equal(rollKind({ type: "test5e" }), "test");
  assert.equal(rollKind({ type: "base", rolls: [{}] }), null);
  assert.equal(rollKind({ type: "base", rolls: [{}] }, { countPlain: true }), "plain");
  assert.equal(rollKind({ type: "base", rolls: [] }, { countPlain: true }), null);
  assert.equal(rollKind({ type: "opposed", rolls: [{}] }, { countPlain: true }), null);
});

test("isImpmalReroll: only a changed roll value counts", () => {
  assert.equal(isImpmalReroll(42, { system: { result: { roll: 17 } } }), true);
  assert.equal(isImpmalReroll(42, { system: { result: { roll: 42 } } }), false); // add SL / modify keep the roll
  assert.equal(isImpmalReroll(42, { content: "x" }), false);
  assert.equal(isImpmalReroll(42, { "system.result.roll": 9 }), true);
});

test("ImpMal opposed: both sides attributed; unopposed and ties skipped", () => {
  const msg = { id: "O1", system: { attackerMessageId: "A1", defenderMessageId: "D1", result: { winner: "defender" } } };
  const o = opposedFromMessage("impmal", msg, lookup, getMessage);
  assert.deepEqual(opposedEntries(o).map((e) => [e.userId, e.won, e.roll]), [["alice", false, 23], ["bob", true, 71]]);
  assert.equal(opposedFromMessage("impmal", { ...msg, system: { ...msg.system, unopposed: true } }, lookup), null);
  assert.equal(opposedFromMessage("impmal", { ...msg, system: { ...msg.system, result: { winner: "" } } }, lookup), null);
  assert.equal(opposedFromMessage("impmal", { ...msg, system: { ...msg.system, defenderMessageId: "" } }, lookup), null);
});

test("WFRP4e opposed: keyed by handler so recalculation replaces; unopposed defender ignored", () => {
  const mk = (id, att, winner, def = { messageId: "D1" }) => ({ id, system: { handlerId: "H1", opposedTestData: { opposeResult: { winner }, attackerTestData: { context: { messageId: att } }, defenderTestData: { context: def } } } });
  const first = opposedFromMessage("wfrp4e", mk("R1", "A1", "defender"), lookup, getMessage);
  const second = opposedFromMessage("wfrp4e", mk("R2", "A2", "attacker"), lookup, getMessage);
  assert.equal(first.key, second.key);
  assert.deepEqual(opposedEntries(second).map((e) => [e.userId, e.key, e.won]), [["alice2", "w:H1:a", true], ["bob", "w:H1:d", false]]);
  const un = opposedFromMessage("wfrp4e", mk("R3", "A1", "attacker", { unopposed: true }), lookup, getMessage);
  assert.deepEqual(opposedEntries(un).map((e) => e.userId), ["alice"]);
  assert.equal(opposedFromMessage("wfrp4e", { id: "x", system: {} }, lookup), null);
});

test("a player opposing themselves gets two distinct entries", () => {
  const o = { key: "i:O", winner: "attacker", attackerUser: "u", defenderUser: "u" };
  const e = opposedEntries(o);
  assert.equal(new Set(e.map((x) => x.key)).size, 2);
});

test("rollValue reads the d100 from both systems and ignores plain rolls", () => {
  assert.equal(rollValue({ type: "test", system: { result: { roll: 37 } } }), 37);
  assert.equal(rollValue({ type: "test", system: { testData: { result: { roll: 64 } } } }), 64);
  assert.equal(rollValue({ type: "test5e", system: { testData: { result: { roll: 5 } } } }), 5);
  assert.equal(rollValue({ type: "base", rolls: [{}] }), null);
  assert.equal(rollValue({ type: "test", system: {} }), null);
});


test("rollValue safely ignores a missing referenced test message", () => {
  assert.equal(rollValue(undefined), null);
  assert.equal(rollValue(null), null);
  const opposed = {
    id: "W-MISSING",
    system: {
      handlerId: "H-MISSING",
      opposedTestData: {
        opposeResult: { winner: "attacker" },
        attackerTestData: { context: { messageId: "MISSING-A" } },
        defenderTestData: { context: { messageId: "MISSING-D" } }
      }
    }
  };
  const result = opposedFromMessage("wfrp4e", opposed, (id) => `user-${id}`, () => undefined);
  assert.deepEqual(opposedEntries(result).map((entry) => entry.roll), [null, null]);
});
