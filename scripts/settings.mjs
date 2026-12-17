import { MODULE_ID, SPEED_MULTIPLIERS, THEMES } from "./constants.mjs";
const choices = (pairs) => Object.fromEntries(pairs.map(([v, k]) => [v, "DICE2D.Choices." + k]));
const definitions = {
  worldTheme: { scope: "world", type: String, default: "city-noir", choices: choices([["city-noir","CityNoir"],["arcane-parchment","ArcaneParchment"]]) },
  enabled: { scope: "client", type: Boolean, default: true },
  theme: { scope: "client", type: String, default: "world", choices: choices([["world","WorldDefault"],["city-noir","CityNoir"],["arcane-parchment","ArcaneParchment"]]) },
  displayMode: { scope: "client", type: String, default: "stage", choices: choices([["stage","StageMode"],["compact","CompactMode"]]) },
  animationSpeed: { scope: "client", type: String, default: "normal", choices: choices([["fast","SpeedFast"],["normal","SpeedNormal"],["dramatic","SpeedDramatic"]]) },
  holdDuration: { scope: "client", type: Number, range: { min: 600, max: 4000, step: 200 }, default: 1500 },
  soundEnabled: { scope: "client", type: Boolean, default: true },
  soundVolume: { scope: "client", type: Number, range: { min: 0, max: 1, step: 0.05 }, default: 0.55 },
  blindRollMode: { scope: "client", type: String, default: "mystery", choices: choices([["mystery","BlindMystery"],["hidden","BlindHidden"]]) },
  showChatReplayButton: { scope: "client", type: Boolean, default: true },
  clickThrough: { scope: "client", type: Boolean, default: false }
};
export const DEFAULTS = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([key, def]) => [key, def.default])));
export function registerSettings(studioClass) {
  for (const [key, def] of Object.entries(definitions)) game.settings.register(MODULE_ID, key, {
    name: "DICE2D.Settings." + key + ".Name", hint: "DICE2D.Settings." + key + ".Hint", config: true, ...def
  });
  game.settings.registerMenu(MODULE_ID, "studioMenu", {
    name: "DICE2D.Studio.Title", label: "DICE2D.Studio.Open", hint: "DICE2D.Studio.Hint",
    icon: "fa-solid fa-wand-magic-sparkles", type: studioClass, restricted: false
  });
}
function read(key) {
  try { return globalThis.game?.settings?.get?.(MODULE_ID, key) ?? DEFAULTS[key]; }
  catch { return DEFAULTS[key]; }
}
export function getClientConfig() {
  const worldTheme = THEMES[read("worldTheme")] ? read("worldTheme") : "city-noir";
  const themeSetting = read("theme");
  const theme = themeSetting === "world" || !themeSetting ? worldTheme : (THEMES[themeSetting] ? themeSetting : "city-noir");
  const displayMode = ["stage","compact"].includes(read("displayMode")) ? read("displayMode") : "stage";
  const animationSpeed = SPEED_MULTIPLIERS[read("animationSpeed")] ? read("animationSpeed") : "normal";
  return {
    enabled: Boolean(read("enabled")), theme, themeSetting, worldTheme, displayMode,
    animationSpeed, speedFactor: SPEED_MULTIPLIERS[animationSpeed],
    holdDuration: Math.max(600, Math.min(4000, Number(read("holdDuration")) || 1500)),
    soundEnabled: Boolean(read("soundEnabled")),
    soundVolume: Math.max(0, Math.min(1, Number(read("soundVolume")) || 0)),
    blindRollMode: read("blindRollMode") === "hidden" ? "hidden" : "mystery",
    showChatReplayButton: Boolean(read("showChatReplayButton")), clickThrough: Boolean(read("clickThrough"))
  };
}
