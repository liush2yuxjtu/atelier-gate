import { useEffect, useState } from "react";
import type { GarmentPackage } from "./types";

const snapshots = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();

export function publishLiveFabricSnapshot(key: string, dataUrl: string): void {
  if (!key || !dataUrl || snapshots.get(key) === dataUrl) return;
  snapshots.set(key, dataUrl);
  const subs = listeners.get(key);
  if (subs) {
    for (const cb of subs) cb();
  }
}

export function getLiveFabricSnapshot(key: string): string | null {
  return snapshots.get(key) ?? null;
}

export function useLiveFabricSnapshot(key: string): string | null {
  const [url, setUrl] = useState<string | null>(() => snapshots.get(key) ?? null);
  useEffect(() => {
    setUrl(snapshots.get(key) ?? null);
    let subs = listeners.get(key);
    if (!subs) {
      subs = new Set();
      listeners.set(key, subs);
    }
    const update = () => setUrl(snapshots.get(key) ?? null);
    subs.add(update);
    return () => {
      subs?.delete(update);
      if (subs && subs.size === 0) listeners.delete(key);
    };
  }, [key]);
  return url;
}

/**
 * Derive an authentic default 3D optical RGB tint from the garment's real color
 * when the designer has not yet picked a contrasting textile swatch.
 */
export function deriveGarmentDefaultRgb(
  garment: GarmentPackage | undefined,
  hasExplicitSwatch: boolean,
): [number, number, number] | null {
  if (hasExplicitSwatch || !garment) return null;
  const hay = `${garment.id ?? ""} ${garment.title ?? ""} ${garment.subtitle ?? ""}`.toLowerCase();
  if (
    /black|obsidian|noir|draped-maxi|sample-01|\b01\b/.test(hay) ||
    garment.frontImage?.includes("/samples/01/")
  ) {
    // Rich editorial charcoal-obsidian with readable fold highlights
    return [0.15, 0.15, 0.18];
  }
  if (/ivory|white|cream/.test(hay)) {
    return [0.91, 0.89, 0.85];
  }
  if (/navy|indigo/.test(hay)) {
    return [0.14, 0.19, 0.30];
  }
  if (/red|crimson|burgundy/.test(hay)) {
    return [0.54, 0.16, 0.19];
  }
  return null;
}
