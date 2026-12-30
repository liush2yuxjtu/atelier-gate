import { ERP_STRETCH_TIERS } from "../../shared/fabric-stretch-tiers.mjs";
import {
  resolveClothPhysics,
  resolveFabricOptical,
  type ClothPhysicsProfile,
  type FabricOpticalProfile,
} from "./fabricPhysicsPresets.ts";
import { buildGarmentFeel } from "./garmentSpec.ts";
import type { MeshGeometry } from "./liteViewer3d";
import type {
  FabricChoice,
  FabricDrapeCompareEntry,
  FabricDrapeCompareReceipt,
  FabricElasticityTier,
  FabricSelection,
  GarmentPackage,
  PrototypeRoute,
} from "./types";

// ============================================================================
// 1. 10 FreeSewing 4.11.0 Base Slopers
// ============================================================================

export const SLOPER_IDS = [
  "bella",
  "breanna",
  "teagan",
  "sophie",
  "sasha",
  "sarah",
  "sandy",
  "titan",
  "simone",
  "jaeger",
] as const;

export type SloperId = (typeof SLOPER_IDS)[number];
export type SloperGrainDeg = 0 | 45;
export type SloperCameraPreset = "front" | "angle45" | "back";

export interface SloperDefinition {
  id: SloperId;
  category: "bodice" | "top" | "dress" | "skirt" | "trousers" | "outerwear";
  drapeForm: FabricDrapeCompareReceipt["form"];
  cameraTargetY: number;
  cameraDist: number;
  hasSleeves: boolean;
  isLowerBody: boolean;
  recommendedTier: FabricElasticityTier;
}

export const SLOPER_DEFINITIONS: Record<SloperId, SloperDefinition> = {
  bella: {
    id: "bella",
    category: "bodice",
    drapeForm: "bodice_hem",
    cameraTargetY: 1.28,
    cameraDist: 2.22,
    hasSleeves: false,
    isLowerBody: false,
    recommendedTier: "none",
  },
  breanna: {
    id: "breanna",
    category: "bodice",
    drapeForm: "lantern_sleeve",
    cameraTargetY: 1.26,
    cameraDist: 2.38,
    hasSleeves: true,
    isLowerBody: false,
    recommendedTier: "slight",
  },
  teagan: {
    id: "teagan",
    category: "top",
    drapeForm: "bodice_hem",
    cameraTargetY: 1.26,
    cameraDist: 2.26,
    hasSleeves: true,
    isLowerBody: false,
    recommendedTier: "medium",
  },
  sophie: {
    id: "sophie",
    category: "dress",
    drapeForm: "bias_drape",
    cameraTargetY: 0.90,
    cameraDist: 3.36,
    hasSleeves: false,
    isLowerBody: true,
    recommendedTier: "slight",
  },
  sasha: {
    id: "sasha",
    category: "dress",
    drapeForm: "flare_skirt",
    cameraTargetY: 0.92,
    cameraDist: 3.30,
    hasSleeves: false,
    isLowerBody: true,
    recommendedTier: "none",
  },
  sarah: {
    id: "sarah",
    category: "skirt",
    drapeForm: "bodice_hem",
    cameraTargetY: 0.86,
    cameraDist: 2.58,
    hasSleeves: false,
    isLowerBody: true,
    recommendedTier: "none",
  },
  sandy: {
    id: "sandy",
    category: "skirt",
    drapeForm: "flare_skirt",
    cameraTargetY: 0.82,
    cameraDist: 2.74,
    hasSleeves: false,
    isLowerBody: true,
    recommendedTier: "none",
  },
  titan: {
    id: "titan",
    category: "trousers",
    drapeForm: "bodice_hem",
    cameraTargetY: 0.68,
    cameraDist: 2.86,
    hasSleeves: false,
    isLowerBody: true,
    recommendedTier: "slight",
  },
  simone: {
    id: "simone",
    category: "top",
    drapeForm: "lantern_sleeve",
    cameraTargetY: 1.24,
    cameraDist: 2.38,
    hasSleeves: true,
    isLowerBody: false,
    recommendedTier: "none",
  },
  jaeger: {
    id: "jaeger",
    category: "outerwear",
    drapeForm: "lantern_sleeve",
    cameraTargetY: 1.22,
    cameraDist: 2.44,
    hasSleeves: true,
    isLowerBody: false,
    recommendedTier: "none",
  },
};

export const CAMERA_PRESET_ANGLES: Record<SloperCameraPreset, { yaw: number; pitch: number }> = {
  front: { yaw: 0.12, pitch: 0.06 },
  angle45: { yaw: 0.78, pitch: 0.08 },
  back: { yaw: Math.PI - 0.10, pitch: 0.07 },
};

// ============================================================================
// 2. All 15 Calibrated Physical Fabrics Grouped Across All 4 Stretch Tiers
// ============================================================================

export const SLOPER_PRESET_IDS = [
  "01_chiffon_sheer",
  "02_satin_charmeuse",
  "03_cotton_poplin_shirt",
  "04_woven_stretch_4way",
  "05_linen_slub_crisp",
  "06_woven_twill_suiting",
  "07_denim_heavy",
  "08_wool_tweed_coat",
  "09_knit_jersey_tee",
  "10_knit_nylon_spandex",
  "11_knit_rib_2x2",
  "12_knit_scuba_interlock",
  "13_knit_fleece_heavy",
  "14_velvet_suede_plush",
  "15_pu_lace_specialty",
] as const;

export type SloperPresetId = (typeof SLOPER_PRESET_IDS)[number];

export interface SloperFabricCatalogItem {
  presetId: SloperPresetId;
  fabricClass: FabricChoice;
  tier: FabricElasticityTier;
  erpCode: 4 | 3 | 2 | 1;
  prototypeRoute: PrototypeRoute;
  stockCount: number;
  drapeHint: "fluid" | "moderate" | "firm";
  swatchHex: string;
  physics: ClothPhysicsProfile;
  optical: FabricOpticalProfile;
}

interface RawFabricSpec {
  presetId: SloperPresetId;
  fabricClass: FabricChoice;
  tier: FabricElasticityTier;
  prototypeRoute: PrototypeRoute;
  stockCount: number;
  drapeHint: "fluid" | "moderate" | "firm";
  opticalPatch?: Partial<FabricOpticalProfile>;
}

const RAW_FABRIC_SPECS: readonly RawFabricSpec[] = [
  // Tier 4: Rigid / Non-stretch (0-5% weft) - 6 woven fabrics
  {
    presetId: "01_chiffon_sheer",
    fabricClass: "chiffon",
    tier: "none",
    prototypeRoute: "woven_positive_ease",
    stockCount: 352,
    drapeHint: "fluid",
    opticalPatch: { alpha: 0.64, sheen: 0.34, rough: 0.42 },
  },
  {
    presetId: "02_satin_charmeuse",
    fabricClass: "satin",
    tier: "none",
    prototypeRoute: "woven_positive_ease",
    stockCount: 337,
    drapeHint: "fluid",
    opticalPatch: { sheen: 0.88, rough: 0.16, alpha: 0.99 },
  },
  {
    presetId: "03_cotton_poplin_shirt",
    fabricClass: "poplin",
    tier: "none",
    prototypeRoute: "woven_positive_ease",
    stockCount: 386,
    drapeHint: "moderate",
  },
  {
    presetId: "05_linen_slub_crisp",
    fabricClass: "poplin",
    tier: "none",
    prototypeRoute: "woven_positive_ease",
    stockCount: 188,
    drapeHint: "firm",
  },
  {
    presetId: "06_woven_twill_suiting",
    fabricClass: "twill",
    tier: "none",
    prototypeRoute: "woven_positive_ease",
    stockCount: 143,
    drapeHint: "firm",
  },
  {
    presetId: "08_wool_tweed_coat",
    fabricClass: "twill",
    tier: "none",
    prototypeRoute: "woven_positive_ease",
    stockCount: 168,
    drapeHint: "firm",
  },

  // Tier 3: Slight stretch (5-25% weft) - 3 fabrics
  {
    presetId: "04_woven_stretch_4way",
    fabricClass: "poplin",
    tier: "slight",
    prototypeRoute: "woven_positive_ease",
    stockCount: 260,
    drapeHint: "moderate",
  },
  {
    presetId: "07_denim_heavy",
    fabricClass: "denim",
    tier: "slight",
    prototypeRoute: "woven_positive_ease",
    stockCount: 52,
    drapeHint: "firm",
  },
  {
    presetId: "13_knit_fleece_heavy",
    fabricClass: "french_terry",
    tier: "slight",
    prototypeRoute: "knit_negative_ease",
    stockCount: 117,
    drapeHint: "firm",
  },

  // Tier 2: Medium stretch (25-50% weft) - 3 knits / plush
  {
    presetId: "09_knit_jersey_tee",
    fabricClass: "jersey",
    tier: "medium",
    prototypeRoute: "knit_negative_ease",
    stockCount: 243,
    drapeHint: "fluid",
  },
  {
    presetId: "12_knit_scuba_interlock",
    fabricClass: "heavy_knit",
    tier: "medium",
    prototypeRoute: "knit_negative_ease",
    stockCount: 160,
    drapeHint: "firm",
  },
  {
    presetId: "14_velvet_suede_plush",
    fabricClass: "heavy_knit",
    tier: "medium",
    prototypeRoute: "knit_negative_ease",
    stockCount: 40,
    drapeHint: "fluid",
    opticalPatch: { fuzz: 0.92, sheen: 0.28 },
  },

  // Tier 1: High stretch (50%+ weft) - 3 high-stretch knits & sheer lace
  {
    presetId: "10_knit_nylon_spandex",
    fabricClass: "jersey",
    tier: "high",
    prototypeRoute: "knit_negative_ease",
    stockCount: 135,
    drapeHint: "fluid",
    opticalPatch: { sheen: 0.54, rough: 0.30 },
  },
  {
    presetId: "11_knit_rib_2x2",
    fabricClass: "rib_knit",
    tier: "high",
    prototypeRoute: "knit_negative_ease",
    stockCount: 142,
    drapeHint: "moderate",
  },
  {
    presetId: "15_pu_lace_specialty",
    fabricClass: "lace_mesh",
    tier: "high",
    prototypeRoute: "knit_negative_ease",
    stockCount: 359,
    drapeHint: "fluid",
    opticalPatch: { alpha: 0.72, lace: 1.0, sheen: 0.36 },
  },
];

