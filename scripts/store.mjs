import { emptyStats, parseStats, serializeStats, addRoll, setOpposed } from "./stats.mjs";

export const MODULE_ID = "wh-roll-statistics";
const FLAG = "stats";

/** Stored as a JSON string so that every save replaces the whole value (flag objects are merged, not replaced). */
export const readStats = (user) => parseStats(user.getFlag(MODULE_ID, FLAG));

const canWrite = (user) => !!user && (user.isSelf || game.user.isGM);

// All writes go through one queue: read-modify-write must not interleave.
let queue = Promise.resolve();

function mutate(userId, change) {
  queue = queue
    .then(async () => {
      const user = game.users.get(userId);
      if (!canWrite(user)) return;
      const stats = readStats(user);
      change(stats);
      await user.update({ [`flags.${MODULE_ID}.${FLAG}`]: serializeStats(stats) });
    })
    .catch((err) => console.error(`${MODULE_ID} | could not save statistics`, err));
  return queue;
}

export const recordRoll = (userId, tsSec, value = null) => mutate(userId, (s) => addRoll(s, tsSec, value));
export const recordOpposed = (userId, key, tsSec, won, roll = null) => mutate(userId, (s) => setOpposed(s, key, tsSec, won, roll));

/** GM only: replaces every user's statistics with the given map { userId: stats }. */
export async function writeAll(statsByUser) {
  for (const user of game.users) {
    const stats = statsByUser.get(user.id) ?? emptyStats();
    await user.update({ [`flags.${MODULE_ID}.${FLAG}`]: serializeStats(stats) });
  }
}

export const rawStats = (user) => user.getFlag(MODULE_ID, FLAG);
