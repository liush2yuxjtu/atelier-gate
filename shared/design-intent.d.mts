import type { IntentDrawingProfile, IntentDrawingItem } from "./intent-drawing.mjs";
export type Profile = IntentDrawingProfile;
export interface IntentSignals extends Partial<Profile> { occluded?: string[] }
export interface Decision {
  status: "confirmed" | "deferred" | "reopen";
  value?: string | number;
  evidence?: string;
  source?: string;
  note?: string;
}
export type IntentPatch = { profile?: Profile; decisions?: Record<string, Decision>; lock?: boolean };
export interface IntentEvent {
  id: string; status: string; value?: string | number; note?: string; at: string;
}
export interface DesignIntent extends IntentPatch {
  version: 1;
  history?: IntentEvent[];
  seal?: string;
}
export interface IntentItem extends IntentDrawingItem {
  reason: string;
  action: string;
  method?: string;
  source?: string;
  note?: string;
  evidence?: string;
  options?: string[];
  photoRequired?: boolean;
}
export interface IntentReport {
  items: IntentItem[];
  profile: Profile;
  profileConfirmed: boolean;
  pending: number;
  ready: boolean;
  locked: boolean;
  history: IntentEvent[];
}
export function buildDesignIntent(garment: object, locale?: string): IntentReport;
export function applyDesignIntent<T extends object>(garment: T, patch: IntentPatch): T & { designIntent: DesignIntent };