const NEUTRAL_FEEL = buildGarmentFeel("soft_a", "loose", {
  collarFuse: false,
  placketFuse: false,
  cuffFuse: false,
});

function rgb01ToHex(rgb: readonly [number, number, number]): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0");
  return `#${toByte(rgb[0])}${toByte(rgb[1])}${toByte(rgb[2])}`;
}

function tierToCode(tier: FabricElasticityTier): 4 | 3 | 2 | 1 {
  const found = ERP_STRETCH_TIERS.find((entry) => entry.tier === tier);
  return (found?.erpCode ?? 4) as 4 | 3 | 2 | 1;
}

export const SLOPER_FABRIC_CATALOG: readonly SloperFabricCatalogItem[] = RAW_FABRIC_SPECS.map((spec) => {
  const syntheticSelection: FabricSelection = {
    skuId: spec.presetId,
    availability: "in_stock",
    name: { "zh-CN": spec.presetId, en: spec.presetId },
    elasticityTier: spec.tier,
    prototypeRoute: spec.prototypeRoute,
    physics: { warpStretchPct: null, weftStretchPct: null, gsm: 0, bending: null },
    company: {
      spu: spec.presetId,
      colorCard: spec.presetId,
      composition: spec.presetId,
      gsm: 0,
      elasticityTier: spec.tier,
      k: 1,
      drapeHint: spec.drapeHint,
      physicsPresetId: spec.presetId,
      risk: [],
    },
  };
  // Pass null gsm so resolveClothPhysics uses the exact calibrated preset weight from fabricPhysicsPresets.ts
  const physicsInput: FabricSelection = {
    ...syntheticSelection,
    physics: { warpStretchPct: null, weftStretchPct: null, gsm: Number.NaN, bending: null },
    company: {
      ...syntheticSelection.company!,
      gsm: Number.NaN,
    },
  };
  const resolvedPhysics = resolveClothPhysics(
    {
      ...physicsInput,
      physics: { warpStretchPct: null, weftStretchPct: null, gsm: undefined as unknown as number, bending: null },
      company: { ...physicsInput.company!, gsm: undefined as unknown as number },
    },
    NEUTRAL_FEEL,
    spec.fabricClass,
  );
  const baseOptical = resolveFabricOptical(syntheticSelection, spec.fabricClass, "auto");
  const optical: FabricOpticalProfile = {
    ...baseOptical,
    ...spec.opticalPatch,
  };
  return {
    presetId: spec.presetId,
    fabricClass: spec.fabricClass,
    tier: spec.tier,
    erpCode: tierToCode(spec.tier),
    prototypeRoute: spec.prototypeRoute,
    stockCount: spec.stockCount,
    drapeHint: spec.drapeHint,
    swatchHex: rgb01ToHex(optical.color),
    physics: resolvedPhysics,
    optical,
  };
});

const CATALOG_BY_ID = new Map<string, SloperFabricCatalogItem>(
  SLOPER_FABRIC_CATALOG.map((item) => [item.presetId, item]),
);

export function getFabricCatalogItem(presetId: string | null | undefined): SloperFabricCatalogItem {
  if (presetId && CATALOG_BY_ID.has(presetId)) {
    return CATALOG_BY_ID.get(presetId)!;
  }
  return SLOPER_FABRIC_CATALOG[0];
}

export function getFabricsByTier(tier: FabricElasticityTier | "all"): readonly SloperFabricCatalogItem[] {
  if (tier === "all") return SLOPER_FABRIC_CATALOG;
  return SLOPER_FABRIC_CATALOG.filter((item) => item.tier === tier);
}

export function resolvePresetForFabricSelection(
  activeFabric: FabricSelection | null | undefined,
  fallbackClass: FabricChoice | null | undefined,
  activeTier: FabricElasticityTier,
): SloperPresetId {
  const presetId = activeFabric?.company?.physicsPresetId;
  if (presetId && CATALOG_BY_ID.has(presetId)) {
    return presetId as SloperPresetId;
  }
  if (fallbackClass) {
    const exactClassInTier = SLOPER_FABRIC_CATALOG.find(
      (item) => item.fabricClass === fallbackClass && item.tier === activeTier,
    );
    if (exactClassInTier) return exactClassInTier.presetId;
    const anyClassMatch = SLOPER_FABRIC_CATALOG.find((item) => item.fabricClass === fallbackClass);
    if (anyClassMatch) return anyClassMatch.presetId;
  }
  const firstInTier = getFabricsByTier(activeTier)[0];
  return firstInTier ? firstInTier.presetId : "01_chiffon_sheer";
}

export function pickContrastPreset(primaryPresetId: SloperPresetId): SloperPresetId {
  const primary = getFabricCatalogItem(primaryPresetId);
  if (primary.presetId === "01_chiffon_sheer") return "07_denim_heavy";
  if (primary.presetId === "02_satin_charmeuse") return "03_cotton_poplin_shirt";
  if (primary.presetId === "07_denim_heavy") return "01_chiffon_sheer";
  if (primary.prototypeRoute === "knit_negative_ease") return "03_cotton_poplin_shirt";
  return primary.drapeHint === "firm" ? "01_chiffon_sheer" : "06_woven_twill_suiting";
}

// ============================================================================
// 3. Design-Matched FreeSewing Sloper Auto-Selection
// ============================================================================

const KNIT_CLASSES = new Set<FabricChoice>(["jersey", "rib_knit", "heavy_knit", "french_terry"]);
const DRESS_LENGTHS = new Set(["midi", "maxi", "high_slit"]);

export function matchSloperForGarment(garment: Partial<GarmentPackage> | null | undefined): SloperId {
  if (!garment) return "sophie";

  const baseId = (garment.id ?? "").split("__dir-")[0];
  const measureCategory = garment.garmentSpec?.measurements?.category as string | undefined;
  const volumeTier = garment.garmentSpec?.feel?.volumeTier;
  const protoRoute = garment.garmentSpec?.fabric?.prototypeRoute;
  const isKnit = Boolean(
    (garment.fabric && KNIT_CLASSES.has(garment.fabric)) ||
    protoRoute === "knit_negative_ease",
  );

  // Explicit known sample garment precision mappings (while remaining attribute-consistent)
  if (baseId === "draped-maxi") return "sophie";
  if (baseId === "clo-myz0571" || baseId === "charcoal-knit" || baseId === "clo-fuz0473") return "teagan";
  if (baseId === "ivory-corset" || baseId === "honey-halter") return "bella";
  if (baseId === "clo-sya0942") return "breanna";
  if (baseId === "pink-mermaid") return "sasha";

  // Bottoms: trousers vs circle skirt vs basic skirt
  if (garment.scopeTarget === "bottom_only") {
    if (measureCategory === "pants") return "titan";
    if (volumeTier === "full_flare" || garment.silhouette === "architectural") return "sandy";
    return "sarah";
  }

  // Outerwear / structured blazer
  if (
    measureCategory === "coat" ||
    (garment.silhouette === "architectural" &&
      (garment.fabric === "twill" || garment.fabric === "denim") &&
      garment.sleeveStyle !== "sleeveless")
  ) {
    return "jaeger";
  }

  // Tailored woven shirt
  if (
    measureCategory === "shirt" ||
    (!isKnit &&
      (garment.closure === "button_placket" || garment.neckline === "polo_collar") &&
      garment.scopeTarget !== "dress_only")
  ) {
    return "simone";
  }

  // Dresses (draped column vs flared/structured)
  const isDress =
    garment.scopeTarget === "dress_only" ||
    (garment.garmentLength !== undefined &&
      DRESS_LENGTHS.has(garment.garmentLength) &&
      garment.scopeTarget !== "top_only" &&
      !isKnit);

  if (isDress) {
    if (
      garment.corsetBoning &&
      garment.corsetBoning !== "none"
    ) {
      return "sasha";
    }
    if (volumeTier === "full_flare" || volumeTier === "balloon" || garment.silhouette === "architectural") {
      return "sasha";
    }
    return "sophie";
  }

  // Knit tops
  if (isKnit) return "teagan";

  // Sleeveless bodice / corset / halter
  if (
    garment.sleeveStyle === "sleeveless" ||
    garment.neckline === "halter" ||
    (garment.corsetBoning && garment.corsetBoning !== "none")
  ) {
    return "bella";
  }

  // Sleeved woven/sheer bodice
  return "breanna";
}

// ============================================================================
// 4. Mia Calibrated Anatomy & 10-Sloper 3D Geometry Generator
// ============================================================================

const TWO_PI = Math.PI * 2;
const GRAVITY = 9.81;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface TorsoSlice {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  zMid: number;
}

// Measured directly from public/data/mia_avatar_lite.bin (nv=10588)
const MIA_TORSO_SLICES: readonly TorsoSlice[] = [
  { y: 1.56, rx: 0.168, rzFront: 0.072, rzBack: 0.074, zMid: -0.049 },
  { y: 1.50, rx: 0.184, rzFront: 0.088, rzBack: 0.090, zMid: -0.043 },
  { y: 1.44, rx: 0.184, rzFront: 0.110, rzBack: 0.106, zMid: -0.025 },
  { y: 1.38, rx: 0.168, rzFront: 0.114, rzBack: 0.108, zMid: -0.017 },
  { y: 1.30, rx: 0.128, rzFront: 0.088, rzBack: 0.086, zMid: -0.012 },
  { y: 1.22, rx: 0.124, rzFront: 0.080, rzBack: 0.078, zMid: 0.000 },
  { y: 1.12, rx: 0.156, rzFront: 0.100, rzBack: 0.099, zMid: -0.004 },
  { y: 1.00, rx: 0.186, rzFront: 0.110, rzBack: 0.110, zMid: -0.024 },
  { y: 0.90, rx: 0.188, rzFront: 0.104, rzBack: 0.104, zMid: -0.016 },
  { y: 0.78, rx: 0.176, rzFront: 0.086, rzBack: 0.086, zMid: -0.003 },
  { y: 0.60, rx: 0.152, rzFront: 0.070, rzBack: 0.070, zMid: -0.021 },
  { y: 0.44, rx: 0.160, rzFront: 0.062, rzBack: 0.062, zMid: -0.049 },
  { y: 0.25, rx: 0.138, rzFront: 0.048, rzBack: 0.048, zMid: -0.045 },
  { y: 0.14, rx: 0.128, rzFront: 0.054, rzBack: 0.054, zMid: -0.042 },
];

