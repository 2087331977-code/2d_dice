export const MODULE_ID = "fvtt-2d-dice";
export const SOCKET_NAME = "module.fvtt-2d-dice";
const BASE = "modules/fvtt-2d-dice/assets/";
export const THEMES = Object.freeze({
  "city-noir": {
    id: "city-noir", prefix: "city",
    bannerBg: BASE + "art/city-banner-bg.png",
    endcapSvg: BASE + "svg/frames/city-endcap.svg",
    critVfxSvg: BASE + "svg/vfx/city-crit-burst.svg",
    fumbleVfxSvg: BASE + "svg/vfx/city-fumble-crack.svg",
    critSealImg: BASE + "art/crit-radiance-seal.png",
    fumbleSealImg: BASE + "art/fumble-fracture-seal.png"
  },
  "arcane-parchment": {
    id: "arcane-parchment", prefix: "parchment",
    bannerBg: BASE + "art/arcane-parchment-bg.png",
    endcapSvg: BASE + "svg/frames/parchment-endcap.svg",
    critVfxSvg: BASE + "svg/vfx/parchment-crit-crest.svg",
    fumbleVfxSvg: BASE + "svg/vfx/parchment-fumble-scar.svg",
    critSealImg: BASE + "art/crit-radiance-seal.png",
    fumbleSealImg: BASE + "art/fumble-fracture-seal.png"
  }
});
export const SPEED_MULTIPLIERS = Object.freeze({ fast: 0.68, normal: 1, dramatic: 1.35 });
export const SUPPORTED_SHAPES = Object.freeze(["d4", "d6", "d8", "d10", "d12", "d20", "d100"]);
export function resolveDieShape(faces, denomination) {
  if (String(denomination ?? "").toLowerCase() === "f" || Number(faces) <= 0) return "d6";
  const n = Number(faces);
  for (const limit of [4, 6, 8, 10, 12, 20]) if (n <= limit) return "d" + limit;
  return "d100";
}
export function getThemeAssets(themeId) { return THEMES[themeId] ?? THEMES["city-noir"]; }
export function getDieSvgPath(themeId, shape) {
  return BASE + "svg/dice/" + getThemeAssets(themeId).prefix + "-" +
    (SUPPORTED_SHAPES.includes(shape) ? shape : "d20") + ".svg";
}
