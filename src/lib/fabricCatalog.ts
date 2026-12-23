import { ELASTICITY_TIERS, hasFabricPhysics, PROTOTYPE_ROUTES } from "../../shared/garment-spec.mjs";
import companyStock from "./data/company-fabrics-instock.json" with { type: "json" };
import { enMessages, type MessageKey } from "./i18n/locales/en.ts";
import { zhCNMessages } from "./i18n/locales/zh-CN.ts";
import { SHIRT_ELASTICITY } from "./shirtEase.ts";
import type { CompanyFabricDetails, FabricChoice, FabricElasticityTier, FabricSelection, PrototypeRoute } from "./types";

type LocalizedText = FabricSelection["name"];

export interface FabricCatalogEntry extends FabricSelection {
  feel?: LocalizedText;
  color: string;
  fabricClass: FabricChoice;
}

function swatchText(key: MessageKey): LocalizedText {
  return { "zh-CN": zhCNMessages[key], en: enMessages[key] };
}

const PREVIEW_COLORS = {
  "modal-210": "#8b454e",
  "roma-280": "#465b59",
  "mesh-110": "#45394b",
  "acetate-135": "#93734b",
  "chiffon-95": "#62778b",
  "poplin-130": "#8a8d69",
};
type PreviewPreset = keyof typeof PREVIEW_COLORS;
type CompanySku = keyof typeof companyStock;

// Stock fields come from the audited 2026-12-23 inventory. Swatch colors and
// preview presets are illustrative. Stretch percentages and bending are unknown.
const STOCK_SWATCHES = [
  ["modal-210", "modal-210", "jersey", "knit_negative_ease"],
  ["roma-280", "roma-280", "heavy_knit", "knit_negative_ease"],
  ["mesh-110", "mesh-110", "lace_mesh", "woven_positive_ease"],
  ["acetate-135", "acetate-135", "satin", "woven_positive_ease"],
  ["chiffon-95", "chiffon-95", "chiffon", "woven_positive_ease"],
  ["poplin-130", "poplin-130", "poplin", "woven_positive_ease"],
  ["S00010807", "modal-210", "jersey", "knit_negative_ease"],
  ["S00009829", "modal-210", "rib_knit", "knit_negative_ease"],
  ["S00004390", "roma-280", "heavy_knit", "knit_negative_ease"],
  ["S00011933", "poplin-130", "poplin", "woven_positive_ease"],
  ["S00009286", "acetate-135", "satin", "woven_positive_ease"],
  ["S00012279", "acetate-135", "satin", "woven_positive_ease"],
  ["S00010688", "poplin-130", "twill", "woven_positive_ease"],
] as const satisfies readonly (readonly [CompanySku, PreviewPreset, FabricChoice, PrototypeRoute])[];

const LEGACY_SWATCHES = STOCK_SWATCHES.map(([skuId, previewPreset, fabricClass, prototypeRoute]) => {
  const company: CompanyFabricDetails = companyStock[skuId];
  const elasticityTier = ELASTICITY_TIERS.find((tier) => SHIRT_ELASTICITY[tier].k === company.k);
  if (!elasticityTier) throw new Error(`Unknown elasticity coefficient for ${company.colorCard}`);
  return {
    skuId,
    availability: "in_stock",
    name: swatchText(`v2.swatch.${skuId}.name`),
    elasticityTier,
    prototypeRoute,
    physics: { warpStretchPct: null, weftStretchPct: null, gsm: company.gsm, bending: null },
    company,
    fabricClass,
    previewPreset,
    color: PREVIEW_COLORS[previewPreset],
  } satisfies FabricCatalogEntry & { previewPreset: PreviewPreset };
});

export function findCompanyFabric(id: string) {
  return LEGACY_SWATCHES.find((entry) => entry.skuId === id || entry.company.colorCard === id);
}

const STOCK_CLASSES = {
  "01_chiffon_sheer": "chiffon",
  "02_satin_charmeuse": "satin",
  "03_cotton_poplin_shirt": "poplin",
  "04_woven_stretch_4way": "poplin",
  "05_linen_slub_crisp": "poplin",
  "06_woven_twill_suiting": "twill",
  "07_denim_heavy": "denim",
  "08_wool_tweed_coat": "twill",
  "09_knit_jersey_tee": "jersey",
  "10_knit_nylon_spandex": "jersey",
  "11_knit_rib_2x2": "rib_knit",
  "12_knit_scuba_interlock": "heavy_knit",
  "13_knit_fleece_heavy": "french_terry",
  "14_velvet_suede_plush": "heavy_knit",
  "15_pu_lace_specialty": "lace_mesh",
} as const satisfies Record<string, FabricChoice>;

const DRAPE_KEYS = {
  fluid: "v2.catalog.drape.fluid",
  moderate: "v2.catalog.drape.moderate",
  firm: "v2.catalog.drape.firm",
} as const satisfies Record<string, MessageKey>;
const RISK_LABELS = {
  shrinkage: "v2.catalog.risk.shrinkage",
  shedding: "v2.catalog.risk.shedding",
  snagging: "v2.catalog.risk.snagging",
  spandex_review: "v2.catalog.risk.spandex_review",
  composition_review: "v2.catalog.risk.composition_review",
} as const satisfies Record<string, MessageKey>;