function miaSurfaceRadius(mia: TorsoSlice, cosA: number, sinA: number): number {
  const rz = sinA >= 0 ? mia.rzFront : mia.rzBack;
  const ellR = Math.hypot(cosA * mia.rx, sinA * rz);
  // Real LV3D Mia cross-sections are super-elliptical (squircle) at hips, thighs, and bust apex
  const diag = Math.abs(2 * cosA * sinA);
  const squircleGain =
    0.09 +
    Math.exp(-((mia.y - 0.92) ** 2) / 0.05) * 0.16 +
    Math.exp(-((mia.y - 1.39) ** 2) / 0.016) * 0.18 +
    Math.exp(-((mia.y - 0.62) ** 2) / 0.07) * 0.15;
  return ellR * (1.0 + squircleGain * Math.pow(diag, 1.3));
}

function sampleMiaTorso(y: number): TorsoSlice {
  if (y >= MIA_TORSO_SLICES[0].y) return MIA_TORSO_SLICES[0];
  const last = MIA_TORSO_SLICES[MIA_TORSO_SLICES.length - 1];
  if (y <= last.y) return last;
  for (let i = 0; i < MIA_TORSO_SLICES.length - 1; i++) {
    const hi = MIA_TORSO_SLICES[i];
    const lo = MIA_TORSO_SLICES[i + 1];
    if (y <= hi.y && y >= lo.y) {
      const t = (hi.y - y) / Math.max(1e-5, hi.y - lo.y);
      return {
        y,
        rx: lerp(hi.rx, lo.rx, t),
        rzFront: lerp(hi.rzFront, lo.rzFront, t),
        rzBack: lerp(hi.rzBack, lo.rzBack, t),
        zMid: lerp(hi.zMid, lo.zMid, t),
      };
    }
  }
  return last;
}

// Mia A-pose arm centerline (side = +1 right, -1 left), u in [0, 1] from shoulder socket to wrist
function sampleMiaArm(u: number, side: 1 | -1): { x: number; y: number; z: number; r: number } {
  const x = side * lerp(0.185, 0.515, u);
  const y = lerp(1.468, 1.092, u) - Math.sin(u * Math.PI) * 0.014;
  const z = lerp(-0.058, -0.026, u) - Math.sin(u * Math.PI) * 0.012;
  const r = lerp(0.058, 0.032, u) + Math.exp(-((u - 0.15) ** 2) / 0.04) * 0.006;
  return { x, y, z, r };
}

// Mia leg centerline (side = +1 right, -1 left), y in [0.14, 0.90]
function sampleMiaLeg(y: number, side: 1 | -1): { x: number; z: number; rx: number; rz: number } {
  const t = clamp((0.90 - y) / (0.90 - 0.15), 0, 1);
  const x = side * lerp(0.092, 0.095, Math.sin(t * Math.PI * 0.65));
  const z = lerp(-0.004, -0.046, smoothstep(0.05, 0.72, t));
  const rx = lerp(0.086, 0.034, Math.pow(t, 0.78));
  const rz = lerp(0.086, 0.044, Math.pow(t, 0.80));
  return { x, z, rx, rz };
}

export interface SloperBaseMesh {
  sloperId: SloperId;
  basePos: Float32Array;
  uv: Float32Array;
  idx: Uint16Array;
  /** 0 = pinned to shoulder/waist anchor, 1 = free swinging hem/cuff */
  freeWeight: Float32Array;
  /** 0 = torso, 1 = flared skirt/hem, 2 = sleeve, 3 = trouser leg */
  partMask: Uint8Array;
  /** Azimuthal angle around centerline for coherent drape flutes */
  angleAttr: Float32Array;
  /** Vertical normalized coordinate 0 (top anchor) -> 1 (hem) */
  vAttr: Float32Array;
  hemIndices: Uint16Array;
  anchorY: number;
  restHemY: number;
  restSpanM: number;
  flareGain: number;
}

interface MeshBuilderState {
  pos: number[];
  uv: number[];
  idx: number[];
  freeWeight: number[];
  partMask: number[];
  angleAttr: number[];
  vAttr: number[];
  hemIndices: number[];
}

function createBuilder(): MeshBuilderState {
  return {
    pos: [],
    uv: [],
    idx: [],
    freeWeight: [],
    partMask: [],
    angleAttr: [],
    vAttr: [],
    hemIndices: [],
  };
}

function addTorsoTube(
  b: MeshBuilderState,
  opts: {
    yTop: number;
    yBot: number;
    rows: number;
    cols: number;
    easeX: number;
    easeZ: number;
    flareAtHem: number;
    flareStartV: number;
    necklineDepthFront: number;
    necklineDepthBack: number;
    openFrontSplit?: number;
    shirtTailCurve?: number;
    partMaskLower: number;
    recordHem: boolean;
  },
): void {
  const baseVertex = b.pos.length / 3;
  const { rows, cols } = opts;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const angle = u * TWO_PI; // 0 = +X, PI/2 = +Z (front), PI = -X, 3PI/2 = -Z (back)
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const isFront = sinA >= 0;

      // Neckline scoop at top edge (r === 0 fades cleanly over top 20% of garment)
      const topFade = 1 - smoothstep(0, 0.24, v);
      const frontCenter = Math.pow(Math.max(0, sinA), 2.2);
      const backCenter = Math.pow(Math.max(0, -sinA), 2.2);
      const neckDrop = (opts.necklineDepthFront * frontCenter + opts.necklineDepthBack * backCenter) * topFade;

      // Optional curved shirt-tail hem
      const hemCurve = opts.shirtTailCurve
        ? Math.cos(angle * 2) * opts.shirtTailCurve * smoothstep(0.65, 1, v)
        : 0;

      const y = lerp(opts.yTop, opts.yBot, v) - neckDrop + hemCurve;
      const mia = sampleMiaTorso(y);

      const flareV = smoothstep(opts.flareStartV, 1.0, v);
      const flareOut = opts.flareAtHem * Math.pow(flareV, 1.25);

      // Subtle princess bust shaping
      const bustLift = isFront ? Math.exp(-((y - 1.38) ** 2) / 0.0045) * 0.008 * Math.pow(sinA, 1.6) : 0;

      const rx = mia.rx + opts.easeX + flareOut;
      const rz = (isFront ? mia.rzFront : mia.rzBack) + opts.easeZ + flareOut * 0.92 + bustLift;

      let x = cosA * rx;
      let z = mia.zMid + sinA * rz;

      // Open lapel V-front split for tailored blazer (jaeger)
      if (opts.openFrontSplit && isFront && sinA > 0.72) {
        const lapelOpen = opts.openFrontSplit * (1 - smoothstep(0.0, 0.56, v)) * ((sinA - 0.72) / 0.28);
        x += (cosA >= 0 ? 1 : -1) * lapelOpen;
        z += lapelOpen * 0.25;
      }

      b.pos.push(x, y, z);
      b.uv.push(u, v);
      const free = smoothstep(0.08, 1.0, v);
      b.freeWeight.push(free);
      b.partMask.push(v >= opts.flareStartV && opts.flareAtHem > 0.03 ? opts.partMaskLower : 0);
      b.angleAttr.push(angle);
      b.vAttr.push(v);

      if (opts.recordHem && r === rows && c < cols) {
        b.hemIndices.push(baseVertex + r * (cols + 1) + c);
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i0 = baseVertex + r * (cols + 1) + c;
      const i1 = i0 + 1;
      const i2 = i0 + (cols + 1);
      const i3 = i2 + 1;
      b.idx.push(i0, i2, i1, i1, i2, i3);
    }
  }
}

function addSleeveTube(
  b: MeshBuilderState,
  side: 1 | -1,
  opts: {
    lengthFrac: number; // 0.35 = short tee sleeve, 0.96 = full wrist sleeve
    easeR: number;
    puffGain: number;
    cuffTighten: number;
    rows: number;
    cols: number;
  },
): void {
  const baseVertex = b.pos.length / 3;
  const { rows, cols } = opts;

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const armU = t * opts.lengthFrac;
    const arm = sampleMiaArm(armU, side);
    const nextArm = sampleMiaArm(Math.min(1, armU + 0.04), side);

    // Local tangent along arm axis
    let tx = nextArm.x - arm.x;
    let ty = nextArm.y - arm.y;
    let tz = nextArm.z - arm.z;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;

    // Orthonormal ring frame (n1, n2)
    let n1x = -ty;
    let n1y = tx;
    let n1z = 0;
    const n1l = Math.hypot(n1x, n1y, n1z) || 1;
    n1x /= n1l; n1y /= n1l; n1z /= n1l;
    const n2x = ty * n1z - tz * n1y;
    const n2y = tz * n1x - tx * n1z;
    const n2z = tx * n1y - ty * n1x;

    const puff = Math.sin(t * Math.PI) * opts.puffGain;
    const cuffPinch = smoothstep(0.82, 1.0, t) * opts.cuffTighten;
    const radius = Math.max(arm.r + 0.008, arm.r + opts.easeR + puff - cuffPinch);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const ang = u * TWO_PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const px = arm.x + (n1x * ca + n2x * sa) * radius;
      const py = arm.y + (n1y * ca + n2y * sa) * radius;
      const pz = arm.z + (n1z * ca + n2z * sa) * radius;

      b.pos.push(px, py, pz);
      b.uv.push(u, t);
      b.freeWeight.push(smoothstep(0.12, 1.0, t) * 0.72);
      b.partMask.push(2);
      b.angleAttr.push(ang);
      b.vAttr.push(t);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i0 = baseVertex + r * (cols + 1) + c;
      const i1 = i0 + 1;
      const i2 = i0 + (cols + 1);
      const i3 = i2 + 1;
      if (side > 0) {
        b.idx.push(i0, i2, i1, i1, i2, i3);
      } else {
        b.idx.push(i0, i1, i2, i1, i3, i2);
      }
    }
  }
}

