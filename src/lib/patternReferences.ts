import { patternReferences } from "../../shared/pattern-reference.mjs";
import { getGarmentSpec } from "./garmentSpec";
import type { GarmentPackage } from "./types";

// The workspace starts from the preset on reload. Restore only the explicitly
// attached notes in this tab. Never restore approvals, locked POMs or images.
const key = (id: string) => "atelier.garment-atlas.v1:" + id;

export function withPatternReferences(garment: GarmentPackage, id: string): GarmentPackage {
  try {
    const raw = sessionStorage.getItem(key(id));
    if (!raw) return garment;
    const entries = patternReferences({ patternReferences: JSON.parse(raw) });
    return entries.length ? {
      ...garment, garmentSpec: { ...getGarmentSpec(garment), patternReferences: entries },
    } : garment;
  } catch {
    return garment;
  }
}

export function savePatternReferences(garment: GarmentPackage, id: string) {
  try {
    const entries = patternReferences(garment.garmentSpec);
    if (entries.length) sessionStorage.setItem(key(id), JSON.stringify(entries));
    else sessionStorage.removeItem(key(id));
  } catch {
    // Storage can be disabled. The live spec and the handoff still retain the notes.
  }
}
