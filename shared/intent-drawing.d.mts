export type IntentGarmentCategory =
  | "dress"
  | "top"
  | "shirt"
  | "skirt"
  | "pants"
  | "outerwear"
  | "jumpsuit";

export type IntentSleeveType = "none" | "regular" | "puff" | "flare";

export type IntentItemKind = "size" | "visual";

export type IntentItemStatus =
  | "confirmed"
  | "missing"
  | "suggested"
  | "occluded"
  | "stale"
  | "deferred";

export interface IntentDrawingProfile {
  category: IntentGarmentCategory;
  sleeve: IntentSleeveType;
}

export interface IntentDrawingItem {
  id: string;
  kind: IntentItemKind;
  zone: string;
  label: string;
  status: IntentItemStatus;
  value?: string | number;
  unit?: string;
}

export interface IntentDrawingReport {
  profile: IntentDrawingProfile;
  items: ReadonlyArray<IntentDrawingItem>;
}

export function intentDrawing(
  report: IntentDrawingReport | null | undefined,
  activeId?: string,
  locale?: string,
): string;