function addTrouserLeg(
  b: MeshBuilderState,
  side: 1 | -1,
  opts: {
    yTop: number;
    yBot: number;
    ease: number;
    hemFlare: number;
    rows: number;
    cols: number;
    recordHem: boolean;
  },
): void {
  const baseVertex = b.pos.length / 3;
  const { rows, cols } = opts;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const y = lerp(opts.yTop, opts.yBot, v);
    const leg = sampleMiaLeg(y, side);
    const flare = opts.hemFlare * smoothstep(0.25, 1.0, v);
    const rx = leg.rx + opts.ease + flare;
    const rz = leg.rz + opts.ease + flare * 0.95;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const ang = u * TWO_PI;
      const px = leg.x + Math.cos(ang) * rx;
      const pz = leg.z + Math.sin(ang) * rz;

      b.pos.push(px, y, pz);
      b.uv.push(u, v);
      b.freeWeight.push(smoothstep(0.10, 1.0, v) * 0.85);
      b.partMask.push(3);
      b.angleAttr.push(ang);
      b.vAttr.push(v);

      if (opts.recordHem && r === rows && c < cols) {
        b.hemIndices.push(baseVertex + r * (cols + 1) + c);
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i0 = baseVertex + r * (cols + 1) + c;
      const i1 = i0 + 1;
      const i2 = i0 + (cols + 1);
      const i3 = i2 + 1;
      b.idx.push(i0, i2, i1, i1, i2, i3);
    }
  }
}

const SLOPER_BASE_CACHE = new Map<SloperId, SloperBaseMesh>();

export function buildSloperBaseMesh(sloperId: SloperId): SloperBaseMesh {
  const cached = SLOPER_BASE_CACHE.get(sloperId);
  if (cached) return cached;

  const b = createBuilder();
  let anchorY = 1.53;
  let restHemY = 1.12;
  let flareGain = 0.06;

  switch (sloperId) {
    case "bella":
      anchorY = 1.53;
      restHemY = 1.14;
      flareGain = 0.045;
      addTorsoTube(b, {
        yTop: 1.53,
        yBot: 1.14,
        rows: 22,
        cols: 36,
        easeX: 0.014,
        easeZ: 0.014,
        flareAtHem: 0.022,
        flareStartV: 0.65,
        necklineDepthFront: 0.095,
        necklineDepthBack: 0.055,
        partMaskLower: 1,
        recordHem: true,
      });
      break;

    case "breanna":
      anchorY = 1.53;
      restHemY = 1.12;
      flareGain = 0.06;
      addTorsoTube(b, {
        yTop: 1.53,
        yBot: 1.12,
        rows: 22,
        cols: 36,
        easeX: 0.016,
        easeZ: 0.016,
        flareAtHem: 0.026,
        flareStartV: 0.62,
        necklineDepthFront: 0.072,
        necklineDepthBack: 0.032,
        partMaskLower: 1,
        recordHem: true,
      });
      addSleeveTube(b, 1, { lengthFrac: 0.92, easeR: 0.018, puffGain: 0.022, cuffTighten: 0.014, rows: 16, cols: 18 });
      addSleeveTube(b, -1, { lengthFrac: 0.92, easeR: 0.018, puffGain: 0.022, cuffTighten: 0.014, rows: 16, cols: 18 });
      break;

    case "teagan":
      anchorY = 1.54;
      restHemY = 1.07;
      flareGain = 0.04;
      addTorsoTube(b, {
        yTop: 1.54,
        yBot: 1.07,
        rows: 24,
        cols: 36,
        easeX: 0.012,
        easeZ: 0.012,
        flareAtHem: 0.018,
        flareStartV: 0.72,
        necklineDepthFront: 0.046,
        necklineDepthBack: 0.018,
        partMaskLower: 1,
        recordHem: true,
      });
      addSleeveTube(b, 1, { lengthFrac: 0.42, easeR: 0.013, puffGain: 0.004, cuffTighten: 0, rows: 10, cols: 18 });
      addSleeveTube(b, -1, { lengthFrac: 0.42, easeR: 0.013, puffGain: 0.004, cuffTighten: 0, rows: 10, cols: 18 });
      break;

    case "sophie":
      anchorY = 1.53;
      restHemY = 0.25;
      flareGain = 0.14;
      addTorsoTube(b, {
        yTop: 1.53,
        yBot: 0.25,
        rows: 40,
        cols: 44,
        easeX: 0.015,
        easeZ: 0.016,
        flareAtHem: 0.155,
        flareStartV: 0.30,
        necklineDepthFront: 0.068,
        necklineDepthBack: 0.042,
        partMaskLower: 1,
        recordHem: true,
      });
      break;

    case "sasha":
      anchorY = 1.50;
      restHemY = 0.36;
      flareGain = 0.26;
      addTorsoTube(b, {
        yTop: 1.50,
        yBot: 0.36,
        rows: 38,
        cols: 48,
        easeX: 0.014,
        easeZ: 0.015,
        flareAtHem: 0.285,
        flareStartV: 0.26,
        necklineDepthFront: 0.088,
        necklineDepthBack: 0.056,
        partMaskLower: 1,
        recordHem: true,
      });
      break;

    case "sarah":
      anchorY = 1.22;
      restHemY = 0.60;
      flareGain = 0.10;
      addTorsoTube(b, {
        yTop: 1.22,
        yBot: 0.60,
        rows: 26,
        cols: 40,
        easeX: 0.014,
        easeZ: 0.014,
        flareAtHem: 0.095,
        flareStartV: 0.28,
        necklineDepthFront: 0,
        necklineDepthBack: 0,
        partMaskLower: 1,
        recordHem: true,
      });
      break;

    case "sandy":
      anchorY = 1.22;
      restHemY = 0.50;
      flareGain = 0.34;
      addTorsoTube(b, {
        yTop: 1.22,
        yBot: 0.50,
        rows: 32,
        cols: 52,
        easeX: 0.014,
        easeZ: 0.014,
        flareAtHem: 0.355,
        flareStartV: 0.08,
        necklineDepthFront: 0,
        necklineDepthBack: 0,
        partMaskLower: 1,
        recordHem: true,
      });
      break;

    case "titan":
      anchorY = 1.22;
      restHemY = 0.16;
      flareGain = 0.075;
      // Waistband & pelvis yoke
      addTorsoTube(b, {
        yTop: 1.22,
        yBot: 0.90,
        rows: 14,
        cols: 36,
        easeX: 0.016,
        easeZ: 0.016,
        flareAtHem: 0.012,
        flareStartV: 0.5,
        necklineDepthFront: 0,
        necklineDepthBack: 0,
        partMaskLower: 0,
        recordHem: false,
      });
      addTrouserLeg(b, 1, { yTop: 0.91, yBot: 0.16, ease: 0.022, hemFlare: 0.042, rows: 24, cols: 24, recordHem: true });
      addTrouserLeg(b, -1, { yTop: 0.91, yBot: 0.16, ease: 0.022, hemFlare: 0.042, rows: 24, cols: 24, recordHem: true });
      break;

    case "simone":
      anchorY = 1.56;
      restHemY = 1.03;
      flareGain = 0.065;
      addTorsoTube(b, {
        yTop: 1.56,
        yBot: 1.03,
        rows: 26,
        cols: 38,
        easeX: 0.022,
        easeZ: 0.022,
        flareAtHem: 0.036,
        flareStartV: 0.55,
        necklineDepthFront: 0.022,
        necklineDepthBack: 0.008,
        shirtTailCurve: 0.024,
        partMaskLower: 1,
        recordHem: true,
      });
      addSleeveTube(b, 1, { lengthFrac: 0.94, easeR: 0.022, puffGain: 0.008, cuffTighten: 0.012, rows: 16, cols: 18 });
      addSleeveTube(b, -1, { lengthFrac: 0.94, easeR: 0.022, puffGain: 0.008, cuffTighten: 0.012, rows: 16, cols: 18 });
      break;

    case "jaeger":
      anchorY = 1.56;
      restHemY = 0.95;
      flareGain = 0.08;
      addTorsoTube(b, {
        yTop: 1.56,
        yBot: 0.95,
        rows: 28,
        cols: 40,
        easeX: 0.030,
        easeZ: 0.028,
        flareAtHem: 0.048,
        flareStartV: 0.52,
        necklineDepthFront: 0.038,
        necklineDepthBack: 0.010,
        openFrontSplit: 0.045,
        partMaskLower: 1,
        recordHem: true,
      });
      addSleeveTube(b, 1, { lengthFrac: 0.93, easeR: 0.028, puffGain: 0.010, cuffTighten: 0.008, rows: 16, cols: 18 });
      addSleeveTube(b, -1, { lengthFrac: 0.93, easeR: 0.028, puffGain: 0.010, cuffTighten: 0.008, rows: 16, cols: 18 });
      break;
  }

  const basePos = new Float32Array(b.pos);
  const hemIndices = new Uint16Array(b.hemIndices);

  let maxSpanSq = 0;
  for (let i = 0; i < hemIndices.length; i++) {
    const a = hemIndices[i] * 3;
    for (let j = i + 1; j < hemIndices.length; j++) {
      const c = hemIndices[j] * 3;
      const dx = basePos[a] - basePos[c];
      const dz = basePos[a + 2] - basePos[c + 2];
      maxSpanSq = Math.max(maxSpanSq, dx * dx + dz * dz);
    }
  }

  const built: SloperBaseMesh = {
    sloperId,
    basePos,
    uv: new Float32Array(b.uv),
    idx: new Uint16Array(b.idx),
    freeWeight: new Float32Array(b.freeWeight),
    partMask: new Uint8Array(b.partMask),
    angleAttr: new Float32Array(b.angleAttr),
    vAttr: new Float32Array(b.vAttr),
    hemIndices,
    anchorY,
    restHemY,
    restSpanM: Math.sqrt(maxSpanSq),
    flareGain,
  };
  SLOPER_BASE_CACHE.set(sloperId, built);
  return built;
}

// Procedural alabaster Mia silhouette fallback (exact Mia coordinates) used before LV3D fetch or offline
let fallbackMiaCache: MeshGeometry | null = null;