interface StockRow {
  colorCard: string;
  spu: string;
  name: string;
  composition: string;
  gsm: number;
  widthCm?: number;
  gsmSource: NonNullable<CompanyFabricDetails["gsmSource"]>;
  tier: FabricElasticityTier;
  elasticitySource: NonNullable<CompanyFabricDetails["elasticitySource"]>;
  drape: keyof typeof DRAPE_KEYS;
  knit: boolean;
  preset: keyof typeof STOCK_CLASSES;
  heavyShirting?: true;
  risks?: (keyof typeof RISK_LABELS)[];
}

function toStockEntry(row: StockRow): FabricCatalogEntry {
  const fabricClass = STOCK_CLASSES[row.preset];
  if (!fabricClass || !Object.hasOwn(DRAPE_KEYS, row.drape) ||
      !ELASTICITY_TIERS.includes(row.tier) || !Number.isFinite(row.gsm) || row.gsm <= 0 ||
      !/^S\d+$/.test(row.colorCard) || !/^SPU\d+$/.test(row.spu) || typeof row.name !== "string") {
    throw new Error("Invalid company stock entry");
  }
  return {
    skuId: row.colorCard,
    availability: "in_stock",
    name: { "zh-CN": row.name, en: row.name },
    elasticityTier: row.tier,
    prototypeRoute: row.knit ? "knit_negative_ease" : "woven_positive_ease",
    physics: { warpStretchPct: null, weftStretchPct: null, gsm: row.gsm, bending: null },
    company: {
      colorCard: row.colorCard,
      spu: row.spu,
      composition: row.composition,
      widthCm: row.widthCm,
      gsm: row.gsm,
      gsmSource: row.gsmSource,
      elasticityTier: zhCNMessages["v2.elasticity." + row.tier as MessageKey],
      elasticitySource: row.elasticitySource,
      k: SHIRT_ELASTICITY[row.tier].k,
      drapeHint: row.drape,
      physicsPresetId: row.preset,
      isHeavyShirting: row.heavyShirting,
      risk: row.risks?.map((risk) => swatchText(RISK_LABELS[risk])) ?? [],
    },
    feel: swatchText(DRAPE_KEYS[row.drape]),
    fabricClass,
    // The inventory has no dye swatches. Show a neutral material illustration.
    color: "#77746e",
  };
}

let stockRequest: Promise<FabricCatalogEntry[]> | undefined;

export function loadCompanyStock(): Promise<FabricCatalogEntry[]> {
  stockRequest ??= (async () => {
    const response = await fetch(import.meta.env.BASE_URL + "data/company-stock-v2.json");
    if (!response.ok) throw new Error("Could not load company stock");
    const data = await response.json() as { format?: number; entries?: StockRow[] };
    if (data.format !== 2 || !Array.isArray(data.entries)) throw new Error("Unexpected stock catalog");
    return data.entries.map(toStockEntry);
  })().catch((error) => {
    stockRequest = undefined;
    throw error;
  });
  return stockRequest;
}

const FABRIC_CLASSES: ReadonlySet<unknown> = new Set<FabricChoice>([
  "satin", "jersey", "rib_knit", "twill", "poplin", "denim", "lace_mesh", "chiffon", "heavy_knit", "french_terry",
]);

function isLocalizedText(value: Partial<LocalizedText> | undefined) {
  return typeof value?.["zh-CN"] === "string" && value["zh-CN"].trim() &&
    typeof value.en === "string" && value.en.trim();
}

function isStockFabric(value: unknown): value is FabricCatalogEntry {
  const item = value as Partial<FabricCatalogEntry> | null;
  return item?.availability === "in_stock" &&
    typeof item.skuId === "string" && item.skuId.trim().length > 0 && item.skuId.length <= 120 &&
    Boolean(isLocalizedText(item.name) && isLocalizedText(item.feel)) &&
    typeof item.color === "string" && /^#[\da-fA-F]{6}$/.test(item.color) &&
    FABRIC_CLASSES.has(item.fabricClass) &&
    item.elasticityTier !== undefined && ELASTICITY_TIERS.includes(item.elasticityTier) &&
    item.prototypeRoute !== undefined && PROTOTYPE_ROUTES.includes(item.prototypeRoute) &&
    hasFabricPhysics(item.physics);
}

export async function loadStockFabrics(url: string, signal: AbortSignal): Promise<FabricCatalogEntry[]> {
  const response = await fetch(url, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error("Could not load available fabrics");
  const raw: unknown = await response.json();
  if (!Array.isArray(raw)) throw new Error("Expected a fabric list");
  const bySku = new Map<string, FabricCatalogEntry>();
  for (const entry of raw) {
    if (!isStockFabric(entry) || findCompanyFabric(entry.skuId)) continue;
    const { skuId, availability, name, elasticityTier, prototypeRoute, physics, fabricClass, color, feel } = entry;
    bySku.set(skuId, { skuId, availability, name, elasticityTier, prototypeRoute, physics, fabricClass, color, feel });
  }
  return Array.from(bySku.values());
}

export function toFabricSelection(entry: FabricCatalogEntry): FabricSelection {
  const { skuId, availability, name, elasticityTier, prototypeRoute, physics, company } = entry;
  return { skuId, availability, name, elasticityTier, prototypeRoute, physics, ...(company && { company }) };
}
