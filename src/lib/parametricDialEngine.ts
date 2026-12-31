import wardrobeJson from "./data/garment-catalog/wardrobe.json" with { type: "json" };
import type { FabricElasticityTier, GarmentPackage, ParametricDialReceipt } from "./types.ts";

export type WardrobeGroupId =
  | "tops"
  | "shirts"
  | "knits"
  | "outerwear"
  | "skirts"
  | "dresses"
  | "pants"
  | "onepiece";

export type WardrobeMeasureKey =
  | "chest"
  | "hem"
  | "leg"
  | "cuff"
  | "waist"
  | "length"
  | "inseam"
  | "skirt"
  | "sleeve";

export type WardrobePartKind =
  | "body"
  | "sleeve"
  | "strap"
  | "collar"
  | "hood"
  | "skirt"
  | "leg";

type GradedScalar = number | [number, number];
type RawControlRow = [
  GradedScalar, // 0: y
  GradedScalar, // 1: girth
  GradedScalar, // 2: aspect
  GradedScalar, // 3: x offset
  GradedScalar, // 4: z offset
  GradedScalar, // 5: ripple
  GradedScalar, // 6: tilt
  GradedScalar, // 7: drop
  GradedScalar, // 8: gap
  GradedScalar, // 9: band
];
type RawPartDef = [WardrobePartKind, number, string, RawControlRow[]];
type RawPieceDef = [string, number, Array<[GradedScalar, GradedScalar]>];

interface RawStyleDef {
  group: WardrobeGroupId;
  label: string;
  en: string;
  measure: WardrobeMeasureKey;
  default: number;
  sweep: [number, number, number, number];
  aliases: string[];
  parts: RawPartDef[];
  pieces: RawPieceDef[];
  cm: Record<string, GradedScalar>;
  focus: [string, number];
}

interface RawWardrobeCatalog {
  groups: Record<WardrobeGroupId, [string, string]>;
  measures: Record<WardrobeMeasureKey, [string, string, number]>;
  styles: Record<string, RawStyleDef>;
}

const CATALOG = wardrobeJson as unknown as RawWardrobeCatalog;

export const DIAL_SVG_VIEW_W = 280;
export const DIAL_SVG_VIEW_H = 240;
export const DIAL_SVG_CX = DIAL_SVG_VIEW_W / 2;

const STAGE_PAD_X = 28;
const STAGE_PAD_TOP = 18;
const STAGE_PAD_BOTTOM = 34;

const NEGATIVE_EASE_STYLE_IDS = new Set(["leggings", "unitard", "bike-shorts"]);
const LENGTH_MEASURE_KEYS = new Set<WardrobeMeasureKey>([
  "length",
  "inseam",
  "skirt",
  "sleeve",
]);

const GROUP_ORDER: readonly WardrobeGroupId[] = [
  "tops",
  "shirts",
  "knits",
  "outerwear",
  "skirts",
  "dresses",
  "pants",
  "onepiece",
];

const PART_Z_ORDER: Record<WardrobePartKind, number> = {
  hood: 0,
  strap: 1,
  sleeve: 2,
  leg: 3,
  skirt: 4,
  body: 5,
  collar: 6,
};

export interface WardrobeMeasureInfo {
  key: WardrobeMeasureKey;
  zh: string;
  en: string;
  divisor: number;
  isLength: boolean;
}

export interface WardrobeStyleSummary {
  id: string;
  group: WardrobeGroupId;
  label: string;
  en: string;
  measure: WardrobeMeasureKey;
  defaultCm: number;
  minCm: number;
  maxCm: number;
  sweep: [number, number, number, number];
  aliases: string[];
  focusPart: string;
  requiresStretch: boolean;
}

export interface WardrobeGroupSummary {
  id: WardrobeGroupId;
  zh: string;
  en: string;
  count: number;
  styles: WardrobeStyleSummary[];
}

export interface StretchCompatibilityResult {
  isWarning: boolean;
  severity: "ok" | "warn";
  code: "stretch_required" | null;
}

export interface SilhouetteFoldLine {
  id: string;
  troughPath: string;
  creasePath: string;
  intensity: number;
}

export interface SilhouetteTrimLine {
  id: string;
  path: string;
  dashed?: boolean;
  opacity?: number;
}

export interface SilhouettePartSvg {
  id: string;
  kind: WardrobePartKind;
  side: -1 | 1;
  isFocus: boolean;
  outlinePath: string;
  backHemShadowPath: string;
  backNeckPath: string;
  folds: SilhouetteFoldLine[];
  trims: SilhouetteTrimLine[];
}

export interface SilhouetteDimensionGuide {
  orientation: "horizontal" | "vertical";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  labelX: number;
  labelY: number;
  valueText: string;
  deltaText: string;
}

export interface SilhouetteDrawing {
  viewBox: string;
  visualViewBox: string;
  focusLine: { from: Point2D; to: Point2D } | null;
  centerX: number;
  topGuideY: number;
  midGuideY: number;
  bottomGuideY: number;
  parts: SilhouettePartSvg[];
  ghostOutlines: Array<{ id: string; path: string }>;
  dimension: SilhouetteDimensionGuide;
}

export interface FlatPatternPieceSvg {
  id: string;
  name: string;
  cutCount: number;
  outlinePath: string;
  ghostOutlinePath: string;
  grainline: { x: number; y1: number; y2: number };
  labelX: number;
  labelY: number;
  widthCm: number;
  heightCm: number;
}

export interface FlatPatternDrawing {
  viewBox: string;
  pieces: FlatPatternPieceSvg[];
}

export interface GradedGarmentResult {
  style: WardrobeStyleSummary;
  measure: WardrobeMeasureInfo;
  valueCm: number;
  baselineCm: number;
  deltaCm: number;
  perPanelDeltaCm: number;
  normalized: number;
  measurementsCm: Record<string, number>;
  baselineMeasurementsCm: Record<string, number>;
  silhouette: SilhouetteDrawing;
  flatPattern: FlatPatternDrawing;
}

interface Point2D {
  x: number;
  y: number;
}

