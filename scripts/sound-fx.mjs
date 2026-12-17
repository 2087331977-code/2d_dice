let sharedContext;
function context() {
  if (typeof window === "undefined" || globalThis.game?.audio?.locked === true) return null;
  const Constructor = window.AudioContext || window.webkitAudioContext;
  if (!Constructor) return null;
  try {
    sharedContext ??= new Constructor();
    if (sharedContext.state === "suspended") {
      sharedContext.resume().catch(() => {});
      return null;
    }
    return sharedContext.state === "running" ? sharedContext : null;
  } catch { return null; }
}
function tone(ctx, { start, end = start, duration, volume, at = 0, type = "sine", filter }) {
  const now = ctx.currentTime + at;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(Math.max(1, start), now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, end), now + duration);
  if (filter) {
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = filter;
    oscillator.connect(band).connect(gain);
  } else oscillator.connect(gain);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), now + Math.min(0.012, duration / 5));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  gain.connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.01);
}
export class DiceSoundFX {
  playTick(theme, volume = 0.55) {
    const ctx = context(); if (!ctx || volume <= 0) return;
    const city = theme === "city-noir";
    tone(ctx, { start: city ? 1650 : 580, end: city ? 920 : 240,
      duration: city ? 0.028 : 0.032, volume: volume * 0.11,
      type: city ? "triangle" : "sine", filter: city ? 1450 : undefined });
  }
  playLock(theme, volume = 0.55, index = 0) {
    const ctx = context(); if (!ctx || volume <= 0) return;
    const city = theme === "city-noir", at = Math.min(index, 8) * 0.005;
    tone(ctx, { start: city ? 840 : 320, end: city ? 510 : 190,
      duration: city ? 0.075 : 0.085, volume: volume * 0.22, at,
      type: city ? "triangle" : "sine" });
    tone(ctx, { start: city ? 210 : 110, end: city ? 115 : 70,
      duration: 0.09, volume: volume * 0.13, at });
  }
  playOutcome(theme, outcomeState, volume = 0.55) {
    const ctx = context(); if (!ctx || volume <= 0 || !["critical", "fumble"].includes(outcomeState)) return;
    const city = theme === "city-noir";
    if (outcomeState === "critical") {
      const notes = city ? [523.25, 783.99, 1046.5] : [587.33, 880, 1479.98];
      notes.forEach((note, index) => {
        const at = index * (city ? 0.055 : 0.11);
        tone(ctx, { start: note, duration: city ? 0.65 - at : 0.72 - at,
          volume: volume * 0.12, at, type: index === 1 ? "triangle" : "sine" });
      });
    } else {
      tone(ctx, { start: city ? 190 : 135, end: city ? 62 : 48,
        duration: city ? 0.48 : 0.5, volume: volume * 0.26,
        type: city ? "sawtooth" : "sine" });
      tone(ctx, { start: city ? 310 : 165, end: city ? 130 : 65,
        duration: city ? 0.16 : 0.21, volume: volume * 0.12,
        type: city ? "square" : "triangle" });
    }
  }
}
