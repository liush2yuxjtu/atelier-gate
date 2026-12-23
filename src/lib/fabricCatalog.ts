import { ELASTICITY_TIERS, hasFabricPhysics, PROTOTYPE_ROUTES } from "../../shared/garment-spec.mjs";
import companyStock from "./data/company-fabrics-instock.json" with { type: "json" };
import { enMessages, type MessageKey } from "./i18n/locales/en.ts";
import { zhCNMessages } from "./i18n/locales/zh-CN.ts";
import { SHIRT_ELASTICITY } from "./shirtEase.ts";
import type { CompanyFabricDetails, FabricChoice, FabricSelection, PrototypeRoute } from "./types";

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

export const COMPANY_FABRICS = STOCK_SWATCHES.map(([skuId, previewPreset, fabricClass, prototypeRoute]) => {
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
  return COMPANY_FABRICS.find((entry) => entry.skuId === id || entry.company.colorCard === id);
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
