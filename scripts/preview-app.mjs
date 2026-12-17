import { MODULE_ID } from "./constants.mjs";
import { DEFAULTS, getClientConfig } from "./settings.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const OPTIONS = {
  theme: [["world","WorldDefault"],["city-noir","CityNoir"],["arcane-parchment","ArcaneParchment"]],
  worldTheme: [["city-noir","CityNoir"],["arcane-parchment","ArcaneParchment"]],
  displayMode: [["stage","StageMode"],["compact","CompactMode"]],
  animationSpeed: [["fast","SpeedFast"],["normal","SpeedNormal"],["dramatic","SpeedDramatic"]],
  blindRollMode: [["mystery","BlindMystery"],["hidden","BlindHidden"]]
};
function selectOptions(key, selected) {
  return OPTIONS[key].map(([value, label]) => ({
    value, label: game.i18n.localize("DICE2D.Choices." + label), selected: value === selected
  }));
}
export class DiceStudioApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "fvtt-2d-dice-studio", classes: ["dice2d-studio"], tag: "form",
    window: { title: "DICE2D.Studio.Title", icon: "fa-solid fa-dice-d20", resizable: true },
    position: { width: 540, height: "auto" },
    form: { handler: this.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      previewNormal: this.#previewNormal, previewAdvCrit: this.#previewAdvCrit,
      previewDisadvFumble: this.#previewDisadvFumble, previewPool: this.#previewPool,
      previewD100: this.#previewD100, resetDefaults: this.#resetDefaults
    }
  };
  static PARTS = {
    main: { template: "modules/fvtt-2d-dice/templates/studio.hbs" }
  };
  async _prepareContext(options) {
    const base = await super._prepareContext(options);
    const config = getClientConfig();
    const settings = {};
    for (const key of Object.keys(DEFAULTS)) {
      try { settings[key] = game.settings.get(MODULE_ID, key); }
      catch { settings[key] = DEFAULTS[key]; }
    }
    return {
      ...base, config, settings, isGM: Boolean(game.user?.isGM),
      themeOptions: selectOptions("theme", settings.theme),
      worldThemeOptions: selectOptions("worldTheme", settings.worldTheme),
      modeOptions: selectOptions("displayMode", settings.displayMode),
      speedOptions: selectOptions("animationSpeed", settings.animationSpeed),
      blindOptions: selectOptions("blindRollMode", settings.blindRollMode)
    };
  }
  static async #onSubmit(event, form, formData) {
    const data = formData.object;
    for (const key of ["theme","displayMode","animationSpeed","holdDuration","soundEnabled",
      "soundVolume","blindRollMode","showChatReplayButton","clickThrough","enabled"]) {
      let value = ["enabled","soundEnabled","showChatReplayButton","clickThrough"].includes(key)
        ? Boolean(data[key]) : data[key];
      if (key === "holdDuration" || key === "soundVolume") {
        const numeric = Number(data[key]);
        const finite = Number.isFinite(numeric) ? numeric : DEFAULTS[key];
        value = key === "holdDuration"
          ? Math.max(600, Math.min(4000, finite))
          : Math.max(0, Math.min(1, finite));
      }
      await game.settings.set(MODULE_ID, key, value);
    }
    if (game.user?.isGM) await game.settings.set(MODULE_ID, "worldTheme", data.worldTheme);
    ui.notifications.info(game.i18n.localize("DICE2D.Studio.Saved"));
    await this.render();
  }
  #formConfig() {
    const form = this.element;
    const value = (name) => form?.elements?.namedItem(name)?.value;
    const checked = (name) => Boolean(form?.elements?.namedItem(name)?.checked);
    const base = getClientConfig();
    const themeSetting = value("theme") || base.themeSetting;
    const worldTheme = value("worldTheme") || base.worldTheme;
    return {
      ...base, theme: themeSetting === "world" ? worldTheme : themeSetting,
      themeSetting, worldTheme,
      displayMode: value("displayMode") || base.displayMode,
      animationSpeed: value("animationSpeed") || base.animationSpeed,
      speedFactor: { fast: 0.68, normal: 1, dramatic: 1.35 }[value("animationSpeed")] ?? base.speedFactor,
      holdDuration: Number(value("holdDuration")) || base.holdDuration,
      soundEnabled: checked("soundEnabled"), soundVolume: Number(value("soundVolume")) || 0,
      clickThrough: checked("clickThrough"), enabled: true
    };
  }
  #playPreset(name) { game.dice2d?.preview(name, this.#formConfig()); }
  static #previewNormal() { this.#playPreset("normal"); }
  static #previewAdvCrit() { this.#playPreset("adv-crit"); }
  static #previewDisadvFumble() { this.#playPreset("disadv-fumble"); }
  static #previewPool() { this.#playPreset("pool"); }
  static #previewD100() { this.#playPreset("d100"); }
  static async #resetDefaults() {
    for (const [key, value] of Object.entries(DEFAULTS)) {
      if (key === "worldTheme" && !game.user?.isGM) continue;
      await game.settings.set(MODULE_ID, key, value);
    }
    ui.notifications.info(game.i18n.localize("DICE2D.Studio.ResetDone"));
    await this.render();
  }
}
