import { MODULE_ID, rawStats } from "./store.mjs";
import { buildRows } from "./stats.mjs";
import { rebuildFromChat, resetAll } from "./recorder.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class RollStatsApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "wh-roll-statistics-app",
    classes: ["whs-app"],
    window: { title: "WHRS.Title", icon: "fa-solid fa-dice-d20", resizable: true },
    position: { width: 640, height: "auto" },
    actions: {
      rebuild: RollStatsApp._onRebuild,
      reset: RollStatsApp._onReset
    }
  };

  // Exactly one root element per part, otherwise the window does not open.
  static PARTS = {
    table: { template: `modules/${MODULE_ID}/templates/stats.hbs` }
  };

  async _prepareContext() {
    const windowHours = game.settings.get(MODULE_ID, "windowHours");
    const users = game.users.map((u) => ({
      id: u.id,
      name: u.name,
      color: u.color?.css ?? u.color ?? "",
      isGM: u.isGM,
      characterName: u.character?.name,
      raw: rawStats(u)
    }));
    const { rows, totals } = buildRows(users, {
      nowSec: Math.floor(Date.now() / 1000),
      windowHours,
      includeGM: game.settings.get(MODULE_ID, "includeGM")
    });
    return { rows, totals, windowHours, isGM: game.user.isGM, hasRows: rows.length > 0 };
  }

  static async _onRebuild() {
    const ok = await DialogV2.confirm({
      window: { title: "WHRS.Rebuild.Title" },
      content: `<p>${game.i18n.localize("WHRS.Rebuild.Content")}</p>`
    });
    if (!ok) return;
    const count = await rebuildFromChat();
    ui.notifications.info(game.i18n.format("WHRS.Rebuild.Done", { count }));
  }

  static async _onReset() {
    const ok = await DialogV2.confirm({
      window: { title: "WHRS.Reset.Title" },
      content: `<p>${game.i18n.localize("WHRS.Reset.Content")}</p>`
    });
    if (!ok) return;
    await resetAll();
    ui.notifications.info(game.i18n.localize("WHRS.Reset.Done"));
  }
}

/** Re-renders the open window when anyone's statistics (or the settings) change. */
export function refreshOpenApp() {
  foundry.applications.instances.get(RollStatsApp.DEFAULT_OPTIONS.id)?.render();
}

export function toggleStatsApp() {
  const existing = foundry.applications.instances.get(RollStatsApp.DEFAULT_OPTIONS.id);
  if (existing) return existing.close();
  return new RollStatsApp().render({ force: true });
}
