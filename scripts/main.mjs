import { MODULE_ID } from "./store.mjs";
import { registerRecorder, rebuildFromChat } from "./recorder.mjs";
import { RollStatsApp, refreshOpenApp, toggleStatsApp } from "./stats-app.mjs";

Hooks.once("init", () => {
  const s = game.settings;

  s.register(MODULE_ID, "windowHours", {
    name: "WHRS.Settings.WindowHours.Name",
    hint: "WHRS.Settings.WindowHours.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 1, max: 168, step: 1 },
    default: 24,
    onChange: refreshOpenApp
  });
  s.register(MODULE_ID, "includeGM", {
    name: "WHRS.Settings.IncludeGM.Name",
    hint: "WHRS.Settings.IncludeGM.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: refreshOpenApp
  });
  s.register(MODULE_ID, "countPlain", {
    name: "WHRS.Settings.CountPlain.Name",
    hint: "WHRS.Settings.CountPlain.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  // Opens the window from Game Settings > Module Settings (players can use it too).
  s.registerMenu(MODULE_ID, "open", {
    name: "WHRS.Settings.Open.Name",
    label: "WHRS.Settings.Open.Label",
    hint: "WHRS.Settings.Open.Hint",
    icon: "fa-solid fa-dice-d20",
    type: RollStatsApp,
    restricted: false
  });

  // Appears under Configure Controls, where the player can rebind it.
  game.keybindings.register(MODULE_ID, "toggle", {
    name: "WHRS.Keybinding.Name",
    hint: "WHRS.Keybinding.Hint",
    editable: [{ key: "KeyR", modifiers: ["Alt"] }],
    restricted: false,
    onDown: () => {
      if (!["wfrp4e", "impmal"].includes(game.system.id)) return false;
      toggleStatsApp();
      return true;
    }
  });
});

Hooks.once("ready", () => {
  const module = game.modules.get(MODULE_ID);
  if (!["wfrp4e", "impmal"].includes(game.system.id)) {
    if (game.user.isGM) ui.notifications.warn(game.i18n.localize("WHRS.UnsupportedSystem"));
    return;
  }
  registerRecorder();
  module.api = { open: toggleStatsApp, rebuildFromChat };
});

// Refresh the open window whenever any user's statistics change.
Hooks.on("updateUser", (user, changes) => {
  if (changes.flags?.[MODULE_ID]) refreshOpenApp();
});

// Scene controls: a button in the Token tools (wrapped so a future layout change cannot break the module).
Hooks.on("getSceneControlButtons", (controls) => {
  try {
    const tokens = controls.tokens;
    if (!tokens || !["wfrp4e", "impmal"].includes(game.system.id)) return;
    tokens.tools[MODULE_ID] = {
      name: MODULE_ID,
      title: "WHRS.Title",
      icon: "fa-solid fa-dice-d20",
      order: Object.keys(tokens.tools).length,
      button: true,
      visible: true,
      onChange: () => toggleStatsApp()
    };
  } catch (err) {
    console.warn(`${MODULE_ID} | could not add scene control button`, err);
  }
});
