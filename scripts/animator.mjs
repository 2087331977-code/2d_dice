import { getDieSvgPath, getThemeAssets } from "./constants.mjs";
import { DiceSoundFX } from "./sound-fx.mjs";

const localize = (key) => globalThis.game?.i18n?.localize?.("DICE2D." + key) ?? key;
const format = (key, data) => globalThis.game?.i18n?.format?.("DICE2D." + key, data) ?? ("+" + data.count);
function element(tag, className, parent, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  parent?.append(node);
  return node;
}
function image(className, src, parent) {
  const node = element("img", className, parent);
  node.src = src;
  node.alt = "";
  node.draggable = false;
  return node;
}
function randomFace(faces, previous) {
  const max = Math.max(2, Number(faces) || 20);
  let value = 1 + Math.floor(Math.random() * max);
  if (value === previous) value = value % max + 1;
  return value;
}
export class Dice2DAnimator {
  constructor() {
    this.root = document.getElementById("fvtt-2d-dice-root") || element("div", "", document.body);
    this.root.id = "fvtt-2d-dice-root";
    this.stack = this.root.querySelector(".dice2d-stack") || element("div", "dice2d-stack", this.root);
    this.soundFx = new DiceSoundFX();
    this.active = [];
    this.queue = [];
    this.maxStageQueue = 4;
    this.updateLayoutBounds = this.updateLayoutBounds.bind(this);
    window.addEventListener("resize", this.updateLayoutBounds);
    this.resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(this.updateLayoutBounds) : null;
    const sidebar = document.querySelector("#sidebar");
    if (sidebar) this.resizeObserver?.observe(sidebar);
    this.updateLayoutBounds();
  }
  updateLayoutBounds() {
    const sidebar = document.querySelector("#sidebar");
    const rect = sidebar?.getBoundingClientRect();
    const visible = rect && rect.width > 30 && rect.right > window.innerWidth - 100 &&
      !sidebar.classList.contains("collapsed");
    this.root.style.setProperty("--dice2d-sidebar-offset", visible ? Math.ceil(rect.width) + "px" : "0px");
  }
  play(presentation, config) {
    if (!presentation?.dice?.length || !config?.enabled) return;
    const mode = config.displayMode === "compact" ? "compact" : "stage";
    this.root.dataset.theme = config.theme;
    this.root.dataset.mode = mode;
    this.root.dataset.clickThrough = String(Boolean(config.clickThrough));
    this.updateLayoutBounds();
    if (mode === "stage") {
      const current = this.active.find((card) => card.mode === "stage");
      if (current) {
        if (this.queue.length >= this.maxStageQueue) this.queue.shift();
        this.queue.push({ presentation, config: { ...config } });
        if (current.phase === "deal" || current.phase === "spin") current.lock(true);
        current.dismiss();
        return;
      }
    } else {
      const compact = this.active.filter((card) => card.mode === "compact");
      if (compact.length >= 3) compact[0].dismiss();
    }
    const card = this.createCard(presentation, config, mode);
    this.active.push(card);
    card.start();
    return card;
  }
  createCard(presentation, config, mode) {
    const theme = getThemeAssets(config.theme);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const node = element("section", "dice2d-card is-entering", this.stack);
    node.dataset.theme = theme.id;
    node.dataset.mode = mode;
    node.setAttribute("aria-label", localize("Stage.Roll"));
    image("dice2d-plaque-bg", theme.bannerBg, node);
    if (mode === "stage") {
      image("dice2d-endcap dice2d-endcap--left", theme.endcapSvg, node);
      image("dice2d-endcap dice2d-endcap--right", theme.endcapSvg, node);
    }
    const content = element("div", "dice2d-content", node);
    const header = element("header", "dice2d-header", content);
    if (presentation.portrait) {
      const portrait = image("dice2d-portrait", presentation.portrait, header);
      portrait.referrerPolicy = "no-referrer";
    }
    const heading = element("div", "dice2d-heading", header);
    element("span", "dice2d-speaker", heading, presentation.speakerName || localize("Stage.Roll"));
    if (presentation.flavor) element("span", "dice2d-flavor", heading, presentation.flavor);
    if (presentation.isMystery || presentation.advantageState !== "normal") {
      const key = presentation.isMystery ? "Mystery" :
        presentation.advantageState === "advantage" ? "Advantage" : "Disadvantage";
      element("span", "dice2d-badge", header, localize("Stage." + key));
    }
    const row = element("div", "dice2d-dice-row", content);
    const dieNodes = presentation.dice.map((die, index) => {
      const dieNode = element("div", "dice2d-die", row);
      dieNode.dataset.shape = die.shape;
      dieNode.dataset.dieIndex = String(index);
      dieNode.dataset.kept = String(die.kept);
      dieNode.style.setProperty("--dice2d-index", String(index));
      image("dice2d-die-svg", getDieSvgPath(theme.id, die.shape), dieNode);
      const value = element("span", "dice2d-die-value", dieNode, presentation.isMystery ? "?" : "·");
      element("span", "dice2d-die-label", dieNode, die.label);
      element("span", "dice2d-die-slash", dieNode);
      return { node: dieNode, value, die, previous: null };
    });
    if (presentation.hiddenDiceCount > 0) element("span", "dice2d-overflow", row,
      format("Stage.OverflowMore", { count: presentation.hiddenDiceCount }));
    if (presentation.modifierText) element("span", "dice2d-modifier", row, presentation.modifierText);
    const result = element("div", "dice2d-result", content);
    element("span", "dice2d-equals", result, "=");
    element("strong", "dice2d-total-box", result, presentation.isMystery ? "??" : presentation.total);
    const outcome = presentation.isMystery ? "normal" : presentation.outcomeState;
    const effects = [];
    let canvas = null;
    if (outcome === "critical" || outcome === "fumble") {
      effects.push(image("dice2d-seal-raster", outcome === "critical" ? theme.critSealImg : theme.fumbleSealImg, node));
      effects.push(image("dice2d-seal-vector", outcome === "critical" ? theme.critVfxSvg : theme.fumbleVfxSvg, node));
      canvas = element("canvas", "dice2d-vfx-canvas", node);
      effects.push(canvas);
      effects.push(element("div", "dice2d-outcome-stamp", content, localize("Stage." + (outcome === "critical" ? "Critical" : "Fumble"))));
    }
    let phase = "deal", locked = false, dead = false, frame = 0, particleFrame = 0;
    const timers = new Set();
    const schedule = (fn, ms) => {
      const id = window.setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms);
      timers.add(id);
      return id;
    };
    const clearWork = () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(particleFrame);
    };
    const cleanup = () => {
      if (dead) return;
      dead = true;
      clearWork();
      node.removeEventListener("click", onClick);
      node.remove();
      this.active = this.active.filter((card) => card !== api);
      if (mode === "stage" && this.queue.length) {
        const next = this.queue.shift();
        this.play(next.presentation, next.config);
      }
    };
    const dismiss = (immediate = false) => {
      if (dead || phase === "dismissing") return;
      phase = "dismissing";
      clearWork();
      node.classList.remove("is-entering", "is-spinning");
      node.classList.add("is-dismissing");
      if (immediate || reduced) cleanup();
      else schedule(cleanup, 260);
    };
    const burst = () => {
      if (!canvas || reduced) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      const bounds = canvas.getBoundingClientRect();
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.ceil(bounds.width * dpr));
      canvas.height = Math.max(1, Math.ceil(bounds.height * dpr));
      const w = canvas.width, h = canvas.height;
      const particles = Array.from({ length: 36 }, () => ({
        x: w * 0.5, y: h * 0.52,
        vx: (Math.random() - 0.5) * w * 0.018, vy: (Math.random() - 0.5) * h * 0.035,
        size: (2 + Math.random() * 5) * dpr, life: 1
      }));
      const draw = () => {
        context.clearRect(0, 0, w, h);
        context.fillStyle = outcome === "critical" ? "#fbe6ac" : "#e03b48";
        for (const p of particles) {
          p.x += p.vx; p.y += p.vy; p.vy += h * 0.00008; p.life -= 0.025;
          if (p.life <= 0) continue;
          context.globalAlpha = p.life;
          context.save();
          context.translate(p.x, p.y);
          context.rotate(Math.atan2(p.vy, p.vx));
          context.fillRect(-p.size / 2, -p.size / 2, outcome === "critical" ? p.size : p.size * 2, p.size);
          context.restore();
        }
        context.globalAlpha = 1;
        if (particles.some((p) => p.life > 0) && !dead) particleFrame = requestAnimationFrame(draw);
      };
      draw();
    };
    const completeLock = (immediate = false) => {
      if (dead || locked) return;
      locked = true;
      phase = "lock";
      clearWork();
      node.classList.remove("is-spinning", "is-entering");
      for (const [index, item] of dieNodes.entries()) {
        const apply = () => {
          item.value.textContent = String(item.die.displayValue ?? item.die.result ?? "?");
          item.node.classList.add("is-locked");
          if (item.die.discarded) item.node.classList.add("is-discarded");
          else if (presentation.advantageState !== "normal" && item.die.faces === 20)
            item.node.classList.add("is-kept-winner");
          if (config.soundEnabled && !presentation.isMystery)
            this.soundFx.playLock(theme.id, config.soundVolume, index);
        };
        if (immediate || reduced) apply();
        else schedule(apply, index * 65 * (config.speedFactor || 1));
      }
      const finish = () => {
        result.classList.add("is-visible");
        if (effects.length) {
          node.classList.add("has-outcome", "is-" + outcome);
          burst();
          if (config.soundEnabled) this.soundFx.playOutcome(theme.id, outcome, config.soundVolume);
        }
        phase = "hold";
        schedule(() => dismiss(), Math.max(0, Number(config.holdDuration) || 1500));
      };
      if (immediate || reduced) finish();
      else schedule(finish, Math.max(0, dieNodes.length - 1) * 65 * (config.speedFactor || 1) + 90);
    };
    const spin = () => {
      if (dead || locked) return;
      phase = "spin";
      node.classList.remove("is-entering");
      node.classList.add("is-spinning");
      const duration = 560 * (config.speedFactor || 1);
      const started = performance.now();
      let lastTick = 0;
      const tick = (now) => {
        if (dead || locked) return;
        const progress = Math.min(1, (now - started) / duration);
        const interval = 30 + progress * progress * 105;
        if (now - lastTick >= interval) {
          lastTick = now;
          for (const item of dieNodes) {
            item.previous = randomFace(item.die.faces, item.previous);
            item.value.textContent = String(item.previous);
          }
          if (config.soundEnabled) this.soundFx.playTick(theme.id, config.soundVolume);
        }
        if (progress >= 1) completeLock();
        else frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const onClick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (locked) dismiss();
      else completeLock(true);
    };
    if (!config.clickThrough) node.addEventListener("click", onClick);
    const api = {
      node, mode, get phase() { return phase; },
      start: () => {
        if (reduced) schedule(() => completeLock(true), 80);
        else schedule(spin, 140 * (config.speedFactor || 1));
      },
      lock: completeLock, dismiss
    };
    return api;
  }
  skipAll() {
    this.queue.length = 0;
    for (const card of [...this.active]) card.dismiss(true);
  }
}
