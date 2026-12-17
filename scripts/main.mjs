import { MODULE_ID, SOCKET_NAME } from "./constants.mjs";
import { registerSettings, getClientConfig } from "./settings.mjs";
import { extractRollPresentation } from "./roll-parser.mjs";
import { Dice2DAnimator } from "./animator.mjs";
import { DiceStudioApp } from "./preview-app.mjs";

let animator;
const animatedRollCounts = new Map();
function rememberCount(id, count) {
  if (!id) return;
  animatedRollCounts.set(id, count);
  if (animatedRollCounts.size > 200) animatedRollCounts.delete(animatedRollCounts.keys().next().value);
}
function ensureAnimator() {
  if (typeof document === "undefined") return null;
  animator ??= new Dice2DAnimator();
  return animator;
}
function visiblePresentation(message, overrides = {}) {
  if (message?.isContentVisible) return extractRollPresentation(message, overrides);
  const config = getClientConfig();
  if (message?.blind && message?.isAuthor && config.blindRollMode === "mystery" &&
    (overrides.rollsOverride?.length || message.rolls?.length)) {
    return extractRollPresentation(message, { mystery: true });
  }
  return null;
}
function playMessage(message, overrides = {}) {
  const config = getClientConfig();
  if (!config.enabled) return;
  const presentation = visiblePresentation(message, overrides);
  if (presentation) ensureAnimator()?.play(presentation, config);
}
function playRoll(source, options = {}) {
  const config = { ...getClientConfig(), ...(options.configOverrides || {}) };
  if (!config.enabled) return null;
  const presentation = extractRollPresentation(source, { mystery: options.mystery === true,
    maxDice: options.maxDice });
  if (!presentation) return null;
  ensureAnimator()?.play(presentation, config);
  if (options.broadcast && !source?.blind && !(source?.whisper?.length) && !presentation.isMystery) {
    game.socket?.emit?.(SOCKET_NAME, { sender: game.user?.id, presentation });
  }
  return presentation;
}
function presetRoll(name) {
  const die = (faces, results, modifiers = []) => ({ faces, denomination: String(faces),
    results: results.map(([result, active]) => ({ result, active })), modifiers });
  const normal = { formula: "1d20+5", total: 18, dice: [die(20, [[13, true]])] };
  const adv = { formula: "2d20kh1+7", total: 27, options: { advantageMode: 1 },
    isCritical: true, dice: [die(20, [[6, false], [20, true]], ["kh1"])] };
  const disadv = { formula: "2d20kl1+3", total: 4, options: { advantageMode: -1 },
    isFumble: true, dice: [die(20, [[17, false], [1, true]], ["kl1"])] };
  const pool = { formula: "1d4+2d6+1d8+1d10+1d12", total: 32,
    dice: [die(4, [[3, true]]), die(6, [[4, true], [5, true]]),
      die(8, [[6, true]]), die(10, [[7, true]]), die(12, [[7, true]])] };
  const percentile = { formula: "1d100", total: 7, dice: [die(100, [[7, true]])] };
  return { normal, "adv-crit": adv, "disadv-fumble": disadv, pool, d100: percentile }[name] || normal;
}
function preview(preset = "normal", configOverrides = {}) {
  const roll = presetRoll(preset);
  const source = {
    rolls: [roll], speakerName: game.i18n.localize("DICE2D.Studio.PreviewSpeaker"),
    flavor: game.i18n.localize("DICE2D.Studio.PreviewFlavor")
  };
  const config = { ...getClientConfig(), ...configOverrides, enabled: true };
  const presentation = extractRollPresentation(source);
  ensureAnimator()?.play(presentation, config);
  return presentation;
}
function skipAll() { ensureAnimator()?.skipAll(); }
function openStudio() { return new DiceStudioApp().render({ force: true }); }

Hooks.once("init", () => {
  registerSettings(DiceStudioApp);
  const api = { playRoll, preview, skipAll, openStudio, extractRollPresentation, getConfig: getClientConfig };
  game.dice2d = api;
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = api;
});
Hooks.once("ready", () => {
  ensureAnimator();
  game.socket?.on?.(SOCKET_NAME, (payload) => {
    if (payload?.sender === game.user?.id || !getClientConfig().enabled) return;
    if (!payload?.presentation || !Array.isArray(payload.presentation.dice)) return;
    ensureAnimator()?.play(payload.presentation, getClientConfig());
  });
});
Hooks.on("createChatMessage", (message, options) => {
  if (!game.ready || !getClientConfig().enabled || options?.dice2dSkip ||
    message.getFlag?.(MODULE_ID, "skip") || !message.rolls?.length) return;
  const presentation = visiblePresentation(message);
  if (!presentation) return;
  rememberCount(message.id, message.rolls.length);
  ensureAnimator()?.play(presentation, getClientConfig());
});
Hooks.on("updateChatMessage", (message, changed, options) => {
  if (!game.ready || !getClientConfig().enabled || options?.dice2dSkip ||
    message.getFlag?.(MODULE_ID, "skip") || !("rolls" in (changed ?? {}))) return;
  const previous = animatedRollCounts.get(message.id) ?? 0;
  const current = message.rolls?.length ?? 0;
  if (current <= previous) return;
  const presentation = visiblePresentation(message, { rollsOverride: message.rolls.slice(previous) });
  rememberCount(message.id, current);
  if (presentation) ensureAnimator()?.play(presentation, getClientConfig());
});
Hooks.on("renderChatMessageHTML", (message, html) => {
  if (!(html instanceof HTMLElement)) return;
  const config = getClientConfig();
  if (!config.showChatReplayButton || !message.isContentVisible || !message.rolls?.length ||
    html.querySelector(".dice2d-replay-btn")) return;
  const target = html.querySelector(".message-header .message-metadata") ||
    html.querySelector(".message-header");
  if (!target) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "dice2d-replay-btn";
  button.title = game.i18n.localize("DICE2D.Chat.Replay");
  button.setAttribute("aria-label", game.i18n.localize("DICE2D.Chat.ReplayAria"));
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-dice-d20";
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    playMessage(message);
  });
  target.append(button);
});
