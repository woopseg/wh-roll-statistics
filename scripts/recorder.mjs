import { MODULE_ID, recordRoll, recordOpposed, writeAll } from "./store.mjs";
import { rollKind, rollValue, isImpmalReroll, opposedFromMessage, opposedEntries } from "./extract.mjs";
import { emptyStats, addRoll, setOpposed } from "./stats.mjs";

const SUPPORTED = ["wfrp4e", "impmal"];
const tsOf = (message) => Math.floor((message.timestamp ?? Date.now()) / 1000);
const authorIdOf = (messageId) => game.messages.get(messageId)?.author?.id;
const countPlain = () => game.settings.get(MODULE_ID, "countPlain");

/** Each client records only its own user's rolls (players cannot write other users). */
function onOpposed(message) {
  const opposed = opposedFromMessage(game.system.id, message, authorIdOf, (id) => game.messages.get(id));
  if (!opposed) return;
  for (const entry of opposedEntries(opposed)) {
    if (entry.userId === game.user.id) recordOpposed(entry.userId, entry.key, tsOf(message), entry.won, entry.roll);
  }
}

export function registerRecorder() {
  if (!SUPPORTED.includes(game.system.id)) return;

  Hooks.on("createChatMessage", (message, options, userId) => {
    if (message.type === "opposed") return onOpposed(message);
    // Only the client that created the message counts it, otherwise every client would.
    if (userId !== game.user.id || !rollKind(message, { countPlain: countPlain() })) return;
    recordRoll(message.author?.id ?? userId, tsOf(message), rollValue(message));
  });

  Hooks.on("updateChatMessage", (message) => {
    if (message.type === "opposed") onOpposed(message);
  });

  // ImpMal rerolls edit the same message. preUpdate still holds the old roll and runs only on the updating client.
  if (game.system.id === "impmal") {
    Hooks.on("preUpdateChatMessage", (message, changes) => {
      if (message.type !== "test" || !isImpmalReroll(message.system?.result?.roll, changes)) return;
      const authorId = message.author?.id;
      const newRoll = changes?.system?.result?.roll ?? changes?.["system.result.roll"];
      if (authorId === game.user.id || (game.user.isGM && authorId)) recordRoll(authorId, Math.floor(Date.now() / 1000), newRoll);
    });
  }
}

/** GM only: rebuilds every user's statistics from the chat log. Rolls and opposed tests that were deleted from chat are lost. */
export async function rebuildFromChat() {
  const fresh = new Map(game.users.map((u) => [u.id, emptyStats()]));
  const messages = [...game.messages].sort((a, b) => a.timestamp - b.timestamp);
  for (const message of messages) {
    if (message.type === "opposed") {
      const opposed = opposedFromMessage(game.system.id, message, authorIdOf, (id) => game.messages.get(id));
      if (!opposed) continue;
      for (const e of opposedEntries(opposed)) {
        const stats = fresh.get(e.userId);
        if (stats) setOpposed(stats, e.key, tsOf(message), e.won, e.roll);
      }
    } else if (rollKind(message, { countPlain: countPlain() })) {
      const stats = fresh.get(message.author?.id);
      if (stats) addRoll(stats, tsOf(message), rollValue(message));
    }
  }
  await writeAll(fresh);
  return messages.length;
}

export const resetAll = () => writeAll(new Map());