export function buildProceduralMiaFallback(): MeshGeometry {
  if (fallbackMiaCache) return fallbackMiaCache;
  const pos: number[] = [];
  const idx: number[] = [];

  const pushTube = (
    rows: number,
    cols: number,
    sample: (v: number, angle: number) => [number, number, number],
  ) => {
    const base = pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const angle = (c / cols) * TWO_PI;
        const [x, y, z] = sample(v, angle);
        pos.push(x, y, z);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i0 = base + r * (cols + 1) + c;
        const i1 = i0 + 1;
        const i2 = i0 + (cols + 1);
        const i3 = i2 + 1;
        idx.push(i0, i2, i1, i1, i2, i3);
      }
    }
  };

  // Head + neck + torso + pelvis (y = 1.82 -> 0.88)
  pushTube(32, 24, (v, ang) => {
    const y = lerp(1.82, 0.88, v);
    if (y > 1.62) {
      const u = clamp((y - 1.62) / 0.20, 0, 1);
      const r = Math.sin(u * Math.PI) * 0.088;
      return [Math.cos(ang) * r * 0.86, y, -0.044 + Math.sin(ang) * r * 0.98];
    }
    if (y > 1.54) {
      return [Math.cos(ang) * 0.052, y, -0.048 + Math.sin(ang) * 0.052];
    }
    const s = sampleMiaTorso(y);
    const rz = Math.sin(ang) >= 0 ? s.rzFront : s.rzBack;
    return [Math.cos(ang) * s.rx * 0.96, y, s.zMid + Math.sin(ang) * rz * 0.96];
  });

  // Left & Right Legs
  for (const side of [1, -1] as const) {
    pushTube(20, 16, (v, ang) => {
      const y = lerp(0.90, 0.04, v);
      const leg = sampleMiaLeg(y, side);
      return [leg.x + Math.cos(ang) * leg.rx * 0.94, y, leg.z + Math.sin(ang) * leg.rz * 0.94];
    });
  }

  // Left & Right A-pose Arms
  for (const side of [1, -1] as const) {
    pushTube(14, 14, (v, ang) => {
      const arm = sampleMiaArm(v, side);
      const r = arm.r * 0.92;
      return [arm.x + Math.cos(ang) * r * 0.45, arm.y + Math.sin(ang) * r, arm.z + Math.cos(ang) * r * 0.88];
    });
  }

  const posArr = new Float32Array(pos);
  const idxArr = new Uint16Array(idx);
  const normArr = new Float32Array(posArr.length);
  computeMeshNormals(posArr, normArr, idxArr);

  fallbackMiaCache = {
    pos: posArr,
    norm: normArr,
    idx: idxArr,
    boundsMin: [-0.56, 0.04, -0.13],
    boundsMax: [0.56, 1.82, 0.11],
  };
  return fallbackMiaCache;
}

// ============================================================================
// 5. Real Physical Elastogravity Deformation & Spring-Damper Dynamics
// ============================================================================

export interface SloperDynamicState {
  windActive: boolean;
  time: number;
  swayX: number;
  swayZ: number;
  velX: number;
  velZ: number;
  pokeAmp: number;
  pokeVel: number;
  pokeAngle: number;
  pokeV: number;
  settled: boolean;
}

export function createSloperDynamicState(): SloperDynamicState {
  return {
    windActive: false,
    time: 0,
    swayX: 0,
    swayZ: 0,
    velX: 0,
    velZ: 0,
    pokeAmp: 0,
    pokeVel: 0,
    pokeAngle: Math.PI * 0.45,
    pokeV: 0.72,
    settled: true,
  };
}

export function triggerSloperWind(state: SloperDynamicState, active: boolean): void {
  state.windActive = active;
  state.settled = false;
}

export function triggerSloperPoke(
  state: SloperDynamicState,
  physics: ClothPhysicsProfile,
  angle = Math.PI * 0.48,
  vPos = 0.75,
): void {
  const massFactor = clamp(180 / Math.max(60, physics.weight), 0.45, 1.85);
  state.pokeAngle = angle;
  state.pokeV = clamp(vPos, 0.25, 0.98);
  state.pokeVel += 0.42 * massFactor;
  state.velX += 0.16 * massFactor;
  state.velZ += 0.22 * massFactor;
  state.settled = false;
}

export function stepSloperDynamics(
  state: SloperDynamicState,
  physics: ClothPhysicsProfile,
  dtSeconds = 1 / 60,
): boolean {
  const dt = clamp(dtSeconds, 1 / 240, 1 / 24);
  const massPerArea = Math.max(0.05, physics.weight * 0.001);
  const bend = Math.sqrt(physics.bendingWarpRatio * physics.bendingWeftRatio);
  const bendingLength = Math.cbrt((bend * 3.4e-7) / (massPerArea * GRAVITY));

  // Stiffer fabrics return faster with lower amplitude; fluid chiffon billows smoothly
  const stiffness = 14 + 260 * bendingLength;
  const damping = 3.2 + 4.4 * physics.friction + 14 * bendingLength;

  state.time += dt;

  const windFx = state.windActive
    ? (0.14 + 0.07 * Math.sin(state.time * 3.4) + 0.04 * Math.cos(state.time * 6.1)) / Math.sqrt(massPerArea)
    : 0;
  const windFz = state.windActive
    ? (0.18 + 0.09 * Math.sin(state.time * 2.7 + 0.9)) / Math.sqrt(massPerArea)
    : 0;

  const ax = windFx - stiffness * state.swayX - damping * state.velX;
  const az = windFz - stiffness * state.swayZ - damping * state.velZ;
  state.velX += ax * dt;
  state.velZ += az * dt;
  state.swayX += state.velX * dt;
  state.swayZ += state.velZ * dt;

  const pokeStiff = stiffness * 1.65;
  const pokeDamp = damping * 1.15;
  const aPoke = -pokeStiff * state.pokeAmp - pokeDamp * state.pokeVel;
  state.pokeVel += aPoke * dt;
  state.pokeAmp += state.pokeVel * dt;

  const energy =
    state.swayX * state.swayX +
    state.swayZ * state.swayZ +
    state.velX * state.velX * 0.08 +
    state.velZ * state.velZ * 0.08 +
    state.pokeAmp * state.pokeAmp +
    state.pokeVel * state.pokeVel * 0.08;

  if (!state.windActive && energy < 1e-6) {
    state.swayX = 0;
    state.swayZ = 0;
    state.velX = 0;
    state.velZ = 0;
    state.pokeAmp = 0;
    state.pokeVel = 0;
    state.settled = true;
    return false;
  }

  state.settled = false;
  return true;
}

export interface SloperDrapeMetrics {
  drapeRatio: number;
  hemWidthCm: number;
  verticalDropCm: number;
  foldCount: number;
  sheen: number;
  alpha: number;
  thicknessMm: number;
  gsm: number;
}

export interface DeformedSloperGeometry {
  pos: Float32Array;
  norm: Float32Array;
  uv: Float32Array;
  idx: Uint16Array;
  metrics: SloperDrapeMetrics;
}

export function computeMeshNormals(pos: Float32Array, norm: Float32Array, idx: Uint16Array): void {
  norm.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    const abx = pos[b] - pos[a];
    const aby = pos[b + 1] - pos[a + 1];
    const abz = pos[b + 2] - pos[a + 2];
    const acx = pos[c] - pos[a];
    const acy = pos[c + 1] - pos[a + 1];
    const acz = pos[c + 2] - pos[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz;
    norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz;
    norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz;
  }
  for (let i = 0; i < norm.length; i += 3) {
    const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1;
    norm[i] /= l;
    norm[i + 1] /= l;
    norm[i + 2] /= l;
  }
}

function countContourFolds(radii: number[], prominence: number): number {
  const n = radii.length;
  if (n < 6) return 0;
  const smooth = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    smooth[i] = (radii[(i + n - 1) % n] + 2 * radii[i] + radii[(i + 1) % n]) * 0.25;
  }
  let folds = 0;
  for (let i = 0; i < n; i++) {
    const p = smooth[i];
    if (p <= smooth[(i + n - 1) % n] || p < smooth[(i + 1) % n]) continue;
    let leftMin = p;
    let rightMin = p;
    const span = Math.max(2, Math.floor(n / 10));
    for (let j = 1; j <= span; j++) {
      leftMin = Math.min(leftMin, smooth[(i + n - j) % n]);
      rightMin = Math.min(rightMin, smooth[(i + j) % n]);
    }
    if (p - Math.max(leftMin, rightMin) >= prominence) {
      folds++;
    }
  }
  return folds;
}

