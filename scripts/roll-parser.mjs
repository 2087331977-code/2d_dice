import { resolveDieShape } from "./constants.mjs";

function collectTerms(roll) {
  if (Array.isArray(roll?.dice) && roll.dice.length) return roll.dice;
  const found = [];
  const seen = new Set();
  function walk(value) {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) { for (const item of value) walk(item); return; }
    if (Array.isArray(value.results) && (value.faces !== undefined || value.denomination !== undefined)) {
      found.push(value);
      return;
    }
    walk(value.terms);
    walk(value.rolls);
    walk(value.roll);
  }
  walk(roll?.terms);
  return found;
}
function cleanFlavor(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function speaker(source) {
  let portrait = source?.portrait || source?.actor?.img || "";
  if (!portrait && typeof game !== "undefined") {
    portrait = game?.actors?.get?.(source?.speaker?.actor)?.img || "";
  }
  return {
    speakerName: source?.speaker?.alias || source?.speakerName || source?.author?.name || "",
    portrait, flavor: cleanFlavor(source?.flavor)
  };
}
export function extractRollPresentation(source, options = {}) {
  const identity = speaker(source);
  if (options.mystery === true) return {
    isMystery: true, ...identity,
    dice: [{ id: "m-0", faces: 20, shape: "d20", label: "d20", result: "?", displayValue: "?", kept: true,
      discarded: false, isCritical: false, isFumble: false }],
    hiddenDiceCount: 0, total: "??", formula: "??", modifierText: "",
    advantageState: "normal", outcomeState: "normal"
  };
  const candidates = Array.isArray(options.rollsOverride) ? options.rollsOverride :
    (Array.isArray(source?.rolls) ? source.rolls : []);
  const groups = candidates.map((roll) => ({ roll, terms: collectTerms(roll) })).filter((item) => item.terms.length);
  if (!groups.length) return null;
  const all = [];
  let advantageState = source?.advantageState || "normal";
  let rollCritical = false;
  let rollFumble = false;
  for (const [ri, { roll, terms }] of groups.entries()) {
    rollCritical ||= roll?.isCritical === true;
    rollFumble ||= roll?.isFumble === true;
    if (!source?.advantageState) {
      if (roll?.options?.advantageMode === 1 || roll?.hasAdvantage === true) advantageState = "advantage";
      else if (roll?.options?.advantageMode === -1 || roll?.hasDisadvantage === true) advantageState = "disadvantage";
    }
    for (const [ti, term] of terms.entries()) {
      const faces = term.faces === undefined ? 20 : Number(term.faces);
      const denomination = term.denomination;
      const results = Array.isArray(term.results) ? term.results : [];
      if (!source?.advantageState && advantageState === "normal" && faces === 20 && results.length >= 2) {
        const mods = (term.modifiers ?? []).map(String);
        if (mods.some((mod) => /^kl/.test(mod))) advantageState = "disadvantage";
        else if (mods.some((mod) => /^k(h|[0-9]|$)/.test(mod))) advantageState = "advantage";
      }
      for (const [di, resultEntry] of results.entries()) {
        const kept = resultEntry.active !== false && resultEntry.discarded !== true;
        const result = resultEntry.result;
        const critThreshold = Number(term.options?.critical ?? roll?.options?.critical ?? 20);
        const fumbleThreshold = Number(term.options?.fumble ?? roll?.options?.fumble ?? 1);
        all.push({
          id: ri + "-" + ti + "-" + di, faces, shape: resolveDieShape(term.faces ?? faces, denomination),
          label: denomination ? "d" + denomination : "d" + faces,
          result, displayValue: result, kept, discarded: !kept,
          isCritical: kept && faces === 20 && Number(result) >= critThreshold,
          isFumble: kept && faces === 20 && Number(result) <= fumbleThreshold
        });
      }
    }
  }
  const primaryD20 = all.find((die) => die.kept && die.faces === 20);
  const outcomeState = source?.outcomeState ||
    (primaryD20?.isFumble ? "fumble" : rollCritical || all.some((die) => die.isCritical) ? "critical" :
      rollFumble || all.some((die) => die.isFumble) ? "fumble" : "normal");
  const cap = Math.max(0, Math.floor(Number(options.maxDice ?? 16) || 0));
  const prioritized = all.map((die, index) => ({ die, index })).sort((a, b) =>
    Number(b.die.faces === 20) - Number(a.die.faces === 20) ||
    Number(b.die.kept) - Number(a.die.kept) || a.index - b.index);
  const chosen = new Set(prioritized.slice(0, cap).map((entry) => entry.index));
  const dice = all.filter((_, index) => chosen.has(index));
  const totals = groups.map(({ roll }) => Number(roll?.total));
  const total = totals.every(Number.isFinite) ? totals.reduce((a, b) => a + b, 0) : null;
  const activeDiceSum = all.filter((die) => die.kept).reduce((sum, die) =>
    sum + (Number.isFinite(Number(die.result)) ? Number(die.result) : 0), 0);
  const delta = total === null ? null : total - activeDiceSum;
  return {
    isMystery: false, ...identity, dice, hiddenDiceCount: all.length - dice.length,
    total: total ?? "?", formula: groups.map(({ roll }) => roll?.formula || "").filter(Boolean).join(" + "),
    modifierText: delta === null || Math.abs(delta) < 1e-9 ? "" : (delta > 0 ? "+" : "") + delta,
    advantageState, outcomeState
  };
}