interface Bounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface RawPartGeometryCm {
  id: string;
  kind: WardrobePartKind;
  side: -1 | 1;
  trim: string;
  waves: number;
  isFocus: boolean;
  rows: number[][];
  leftEdge: Point2D[];
  rightEdge: Point2D[];
  frontTopEdge: Point2D[];
  backTopEdge: Point2D[];
  frontBottomEdge: Point2D[];
  backBottomEdge: Point2D[];
  bottomRipple: number;
  focusSpan: { x1: number; x2: number; y: number } | null;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function lerpScalar(spec: GradedScalar, t: number): number {
  return Array.isArray(spec) ? spec[0] + (spec[1] - spec[0]) * t : spec;
}

function normalizeQuery(text: string): string {
  return text.trim().toLowerCase().replace(/[_-]+/g, " ");
}

function createStyleSummary(id: string, raw: RawStyleDef): WardrobeStyleSummary {
  return {
    id,
    group: raw.group,
    label: raw.label,
    en: raw.en,
    measure: raw.measure,
    defaultCm: raw.default,
    minCm: raw.sweep[0],
    maxCm: raw.sweep[3],
    sweep: [...raw.sweep] as [number, number, number, number],
    aliases: [...raw.aliases],
    focusPart: raw.focus[0],
    requiresStretch: NEGATIVE_EASE_STYLE_IDS.has(id),
  };
}

export const ALL_WARDROBE_STYLES: readonly WardrobeStyleSummary[] = Object.entries(
  CATALOG.styles,
).map(([id, raw]) => createStyleSummary(id, raw));

const STYLE_MAP = new Map<string, WardrobeStyleSummary>(
  ALL_WARDROBE_STYLES.map((style) => [style.id, style]),
);

export const WARDROBE_GROUPS: readonly WardrobeGroupSummary[] = GROUP_ORDER.map((groupId) => {
  const [zh, en] = CATALOG.groups[groupId];
  const styles = ALL_WARDROBE_STYLES.filter((style) => style.group === groupId);
  return {
    id: groupId,
    zh,
    en,
    count: styles.length,
    styles,
  };
});

export function getWardrobeStyle(styleId: string): WardrobeStyleSummary | null {
  return STYLE_MAP.get(styleId) ?? null;
}

export function getMeasureInfo(measureKey: string): WardrobeMeasureInfo {
  const key = (
    Object.prototype.hasOwnProperty.call(CATALOG.measures, measureKey)
      ? measureKey
      : "chest"
  ) as WardrobeMeasureKey;
  const [zh, en, divisor] = CATALOG.measures[key];
  return {
    key,
    zh,
    en,
    divisor,
    isLength: LENGTH_MEASURE_KEYS.has(key),
  };
}

export function evaluateStretchCompatibility(
  styleId: string,
  fabricTier?: FabricElasticityTier | string | null,
): StretchCompatibilityResult {
  if (!NEGATIVE_EASE_STYLE_IDS.has(styleId)) {
    return { isWarning: false, severity: "ok", code: null };
  }
  const normalized = typeof fabricTier === "string" ? fabricTier.toLowerCase() : "";
  if (
    normalized === "none" ||
    normalized === "slight" ||
    normalized === "non_stretch" ||
    normalized === "low_stretch"
  ) {
    return { isWarning: true, severity: "warn", code: "stretch_required" };
  }
  return { isWarning: false, severity: "ok", code: null };
}

export function searchWardrobeStyles(
  query: string,
  groupFilter: WardrobeGroupId | "all" = "all",
): WardrobeStyleSummary[] {
  const pool =
    groupFilter === "all"
      ? ALL_WARDROBE_STYLES
      : ALL_WARDROBE_STYLES.filter((style) => style.group === groupFilter);

  const normalized = normalizeQuery(query);
  if (!normalized) return [...pool];

  const tokens = normalized.split(/\s+/).filter(Boolean);
  return pool.filter((style) => {
    const groupPair = CATALOG.groups[style.group];
    const measurePair = CATALOG.measures[style.measure];
    const haystack = normalizeQuery(
      [
        style.id,
        style.label,
        style.en,
        ...style.aliases,
        groupPair[0],
        groupPair[1],
        measurePair[0],
        measurePair[1],
      ].join(" "),
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

export interface RankedSilhouetteSuggestion {
  style: WardrobeStyleSummary;
  /** Calibrated D1 decision probability in [0.45, 0.94] */
  probability: number;
  /** Bare short percentage string, e.g. "89%" (D1/D8: never prefix model name) */
  percentText: string;
  /** Focus reason key for plain-language human cue */
  reasonKey:
    | "primary_silhouette"
    | "hem_flare_balance"
    | "sleeve_volume"
    | "ruching_drape"
    | "stretch_contour"
    | "tailored_ease";
}

function scoreStylesForGarment(
  garment: Partial<GarmentPackage> | null | undefined,
  fabricTier?: FabricElasticityTier,
): Map<string, { score: number; reasonKey: RankedSilhouetteSuggestion["reasonKey"] }> {
  const scores = new Map<string, { score: number; reasonKey: RankedSilhouetteSuggestion["reasonKey"] }>();
  const bump = (
    id: string,
    delta: number,
    reasonKey: RankedSilhouetteSuggestion["reasonKey"] = "primary_silhouette",
  ) => {
    if (!STYLE_MAP.has(id)) return;
    const prev = scores.get(id);
    if (!prev) {
      scores.set(id, { score: delta, reasonKey });
    } else {
      scores.set(id, {
        score: prev.score + delta,
        reasonKey: delta >= prev.score ? reasonKey : prev.reasonKey,
      });
    }
  };

  const titleText = `${garment?.title ?? ""} ${garment?.subtitle ?? ""} ${garment?.id ?? ""}`.toLowerCase();

  // Direct lexical match against catalog labels, English titles, and aliases (zero hardcoded CJK)
  for (const style of ALL_WARDROBE_STYLES) {
    if (titleText.includes(style.id)) bump(style.id, 22, "primary_silhouette");
    if (titleText.includes(style.en.toLowerCase())) bump(style.id, 18, "primary_silhouette");
    if (style.label && titleText.includes(style.label.toLowerCase())) bump(style.id, 24, "primary_silhouette");
    for (const alias of style.aliases) {
      if (alias.length >= 2 && titleText.includes(alias.toLowerCase())) {
        bump(style.id, 16, "primary_silhouette");
      }
    }
  }

  const scope = garment?.scopeTarget;
  const length = garment?.garmentLength;
  const sleeveCut = garment?.sleeveCut;
  const sleeveStyle = garment?.sleeveStyle;
  const neckline = garment?.neckline;
  const closure = garment?.closure;
  const fabric = garment?.fabric;
  const silhouette = garment?.silhouette;
  const ruching = garment?.ruchingStyle;

  const isDress =
    scope === "dress_only" ||
    length === "mini" ||
    length === "midi" ||
    length === "maxi" ||
    length === "high_slit" ||
    titleText.includes("dress") ||
    titleText.includes("maxi") ||
    titleText.includes("gown");

  const isBottom = !isDress && scope === "bottom_only";
  const isTop = !isDress && !isBottom;

  if (isDress) {
    bump("maxi-dress", 18, "hem_flare_balance");
    bump("a-line-dress", 16, "hem_flare_balance");
    bump("wrap-dress", 15, "ruching_drape");
    bump("sheath-dress", 14, "primary_silhouette");
    bump("mermaid-dress", 13, "hem_flare_balance");
    bump("slip-dress", 12, "primary_silhouette");
    bump("puff-dress", 11, "sleeve_volume");
    bump("qipao", 9, "primary_silhouette");
    if (length === "maxi" || length === "high_slit" || titleText.includes("maxi")) {
      bump("maxi-dress", 18, "hem_flare_balance");
      bump("mermaid-dress", 12, "hem_flare_balance");
      bump("sheath-dress", 10, "primary_silhouette");
      bump("wrap-dress", 9, "ruching_drape");
    }
    if (silhouette === "bodycon" || silhouette === "skimming" || silhouette === "draped") {
      bump("sheath-dress", 12, "stretch_contour");
      bump("wrap-dress", 11, "ruching_drape");
      bump("mermaid-dress", 10, "hem_flare_balance");
    }
  } else if (isBottom) {
    bump("a-line-skirt", 16, "hem_flare_balance");
    bump("wide-leg-pants", 16, "hem_flare_balance");
    bump("flare-pants", 13, "hem_flare_balance");
    bump("pleated-skirt", 13, "ruching_drape");
    bump("culottes", 11, "hem_flare_balance");
    bump("straight-pants", 11, "tailored_ease");
    if (silhouette === "bodycon") {
      bump("pencil-skirt", 16, "stretch_contour");
      bump("leggings", 12, "stretch_contour");
      bump("mermaid-skirt", 12, "hem_flare_balance");
    }
  } else if (isTop) {
    bump("blouse", 10, "sleeve_volume");
    bump("puff-blouse", 10, "sleeve_volume");
    bump("bell-blouse", 9, "sleeve_volume");
    bump("wrap-top", 8, "ruching_drape");
    bump("shirt", 8, "tailored_ease");
  }

  // Sleeve cut & silhouette signals (category-guarded so dresses stay in dress family)
  if (sleeveCut === "bishop_puff") {
    if (isDress) {
      bump("puff-dress", 20, "sleeve_volume");
    } else {
      bump("blouse", 18, "sleeve_volume");
      bump("puff-blouse", 17, "sleeve_volume");
      bump("bell-blouse", 11, "sleeve_volume");
    }
  } else if (sleeveCut === "bell_flare") {
    if (isDress) {
      bump("a-line-dress", 12, "sleeve_volume");
      bump("maxi-dress", 10, "sleeve_volume");
    } else {
      bump("bell-blouse", 20, "sleeve_volume");
      bump("blouse", 12, "sleeve_volume");
      bump("puff-blouse", 10, "sleeve_volume");
    }
  } else if (sleeveCut === "drop_shoulder" && isTop) {
    bump("oversized-tee", 15, "tailored_ease");
    bump("sweater", 13, "tailored_ease");
    bump("hoodie", 11, "tailored_ease");
  } else if (sleeveCut === "dolman" && isTop) {
    bump("poncho", 13, "tailored_ease");
    bump("smock", 11, "tailored_ease");
    bump("oversized-tee", 9, "tailored_ease");
  }

  if (sleeveStyle === "sleeveless") {
    if (isDress) {
      bump("slip-dress", 14, "primary_silhouette");
      bump("mermaid-dress", 12, "hem_flare_balance");
    } else if (isTop) {
      bump("camisole", 14, "primary_silhouette");
      bump("tank-top", 13, "primary_silhouette");
      bump("sweater-vest", 10, "tailored_ease");
      bump("waistcoat", 9, "tailored_ease");
    }
  }

  if (neckline === "stand_collar") {
    if (isDress) bump("qipao", 16, "primary_silhouette");
    else {
      bump("turtleneck", 14, "stretch_contour");
      bump("blouse", 9, "primary_silhouette");
      bump("tunic", 8, "primary_silhouette");
    }
  } else if (neckline === "v_neck" || neckline === "criss_cross") {
    bump(isDress ? "wrap-dress" : "wrap-top", 14, "ruching_drape");
    if (isTop) {
      bump("v-neck-tee", 10, "primary_silhouette");
      bump("cardigan", 9, "tailored_ease");
      bump("blazer", 8, "tailored_ease");
    }
  } else if (neckline === "square" || neckline === "sweetheart") {
    bump(isDress ? "puff-dress" : "puff-blouse", 14, "primary_silhouette");
    if (isTop) {
      bump("peplum-top", 11, "hem_flare_balance");
      bump("crop-top", 9, "primary_silhouette");
    }
  } else if (neckline === "polo_collar" && isTop) {
    bump("polo-shirt", 17, "tailored_ease");
    bump("shirt", 9, "tailored_ease");
  }

  if (closure === "button_placket") {
    bump(isDress ? "shirt-dress" : "shirt", 14, "tailored_ease");
    if (isTop) {
      bump("cardigan", 9, "tailored_ease");
      bump("blazer", 8, "tailored_ease");
      bump("camp-shirt", 8, "tailored_ease");
    }
  } else if ((closure === "front_full_zip" || closure === "front_half_zip") && isTop) {
    bump("zip-hoodie", 13, "tailored_ease");
    bump("bomber-jacket", 11, "tailored_ease");
    bump("parka", 9, "tailored_ease");
  }

  if (fabric === "denim") {
    if (isBottom) bump("jeans", 16, "tailored_ease");
    else if (isTop) bump("denim-jacket", 16, "tailored_ease");
  } else if (fabric === "heavy_knit" || fabric === "french_terry" || fabric === "jersey") {
    if (isDress) {
      bump("sweater-dress", 12, "stretch_contour");
      bump("sheath-dress", 10, "stretch_contour");
    } else if (isTop) {
      bump("sweater", 12, "stretch_contour");
      bump("oversized-tee", 10, "stretch_contour");
      bump("turtleneck", 10, "stretch_contour");
      bump("hoodie", 9, "tailored_ease");
    }
  } else if (fabric === "poplin" || fabric === "twill") {
    if (isDress) {
      bump("shirt-dress", 9, "tailored_ease");
      bump("a-line-dress", 8, "hem_flare_balance");
    } else if (isTop) {
      bump("shirt", 9, "tailored_ease");
      bump("blazer", 8, "tailored_ease");
      bump("trench-coat", 7, "tailored_ease");
    }
  } else if (fabric === "chiffon" || fabric === "satin") {
    if (isDress) {
      bump("maxi-dress", 10, "hem_flare_balance");
      bump("slip-dress", 10, "hem_flare_balance");
      bump("wrap-dress", 9, "ruching_drape");
    } else if (isBottom) {
      bump("a-line-skirt", 10, "hem_flare_balance");
    } else {
      bump("blouse", 9, "sleeve_volume");
      bump("bell-blouse", 8, "sleeve_volume");
    }
  }

  if (ruching && ruching !== "smooth") {
    if (isDress) {
      bump("wrap-dress", 14, "ruching_drape");
      bump("maxi-dress", 11, "ruching_drape");
      bump("sheath-dress", 9, "ruching_drape");
      bump("puff-dress", 8, "ruching_drape");
    } else if (isBottom) {
      bump("tiered-skirt", 12, "ruching_drape");
      bump("pleated-skirt", 10, "ruching_drape");
    } else {
      bump("puff-blouse", 10, "ruching_drape");
      bump("blouse", 9, "ruching_drape");
      bump("peplum-top", 9, "ruching_drape");
    }
  }

  if (fabricTier === "high" || fabricTier === "medium") {
    if (isDress) bump("sheath-dress", 6, "stretch_contour");
    else if (isBottom) bump("pencil-skirt", 6, "stretch_contour");
  }

  if (length === "crop" && isTop) {
    bump("crop-top", 14, "primary_silhouette");
    bump("puff-blouse", 7, "sleeve_volume");
  } else if (length === "tunic" && isTop) {
    bump("tunic", 14, "primary_silhouette");
    bump("smock", 10, "tailored_ease");
  }

  if (titleText.includes("lantern") || titleText.includes("bishop")) {
    if (isDress) bump("puff-dress", 18, "sleeve_volume");
    else {
      bump("blouse", 18, "sleeve_volume");
      bump("puff-blouse", 14, "sleeve_volume");
      bump("bell-blouse", 12, "sleeve_volume");
    }
  }
  if (titleText.includes("puff")) {
    bump(isDress ? "puff-dress" : "puff-blouse", 18, "sleeve_volume");
  }
  if (titleText.includes("bell") || titleText.includes("flare")) {
    if (isBottom) bump("flare-pants", 16, "hem_flare_balance");
    else if (isTop) bump("bell-blouse", 16, "sleeve_volume");
    else bump("a-line-dress", 14, "hem_flare_balance");
  }
  if (titleText.includes("skirt") && !isDress) {
    bump("a-line-skirt", 16, "hem_flare_balance");
    bump("pleated-skirt", 13, "ruching_drape");
    bump("mermaid-skirt", 11, "hem_flare_balance");
  }
  if (titleText.includes("pant") || titleText.includes("trouser") || titleText.includes("jean")) {
    bump("wide-leg-pants", 16, "hem_flare_balance");
    bump("flare-pants", 13, "hem_flare_balance");
    bump("straight-pants", 13, "tailored_ease");
  }
  if (titleText.includes("coat") || titleText.includes("trench") || titleText.includes("jacket") || titleText.includes("blazer")) {
    bump("blazer", 16, "tailored_ease");
    bump("trench-coat", 16, "tailored_ease");
    bump("overcoat", 13, "tailored_ease");
    bump("bomber-jacket", 11, "tailored_ease");
  }

  return scores;
}

export function recommendStylesForGarment(
  garment: Partial<GarmentPackage> | null | undefined,
  limit = 4,
): WardrobeStyleSummary[] {
  return rankSilhouettesForFeedback(garment, undefined, limit).map((item) => item.style);
}

export function rankSilhouettesForFeedback(
  garment: Partial<GarmentPackage> | null | undefined,
  fabricTier?: FabricElasticityTier,
  limit = 3,
): RankedSilhouetteSuggestion[] {
  const scored = scoreStylesForGarment(garment, fabricTier);
  const scope = garment?.scopeTarget;
  const length = garment?.garmentLength;
  const isDress =
    scope === "dress_only" ||
    length === "mini" ||
    length === "midi" ||
    length === "maxi" ||
    length === "high_slit";
  const isBottom = !isDress && scope === "bottom_only";

  const fallbackOrder = isDress
    ? ["maxi-dress", "wrap-dress", "a-line-dress", "sheath-dress"]
    : isBottom
      ? ["a-line-skirt", "wide-leg-pants", "flare-pants", "pleated-skirt"]
      : ["blouse", "puff-blouse", "bell-blouse", "wrap-top"];

  const ranked = ALL_WARDROBE_STYLES
    .slice()
    .sort((a, b) => {
      const diff = (scored.get(b.id)?.score ?? 0) - (scored.get(a.id)?.score ?? 0);
      if (diff !== 0) return diff;
      const aFallback = fallbackOrder.indexOf(a.id);
      const bFallback = fallbackOrder.indexOf(b.id);
      if (aFallback !== -1 || bFallback !== -1) {
        if (aFallback === -1) return 1;
        if (bFallback === -1) return -1;
        return aFallback - bFallback;
      }
      return a.id.localeCompare(b.id);
    });

  const top = ranked.slice(0, Math.max(1, limit));
  const maxScore = Math.max(1, scored.get(top[0]?.id ?? "")?.score ?? 20);

  return top.map((style, idx) => {
    const entry = scored.get(style.id);
    const raw = entry?.score ?? Math.max(8, maxScore * (0.72 - idx * 0.14));
    const ratio = raw / maxScore;
    // Calibrate into D1 visible band [0.48, 0.91] with distinct monotonic separation
    const prob = Math.min(0.91, Math.max(0.48, Number((0.46 + ratio * 0.43 - idx * 0.04).toFixed(2))));
    return {
      style,
      probability: prob,
      percentText: `${Math.round(prob * 100)}%`,
      reasonKey: entry?.reasonKey ?? "primary_silhouette",
    };
  });
}

function sampleSectionRing2D(
  row: number[],
  waves: number,
  side: -1 | 1,
  part: WardrobePartKind,
): { left: Point2D; right: Point2D; frontCenterY: number; backCenterY: number } {
  const [y, girth, aspect, xOffset, , ripple, tilt, drop, gap] = row;

  if (part === "leg" && Math.abs(xOffset) < 1e-6) {
    const denom =
      Math.PI * (3 * (1 + aspect) - Math.sqrt((3 + aspect) * (1 + 3 * aspect)));
    const r = denom > 1e-6 ? girth / denom : girth / (2 * Math.PI);
    const outerX = side * r;
    const minX = Math.min(0, outerX);
    const maxX = Math.max(0, outerX);
    return {
      left: { x: minX, y },
      right: { x: maxX, y },
      frontCenterY: y,
      backCenterY: y,
    };
  }

  const samples = 40;
  const tau = Math.PI * 2;
  const rawPts: Array<{ rx: number; rz: number; dy: number }> = [];
  let arc = 0;

  for (let i = 0; i <= samples; i += 1) {
    const angle = gap + ((tau - 2 * gap) * i) / samples;
    const co = Math.cos(angle);
    const si = -Math.sin(angle);
    const radiusMod =
      1 + ((ripple * 0.9 * tau) / Math.max(girth, 1e-4)) * Math.cos(angle * waves);
    const rx = si * radiusMod;
    const rz = co * aspect * radiusMod;
    const dy = tilt * si + drop * Math.max(0, co) ** 3;
    rawPts.push({ rx, rz, dy });
    if (i > 0) {
      arc += Math.hypot(rx - rawPts[i - 1].rx, rz - rawPts[i - 1].rz);
    }
  }

  const scale = arc > 1e-6 ? (girth * (1 - gap / Math.PI)) / arc : 0;
  const signMul = part === "leg" ? -scale : scale;

  let minP: Point2D = { x: Infinity, y };
  let maxP: Point2D = { x: -Infinity, y };

  for (const pt of rawPts) {
    const px = (xOffset + signMul * pt.rx) * side;
    const py = y + pt.dy;
    if (px < minP.x) minP = { x: px, y: py };
    if (px > maxP.x) maxP = { x: px, y: py };
  }

  return {
    left: minP,
    right: maxP,
    frontCenterY: y + drop,
    backCenterY: y,
  };
}

function buildPartGeometryCm(rawStyle: RawStyleDef, t: number): RawPartGeometryCm[] {
  const partsOut: RawPartGeometryCm[] = [];
  const [focusPartName, focusRowIdx] = rawStyle.focus;

  for (let partIndex = 0; partIndex < rawStyle.parts.length; partIndex += 1) {
    const [kind, waves, trim, control] = rawStyle.parts[partIndex];
    const rows = control.map((row) => row.map((v) => lerpScalar(v, t)));
    const sides: Array<-1 | 1> =
      kind === "leg" || kind === "sleeve" || kind === "strap" ? [-1, 1] : [1];

    for (const side of sides) {
      // Straps in wardrobe.json fold over the shoulder (y goes 17 -> 0 -> 17); take front half
      const effectiveRows =
        kind === "strap" && rows.length >= 4
          ? rows.slice(Math.floor(rows.length / 2))
          : rows;

      const leftEdge: Point2D[] = [];
      const rightEdge: Point2D[] = [];
      let focusSpan: { x1: number; x2: number; y: number } | null = null;

      effectiveRows.forEach((row, idx) => {
        const sampled = sampleSectionRing2D(row, waves, side, kind);
        leftEdge.push(sampled.left);
        rightEdge.push(sampled.right);
        if (kind === focusPartName && idx === Math.min(focusRowIdx, effectiveRows.length - 1)) {
          focusSpan = {
            x1: sampled.left.x,
            x2: sampled.right.x,
            y: (sampled.left.y + sampled.right.y) / 2,
          };
        }
      });

      const firstRow = effectiveRows[0];
      const secondRow = effectiveRows[1] ?? firstRow;
      const lastRow = effectiveRows[effectiveRows.length - 1];
      const topL = leftEdge[0];
      const topR = rightEdge[0];
      const botL = leftEdge[leftEdge.length - 1];
      const botR = rightEdge[rightEdge.length - 1];

      // Build front neckline / top edge curve
      const frontTopEdge: Point2D[] = [];
      const backTopEdge: Point2D[] = [];
      const topMidX = (topL.x + topR.x) / 2;

      if (kind === "body" && firstRow[8] >= 1.0) {
        // Open front neckline (V-neck or square sweetheart)
        const isSquareNeck = secondRow[8] >= 0.4;
        let closeRowIdx = effectiveRows.findIndex((r, i) => i > 0 && r[8] <= 0.05);
        if (closeRowIdx === -1) closeRowIdx = Math.min(3, effectiveRows.length - 1);
        const neckDepthY = effectiveRows[closeRowIdx][0];

        if (isSquareNeck) {
          frontTopEdge.push(
            topL,
            { x: topL.x * 0.92, y: neckDepthY },
            { x: topR.x * 0.92, y: neckDepthY },
            topR,
          );
        } else {
          frontTopEdge.push(
            topL,
            { x: topMidX, y: neckDepthY },
            topR,
          );
        }
        backTopEdge.push(
          topL,
          { x: topMidX, y: firstRow[0] + 1.8 },
          topR,
        );
      } else if (kind === "body" && firstRow[7] > 0.5) {
        // Curved crew / scoop / boat neckline
        const drop = firstRow[7];
        const steps = 12;
        for (let i = 0; i <= steps; i += 1) {
          const u = i / steps;
          const x = topL.x + (topR.x - topL.x) * u;
          const curve = Math.sin(u * Math.PI);
          frontTopEdge.push({ x, y: firstRow[0] + drop * Math.pow(curve, 1.35) });
          backTopEdge.push({ x, y: firstRow[0] + Math.min(2.2, drop * 0.34) * curve });
        }
      } else {
        frontTopEdge.push(topL, topR);
      }

      // Build front & back bottom hem curves (with subtle scalloped wave proportional to ripple)
      const bottomRipple = Math.max(0, lastRow[5] ?? 0);
      const frontBottomEdge: Point2D[] = [];
      const backBottomEdge: Point2D[] = [];
      const hasScallopHem =
        (kind === "skirt" || kind === "body" || kind === "sleeve" || kind === "leg") &&
        bottomRipple > 0.14;

      if (hasScallopHem) {
        const samples = kind === "skirt" || kind === "body" ? 28 : 16;
        const halfCycles = Math.max(1.5, Math.min(5, (waves || 6) * 0.45));
        const spanW = Math.hypot(botR.x - botL.x, botR.y - botL.y);
        const waveAmp = Math.min(spanW * 0.055, bottomRipple * 1.15);
        const archDrop = Math.min(2.4, spanW * 0.025 + bottomRipple * 0.35);
        const depth = Math.min(3.0, 0.8 + bottomRipple * 0.75);

        for (let i = 0; i <= samples; i += 1) {
          const u = i / samples;
          const bx = botL.x + (botR.x - botL.x) * u;
          const by = botL.y + (botR.y - botL.y) * u;
          const env = Math.pow(Math.sin(u * Math.PI), 0.6);
          const arch = archDrop * Math.sin(u * Math.PI);
          const wave = waveAmp * env * Math.cos((u - 0.5) * 2 * Math.PI * halfCycles);
          const frontY = by + arch + wave;
          const backY = Math.max(frontY, by + arch + depth * env - wave * 0.65);
          frontBottomEdge.push({ x: bx, y: frontY });
          backBottomEdge.push({ x: bx, y: backY });
        }
      } else {
        frontBottomEdge.push(botL, botR);
      }

      partsOut.push({
        id: `${kind}-${partIndex}-${side > 0 ? "r" : "l"}`,
        kind,
        side,
        trim,
        waves,
        isFocus: kind === focusPartName,
        rows: effectiveRows,
        leftEdge,
        rightEdge,
        frontTopEdge,
        backTopEdge,
        frontBottomEdge,
        backBottomEdge,
        bottomRipple,
        focusSpan,
      });
    }
  }

  partsOut.sort((a, b) => PART_Z_ORDER[a.kind] - PART_Z_ORDER[b.kind]);
  return partsOut;
}

function measureBounds(parts: RawPartGeometryCm[]): Bounds2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const visit = (pt: Point2D) => {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  };

  for (const part of parts) {
    part.leftEdge.forEach(visit);
    part.rightEdge.forEach(visit);
    part.frontTopEdge.forEach(visit);
    part.frontBottomEdge.forEach(visit);
    part.backBottomEdge.forEach(visit);
  }

  if (!Number.isFinite(minX)) {
    return { minX: -20, maxX: 20, minY: 0, maxY: 60 };
  }
  return { minX, maxX, minY, maxY };
}

function unionBounds(a: Bounds2D, b: Bounds2D): Bounds2D {
  return {
    minX: Math.min(a.minX, b.minX),
    maxX: Math.max(a.maxX, b.maxX),
    minY: Math.min(a.minY, b.minY),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

function buildSmoothEdgeCommands(pts: Point2D[], smooth: boolean): string {
  if (pts.length <= 1) return "";
  if (!smooth || pts.length === 2) {
    return pts
      .slice(1)
      .map((p) => `L ${fmt(p.x)} ${fmt(p.y)}`)
      .join(" ");
  }

  const cmds: string[] = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    // Preserve sharp shoulder corner between neck row (i=0) and shoulder tip (i=1)
    const tension = i === 0 ? 0.12 : 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;
    cmds.push(
      `C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`,
    );
  }
  return cmds.join(" ");
}

function buildPartOutlineSvg(
  part: RawPartGeometryCm,
  project: (p: Point2D) => Point2D,
): {
  outlinePath: string;
  backHemShadowPath: string;
  backNeckPath: string;
  folds: SilhouetteFoldLine[];
  trims: SilhouetteTrimLine[];
} {
  const smoothSide = part.kind !== "strap" && part.kind !== "collar";
  const topPts = part.frontTopEdge.map(project);
  const rightPts = part.rightEdge.map(project);
  const botPts = part.frontBottomEdge.map(project);
  const leftPts = part.leftEdge.map(project);
  const backBotPts = part.backBottomEdge.map(project);
  const backNeckPts = part.backTopEdge.map(project);

  const outlineSegments: string[] = [
    `M ${fmt(topPts[0].x)} ${fmt(topPts[0].y)}`,
    ...topPts.slice(1).map((p) => `L ${fmt(p.x)} ${fmt(p.y)}`),
  ];

  // Right edge top -> bottom
  outlineSegments.push(buildSmoothEdgeCommands(rightPts, smoothSide));

  // Bottom edge right -> left
  const botRev = botPts.slice().reverse();
  for (let i = 1; i < botRev.length; i += 1) {
    outlineSegments.push(`L ${fmt(botRev[i].x)} ${fmt(botRev[i].y)}`);
  }

  // Left edge bottom -> top
  const leftRev = leftPts.slice().reverse();
  outlineSegments.push(buildSmoothEdgeCommands(leftRev, smoothSide));
  outlineSegments.push("Z");

  const outlinePath = outlineSegments.filter(Boolean).join(" ");

  const backHemShadowPath =
    backBotPts.length > 2
      ? [
          ...botPts.map((p, idx) => `${idx === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`),
          ...backBotPts
            .slice()
            .reverse()
            .map((p) => `L ${fmt(p.x)} ${fmt(p.y)}`),
          "Z",
        ].join(" ")
      : "";

  const backNeckPath =
    backNeckPts.length >= 3
      ? backNeckPts
          .map((p, idx) => `${idx === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`)
          .join(" ")
      : "";

  // Generate subtle vertical / radiating editorial fold troughs & creases
  const folds: SilhouetteFoldLine[] = [];
  const peakRipple = Math.max(
    part.bottomRipple,
    ...part.rows.map((r) => Math.max(0, r[5] ?? 0)),
  );
  const foldAnchorIdx =
    part.kind === "skirt" || part.kind === "leg"
      ? 1
      : part.kind === "sleeve"
        ? Math.min(2, leftPts.length - 2)
        : Math.max(1, leftPts.length - 2);

  const effectiveRipple = part.kind === "sleeve" ? peakRipple : part.bottomRipple;
  if (
    effectiveRipple > 0.22 &&
    leftPts.length >= 2 &&
    (part.kind === "skirt" || part.kind === "body" || part.kind === "sleeve" || part.kind === "leg")
  ) {
    const startL = leftPts[Math.min(foldAnchorIdx, leftPts.length - 2)];
    const startR = rightPts[Math.min(foldAnchorIdx, rightPts.length - 2)];
    const endL = botPts[0];
    const endR = botPts[botPts.length - 1];

    const foldCount =
      part.kind === "skirt"
        ? Math.min(6, Math.max(2, Math.round(effectiveRipple * 2.2)))
        : part.kind === "body"
          ? Math.min(5, Math.max(2, Math.round(effectiveRipple * 1.8)))
          : Math.min(3, Math.max(2, Math.round(effectiveRipple * 2.1)));

    const intensity = clamp(effectiveRipple / 1.4, 0.2, 0.82);

    for (let i = 0; i < foldCount; i += 1) {
      const u = (i + 1) / (foldCount + 1);
      const sx = startL.x + (startR.x - startL.x) * u;
      const sy = startL.y + (startR.y - startL.y) * u;
      const botSampleIdx = Math.min(
        botPts.length - 1,
        Math.round(u * (botPts.length - 1)),
      );
      const ex = botPts[botSampleIdx]?.x ?? endL.x + (endR.x - endL.x) * u;
      const ey = (botPts[botSampleIdx]?.y ?? endL.y + (endR.y - endL.y) * u) - 1.2;
      const mx = (sx + ex) / 2;
      const my = sy + (ey - sy) * 0.54;
      const halfTop = 0.65;
      const halfBot = clamp(Math.abs(endR.x - endL.x) * 0.045, 1.4, 4.4);

      folds.push({
        id: `${part.id}-fold-${i}`,
        troughPath: [
          `M ${fmt(sx - halfTop)} ${fmt(sy)}`,
          `Q ${fmt(mx - halfBot * 0.5)} ${fmt(my)} ${fmt(ex - halfBot)} ${fmt(ey)}`,
          `L ${fmt(ex + halfBot)} ${fmt(ey)}`,
          `Q ${fmt(mx + halfBot * 0.5)} ${fmt(my)} ${fmt(sx + halfTop)} ${fmt(sy)}`,
          "Z",
        ].join(" "),
        creasePath: `M ${fmt(sx)} ${fmt(sy + 2)} Q ${fmt(mx)} ${fmt(my)} ${fmt(ex)} ${fmt(ey - 0.8)}`,
        intensity,
      });
    }
  }

  // Generate signature construction hairlines (placket, waist seam, cuff seam, pockets, baffles)
  const trims: SilhouetteTrimLine[] = [];
  const topCenter = {
    x: (topPts[0].x + topPts[topPts.length - 1].x) / 2,
    y: Math.max(...topPts.map((p) => p.y)),
  };
  const botCenter = {
    x: (botPts[0].x + botPts[botPts.length - 1].x) / 2,
    y: (botPts[0].y + botPts[botPts.length - 1].y) / 2,
  };

  if (part.kind === "body") {
    const tName = part.trim;
    if (
      tName === "button" ||
      tName === "zip" ||
      tName === "denim" ||
      tName === "field" ||
      tName === "tailored" ||
      tName === "double"
    ) {
      trims.push({
        id: `${part.id}-placket`,
        path: `M ${fmt(topCenter.x)} ${fmt(topCenter.y)} L ${fmt(botCenter.x)} ${fmt(botCenter.y - 2)}`,
        dashed: tName === "zip",
        opacity: 0.42,
      });
    }
    if (tName === "polo") {
      const midY = topCenter.y + (botCenter.y - topCenter.y) * 0.32;
      trims.push({
        id: `${part.id}-polo-placket`,
        path: `M ${fmt(topCenter.x)} ${fmt(topCenter.y)} L ${fmt(topCenter.x)} ${fmt(midY)}`,
        opacity: 0.5,
      });
    }
    if (tName === "wrap" || tName === "qipao") {
      const waistIdx = Math.min(leftPts.length - 2, Math.max(2, Math.floor(leftPts.length * 0.68)));
      const target = rightPts[waistIdx] ?? botPts[botPts.length - 1];
      trims.push({
        id: `${part.id}-diag-wrap`,
        path: `M ${fmt(topPts[0].x + (topPts[topPts.length - 1].x - topPts[0].x) * 0.2)} ${fmt(topPts[0].y + 2)} Q ${fmt(topCenter.x + 4)} ${fmt((topCenter.y + target.y) * 0.5)} ${fmt(target.x - 1)} ${fmt(target.y)}`,
        opacity: 0.46,
      });
    }
    if (tName === "belt" || tName === "peplum" || tName === "gather" || tName === "yoke") {
      const rowRatio = tName === "yoke" ? 0.28 : 0.58;
      const rowIdx = Math.min(
        leftPts.length - 2,
        Math.max(1, Math.round((leftPts.length - 1) * rowRatio)),
      );
      const lPt = leftPts[rowIdx];
      const rPt = rightPts[rowIdx];
      trims.push({
        id: `${part.id}-horiz-seam`,
        path: `M ${fmt(lPt.x)} ${fmt(lPt.y)} Q ${fmt((lPt.x + rPt.x) / 2)} ${fmt((lPt.y + rPt.y) / 2 + 1.4)} ${fmt(rPt.x)} ${fmt(rPt.y)}`,
        opacity: 0.46,
      });
    }
    if (tName === "pouch" && leftPts.length >= 3) {
      const pTopY = topCenter.y + (botCenter.y - topCenter.y) * 0.58;
      const pBotY = botCenter.y - 6;
      const halfW = Math.abs(rightPts[rightPts.length - 1].x - leftPts[leftPts.length - 1].x) * 0.3;
      trims.push({
        id: `${part.id}-pouch`,
        path: `M ${fmt(topCenter.x - halfW * 0.72)} ${fmt(pTopY)} L ${fmt(topCenter.x + halfW * 0.72)} ${fmt(pTopY)} L ${fmt(topCenter.x + halfW)} ${fmt(pBotY)} L ${fmt(topCenter.x - halfW)} ${fmt(pBotY)} Z`,
        opacity: 0.36,
      });
    }
    if (tName === "rib" && leftPts.length >= 3) {
      const ribL = leftPts[leftPts.length - 2];
      const ribR = rightPts[rightPts.length - 2];
      trims.push({
        id: `${part.id}-rib-band`,
        path: `M ${fmt(ribL.x)} ${fmt(ribL.y)} L ${fmt(ribR.x)} ${fmt(ribR.y)}`,
        opacity: 0.42,
      });
    }
    if (tName === "quilt") {
      for (let q = 2; q < leftPts.length - 1; q += 3) {
        trims.push({
          id: `${part.id}-baffle-${q}`,
          path: `M ${fmt(leftPts[q].x)} ${fmt(leftPts[q].y)} L ${fmt(rightPts[q].x)} ${fmt(rightPts[q].y)}`,
          opacity: 0.25,
        });
      }
    }
  } else if (part.kind === "skirt" && leftPts.length >= 2) {
    const wbL = leftPts[1];
    const wbR = rightPts[1];
    trims.push({
      id: `${part.id}-waistband`,
      path: `M ${fmt(wbL.x)} ${fmt(wbL.y)} Q ${fmt((wbL.x + wbR.x) / 2)} ${fmt((wbL.y + wbR.y) / 2 + 1.2)} ${fmt(wbR.x)} ${fmt(wbR.y)}`,
      opacity: 0.48,
    });
    if (part.trim === "tier" && leftPts.length >= 4) {
      for (let k = 2; k < leftPts.length - 1; k += 1) {
        trims.push({
          id: `${part.id}-tier-${k}`,
          path: `M ${fmt(leftPts[k].x)} ${fmt(leftPts[k].y)} Q ${fmt((leftPts[k].x + rightPts[k].x) / 2)} ${fmt((leftPts[k].y + rightPts[k].y) / 2 + 1.6)} ${fmt(rightPts[k].x)} ${fmt(rightPts[k].y)}`,
          opacity: 0.36,
        });
      }
    }
  } else if (part.kind === "sleeve" && leftPts.length >= 4) {
    const lastRow = part.rows[part.rows.length - 1];
    if (lastRow[9] >= 1) {
      const cuffL = leftPts[leftPts.length - 2];
      const cuffR = rightPts[rightPts.length - 2];
      trims.push({
        id: `${part.id}-cuff-seam`,
        path: `M ${fmt(cuffL.x)} ${fmt(cuffL.y)} L ${fmt(cuffR.x)} ${fmt(cuffR.y)}`,
        opacity: 0.45,
      });
    }
  } else if (part.kind === "leg" && leftPts.length >= 3) {
    const wbL = leftPts[1];
    const wbR = rightPts[1];
    trims.push({
      id: `${part.id}-leg-waist`,
      path: `M ${fmt(wbL.x)} ${fmt(wbL.y)} L ${fmt(wbR.x)} ${fmt(wbR.y)}`,
      opacity: 0.38,
    });
    if (part.trim === "crease") {
      const midTopX = (leftPts[2].x + rightPts[2].x) / 2;
      const midBotX = (botPts[0].x + botPts[botPts.length - 1].x) / 2;
      trims.push({
        id: `${part.id}-crease`,
        path: `M ${fmt(midTopX)} ${fmt(leftPts[2].y)} L ${fmt(midBotX)} ${fmt(botCenter.y - 3)}`,
        dashed: true,
        opacity: 0.3,
      });
    }
  }

  // Subtle hem stitch hairline on skirt / body
  if ((part.kind === "skirt" || part.kind === "body") && botPts.length >= 2) {
    trims.push({
      id: `${part.id}-hem-stitch`,
      path: botPts
        .map((p, idx) => `${idx === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y - 3.2)}`)
        .join(" "),
      dashed: true,
      opacity: 0.26,
    });
  }

  return { outlinePath, backHemShadowPath, backNeckPath, folds, trims };
}

function buildFlatPatternDrawing(
  rawStyle: RawStyleDef,
  tActive: number,
  tDefault: number,
): FlatPatternDrawing {
  const evalPiecePoints = (piece: RawPieceDef, t: number): Point2D[] => {
    let pts = piece[2].map(([gx, gy]) => ({
      x: lerpScalar(gx, t),
      y: lerpScalar(gy, t),
    }));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    // Rotate very wide horizontal strips (collars/cuffs/waistbands) vertically like wardrobe.js
    if (spanX > 3 * Math.max(spanY, 1e-4)) {
      pts = pts.map((p) => ({ x: -p.y, y: p.x }));
    }
    return pts;
  };

  // Compute locked column widths from both min (0) and max (1) so pieces stay anchored while grading
  const gapCm = 7;
  const layoutSlots = rawStyle.pieces.map((piece) => {
    const pMin = evalPiecePoints(piece, 0);
    const pMax = evalPiecePoints(piece, 1);
    const allPts = [...pMin, ...pMax];
    const minX = Math.min(...allPts.map((p) => p.x));
    const maxX = Math.max(...allPts.map((p) => p.x));
    const minY = Math.min(...allPts.map((p) => p.y));
    const maxY = Math.max(...allPts.map((p) => p.y));
    return {
      name: piece[0],
      cutCount: piece[1],
      cxCm: (minX + maxX) / 2,
      minYCm: minY,
      maxWidthCm: Math.max(6, maxX - minX),
      maxHeightCm: Math.max(6, maxY - minY),
    };
  });

  const totalWidthCm =
    layoutSlots.reduce((sum, s) => sum + s.maxWidthCm, 0) +
    gapCm * Math.max(0, layoutSlots.length - 1);
  const maxHeightCm = Math.max(...layoutSlots.map((s) => s.maxHeightCm), 10);

  const availW = DIAL_SVG_VIEW_W - 24;
  const availH = DIAL_SVG_VIEW_H - 46;
  const scale = Math.min(availW / Math.max(totalWidthCm, 1), availH / maxHeightCm);
  const startX = (DIAL_SVG_VIEW_W - totalWidthCm * scale) / 2;
  const startY = 20 + (availH - maxHeightCm * scale) / 2;

  let cursorX = startX;
  const pieces: FlatPatternPieceSvg[] = rawStyle.pieces.map((piece, idx) => {
    const slot = layoutSlots[idx];
    const slotCenterX = cursorX + (slot.maxWidthCm * scale) / 2;

    const toSvg = (pts: Point2D[]) =>
      pts.map((p) => ({
        x: slotCenterX + (p.x - slot.cxCm) * scale,
        y: startY + (p.y - slot.minYCm) * scale,
      }));

    const activePtsCm = evalPiecePoints(piece, tActive);
    const ghostPtsCm = evalPiecePoints(piece, tDefault);

    const activeSvg = toSvg(activePtsCm);
    const ghostSvg = toSvg(ghostPtsCm);

    const xsCm = activePtsCm.map((p) => p.x);
    const ysCm = activePtsCm.map((p) => p.y);
    const widthCm = +(Math.max(...xsCm) - Math.min(...xsCm)).toFixed(1);
    const heightCm = +(Math.max(...ysCm) - Math.min(...ysCm)).toFixed(1);

    const minSvgY = Math.min(...activeSvg.map((p) => p.y));
    const maxSvgY = Math.max(...activeSvg.map((p) => p.y));
    const hSvg = maxSvgY - minSvgY;

    const outlinePath =
      activeSvg.map((p, i) => `${i === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`).join(" ") + " Z";
    const ghostOutlinePath =
      ghostSvg.map((p, i) => `${i === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`).join(" ") + " Z";

    const pieceEntry: FlatPatternPieceSvg = {
      id: `${piece[0]}-${idx}`,
      name: piece[0],
      cutCount: piece[1],
      outlinePath,
      ghostOutlinePath,
      grainline: {
        x: slotCenterX,
        y1: minSvgY + hSvg * 0.24,
        y2: minSvgY + hSvg * 0.78,
      },
      labelX: slotCenterX,
      labelY: startY + slot.maxHeightCm * scale + 13,
      widthCm,
      heightCm,
    };

    cursorX += (slot.maxWidthCm + gapCm) * scale;
    return pieceEntry;
  });

  return {
    viewBox: `0 0 ${DIAL_SVG_VIEW_W} ${DIAL_SVG_VIEW_H}`,
    pieces,
  };
}

export function gradeGarmentStyle(
  styleId: string,
  rawValueCm?: number,
): GradedGarmentResult {
  const rawStyle = CATALOG.styles[styleId];
  const summary = STYLE_MAP.get(styleId);
  if (!rawStyle || !summary) {
    throw new Error(`Unknown garment style: ${styleId}`);
  }

  const measure = getMeasureInfo(rawStyle.measure);
  const minCm = rawStyle.sweep[0];
  const maxCm = rawStyle.sweep[3];
  const baselineCm = rawStyle.default;

  const valueCm =
    rawValueCm === undefined || !Number.isFinite(rawValueCm)
      ? baselineCm
      : Math.round(clamp(rawValueCm, minCm, maxCm) * 10) / 10;

  const span = maxCm - minCm;
  const tActive = span > 1e-6 ? clamp((valueCm - minCm) / span, 0, 1) : 0;
  const tDefault = span > 1e-6 ? clamp((baselineCm - minCm) / span, 0, 1) : 0;

  const measurementsCm: Record<string, number> = {};
  const baselineMeasurementsCm: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawStyle.cm)) {
    measurementsCm[k] = Math.round(lerpScalar(v, tActive) * 10) / 10;
    baselineMeasurementsCm[k] = Math.round(lerpScalar(v, tDefault) * 10) / 10;
  }

  const deltaCm = Math.round((valueCm - baselineCm) * 10) / 10;
  const perPanelDeltaCm = Math.round((deltaCm / measure.divisor) * 100) / 100;

  // Compute locked bounding box from min (t=0) and max (t=1) so silhouette stays visually anchored
  const minParts = buildPartGeometryCm(rawStyle, 0);
  const maxParts = buildPartGeometryCm(rawStyle, 1);
  const lockedBounds = unionBounds(measureBounds(minParts), measureBounds(maxParts));

  const cmWidth = Math.max(12, lockedBounds.maxX - lockedBounds.minX);
  const cmHeight = Math.max(12, lockedBounds.maxY - lockedBounds.minY);
  const availW = DIAL_SVG_VIEW_W - STAGE_PAD_X * 2;
  const availH = DIAL_SVG_VIEW_H - STAGE_PAD_TOP - STAGE_PAD_BOTTOM;
  const scale = Math.min(availW / cmWidth, availH / cmHeight);
  const cmCenterX = (lockedBounds.minX + lockedBounds.maxX) / 2;
  const offsetY = STAGE_PAD_TOP + (availH - cmHeight * scale) / 2;

  // Both endpoints share one camera. Keep the stroke and the reference outline inside it.
  const pad = 6;
  const visualViewBox = [
    DIAL_SVG_CX - cmWidth * scale / 2 - pad, offsetY - pad,
    cmWidth * scale + 2 * pad, cmHeight * scale + 2 * pad,
  ].join(" ");

  const project = (pt: Point2D): Point2D => ({
    x: DIAL_SVG_CX + (pt.x - cmCenterX) * scale,
    y: offsetY + (pt.y - lockedBounds.minY) * scale,
  });

  const activeRawParts = buildPartGeometryCm(rawStyle, tActive);
  const ghostRawParts = buildPartGeometryCm(rawStyle, tDefault);

  const parts: SilhouettePartSvg[] = activeRawParts.map((part) => {
    const built = buildPartOutlineSvg(part, project);
    return {
      id: part.id,
      kind: part.kind,
      side: part.side,
      isFocus: part.isFocus,
      outlinePath: built.outlinePath,
      backHemShadowPath: built.backHemShadowPath,
      backNeckPath: built.backNeckPath,
      folds: built.folds,
      trims: built.trims,
    };
  });

  const ghostOutlines = ghostRawParts.map((part) => ({
    id: `ghost-${part.id}`,
    path: buildPartOutlineSvg(part, project).outlinePath,
  }));

  // Compute active bounds in SVG space for crisp dimension bracket placement
  const activeBoundsCm = measureBounds(activeRawParts);
  const topLeftSvg = project({ x: activeBoundsCm.minX, y: activeBoundsCm.minY });
  const botRightSvg = project({ x: activeBoundsCm.maxX, y: activeBoundsCm.maxY });

  const focusPartMatch =
    activeRawParts.find((p) => p.isFocus && p.side === 1 && p.focusSpan) ??
    activeRawParts.find((p) => p.isFocus && p.focusSpan);

  // Mark the actual graded section. The catalog focus may instead point at
  // a neighbouring ungraded hip row (e.g. the wrap skirt and playsuit).
  let focusLine: SilhouetteDrawing["focusLine"] = null;
  if (focusPartMatch) {
    const { leftEdge, rightEdge, rows } = focusPartMatch;
    const last = rows.length - 1;
    const key = rawStyle.measure;
    const center = (i: number) => ({
      x: (leftEdge[i].x + rightEdge[i].x) / 2, y: rows[i][0],
    });
    if (!measure.isLength) {
      const control = rawStyle.parts.find(([kind]) => kind === focusPartMatch.kind)![3];
      const section = control.findIndex(row => Array.isArray(row[1]) &&
        row[1][0] === summary.minCm && row[1][1] === summary.maxCm);
      const index = section >= 0 ? section : Math.min(last, rawStyle.focus[1]);
      if (Array.isArray(control[index][1])) {
        focusLine = { from: project(leftEdge[index]), to: project(rightEdge[index]) };
      }
    } else if (key === "inseam") {
      const rise = rows.findIndex(row => Math.abs(rows[last][0] - row[0] - valueCm) < 0.1);
      if (rise >= 0) focusLine = { from: project(leftEdge[rise]), to: project(leftEdge[last]) };
    } else {
      focusLine = { from: project(center(0)), to: project(center(last)) };
    }
  }

  const valueText = `${valueCm % 1 === 0 ? valueCm.toFixed(0) : valueCm.toFixed(1)} cm`;
  const deltaText =
    Math.abs(deltaCm) < 0.05
      ? "0 cm"
      : `${deltaCm > 0 ? "+" : ""}${deltaCm % 1 === 0 ? deltaCm.toFixed(0) : deltaCm.toFixed(1)} cm`;

  let dimension: SilhouetteDimensionGuide;
  if (measure.isLength) {
    const bracketX = Math.min(DIAL_SVG_VIEW_W - 14, botRightSvg.x + 12);
    const dimY1 = topLeftSvg.y;
    const dimY2 = botRightSvg.y;
    dimension = {
      orientation: "vertical",
      x1: bracketX,
      y1: dimY1,
      x2: bracketX,
      y2: dimY2,
      labelX: DIAL_SVG_CX,
      labelY: DIAL_SVG_VIEW_H - 13,
      valueText,
      deltaText,
    };
  } else {
    const spanY = DIAL_SVG_VIEW_H - 15;
    let x1 = topLeftSvg.x;
    let x2 = botRightSvg.x;
    if (focusPartMatch?.focusSpan) {
      const p1 = project({ x: focusPartMatch.focusSpan.x1, y: focusPartMatch.focusSpan.y });
      const p2 = project({ x: focusPartMatch.focusSpan.x2, y: focusPartMatch.focusSpan.y });
      if (Math.abs(p2.x - p1.x) >= 16) {
        x1 = Math.min(p1.x, p2.x);
        x2 = Math.max(p1.x, p2.x);
      }
    }
    dimension = {
      orientation: "horizontal",
      x1,
      y1: spanY,
      x2,
      y2: spanY,
      labelX: DIAL_SVG_CX,
      labelY: spanY,
      valueText,
      deltaText,
    };
  }

  const flatPattern = buildFlatPatternDrawing(rawStyle, tActive, tDefault);

  return {
    style: summary,
    measure,
    valueCm,
    baselineCm,
    deltaCm,
    perPanelDeltaCm,
    normalized: tActive,
    measurementsCm,
    baselineMeasurementsCm,
    silhouette: {
      visualViewBox,
      focusLine,
      viewBox: `0 0 ${DIAL_SVG_VIEW_W} ${DIAL_SVG_VIEW_H}`,
      centerX: DIAL_SVG_CX,
      topGuideY: topLeftSvg.y,
      midGuideY: (topLeftSvg.y + botRightSvg.y) / 2,
      bottomGuideY: botRightSvg.y,
      parts,
      ghostOutlines,
      dimension,
    },
    flatPattern,
  };
}

export function buildParametricDialReceipt(
  graded: GradedGarmentResult,
  locale: "zh-CN" | "en",
  status: "confirmed" | "guessed" = "confirmed",
): ParametricDialReceipt {
  return {
    styleId: graded.style.id,
    group: graded.style.group,
    label: locale === "zh-CN" ? graded.style.label : graded.style.en,
    measureKey: graded.style.measure,
    valueCm: graded.valueCm,
    baselineCm: graded.baselineCm,
    minCm: graded.style.minCm,
    maxCm: graded.style.maxCm,
    status,
    updatedAt: new Date().toISOString(),
  };
}
