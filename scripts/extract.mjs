/**
 * Reads roll and opposed-test information out of chat message data.
 * Pure functions: messages are plain objects ({ id, type, timestamp, rolls, system }), authors come from a lookup.
 * Message layouts verified against WFRP4e and ImpMal sources (both use message types "test" and "opposed").
 */

/** "test" for system tests, "plain" for ordinary dice chat rolls (only when enabled), else null. */
export function rollKind(message, { countPlain = false } = {}) {
  if (message.type === "test" || message.type === "test5e") return "test";
  if (countPlain && (message.type === "base" || !message.type) && message.rolls?.length) return "plain";
  return null;
}

/**
 * The d100 result of a system test, or null (plain dice rolls have no comparable value).
 * ImpMal keeps it in system.result.roll, WFRP4e in system.testData.result.roll.
 */
export function rollValue(message) {
  // Opposed chat messages can reference a test message that is no longer
  // present in the chat collection (deleted, unavailable, or not yet loaded).
  if (!message || typeof message !== "object") return null;
  if (message.type !== "test" && message.type !== "test5e") return null;
  const v = message.system?.result?.roll ?? message.system?.testData?.result?.roll;
  return Number.isFinite(v) ? v : null;
}

/**
 * ImpMal rerolls rewrite the same message with a new d100. A different roll value means a new roll.
 * (A reroll that lands on the same number is not detected.)
 */
export function isImpmalReroll(oldRoll, changes) {
  const next = changes?.system?.result?.roll ?? changes?.["system.result.roll"];
  return next !== undefined && oldRoll !== undefined && next !== oldRoll;
}

/**
 * Describes one opposed test result, or null when it has no usable winner.
 * @param {string} systemId "wfrp4e" | "impmal"
 * @param {object} message opposed-type chat message
 * @param {(messageId: string) => string|undefined} getAuthorId id of the user who rolled the given test message
 * @returns {{key: string, winner: "attacker"|"defender", attackerUser?: string, defenderUser?: string}|null}
 */
export function opposedFromMessage(systemId, message, getAuthorId, getMessage = () => undefined) {
  const s = message.system ?? {};

  if (systemId === "impmal") {
    const winner = s.result?.winner;
    if (s.unopposed || !s.attackerMessageId || !s.defenderMessageId) return null;
    if (winner !== "attacker" && winner !== "defender") return null; // empty winner = tie, GM decides
    return {
      key: `i:${message.id}`,
      winner,
      attackerUser: getAuthorId(s.attackerMessageId),
      defenderUser: getAuthorId(s.defenderMessageId),
      attackerRoll: rollValue(getMessage(s.attackerMessageId)),
      defenderRoll: rollValue(getMessage(s.defenderMessageId))
    };
  }

  if (systemId === "wfrp4e") {
    const data = s.opposedTestData;
    const winner = data?.opposeResult?.winner;
    if (winner !== "attacker" && winner !== "defender") return null;
    const attacker = data.attackerTestData?.context;
    const defender = data.defenderTestData?.context;
    return {
      key: `w:${s.handlerId || message.id}`, // WFRP4e posts a new result message on every recalculation
      winner,
      attackerUser: attacker?.messageId ? getAuthorId(attacker.messageId) : undefined,
      defenderUser: defender?.unopposed || !defender?.messageId ? undefined : getAuthorId(defender.messageId),
      attackerRoll: attacker?.messageId ? rollValue(getMessage(attacker.messageId)) : null,
      defenderRoll: defender?.unopposed || !defender?.messageId ? null : rollValue(getMessage(defender.messageId))
    };
  }
  return null;
}

/** The (user, side) pairs an opposed result counts for. Each side gets its own key so a player opposing themselves counts twice. */
export function opposedEntries(opposed) {
  const out = [];
  if (opposed.attackerUser) out.push({ userId: opposed.attackerUser, key: `${opposed.key}:a`, won: opposed.winner === "attacker", roll: opposed.attackerRoll ?? null });
  if (opposed.defenderUser) out.push({ userId: opposed.defenderUser, key: `${opposed.key}:d`, won: opposed.winner === "defender", roll: opposed.defenderRoll ?? null });
  return out;
}
