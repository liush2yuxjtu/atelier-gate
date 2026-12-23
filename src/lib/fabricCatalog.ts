import { ELASTICITY_TIERS, hasFabricPhysics, PROTOTYPE_ROUTES } from "../../shared/garment-spec.mjs";
import { enMessages, type MessageKey } from "./i18n/locales/en.ts";
import { zhCNMessages } from "./i18n/locales/zh-CN.ts";
import type { FabricChoice, FabricSelection } from "./types";

type LocalizedText = FabricSelection["name"];

export interface FabricCatalogEntry extends FabricSelection {
  feel: LocalizedText;
  color: string;
  fabricClass: FabricChoice;
}

function swatchText(key: MessageKey): LocalizedText {
  return { "zh-CN": zhCNMessages[key], en: enMessages[key] };
}

export const SAMPLE_FABRICS: readonly FabricCatalogEntry[] = [
  {
    skuId: "modal-210",
    availability: "sample",
    name: swatchText("v2.swatch.modal-210.name"),
    feel: swatchText("v2.swatch.modal-210.feel"),
    fabricClass: "jersey",
    elasticityTier: "high",
    prototypeRoute: "knit_negative_ease",
    physics: { warpStretchPct: 12, weftStretchPct: 68, gsm: 210, bending: null },
    color: "#8b454e",
  },
  {
    skuId: "mesh-110",
    availability: "sample",
    name: swatchText("v2.swatch.mesh-110.name"),
    feel: swatchText("v2.swatch.mesh-110.feel"),
    fabricClass: "lace_mesh",
    elasticityTier: "high",
    prototypeRoute: "knit_negative_ease",
    physics: { warpStretchPct: 14, weftStretchPct: 54, gsm: 110, bending: null },
    color: "#45394b",
  },
  {
    skuId: "roma-280",
    availability: "sample",
    name: swatchText("v2.swatch.roma-280.name"),
    feel: swatchText("v2.swatch.roma-280.feel"),
    fabricClass: "heavy_knit",
    elasticityTier: "medium",
    prototypeRoute: "knit_negative_ease",
    physics: { warpStretchPct: 8, weftStretchPct: 38, gsm: 280, bending: null },
    color: "#465b59",
  },
  {
    skuId: "acetate-135",
    availability: "sample",
    name: swatchText("v2.swatch.acetate-135.name"),
    feel: swatchText("v2.swatch.acetate-135.feel"),
    fabricClass: "satin",
    elasticityTier: "slight",
    prototypeRoute: "woven_positive_ease",
    physics: { warpStretchPct: 3, weftStretchPct: 16, gsm: 135, bending: null },
    color: "#93734b",
  },
  {
    skuId: "chiffon-95",
    availability: "sample",
    name: swatchText("v2.swatch.chiffon-95.name"),
    feel: swatchText("v2.swatch.chiffon-95.feel"),
    fabricClass: "chiffon",
    elasticityTier: "none",
    prototypeRoute: "woven_positive_ease",
    physics: { warpStretchPct: 1, weftStretchPct: 4, gsm: 95, bending: null },
    color: "#62778b",
  },
  {
    skuId: "poplin-130",
    availability: "sample",
    name: swatchText("v2.swatch.poplin-130.name"),
    feel: swatchText("v2.swatch.poplin-130.feel"),
    fabricClass: "poplin",
    elasticityTier: "none",
    prototypeRoute: "woven_positive_ease",
    physics: { warpStretchPct: 1, weftStretchPct: 2, gsm: 130, bending: null },
    color: "#8a8d69",
  },
];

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
    if (isStockFabric(entry)) bySku.set(entry.skuId, entry);
  }
  return Array.from(bySku.values());
}

export function toFabricSelection(entry: FabricCatalogEntry): FabricSelection {
  const { skuId, availability, name, elasticityTier, prototypeRoute, physics } = entry;
  return { skuId, availability, name, elasticityTier, prototypeRoute, physics };
}