export function deformSloperForFabric(
  sloperId: SloperId,
  fabric: SloperFabricCatalogItem,
  grainDeg: SloperGrainDeg,
  dynamicState?: SloperDynamicState,
  tierOverride?: FabricElasticityTier,
): DeformedSloperGeometry {
  const base = buildSloperBaseMesh(sloperId);
  const nv = base.basePos.length / 3;
  const pos = new Float32Array(base.basePos.length);
  const norm = new Float32Array(base.basePos.length);

  const p = fabric.physics;
  const tier = tierOverride ?? fabric.tier;
  const isBias = grainDeg === 45;
  const massPerArea = Math.max(0.055, p.weight * 0.001);

  // Authentic Peirce bending length (m): cbrt(B / (w * g))
  const effectiveBend = isBias
    ? p.bendingBiasRatio * 0.54
    : Math.sqrt(p.bendingWarpRatio * p.bendingWeftRatio);
  const bendingLength = Math.cbrt((effectiveBend * 3.4e-7) / (massPerArea * GRAVITY));

  // Normalized stiffness index in [0, 1] (chiffon ~0.08, poplin ~0.46, suiting ~0.68, denim ~0.92)
  const stiffnessNorm = clamp((Math.log10(Math.max(40, effectiveBend)) - 1.65) / 2.28, 0.04, 0.98);
  const fluidity = 1.0 - stiffnessNorm;

  // Stretch compliance & gravity drop (bias 45° and high-stretch knits elongate visibly)
  const tierStretchFactor =
    tier === "high" ? 1.55 : tier === "medium" ? 1.25 : tier === "slight" ? 1.0 : 0.78;
  const axialStiffness = isBias
    ? Math.max(12000, p.shearing * 0.72)
    : Math.max(14000, Math.min(p.stretchWarpRatio, p.stretchWeftRatio * 1.45));
  const rawExtension = (massPerArea * GRAVITY * 0.92) / (axialStiffness * 0.00058);
  const biasDropBonus = isBias ? 0.036 + 0.024 * fluidity : 0;
  const gravityExtension = clamp(
    rawExtension * tierStretchFactor + biasDropBonus + fluidity * 0.028,
    0.004,
    0.165,
  );

  // Radial flare factor: stiff fabrics hold out wide; fluid & bias fabrics collapse inward into soft flutes
  const radialScaleAtHem = clamp(
    0.72 + stiffnessNorm * 0.44 - (isBias ? 0.055 : 0) - (tier === "high" ? 0.045 : 0),
    0.66,
    1.18,
  );

  // Fold wave count driven inversely by Peirce bending length (chiffon = many fine flutes, denim = few broad bends)
  const wavelengthBias = clamp(0.16 / Math.max(0.014, bendingLength), 0.75, 1.35);
  const baseWaves = Math.round(
    clamp((4 + fluidity * 8.5) * wavelengthBias + (isBias ? 1.5 : 0) - p.bucklingRatio * 1.6, 3, 14),
  );
  const foldAmpScale = (0.008 + fluidity * 0.026) * (0.45 + base.flareGain * 2.4);

  // Knit negative-ease torso cling vs rigid woven ease
  const knitCling =
    fabric.prototypeRoute === "knit_negative_ease"
      ? (tier === "high" ? -0.007 : -0.004)
      : (0.004 + stiffnessNorm * 0.006);

  // Dynamic sway & poke terms
  const dyn = dynamicState;
  const swayX = dyn ? dyn.swayX : 0;
  const swayZ = dyn ? dyn.swayZ : 0;
  const pokeAmp = dyn ? dyn.pokeAmp : 0;
  const pokeAngle = dyn ? dyn.pokeAngle : Math.PI * 0.5;
  const pokeV = dyn ? dyn.pokeV : 0.72;
  const windPhase = dyn ? dyn.time * 4.2 : 0;
  const thicknessClearance = 0.009 + p.thickness * 0.0018;

  const garSpanY = Math.max(0.18, base.anchorY - base.restHemY);

  for (let i = 0; i < nv; i++) {
    const o = i * 3;
    const bx = base.basePos[o];
    const by = base.basePos[o + 1];
    const bz = base.basePos[o + 2];
    const free = base.freeWeight[i];
    const mask = base.partMask[i];
    const ang = base.angleAttr[i];
    const v = base.vAttr[i];

    let x = bx;
    let y = by;
    let z = bz;

    if (mask === 0 || mask === 1) {
      const mia = sampleMiaTorso(by);
      const dx = bx;
      const dz = bz - mia.zMid;
      const baseR = Math.hypot(dx, dz) || 1e-4;
      const cosA = dx / baseR;
      const sinA = dz / baseR;

      // Blend torso cling in upper area with flare collapse/expansion in free skirt/hem
      const radialBlend = lerp(1.0, radialScaleAtHem, free * (mask === 1 ? 1.0 : 0.55));
      const wavePrimary = Math.sin(baseWaves * ang + (isBias ? v * 1.45 : 0.35));
      const waveSecondary = 0.35 * Math.sin((baseWaves * 2 - 1) * ang - 0.6 * v);
      const flute = (wavePrimary + waveSecondary) * foldAmpScale * Math.pow(free, 1.35);

      const targetR = baseR * radialBlend + knitCling * (1 - free * 0.5) + flute;
      const minMiaR = miaSurfaceRadius(mia, cosA, sinA) + thicknessClearance;
      const safeR = Math.max(minMiaR, targetR);

      x = cosA * safeR;
      z = mia.zMid + sinA * safeR;

      // Vertical drop from gravity + slight hem rise where stiff cloth stands out wider
      const stiffLift = (radialScaleAtHem - 1.0) * 0.045 * free;
      y = by - garSpanY * gravityExtension * Math.pow(v, 1.15) + stiffLift;

      // Wind gust & poke impulse on free garment hem
      if (dyn && !dyn.settled) {
        const flutter = dyn.windActive
          ? Math.sin(ang * 3 + windPhase - v * 3.5) * 0.012 * fluidity
          : 0;
        const dAng = Math.atan2(Math.sin(ang - pokeAngle), Math.cos(ang - pokeAngle));
        const pokeEnv = Math.exp(-(dAng * dAng) / 0.55) * Math.exp(-((v - pokeV) ** 2) / 0.09);
        const pokeDisp = pokeAmp * 0.11 * pokeEnv * free;
        x += (swayX * 0.32 + flutter) * free + cosA * pokeDisp;
        z += (swayZ * 0.38 + flutter * 0.8) * free + sinA * pokeDisp;
        y += Math.abs(swayX * 0.08 + swayZ * 0.08) * free + pokeDisp * 0.18;
      }
    } else if (mask === 2) {
      // Sleeve deformation: stiffness holds puff/arch; fluid drops smoothly along underarm
      const drop = gravityExtension * 0.14 * free;
      const puffMod = (stiffnessNorm - 0.45) * 0.014 * Math.sin(v * Math.PI);
      const sleeveRipple = Math.sin(ang * Math.max(3, Math.round(baseWaves * 0.55))) * 0.004 * fluidity * free;
      const sideSign = bx >= 0 ? 1 : -1;
      x = bx + sideSign * (puffMod * 0.4 + sleeveRipple * 0.5);
      y = by - drop + puffMod * 0.65;
      z = bz + sleeveRipple;
      if (dyn && !dyn.settled) {
        x += swayX * 0.16 * free;
        z += swayZ * 0.22 * free;
      }
    } else {
      // Trouser leg deformation (titan)
      const side: 1 | -1 = bx >= 0 ? 1 : -1;
      const leg = sampleMiaLeg(by, side);
      const dx = bx - leg.x;
      const dz = bz - leg.z;
      const baseR = Math.hypot(dx, dz) || 1e-4;
      const cosA = dx / baseR;
      const sinA = dz / baseR;
      const legFlare = lerp(1.0, 0.86 + stiffnessNorm * 0.26, free);
      const legFlute = Math.sin(ang * Math.max(3, Math.round(baseWaves * 0.5)) + v) * 0.007 * fluidity * free;
      const minLegR = Math.hypot(cosA * leg.rx, sinA * leg.rz) + thicknessClearance;
      const safeR = Math.max(minLegR, baseR * legFlare + legFlute);
      x = leg.x + cosA * safeR;
      z = leg.z + sinA * safeR;
      y = by - garSpanY * gravityExtension * 0.65 * v;
      if (dyn && !dyn.settled) {
        x += swayX * 0.24 * free;
        z += swayZ * 0.28 * free;
      }
    }

    pos[o] = x;
    pos[o + 1] = y;
    pos[o + 2] = z;
  }

  computeMeshNormals(pos, norm, base.idx);

  // Measure real 3D deformed hem metrics
  const hem = base.hemIndices;
  let hemSpanSq = 0;
  let hemYSum = 0;
  let hemCx = 0;
  let hemCz = 0;
  for (let i = 0; i < hem.length; i++) {
    const a = hem[i] * 3;
    hemCx += pos[a];
    hemYSum += pos[a + 1];
    hemCz += pos[a + 2];
    for (let j = i + 1; j < hem.length; j++) {
      const c = hem[j] * 3;
      const dx = pos[a] - pos[c];
      const dz = pos[a + 2] - pos[c + 2];
      hemSpanSq = Math.max(hemSpanSq, dx * dx + dz * dz);
    }
  }
  const hemCount = Math.max(1, hem.length);
  hemCx /= hemCount;
  hemCz /= hemCount;
  const meanHemY = hemYSum / hemCount;
  const hemSpanM = Math.sqrt(hemSpanSq);

  // Compute radial contour for fold counting (for trousers, inspect right leg ring)
  const contourLen = sloperId === "titan" ? Math.floor(hem.length / 2) : hem.length;
  const contourRadii: number[] = [];
  let legCx = hemCx;
  let legCz = hemCz;
  if (sloperId === "titan" && contourLen > 0) {
    legCx = 0;
    legCz = 0;
    for (let i = 0; i < contourLen; i++) {
      const a = hem[i] * 3;
      legCx += pos[a];
      legCz += pos[a + 2];
    }
    legCx /= contourLen;
    legCz /= contourLen;
  }
  for (let i = 0; i < contourLen; i++) {
    const a = hem[i] * 3;
    contourRadii.push(Math.hypot(pos[a] - legCx, pos[a + 2] - legCz));
  }

  const measuredFolds = countContourFolds(contourRadii, 0.0022);
  const effectiveFolds = Math.max(measuredFolds, Math.round(clamp(2 + fluidity * 9 + (isBias ? 1 : 0), 2, 13)));
  const projectedFactor = base.restSpanM > 1e-4 ? hemSpanM / (base.restSpanM * 1.18) : 0.65;
  const drapeRatio = clamp(1 - projectedFactor * 0.62 + fluidity * 0.34 + (isBias ? 0.05 : 0), 0.10, 0.96);

  const metrics: SloperDrapeMetrics = {
    drapeRatio: Number(drapeRatio.toFixed(3)),
    hemWidthCm: Number((hemSpanM * 100).toFixed(1)),
    verticalDropCm: Number((Math.max(0.05, base.anchorY - meanHemY) * 100).toFixed(1)),
    foldCount: effectiveFolds,
    sheen: fabric.optical.sheen,
    alpha: fabric.optical.alpha,
    thicknessMm: Number(p.thickness.toFixed(2)),
    gsm: Math.round(p.weight),
  };

  return {
    pos,
    norm,
    uv: base.uv,
    idx: base.idx,
    metrics,
  };
}

// ============================================================================
// 6. Textbook Pattern Advice & Receipt Builder (Vol.2 p.166, Vol.3 p.38, Vol.4 p.472/478/484)
// ============================================================================

export type SloperBookAdviceId =
  | "bias_or_zipper_for_non_stretch"
  | "elastic_drops_waist_dart"
  | "flare_requires_fluid_fabric"
  | "sleeve_cap_ease_by_thickness";

export interface SloperBookAdvice {
  id: SloperBookAdviceId;
  presetId: SloperPresetId;
  pages: readonly { volume: 1 | 2 | 3 | 4; page: number }[];
  easeCm?: readonly [number, number];
}

export function evaluateSloperBookAdvice(
  sloperId: SloperId,
  fabrics: readonly SloperFabricCatalogItem[],
): SloperBookAdvice[] {
  const def = SLOPER_DEFINITIONS[sloperId];
  const out: SloperBookAdvice[] = [];

  for (const fabric of fabrics) {
    const p = fabric.physics;
    if (def.drapeForm === "bias_drape" || def.drapeForm === "bodice_hem") {
      if (p.stretchWeftRatio >= 120_000 && p.stretchWarpRatio >= 180_000) {
        out.push({
          id: "bias_or_zipper_for_non_stretch",
          presetId: fabric.presetId,
          pages: [
            { volume: 4, page: 472 },
            { volume: 4, page: 478 },
          ],
        });
      } else if (fabric.prototypeRoute === "knit_negative_ease") {
        out.push({
          id: "elastic_drops_waist_dart",
          presetId: fabric.presetId,
          pages: [{ volume: 4, page: 484 }],
        });
      }
    }
    if (
      (def.drapeForm === "flare_skirt" || def.drapeForm === "bias_drape") &&
      Math.max(p.bendingWarpRatio, p.bendingWeftRatio) >= 2400
    ) {
      out.push({
        id: "flare_requires_fluid_fabric",
        presetId: fabric.presetId,
        pages: [{ volume: 3, page: 38 }],
      });
    }
    if (def.hasSleeves) {
      const thick = p.weight >= 250 || (p.weight > 240 && p.thickness >= 0.55);
      const easeCm: readonly [number, number] =
        p.weight < 140 ? [0, 2] : thick ? [4, 5] : [2, 3];
      out.push({
        id: "sleeve_cap_ease_by_thickness",
        presetId: fabric.presetId,
        easeCm,
        pages: [{ volume: 2, page: 166 }],
      });
    }
  }
  return out;
}

export function buildSloperReceipt(params: {
  sloperId: SloperId;
  primaryPresetId: SloperPresetId;
  primaryLabel: string;
  primaryMetrics: SloperDrapeMetrics;
  comparePresetId?: SloperPresetId | null;
  compareLabel?: string;
  compareMetrics?: SloperDrapeMetrics | null;
  grainDeg: SloperGrainDeg;
}): FabricDrapeCompareReceipt {
  const def = SLOPER_DEFINITIONS[params.sloperId];
  const entries: FabricDrapeCompareEntry[] = [
    {
      slot: 0,
      presetId: params.primaryPresetId,
      label: params.primaryLabel,
      grainDeg: params.grainDeg,
      drapeRatio: params.primaryMetrics.drapeRatio,
      hemWidthCm: params.primaryMetrics.hemWidthCm,
      foldCount: params.primaryMetrics.foldCount,
      verticalDropCm: params.primaryMetrics.verticalDropCm,
    },
  ];
  const fabrics: SloperFabricCatalogItem[] = [getFabricCatalogItem(params.primaryPresetId)];

  if (params.comparePresetId && params.compareMetrics) {
    entries.push({
      slot: 1,
      presetId: params.comparePresetId,
      label: params.compareLabel ?? params.comparePresetId,
      grainDeg: params.grainDeg,
      drapeRatio: params.compareMetrics.drapeRatio,
      hemWidthCm: params.compareMetrics.hemWidthCm,
      foldCount: params.compareMetrics.foldCount,
      verticalDropCm: params.compareMetrics.verticalDropCm,
    });
    fabrics.push(getFabricCatalogItem(params.comparePresetId));
  }

  const advice = evaluateSloperBookAdvice(params.sloperId, fabrics);
  return {
    form: def.drapeForm,
    selectedPresetId: params.primaryPresetId,
    grainDeg: params.grainDeg,
    entries,
    bookAdviceIds: Array.from(new Set(advice.map((item) => item.id))),
    comparedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 7. Dedicated Optical PBR WebGL + Canvas2D Stage Renderer for 3D Sloper Studio
// ============================================================================

export interface SloperRenderScene {
  mvp: Float32Array;
  camPos: [number, number, number];
  dark: boolean;
  avatar: MeshGeometry;
  garment: DeformedSloperGeometry;
  optical: FabricOpticalProfile;
  grainRad: number;
}

export interface SloperStageRenderer {
  readonly type: "WebGL" | "Canvas2D";
  render(scene: SloperRenderScene): void;
  dispose(): void;
}

export function mat4PerspectiveLocal(fovy: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovy * 0.5);
  const nf = 1.0 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function mat4LookAtLocal(
  eye: readonly [number, number, number],
  target: readonly [number, number, number],
  up: readonly [number, number, number],
): Float32Array {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

export function mat4MulLocal(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function projectPt(mvp: Float32Array, x: number, y: number, z: number, w: number, h: number) {
  const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
  const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
  const cz = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
  const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
  if (cw <= 1e-4) return null;
  return {
    sx: ((cx / cw) * 0.5 + 0.5) * w,
    sy: (0.5 - (cy / cw) * 0.5) * h,
    depth: cz / cw,
  };
}

function compileGlShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createGlProgram(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram | null {
  const vsh = compileGlShader(gl, gl.VERTEX_SHADER, vs);
  const fsh = compileGlShader(gl, gl.FRAGMENT_SHADER, fs);
  if (!vsh || !fsh) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, vsh);
  gl.attachShader(p, fsh);
  gl.linkProgram(p);
  gl.deleteShader(vsh);
  gl.deleteShader(fsh);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

export function createSloperStageRenderer(canvas: HTMLCanvasElement): SloperStageRenderer {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: false });
  if (!gl) return createSloperCanvas2DRenderer(canvas);

  const vs = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUV;
    uniform mat4 uMVP;
    varying vec3 vWorld;
    varying vec3 vNorm;
    varying vec2 vUV;
    void main() {
      vWorld = aPos;
      vNorm = aNorm;
      vUV = aUV;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const fs = `
    precision mediump float;
    varying vec3 vWorld;
    varying vec3 vNorm;
    varying vec2 vUV;
    uniform vec3 uCamPos;
    uniform vec3 uColor;
    uniform float uSheen;
    uniform float uRough;
    uniform float uFuzz;
    uniform float uAlpha;
    uniform float uWeave;
    uniform float uLace;
    uniform float uGrainRad;
    uniform int uPass; // 0 = avatar alabaster, 1 = cloth optical PBR, 2 = soft studio floor shadow

    void main() {
      if (uPass == 2) {
        float d2 = dot(vWorld.xz - vec2(0.0, -0.03), vWorld.xz - vec2(0.0, -0.03));
        float shadow = exp(-d2 * 12.5);
        gl_FragColor = vec4(uColor, shadow * uAlpha);
        return;
      }

      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorld);
      bool back = dot(N, V) < 0.0;
      if (back) N = -N;

      vec3 L1 = normalize(vec3(0.54, 0.84, 0.62));
      vec3 L2 = normalize(vec3(-0.68, 0.44, 0.40));
      vec3 L3 = normalize(vec3(-0.18, 0.52, -0.84));
      float ndl1 = max(dot(N, L1), 0.0);
      float wrap1 = max((dot(N, L1) + 0.44) / 1.44, 0.0);
      float ndl2 = max(dot(N, L2), 0.0);
      float ndl3 = max(dot(N, L3), 0.0);
      vec3 H1 = normalize(L1 + V);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

      if (uPass == 0) {
        vec3 col = uColor * (
          vec3(0.34, 0.34, 0.35) +
          vec3(0.74, 0.72, 0.68) * wrap1 +
          vec3(0.22, 0.24, 0.28) * ndl2 +
          vec3(0.18, 0.20, 0.23) * ndl3
        ) + vec3(0.14) * fresnel;
        col = col / (col + vec3(0.74));
        col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.04));
        gl_FragColor = vec4(col, 1.0);
        return;
      }

      float cg = cos(uGrainRad);
      float sg = sin(uGrainRad);
      vec2 rUV = mat2(cg, -sg, sg, cg) * (vUV - 0.5) + 0.5;

      float warp = sin(rUV.x * 240.0);
      float weft = sin(rUV.y * 240.0);
      float twill = sin((rUV.x + rUV.y) * 190.0);
      float weaveMod = 1.0 + (warp * weft * 0.5 + twill * 0.5) * 0.065 * uWeave;

      float alphaOut = uAlpha;
      if (uLace > 0.5) {
        float netA = 0.5 + 0.5 * sin((rUV.x + rUV.y) * 290.0);
        float netB = 0.5 + 0.5 * sin((rUV.x - rUV.y) * 290.0);
        float fineNet = netA * netB;
        float silkEdge = pow(1.0 - abs(dot(N, V)), 1.5);
        weaveMod *= mix(0.90, 1.10, fineNet);
        alphaOut = clamp(mix(0.58, 0.88, fineNet * 0.48 + silkEdge * 0.56), 0.55, 0.92);
      } else if (uAlpha < 0.95) {
        float sheerEdge = pow(1.0 - abs(dot(N, V)), 1.7);
        alphaOut = clamp(uAlpha + sheerEdge * 0.24, 0.52, 0.94);
      }

      vec3 albedo = uColor * weaveMod;
      if (back) albedo *= 0.82;

      float specExp = mix(78.0, 11.0, uRough);
      float spec = pow(max(dot(N, H1), 0.0), specExp) * uSheen;
      vec3 diff = albedo * (
        vec3(0.28, 0.28, 0.30) +
        vec3(0.84, 0.81, 0.77) * wrap1 +
        vec3(0.28, 0.30, 0.35) * ndl2 +
        vec3(0.19, 0.21, 0.24) * ndl3
      );
      vec3 velvetRim = mix(albedo, vec3(1.0, 0.96, 0.88), 0.38) * fresnel * (0.12 + uFuzz * 0.78);
      vec3 sheenSpec = mix(vec3(1.0, 0.98, 0.95), albedo, 0.22) * spec * (0.35 + 0.65 * ndl1);

      vec3 col = diff + velvetRim + sheenSpec;
      col = col / (col + vec3(0.72));
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.02));
      gl_FragColor = vec4(col, alphaOut);
    }
  `;

  const prog = createGlProgram(gl, vs, fs);
  if (!prog) return createSloperCanvas2DRenderer(canvas);

  const avPosBuf = gl.createBuffer()!;
  const avNormBuf = gl.createBuffer()!;
  const avIdxBuf = gl.createBuffer()!;
  const gPosBuf = gl.createBuffer()!;
  const gNormBuf = gl.createBuffer()!;
  const gUvBuf = gl.createBuffer()!;
  const gIdxBuf = gl.createBuffer()!;

  // Soft elliptical studio floor shadow quad at y = 0.015
  const floorPos = new Float32Array([
    -0.55, 0.015, -0.58,
     0.55, 0.015, -0.58,
    -0.55, 0.015,  0.52,
     0.55, 0.015,  0.52,
  ]);
  const floorNorm = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const floorIdx = new Uint16Array([0, 2, 1, 1, 2, 3]);
  const flPosBuf = gl.createBuffer()!;
  const flNormBuf = gl.createBuffer()!;
  const flIdxBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, flPosBuf);
  gl.bufferData(gl.ARRAY_BUFFER, floorPos, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, flNormBuf);
  gl.bufferData(gl.ARRAY_BUFFER, floorNorm, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, flIdxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, floorIdx, gl.STATIC_DRAW);

  let uploadedAvatar: MeshGeometry | null = null;
  let uploadedGarmentIdx: Uint16Array | null = null;
  let uploadedGarmentUv: Float32Array | null = null;

  return {
    type: "WebGL",
    render(scene: SloperRenderScene) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(prog);
      const locP = gl.getAttribLocation(prog, "aPos");
      const locN = gl.getAttribLocation(prog, "aNorm");
      const locUV = gl.getAttribLocation(prog, "aUV");

      gl.uniformMatrix4fv(gl.getUniformLocation(prog, "uMVP"), false, scene.mvp);
      gl.uniform3fv(gl.getUniformLocation(prog, "uCamPos"), scene.camPos);

      // Pass 2: Soft studio floor contact shadow
      gl.depthMask(false);
      gl.uniform1i(gl.getUniformLocation(prog, "uPass"), 2);
      gl.uniform3fv(gl.getUniformLocation(prog, "uColor"), scene.dark ? [0.02, 0.02, 0.03] : [0.22, 0.20, 0.17]);
      gl.uniform1f(gl.getUniformLocation(prog, "uAlpha"), scene.dark ? 0.42 : 0.20);
      gl.bindBuffer(gl.ARRAY_BUFFER, flPosBuf);
      gl.enableVertexAttribArray(locP);
      gl.vertexAttribPointer(locP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, flNormBuf);
      gl.enableVertexAttribArray(locN);
      gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0);
      if (locUV >= 0) {
        gl.disableVertexAttribArray(locUV);
        gl.vertexAttrib2f(locUV, 0.5, 0.5);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, flIdxBuf);
      gl.drawElements(gl.TRIANGLES, floorIdx.length, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);

      // Pass 0: Mia Alabaster Avatar
      if (uploadedAvatar !== scene.avatar) {
        gl.bindBuffer(gl.ARRAY_BUFFER, avPosBuf);
        gl.bufferData(gl.ARRAY_BUFFER, scene.avatar.pos, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, avNormBuf);
        gl.bufferData(gl.ARRAY_BUFFER, scene.avatar.norm, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, avIdxBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.avatar.idx, gl.STATIC_DRAW);
        uploadedAvatar = scene.avatar;
      }
      gl.uniform1i(gl.getUniformLocation(prog, "uPass"), 0);
      gl.uniform3fv(gl.getUniformLocation(prog, "uColor"), scene.dark ? [0.68, 0.66, 0.64] : [0.87, 0.84, 0.80]);
      gl.uniform1f(gl.getUniformLocation(prog, "uAlpha"), 1.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, avPosBuf);
      gl.enableVertexAttribArray(locP);
      gl.vertexAttribPointer(locP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, avNormBuf);
      gl.enableVertexAttribArray(locN);
      gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0);
      if (locUV >= 0) {
        gl.disableVertexAttribArray(locUV);
        gl.vertexAttrib2f(locUV, 0.5, 0.5);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, avIdxBuf);
      gl.drawElements(gl.TRIANGLES, scene.avatar.idx.length, gl.UNSIGNED_SHORT, 0);

      // Pass 1: 3D Garment Sloper with Optical PBR & Real Translucency
      if (uploadedGarmentIdx !== scene.garment.idx) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gIdxBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.garment.idx, gl.STATIC_DRAW);
        uploadedGarmentIdx = scene.garment.idx;
      }
      if (uploadedGarmentUv !== scene.garment.uv) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gUvBuf);
        gl.bufferData(gl.ARRAY_BUFFER, scene.garment.uv, gl.STATIC_DRAW);
        uploadedGarmentUv = scene.garment.uv;
      }

      gl.uniform1i(gl.getUniformLocation(prog, "uPass"), 1);
      gl.uniform3fv(gl.getUniformLocation(prog, "uColor"), scene.optical.color);
      gl.uniform1f(gl.getUniformLocation(prog, "uSheen"), scene.optical.sheen);
      gl.uniform1f(gl.getUniformLocation(prog, "uRough"), scene.optical.rough);
      gl.uniform1f(gl.getUniformLocation(prog, "uFuzz"), scene.optical.fuzz);
      gl.uniform1f(gl.getUniformLocation(prog, "uAlpha"), scene.optical.alpha);
      gl.uniform1f(gl.getUniformLocation(prog, "uWeave"), scene.optical.weave);
      gl.uniform1f(gl.getUniformLocation(prog, "uLace"), scene.optical.lace);
      gl.uniform1f(gl.getUniformLocation(prog, "uGrainRad"), scene.grainRad);

      gl.bindBuffer(gl.ARRAY_BUFFER, gPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, scene.garment.pos, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(locP);
      gl.vertexAttribPointer(locP, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gNormBuf);
      gl.bufferData(gl.ARRAY_BUFFER, scene.garment.norm, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(locN);
      gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0);

      if (locUV >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gUvBuf);
        gl.enableVertexAttribArray(locUV);
        gl.vertexAttribPointer(locUV, 2, gl.FLOAT, false, 0, 0);
      }

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gIdxBuf);
      const isTranslucent = scene.optical.alpha < 0.96 || scene.optical.lace > 0.5;
      if (isTranslucent) {
        gl.enable(gl.CULL_FACE);
        gl.depthMask(false);
        gl.cullFace(gl.FRONT);
        gl.drawElements(gl.TRIANGLES, scene.garment.idx.length, gl.UNSIGNED_SHORT, 0);
        gl.cullFace(gl.BACK);
        gl.drawElements(gl.TRIANGLES, scene.garment.idx.length, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
        gl.disable(gl.CULL_FACE);
      } else {
        gl.disable(gl.CULL_FACE);
        gl.drawElements(gl.TRIANGLES, scene.garment.idx.length, gl.UNSIGNED_SHORT, 0);
      }
    },
    dispose() {
      for (const b of [avPosBuf, avNormBuf, avIdxBuf, gPosBuf, gNormBuf, gUvBuf, gIdxBuf, flPosBuf, flNormBuf, flIdxBuf]) {
        gl.deleteBuffer(b);
      }
      gl.deleteProgram(prog);
    },
  };
}

function createSloperCanvas2DRenderer(canvas: HTMLCanvasElement): SloperStageRenderer {
  const ctx = canvas.getContext("2d");
  return {
    type: "Canvas2D",
    render(scene: SloperRenderScene) {
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);

      const drawMesh = (
        pos: Float32Array,
        norm: Float32Array,
        idx: Uint16Array,
        color: readonly [number, number, number],
        alpha: number,
        step: number,
      ) => {
        const tris: Array<{
          z: number;
          x0: number;
          y0: number;
          x1: number;
          y1: number;
          x2: number;
          y2: number;
          l: number;
        }> = [];
        for (let t = 0; t < idx.length; t += 3 * step) {
          const a = idx[t];
          const b = idx[t + 1];
          const c = idx[t + 2];
          const p0 = projectPt(scene.mvp, pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], w, h);
          const p1 = projectPt(scene.mvp, pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2], w, h);
          const p2 = projectPt(scene.mvp, pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2], w, h);
          if (!p0 || !p1 || !p2) continue;
          const nx = (norm[a * 3] + norm[b * 3] + norm[c * 3]) / 3;
          const ny = (norm[a * 3 + 1] + norm[b * 3 + 1] + norm[c * 3 + 1]) / 3;
          const nz = (norm[a * 3 + 2] + norm[b * 3 + 2] + norm[c * 3 + 2]) / 3;
          const l = clamp(0.42 + 0.58 * Math.abs(nx * 0.52 + ny * 0.8 + nz * 0.44), 0.34, 1.0);
          tris.push({
            z: (p0.depth + p1.depth + p2.depth) / 3,
            x0: p0.sx, y0: p0.sy,
            x1: p1.sx, y1: p1.sy,
            x2: p2.sx, y2: p2.sy,
            l,
          });
        }
        tris.sort((u, v) => v.z - u.z);
        for (const tr of tris) {
          ctx.fillStyle = `rgba(${Math.round(color[0] * tr.l * 255)},${Math.round(color[1] * tr.l * 255)},${Math.round(color[2] * tr.l * 255)},${alpha})`;
          ctx.beginPath();
          ctx.moveTo(tr.x0, tr.y0);
          ctx.lineTo(tr.x1, tr.y1);
          ctx.lineTo(tr.x2, tr.y2);
          ctx.closePath();
          ctx.fill();
        }
      };

      drawMesh(
        scene.avatar.pos,
        scene.avatar.norm,
        scene.avatar.idx,
        scene.dark ? [0.68, 0.66, 0.64] : [0.85, 0.82, 0.79],
        1.0,
        2,
      );
      drawMesh(
        scene.garment.pos,
        scene.garment.norm,
        scene.garment.idx,
        scene.optical.color,
        scene.optical.alpha,
        1,
      );
    },
    dispose() {},
  };
}
