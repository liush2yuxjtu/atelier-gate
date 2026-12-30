import { LOCAL_CHECK_ZONE_PRESETS, LOCAL_CHECK_ZONES } from "../../../shared/garment-spec.mjs";
import { getDefaultClothForTier, LOCKED_COMPARE_CLOTHS } from "../../../shared/fabric-stretch-tiers.mjs";
import { getGarmentSpec, buildGarmentFeel } from "../../lib/garmentSpec.ts";
import type { CompareSetup } from "../elements/DesignerFabricCompare";
import type { DrapeSetup } from "../elements/MultiFabricDrapeStage";
import type {
  ApprovalArtifact, ApprovalPresetId, FabricDrapeCompareReceipt, FabricElasticityTier, FabricSelection,
  GarmentPackage, LiningChoice, LocalCraftSelection, ParametricDialReceipt, QualityTier,
} from "../../lib/types";

export const STEPS = ["photo", "views", "fabric", "volume", "details", "tryon", "send"] as const;
export type Step = typeof STEPS[number];
export const SATELLITE_KINDS = ["craft_detail", "pattern_2d"] as const;
export type SatelliteKind = typeof SATELLITE_KINDS[number];
export type NodeKind = Step | SatelliteKind;
export type Zone = typeof LOCAL_CHECK_ZONES[number];
export type Cloth = typeof LOCKED_COMPARE_CLOTHS[number]["id"];
export type Fit = "fitted" | "regular" | "relaxed";
export type Size = "S" | "M" | "L";
export type Focus = "back" | ApprovalPresetId;
export const VIEW_CONTROL_LOCKS = [
  "silhouette",
  "color",
  "neckline_sleeve",
  "fabric",
  "length",
] as const;
export type ViewControlLock = typeof VIEW_CONTROL_LOCKS[number];
export const TRYON_CONTROL_LOCKS = [
  "silhouette",
  "fabric_drape",
  "craft_details",
  "color",
  "fit_ease",
] as const;
export type TryOnControlLock = typeof TRYON_CONTROL_LOCKS[number];
export type Photo = { kind: "photo"; source: string; title: string; image: string };
export type ViewSet = {
  back: string | null;
  note?: string;
  origin?: GarmentPackage["backImageSource"];
  plates: ApprovalArtifact[];
  options: Partial<Record<Focus, ApprovalArtifact[]>>;
  picks: Partial<Record<Focus, string>>;
};
export type Views = {
  kind: "views"; focus: Focus; note: string;
  // Each front keeps its own back and close-ups, even after switching back.
  byPhoto: Record<string, ViewSet>;
  /** Explicit generation control locks (default: all 5 active) */
  controlLocks?: ViewControlLock[];
  /** Explicit negative/avoid instructions */
  avoidNote?: string;
  /** Number of candidate images to generate per run */
  candidateCount?: 1 | 2 | 4;
  /** Reference image anchor mode */
  refAnchor?: "front" | "front_back";
};
export type Fabric = {
  kind: "fabric"; mode: "sloper3d" | "multi" | "runway" | "single"; cloth: Cloth;
  view: "front" | "side" | "back"; lining: LiningChoice;
  swatch: FabricSelection | null; fabric: GarmentPackage["fabric"];
  reference?: boolean;
  drape?: FabricDrapeCompareReceipt | null;
  drapeSetup?: DrapeSetup;
  runwaySetup?: CompareSetup;
  sloperId?: string;
  sloperPresetId?: string;
  sloperTier?: FabricElasticityTier;
};
export type Volume = {
  kind: "volume"; mode: "silhouettes" | "local3d"; zone: Zone;
  // Most recently edited part is last. Other parts retain their own ratios.
  ratios: Partial<Record<Zone, number>>; dials: ParametricDialReceipt[];
  /** Focused silhouette style ID when branched from Top-3 or All-to-Pick */
  focusStyleId?: string;
};
export type Details = {
  kind: "details"; mode: "crafts" | "quick"; dot: "collar" | "sleeve" | "closure" | "hem";
  fit: Fit; size: Size; sized: boolean; quality: QualityTier;
  closure: GarmentPackage["closure"]; crafts: LocalCraftSelection[];
};
export type CraftDetailNode = {
  kind: "craft_detail";
  parentDetailsId: string;
  zone: Details["dot"] | "all";
  query?: string;
};
export type Pattern2dNode = {
  kind: "pattern_2d";
  parentDetailsId: string;
  entryId: string;
  atlasRefId: string;
  label: string;
  labelEn: string;
};
export type Satellite = CraftDetailNode | Pattern2dNode;
export type TryOnJobStage =
  | "idle"
  | "queued"
  | "assembling_inputs"
  | "solving_3d"
  | "rendering_tryon"
  | "ready"
  | "failed"
  | "cancelled";
export type TryOnEngineTier = "fast_3d_plus_photo" | "fast_3d_only";
export type TryOnJobResult = {
  jobId: string;
  stage: TryOnJobStage;
  progressPct: number;
  engineTier: TryOnEngineTier;
  inputHash: string;
  inputCardIds: string[];
  sloperId: string;
  fabricPresetId: string;
  startedAt: number;
  updatedAt: number;
  elapsedMs?: number;
  sloperPngUrl?: string;
  sloperGlbUrl?: string;
  tryonPhotoUrl?: string;
  tryonBackUrl?: string;
  photoNote?: string;
  metrics?: {
    hemWidthCm: number;
    verticalDropCm: number;
    drapeRatio: number;
    foldCount: number;
    clearanceCm?: number;
    intersections?: number;
  };
  error?: string;
};
export type Input = Photo | Views | Fabric | Volume | Details;
export type Choices = { [K in Input["kind"]]: Extract<Input, { kind: K }> };
export type Output = {
  kind: "tryon" | "send";
  saved?: Choices;
  sourceIds?: Record<Input["kind"], string>;
  /** Multi-node upstream IDs wired directly into this output node */
  inputIds?: string[];
  /** Real async Try-On job record */
  job?: TryOnJobResult | null;
  /** Preserved versioned history of completed Try-On runs (newest first, max 6) */
  jobHistory?: TryOnJobResult[];
  /** Explicit Try-On control locks */
  controlLocks?: TryOnControlLock[];
  /** Designer Try-On direction note */
  controlNote?: string;
  /** Explicit negative/avoid constraints for Try-On */
  avoidNote?: string;
};
export type Content = Input | Output | Satellite;
export type Card = {
  id: string;
  index: number;
  x: number;
  y: number;
  data: Content;
  /** Explicit DAG upstream node IDs */
  parentIds?: string[];
  /** Explicit target image ID in the image-set (direct or indirect lineage) */
  targetImageId?: string;
  /** When locked, accidental drag/edit mutations are prevented until unlocked */
  locked?: boolean;
};
export type Road = {
  version: 1; preset: string; cards: Card[]; main: Record<Step, string>;
  next: Record<Step, number>;
  nextSatellite?: Record<SatelliteKind, number>;
  reviewed?: Choices;
};
export type Bounds = { x: number; y: number; w: number; h: number };
export type Position = Pick<Bounds, "x" | "y">;

const origins: Record<Step, [number, number]> = {
  photo: [100, 120], views: [560, 80], fabric: [1230, 95], volume: [2120, 85],
  details: [2790, 85], tryon: [3440, 95], send: [4060, 135],
};

const sizes: Record<NodeKind, [number, number]> = {
  photo: [340, 470], views: [560, 470], fabric: [780, 560], volume: [540, 560],
  details: [520, 560], tryon: [500, 560], send: [440, 430],
  craft_detail: [380, 500], pattern_2d: [580, 540],
};

export function isStep(kind: NodeKind): kind is Step {
  return (STEPS as readonly string[]).includes(kind);
}

export function isSatellite(data: Content): data is Satellite {
  return data.kind === "craft_detail" || data.kind === "pattern_2d";
}

function defaultTier(fabric: GarmentPackage["fabric"]): FabricElasticityTier {
  if (!fabric || fabric === "jersey" || fabric === "rib_knit") return "high";
  if (fabric === "heavy_knit" || fabric === "french_terry") return "medium";
  return fabric === "lace_mesh" ? "slight" : "none";
}

export function fabricTier(data: Fabric): FabricElasticityTier {
  if (data.reference) return LOCKED_COMPARE_CLOTHS.find(c => c.id === data.cloth)!.tier;
  if (data.swatch) return data.swatch.elasticityTier;
  if (data.sloperTier) return data.sloperTier;
  return defaultTier(data.fabric);
}

// A stretch reference informs local previews. It has no inventory identity,
// measured weight or company code until a designer actually chooses a swatch.
export function applyReference(data: Fabric, tier: FabricElasticityTier, cloth?: Cloth): Fabric {
  return { ...data, cloth: cloth ?? getDefaultClothForTier(tier).id, reference: true,
    swatch: null, drape: null, fabric: null, runwaySetup: cloth ? data.runwaySetup : undefined,
    sloperId: undefined, sloperPresetId: undefined, sloperTier: undefined };
}

export function initialRoad(base: GarmentPackage): Road {
  const spec = getGarmentSpec(base);
  const zone: Zone = base.sleeveCut === "bell_flare" || base.sleeveCut === "bishop_puff" ? "flare-sleeve"
    : base.cuffFinish === "elastic_gather" ? "elastic-cuff"
    : base.ruchingStyle && base.ruchingStyle !== "smooth" ? "local-pleat"
    : base.scopeTarget === "dress_only" ? "hem-drape" : "flare-sleeve";
  const values: Array<Input | Output> = [
    { kind: "photo", source: base.id, title: base.title, image: base.frontImage },
    { kind: "views", focus: "back", note: "", byPhoto: {
      [base.id]: { back: base.backImage, origin: base.backImageSource,
        plates: (base.approvalGallery ?? []).filter(a => a.status === "approved"), options: {}, picks: {} },
    } },
    { kind: "fabric", mode: "sloper3d", reference: !!spec.fabricReference,
      cloth: spec.fabricReference ?? getDefaultClothForTier(spec.fabric?.elasticityTier ?? defaultTier(base.fabric)).id,
      view: "front", lining: base.lining, fabric: base.fabric, swatch: spec.fabric, drape: spec.fabricDrapeCompare },
    { kind: "volume", mode: "silhouettes", zone, ratios: {}, dials: spec.parametricDials ?? [] },
    { kind: "details", mode: "crafts", dot: "collar", fit: "regular", size: "M", sized: false,
      quality: spec.feel.qualityTier ?? "standard", closure: base.closure, crafts: spec.localCrafts ?? [] },
    { kind: "tryon" }, { kind: "send" },
  ];
  return {
    version: 1, preset: base.id,
    cards: values.map(data => ({
      id: data.kind, data, x: origins[data.kind][0], y: origins[data.kind][1], index: 0,
    })),
    main: Object.fromEntries(STEPS.map(k => [k, k])) as Road["main"],
    next: Object.fromEntries(STEPS.map(k => [k, 1])) as Road["next"],
  };
}

export function isOutput(data: Content): data is Output {
  return data.kind === "tryon" || data.kind === "send";
}

export function mainCard(road: Road, kind: Step) {
  return road.cards.find(c => c.id === road.main[kind])!;
}

export function choices(road: Road): Choices {
  const result = {} as Choices;
  for (const { id, data } of road.cards) {
    if (!isOutput(data) && !isSatellite(data) && road.main[data.kind] === id) {
      Object.assign(result, { [data.kind]: data });
    }
  }
  return result;
}

// Changes to the camera, open editor, preview angle or unchosen images do not
// alter the reviewed garment. The saved look shares immutable input records.
export function sameLook(a: Choices | undefined, b: Choices) {
  if (!a || a.photo !== b.photo) return false;
  const av = a.views.byPhoto[a.photo.source], bv = b.views.byPhoto[b.photo.source];
  const af = a.fabric, bf = b.fabric;
  const ad = a.details, bd = b.details;
  return av?.back === bv?.back && av?.origin === bv?.origin && av?.plates === bv?.plates &&
    af.fabric === bf.fabric && af.lining === bf.lining && af.swatch === bf.swatch &&
    af.reference === bf.reference && af.cloth === bf.cloth && af.drape === bf.drape &&
    af.sloperId === bf.sloperId && af.sloperPresetId === bf.sloperPresetId && af.sloperTier === bf.sloperTier &&
    a.volume.ratios === b.volume.ratios && a.volume.dials === b.volume.dials &&
    ad.sized === bd.sized && ad.fit === bd.fit && ad.size === bd.size && ad.closure === bd.closure &&
    ad.quality === bd.quality && ad.crafts === bd.crafts;
}

export function forCard(main: Choices, data: Content): Choices {
  if (isSatellite(data)) return main;
  if (isOutput(data)) return data.saved ?? main;
  return data === main[data.kind] ? main : { ...main, [data.kind]: data };
}

export function currentViews({ photo, views }: Choices): ViewSet {
  return views.byPhoto[photo.source] ?? { back: null, plates: [], options: {}, picks: {} };
}

export function ratioFor(volume: Volume, zone = volume.zone) {
  return volume.ratios[zone] ?? LOCAL_CHECK_ZONE_PRESETS[zone].defaultRatio;
}

export function adjustZone(volume: Volume, zone: Zone, ratio: number): Volume {
  const ratios = { ...volume.ratios };
  delete ratios[zone];
  const limits = LOCAL_CHECK_ZONE_PRESETS[zone];
  ratios[zone] = Math.min(limits.max, Math.max(limits.min, Math.round(ratio * 10) / 10));
  return { ...volume, mode: "local3d", zone, ratios };
}

export function cardSize(data: Content, source: string) {
  let [w, h] = sizes[data.kind];
  if (data.kind === "views" && (data.byPhoto[source]?.options[data.focus]?.length ?? 0) < 2) w = 350;
  if (data.kind === "fabric" && data.mode === "single") [w, h] = [380, 470];
  if (data.kind === "volume" && data.mode === "local3d") [w, h] = [410, 410];
  if (data.kind === "details" && data.mode === "quick") [w, h] = [350, 470];
  return { w, h };
}

export function variantLetter(index: number): string {
  const letter = String.fromCharCode(65 + index % 26);
  return index < 26 ? letter : variantLetter(Math.floor(index / 26) - 1) + letter;
}

// Reserve room for expanded editors and ports. Never reposition an existing card.
function spaceBelow(road: Road, from: Card): Position {
  const [w, h] = sizes[from.data.kind];
  const x = from.x;
  let y = from.y + h + 134;
  for (const other of [...road.cards].sort((a, b) => a.y - b.y)) {
    const [ow, oh] = sizes[other.data.kind];
    if (x + w + 74 <= other.x || x >= other.x + ow + 74) continue;
    if (y + h + 130 <= other.y) break;
    if (y < other.y + oh + 130) y = other.y + oh + 134;
  }
  return { x, y };
}

function insert(road: Road, from: Card, data: Content, position?: Position, meta?: Pick<Card, "parentIds" | "targetImageId">): Road {
  const kind = data.kind;
  const { x, y } = position ?? spaceBelow(road, from);
  if (isSatellite(data)) {
    const nextSat = { craft_detail: 1, pattern_2d: 1, ...(road.nextSatellite ?? {}) };
    const index = nextSat[data.kind];
    return {
      ...road,
      nextSatellite: { ...nextSat, [data.kind]: index + 1 },
      cards: [
        ...road.cards,
        {
          id: `${data.kind}-${index}`,
          index,
          x,
          y,
          data,
          ...(meta?.parentIds ? { parentIds: meta.parentIds } : {}),
          ...(meta?.targetImageId ? { targetImageId: meta.targetImageId } : {}),
        },
      ],
    };
  }
  const index = road.next[kind as Step];
  return {
    ...road, next: { ...road.next, [kind as Step]: index + 1 },
    cards: [
      ...road.cards,
      {
        id: kind + "-" + index,
        index,
        x,
        y,
        data,
        ...(meta?.parentIds ? { parentIds: meta.parentIds } : {}),
        ...(meta?.targetImageId ? { targetImageId: meta.targetImageId } : {}),
      },
    ],
  };
}

function spaceBeside(road: Road, from: Card, targetKind: NodeKind): Position {
  const [fw] = sizes[from.data.kind];
  const [tw, th] = sizes[targetKind];
  const x = from.x + fw + 76;
  let y = from.y;
  for (const other of [...road.cards].sort((a, b) => a.y - b.y)) {
    const [ow, oh] = sizes[other.data.kind];
    if (x + tw + 40 <= other.x || x >= other.x + ow + 40) continue;
    if (y + th + 40 <= other.y) break;
    if (y < other.y + oh + 40) y = other.y + oh + 54;
  }
  return { x, y };
}

export function resolveCardTargetImage(
  road: Road,
  card: Card,
): { photoCardId: string; source: string; title: string; image: string; isBack: boolean } {
  const cardMap = new Map(road.cards.map((c) => [c.id, c]));
  const visited = new Set<string>();
  const queue: Card[] = [card];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    if (cur.data.kind === "photo") {
      return {
        photoCardId: cur.id,
        source: cur.data.source,
        title: cur.data.title,
        image: cur.data.image,
        isBack: false,
      };
    }
    if (cur.data.kind === "views") {
      const mainPhoto = mainCard(road, "photo").data as Photo;
      const vs = cur.data.byPhoto[mainPhoto.source];
      if (vs?.back) {
        return {
          photoCardId: cur.id,
          source: mainPhoto.source,
          title: mainPhoto.title,
          image: vs.back,
          isBack: true,
        };
      }
    }
    if (cur.targetImageId) {
      const directPhoto = road.cards.find(
        (c) => c.data.kind === "photo" && (c.id === cur.targetImageId || c.data.source === cur.targetImageId),
      );
      if (directPhoto && directPhoto.data.kind === "photo") {
        return {
          photoCardId: directPhoto.id,
          source: directPhoto.data.source,
          title: directPhoto.data.title,
          image: directPhoto.data.image,
          isBack: false,
        };
      }
    }
    for (const pid of cur.parentIds ?? []) {
      const parent = cardMap.get(pid);
      if (parent && !visited.has(parent.id)) queue.push(parent);
    }
  }
  const fallback = mainCard(road, "photo");
  const photo = fallback.data as Photo;
  return {
    photoCardId: fallback.id,
    source: photo.source,
    title: photo.title,
    image: photo.image,
    isBack: false,
  };
}

export function resolveParentIds(road: Road, card: Card): string[] {
  const existing = new Set(road.cards.map((c) => c.id));
  if (card.data.kind === "tryon" && card.data.inputIds?.length) {
    const valid = card.data.inputIds.filter((id) => existing.has(id) && id !== card.id);
    if (valid.length > 0) return valid;
  }
  if (card.parentIds?.length) {
    const valid = card.parentIds.filter((id) => existing.has(id) && id !== card.id);
    if (valid.length > 0) return valid;
  }
  if (isSatellite(card.data)) {
    return existing.has(card.data.parentDetailsId) ? [card.data.parentDetailsId] : [];
  }
  const kind = card.data.kind;
  const idx = STEPS.indexOf(kind);
  if (road.main[kind] === card.id) {
    return idx > 0 ? [road.main[STEPS[idx - 1]]] : [];
  }
  return [road.main[kind]];
}

export function addLinkedNode(
  road: Road,
  from: Card,
  targetKind: Step,
  opts?: { position?: Position; dataPatch?: Partial<Content> },
): { road: Road; nodeId: string } {
  const realFrom = road.cards.find((c) => c.id === from.id) ?? from;
  const targetImg = resolveCardTargetImage(road, realFrom);
  let nextData: Content;
  if (targetKind === realFrom.data.kind) {
    nextData = isOutput(realFrom.data) ? capture(road, realFrom.data.kind) : realFrom.data;
  } else if (targetKind === "tryon" || targetKind === "send") {
    const baseInputIds = Array.from(
      new Set([
        road.main.photo,
        road.main.views,
        road.main.fabric,
        road.main.volume,
        road.main.details,
        realFrom.id,
      ].filter((id) => {
        const c = road.cards.find((item) => item.id === id);
        return Boolean(c && !isOutput(c.data) && !isSatellite(c.data));
      })),
    );
    nextData = {
      ...capture(road, targetKind),
      inputIds: baseInputIds,
    };
  } else {
    const template = mainCard(road, targetKind).data;
    nextData = template;
  }
  if (opts?.dataPatch) {
    nextData = { ...nextData, ...opts.dataPatch } as Content;
  }
  const pos =
    opts?.position ??
    (targetKind === realFrom.data.kind
      ? spaceBelow(road, realFrom)
      : spaceBeside(road, realFrom, targetKind));
  const nextRoad = insert(road, realFrom, nextData, pos, {
    parentIds: [realFrom.id],
    targetImageId: targetImg.photoCardId,
  });
  return { road: nextRoad, nodeId: nextRoad.cards[nextRoad.cards.length - 1].id };
}

export function spawnCraftDetailNode(
  road: Road,
  detailsCard: Card,
  zone: Details["dot"] | "all",
): { road: Road; nodeId: string } {
  const realFrom = road.cards.find((c) => c.id === detailsCard.id) ?? detailsCard;
  const existing = road.cards.find(
    (c) => c.data.kind === "craft_detail" && c.data.parentDetailsId === realFrom.id,
  );
  if (existing && existing.data.kind === "craft_detail") {
    const updated = editCard(road, existing.id, { ...existing.data, zone });
    return { road: updated, nodeId: existing.id };
  }
  const targetImg = resolveCardTargetImage(road, realFrom);
  const pos = spaceBeside(road, realFrom, "craft_detail");
  const nextRoad = insert(
    road,
    realFrom,
    { kind: "craft_detail", parentDetailsId: realFrom.id, zone },
    pos,
    { parentIds: [realFrom.id], targetImageId: targetImg.photoCardId },
  );
  return { road: nextRoad, nodeId: nextRoad.cards[nextRoad.cards.length - 1].id };
}

export function spawnPattern2dNode(
  road: Road,
  sourceCard: Card,
  parentDetailsId: string,
  entry: { id: string; atlasRefId: string; label: string; labelEn: string },
): { road: Road; nodeId: string } {
  const realFrom = road.cards.find((c) => c.id === sourceCard.id) ?? sourceCard;
  const existing = road.cards.find(
    (c) =>
      c.data.kind === "pattern_2d" &&
      c.data.parentDetailsId === parentDetailsId &&
      c.data.entryId === entry.id,
  );
  if (existing) return { road, nodeId: existing.id };
  const targetImg = resolveCardTargetImage(road, realFrom);
  const pos = spaceBeside(road, realFrom, "pattern_2d");
  const nextRoad = insert(
    road,
    realFrom,
    {
      kind: "pattern_2d",
      parentDetailsId,
      entryId: entry.id,
      atlasRefId: entry.atlasRefId,
      label: entry.label,
      labelEn: entry.labelEn,
    },
    pos,
    { parentIds: [realFrom.id], targetImageId: targetImg.photoCardId },
  );
  return { road: nextRoad, nodeId: nextRoad.cards[nextRoad.cards.length - 1].id };
}

export function spawnVolumeDialNode(
  road: Road,
  fromCard: Card,
  styleId: string,
): { road: Road; nodeId: string } {
  const realFrom = road.cards.find((c) => c.id === fromCard.id) ?? fromCard;
  const existing = road.cards.find(
    (c) => c.data.kind === "volume" && c.data.focusStyleId === styleId,
  );
  if (existing) return { road, nodeId: existing.id };
  return addLinkedNode(road, realFrom, "volume", {
    dataPatch: { mode: "silhouettes", focusStyleId: styleId } as Partial<Volume>,
  });
}

export function resolveTryOnInputs(
  road: Road,
  tryonCard: Card,
): { choices: Choices; inputCards: Card[] } {
  const baseChoices = choices(road);
  const cardMap = new Map(road.cards.map((c) => [c.id, c]));
  const rawIds =
    tryonCard.data.kind === "tryon" && tryonCard.data.inputIds?.length
      ? tryonCard.data.inputIds
      : [road.main.photo, road.main.views, road.main.fabric, road.main.volume, road.main.details];
  const merged: Choices =
    tryonCard.data.kind === "tryon" && tryonCard.data.saved
      ? { ...tryonCard.data.saved }
      : { ...baseChoices };
  const inputCards: Card[] = [];
  const seen = new Set<string>();
  for (const id of rawIds) {
    if (seen.has(id)) continue;
    const card = cardMap.get(id);
    if (!card || isOutput(card.data) || isSatellite(card.data)) continue;
    seen.add(id);
    inputCards.push(card);
    const d = card.data;
    if (d.kind === "volume" && merged.volume && d !== merged.volume) {
      merged.volume = {
        ...d,
        ratios: { ...merged.volume.ratios, ...d.ratios },
        dials: [
          ...d.dials,
          ...merged.volume.dials.filter((dial) => !d.dials.some((nd) => nd.styleId === dial.styleId)),
        ],
      };
    } else if (d.kind === "details" && merged.details && d !== merged.details) {
      merged.details = {
        ...d,
        crafts: [
          ...d.crafts,
          ...merged.details.crafts.filter((cr) => !d.crafts.some((nc) => nc.id === cr.id)),
        ],
      };
    } else {
      Object.assign(merged, { [d.kind]: d });
    }
  }
  return { choices: merged, inputCards };
}

export function toggleTryOnInput(road: Road, tryonId: string, inputCardId: string): Road {
  const card = road.cards.find((c) => c.id === tryonId);
  const inputCard = road.cards.find((c) => c.id === inputCardId);
  if (!card || card.data.kind !== "tryon" || !inputCard || isOutput(inputCard.data) || isSatellite(inputCard.data)) {
    return road;
  }
  const current = card.data.inputIds?.length
    ? card.data.inputIds
    : [road.main.photo, road.main.views, road.main.fabric, road.main.volume, road.main.details];
  const exists = current.includes(inputCardId);
  const nextIds = exists
    ? current.filter((id) => id !== inputCardId)
    : [...current, inputCardId];
  if (nextIds.length === 0) return road;
  return {
    ...road,
    cards: road.cards.map((c) =>
      c.id === tryonId && c.data.kind === "tryon"
        ? { ...c, parentIds: nextIds, data: { ...c.data, inputIds: nextIds } }
        : c,
    ),
  };
}

function collectAllEdges(road: Road): Array<{ from: string; to: string }> {
  const byId = new Map(road.cards.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const edges: Array<{ from: string; to: string }> = [];
  for (let i = 0; i < STEPS.length - 1; i++) {
    const from = road.main[STEPS[i]];
    const to = road.main[STEPS[i + 1]];
    if (byId.has(from) && byId.has(to)) {
      const key = `${from}->${to}`;
      seen.add(key);
      edges.push({ from, to });
    }
  }
  for (const card of road.cards) {
    for (const pid of resolveParentIds(road, card)) {
      if (!byId.has(pid) || pid === card.id) continue;
      const key = `${pid}->${card.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: pid, to: card.id });
    }
  }
  return edges;
}

export function wouldCreateCycle(road: Road, fromId: string, toId: string): boolean {
  if (fromId === toId) return true;
  const edges = collectAllEdges(road);
  const adj = new Map<string, string[]>();
  for (const { from, to } of edges) {
    const list = adj.get(from) ?? [];
    list.push(to);
    adj.set(from, list);
  }
  // If `fromId` is reachable starting from `toId`, adding `fromId -> toId` creates a cycle.
  const visited = new Set<string>([toId]);
  const queue: string[] = [toId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (next === fromId) return true;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

export function canConnectNodes(road: Road, fromId: string, toId: string): boolean {
  if (!fromId || !toId || fromId === toId) return false;
  const from = road.cards.find((c) => c.id === fromId);
  const to = road.cards.find((c) => c.id === toId);
  if (!from || !to) return false;
  if (isSatellite(to.data)) return false;
  if (to.data.kind === "photo") return false;
  const existingParents = resolveParentIds(road, to);
  if (existingParents.includes(fromId)) return false;
  return !wouldCreateCycle(road, fromId, toId);
}

export function connectNodes(road: Road, fromId: string, toId: string): Road {
  if (!canConnectNodes(road, fromId, toId)) return road;
  const from = road.cards.find((c) => c.id === fromId)!;
  const to = road.cards.find((c) => c.id === toId)!;
  const baseParents = resolveParentIds(road, to);
  const nextParents = Array.from(new Set([...baseParents, fromId]));
  const nextTargetImageId =
    from.data.kind === "photo"
      ? from.id
      : from.data.kind === "views"
        ? resolveCardTargetImage(road, from).photoCardId
        : to.targetImageId;

  return {
    ...road,
    cards: road.cards.map((c) => {
      if (c.id !== toId) return c;
      let nextData = c.data;
      if (c.data.kind === "tryon" && !isOutput(from.data) && !isSatellite(from.data)) {
        const prevInputs = c.data.inputIds?.length
          ? c.data.inputIds
          : [road.main.photo, road.main.views, road.main.fabric, road.main.volume, road.main.details];
        const nextInputs = Array.from(new Set([...prevInputs, fromId]));
        nextData = { ...c.data, inputIds: nextInputs };
      }
      return {
        ...c,
        parentIds: nextParents,
        ...(nextTargetImageId ? { targetImageId: nextTargetImageId } : {}),
        data: nextData,
      };
    }),
  };
}

export function disconnectNodes(road: Road, fromId: string, toId: string): Road {
  const target = road.cards.find((c) => c.id === toId);
  if (!target || isSatellite(target.data)) return road;
  // Never disconnect the core 7-step mainline spine directly
  if (
    isStep(target.data.kind) &&
    road.main[target.data.kind] === toId
  ) {
    const idx = STEPS.indexOf(target.data.kind);
    if (idx > 0 && road.main[STEPS[idx - 1]] === fromId && target.data.kind !== "tryon") {
      return road;
    }
  }
  const currentParents = resolveParentIds(road, target);
  if (!currentParents.includes(fromId)) return road;
  const nextParents = currentParents.filter((id) => id !== fromId);

  return {
    ...road,
    cards: road.cards.map((c) => {
      if (c.id !== toId) return c;
      let nextData = c.data;
      if (c.data.kind === "tryon") {
        const prevInputs = c.data.inputIds?.length
          ? c.data.inputIds
          : [road.main.photo, road.main.views, road.main.fabric, road.main.volume, road.main.details];
        const filtered = prevInputs.filter((id) => id !== fromId);
        if (filtered.length === 0) return c;
        nextData = { ...c.data, inputIds: filtered };
      }
      return {
        ...c,
        parentIds: nextParents,
        data: nextData,
      };
    }),
  };
}

export function retargetCardImage(road: Road, cardId: string, photoCardId: string): Road {
  const card = road.cards.find((c) => c.id === cardId);
  const targetPhoto = road.cards.find(
    (c) => c.id === photoCardId && (c.data.kind === "photo" || c.data.kind === "views"),
  );
  if (!card || !targetPhoto || card.data.kind === "photo" || card.id === photoCardId) return road;
  const resolvedPhotoId =
    targetPhoto.data.kind === "photo"
      ? targetPhoto.id
      : resolveCardTargetImage(road, targetPhoto).photoCardId;
  return {
    ...road,
    cards: road.cards.map((c) =>
      c.id === cardId ? { ...c, targetImageId: resolvedPhotoId } : c,
    ),
  };
}

export function toggleCardLock(road: Road, cardId: string): Road {
  const card = road.cards.find((c) => c.id === cardId);
  if (!card) return road;
  return {
    ...road,
    cards: road.cards.map((c) =>
      c.id === cardId ? { ...c, locked: !c.locked } : c,
    ),
  };
}

export function resolveLineageSet(
  road: Road,
  focusId: string | null,
): { ancestors: Set<string>; descendants: Set<string>; nodes: Set<string>; edges: Set<string> } {
  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  const nodes = new Set<string>();
  const edges = new Set<string>();
  if (!focusId || !road.cards.some((c) => c.id === focusId)) {
    return { ancestors, descendants, nodes, edges };
  }
  const allEdges = collectAllEdges(road);
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  for (const { from, to } of allEdges) {
    const pList = parentsOf.get(to) ?? [];
    pList.push(from);
    parentsOf.set(to, pList);
    const cList = childrenOf.get(from) ?? [];
    cList.push(to);
    childrenOf.set(from, cList);
  }
  nodes.add(focusId);

  const upQueue: string[] = [focusId];
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    for (const parent of parentsOf.get(cur) ?? []) {
      edges.add(`${parent}->${cur}`);
      if (!ancestors.has(parent) && parent !== focusId) {
        ancestors.add(parent);
        nodes.add(parent);
        upQueue.push(parent);
      }
    }
  }

  const downQueue: string[] = [focusId];
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const child of childrenOf.get(cur) ?? []) {
      edges.add(`${cur}->${child}`);
      if (!descendants.has(child) && child !== focusId) {
        descendants.add(child);
        nodes.add(child);
        downQueue.push(child);
      }
    }
  }

  return { ancestors, descendants, nodes, edges };
}

export function tidyRoadLayout(road: Road): Road {
  const posById = new Map<string, Position>();
  const mainPhoto = mainCard(road, "photo").data as Photo;

  // 1. Keep locked cards anchored in place
  for (const card of road.cards) {
    if (card.locked) {
      posById.set(card.id, { x: card.x, y: card.y });
    }
  }

  // 2. Align unlocked mainline cards to clean canonical origins
  for (const step of STEPS) {
    const id = road.main[step];
    if (!posById.has(id)) {
      posById.set(id, { x: origins[step][0], y: origins[step][1] });
    }
  }

  // 3. Stack unlocked sibling option cards cleanly below their mainline column
  for (const step of STEPS) {
    const mainId = road.main[step];
    const anchor = posById.get(mainId) ?? { x: origins[step][0], y: origins[step][1] };
    const mainCardObj = road.cards.find((c) => c.id === mainId)!;
    let cursorY = anchor.y + cardSize(mainCardObj.data, mainPhoto.source).h + 134;
    const siblings = road.cards
      .filter((c) => !isSatellite(c.data) && c.data.kind === step && c.id !== mainId)
      .sort((a, b) => a.index - b.index);
    for (const sib of siblings) {
      if (posById.has(sib.id)) continue;
      posById.set(sib.id, { x: anchor.x, y: cursorY });
      cursorY += cardSize(sib.data, mainPhoto.source).h + 134;
    }
  }

  // 4. Place unlocked satellites cleanly beside their parent Details node
  const satOffsets = new Map<string, number>();
  for (const card of road.cards) {
    if (!isSatellite(card.data) || posById.has(card.id)) continue;
    const parentId = card.data.parentDetailsId;
    const parentCard = road.cards.find((c) => c.id === parentId) ?? mainCard(road, "details");
    const parentPos = posById.get(parentCard.id) ?? { x: parentCard.x, y: parentCard.y };
    const parentSize = cardSize(parentCard.data, mainPhoto.source);
    const offsetY = satOffsets.get(parentCard.id) ?? 0;
    const satSize = cardSize(card.data, mainPhoto.source);
    posById.set(card.id, {
      x: parentPos.x + parentSize.w + 76,
      y: parentPos.y + offsetY,
    });
    satOffsets.set(parentCard.id, offsetY + satSize.h + 56);
  }

  return {
    ...road,
    cards: road.cards.map((c) => {
      const nextPos = posById.get(c.id);
      if (!nextPos || (nextPos.x === c.x && nextPos.y === c.y)) return c;
      return { ...c, x: nextPos.x, y: nextPos.y };
    }),
  };
}

export function recordTryOnJob(output: Output, job: TryOnJobResult | null): Output {
  if (!job) return { ...output, job: null };
  const prevHistory = Array.isArray(output.jobHistory) ? output.jobHistory : [];
  if (job.stage === "ready") {
    const nextHistory = [
      job,
      ...prevHistory.filter((item) => item.jobId !== job.jobId),
    ].slice(0, 6);
    return { ...output, job, jobHistory: nextHistory };
  }
  return { ...output, job };
}

export type RoadHistory = {
  past: Road[];
  present: Road;
  future: Road[];
  lastKey?: string;
  lastAt?: number;
};

const MAX_HISTORY_STEPS = 40;
const COALESCE_WINDOW_MS = 450;

export function createHistory(initial: Road): RoadHistory {
  return { past: [], present: initial, future: [] };
}

export function resetHistory(initial: Road): RoadHistory {
  return { past: [], present: initial, future: [] };
}

export function pushHistory(
  history: RoadHistory,
  next: Road,
  coalesceKey?: string,
  now = Date.now(),
): RoadHistory {
  if (next === history.present) return history;
  const shouldCoalesce =
    Boolean(coalesceKey) &&
    history.lastKey === coalesceKey &&
    typeof history.lastAt === "number" &&
    now - history.lastAt <= COALESCE_WINDOW_MS &&
    history.past.length > 0;
  if (shouldCoalesce) {
    return {
      ...history,
      present: next,
      future: [],
      lastKey: coalesceKey,
      lastAt: now,
    };
  }
  const past = [...history.past, history.present].slice(-MAX_HISTORY_STEPS);
  return {
    past,
    present: next,
    future: [],
    lastKey: coalesceKey,
    lastAt: now,
  };
}

export function undoHistory(history: RoadHistory): RoadHistory {
  if (history.past.length === 0) return history;
  const prev = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY_STEPS),
  };
}

export function redoHistory(history: RoadHistory): RoadHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_STEPS),
    present: next,
    future: history.future.slice(1),
  };
}

// Inputs are immutable (copy-on-write). Outputs pin all five inputs at once.
function capture(road: Road, kind: Output["kind"]): Output {
  const { photo, views, fabric, volume, details } = road.main;
  return { kind, saved: choices(road), sourceIds: { photo, views, fabric, volume, details } };
}

export function duplicate(road: Road, from: Card, position?: Position): Road {
  // The compare view has temporary coordinates. Always position the new
  // sibling relative to its real source in the infinite canvas.
  from = road.cards.find(c => c.id === from.id) ?? from;
  const data = from.data;
  return insert(road, from, isOutput(data) ? capture(road, data.kind) : data, position);
}

export function editCard(road: Road, id: string, data: Content): Road {
  const old = road.cards.find(c => c.id === id);
  if (!old || old.data.kind !== data.kind || old.data === data) return road;
  return { ...road, cards: road.cards.map(c => c.id === id ? { ...c, data } : c) };
}

export function adopt(road: Road, id: string): Road {
  const card = road.cards.find(c => c.id === id);
  if (!card || isSatellite(card.data) || road.main[card.data.kind] === id) return road;
  const { data } = card;
  const main = { ...road.main, [data.kind]: id };
  if (isOutput(data) && data.saved) {
    // Turn the previous live result into a comparison. Restore edits as additional
    // options when the original source was removed or changed after capture.
    road = editCard(road, road.main[data.kind], capture(road, data.kind));
    road = editCard(road, id, { kind: data.kind, ...(data.inputIds ? { inputIds: data.inputIds } : {}), ...(data.job ? { job: data.job } : {}) });
    for (const value of Object.values(data.saved)) {
      const source = mainCard(road, value.kind);
      const originalId = data.sourceIds?.[value.kind];
      let match = road.cards.find(c => c.id === originalId && c.data === value)
        ?? (source.data === value ? source : road.cards.find(c => c.data === value));
      if (!match) {
        road = insert(road, source, value);
        match = road.cards[road.cards.length - 1];
      }
      main[value.kind] = match.id;
    }
  }
  return { ...road, main };
}

export function removeOption(road: Road, id: string): Road {
  if (Object.values(road.main).includes(id)) return road;
  return {
    ...road,
    cards: road.cards
      .filter(c => c.id !== id && !(isSatellite(c.data) && c.data.parentDetailsId === id))
      .map(c => {
        const nextParentIds = c.parentIds?.filter(pid => pid !== id);
        const nextInputIds = isOutput(c.data) && c.data.inputIds
          ? c.data.inputIds.filter(pid => pid !== id)
          : undefined;
        if (nextParentIds === c.parentIds && nextInputIds === undefined) return c;
        return {
          ...c,
          ...(c.parentIds ? { parentIds: nextParentIds } : {}),
          ...(nextInputIds !== undefined && isOutput(c.data)
            ? { data: { ...c.data, inputIds: nextInputIds } }
            : {}),
        };
      }),
  };
}

export function validRoad(value: unknown, preset: string): value is Road {
  const r = value as Road;
  if (!r || r.version !== 1 || r.preset !== preset || !Array.isArray(r.cards) || !r.main || !r.next) return false;
  if (r.reviewed && !validChoices(r.reviewed)) return false;
  const ids = new Set<string>();
  for (const c of r.cards) {
    if (!c?.data || !c.id || ids.has(c.id) || !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isInteger(c.index)) {
      return false;
    }
    if (isSatellite(c.data)) {
      if (c.data.kind === "craft_detail" && typeof c.data.parentDetailsId !== "string") return false;
      if (c.data.kind === "pattern_2d" && (typeof c.data.parentDetailsId !== "string" || typeof c.data.atlasRefId !== "string")) return false;
      ids.add(c.id);
      continue;
    }
    if (!STEPS.includes(c.data.kind) || !(c.index >= 0 && c.index < r.next[c.data.kind])) return false;
    if (c.id !== (c.index ? c.data.kind + "-" + c.index : c.data.kind)) return false;
    if (isOutput(c.data)) {
      const { saved } = c.data;
      if (Boolean(saved) === (r.main[c.data.kind] === c.id)) return false;
      if (saved && !validChoices(saved)) return false;
    } else if (!validInput(c.data)) return false;
    ids.add(c.id);
  }
  return STEPS.every(k => mainCard(r, k)?.data.kind === k && Number.isInteger(r.next[k]));
}

function validChoices(set: Choices) {
  return (["photo", "views", "fabric", "volume", "details"] as const).every(kind =>
    set[kind]?.kind === kind && validInput(set[kind]));
}

function validInput(data: Input) {
  switch (data.kind) {
    case "photo": return typeof data.source === "string" && typeof data.image === "string";
    case "views": return !!data.byPhoto && typeof data.byPhoto === "object" &&
      Object.values(data.byPhoto).every(v => v?.options && v.picks && Array.isArray(v.plates));
    case "fabric": return LOCKED_COMPARE_CLOTHS.some(c => c.id === data.cloth);
    case "volume": return LOCAL_CHECK_ZONES.includes(data.zone) && !!data.ratios && Array.isArray(data.dials);
    case "details": return Array.isArray(data.crafts);
  }
}
const FIT_POM_TABLE: Record<Fit, Record<"S" | "M" | "L", { chest: number; waist: number; hip: number; length: number }>> = {
  fitted: {
    S: { chest: 88, waist: 70, hip: 94, length: 58 },
    M: { chest: 93, waist: 75, hip: 99, length: 61 },
    L: { chest: 98, waist: 80, hip: 104, length: 64 },
  },
  regular: {
    S: { chest: 94, waist: 78, hip: 100, length: 60 },
    M: { chest: 99, waist: 84, hip: 105, length: 63 },
    L: { chest: 104, waist: 90, hip: 110, length: 66 },
  },
  relaxed: {
    S: { chest: 102, waist: 88, hip: 108, length: 64 },
    M: { chest: 108, waist: 94, hip: 114, length: 67 },
    L: { chest: 114, waist: 100, hip: 120, length: 70 },
  },
};

// Only the selected inputs can contribute to the garment. In particular, changing
// a finish must not restore an old fabric, back, or other option's measurements.
export function compose(base: GarmentPackage, inputs: Choices): GarmentPackage {
  const { photo, fabric, volume, details } = inputs;
  const { back, origin, plates } = currentViews(inputs);
  const spec = getGarmentSpec(base);
  const custom = photo.source !== base.id;
  const last = Object.values(volume.ratios).at(-1);
  const feel = buildGarmentFeel(spec.feel.volumeTier, spec.feel.cuffElasticTier, spec.feel.interlining, {
    ...spec.feel, qualityTier: details.quality,
    ...(last !== undefined ? { fullnessRatio: last, flareExpansionCm: undefined, customFullnessVerified: false } : {}),
  });
  return {
    ...base, id: photo.source, title: photo.title, frontImage: photo.image, backImage: back,
    ...(custom ? {
      technicalSvg: null, dxfName: null, dxfPreview: null, dxfEntityCount: 0, pins: [], subtitle: "",
      backNote: "", specBlindSpots: [], colorConfirmed: false, sleeveConfirmed: false,
      doubtResolutions: undefined, provisionalDecisions: undefined, draftHoldReason: null,
    } : {}),
    backImageSource: back ? origin : "missing", viewsConfirmed: Boolean(photo.image && back),
    approvalArtifact: null, approvalGallery: plates, humanApproved: false,
    lining: fabric.lining, fabric: fabric.fabric, fabricConfirmed: !!(fabric.swatch || fabric.drape || fabric.reference),
    ...(fabric.reference ? { stretchLevel: undefined, gsmWeight: undefined } : {}),
    closure: details.closure, closureConfirmed: !!details.closure,
    trimConfirmed: details.crafts.length > 0 || (!custom && base.trimConfirmed),
    silhouetteConfirmed: details.sized || volume.dials.length > 0 || (!custom && base.silhouetteConfirmed),
    ...(details.sized ? {
      sizeBase: details.size, patternConfirmed: true,
      silhouette: details.fit === "fitted" ? "bodycon" : details.fit === "relaxed" ? "draped" : "skimming",
    } : {}),
    garmentSpec: {
      ...spec, fabric: fabric.swatch, fabricDrapeCompare: fabric.drape, feel,
      fabricReference: fabric.reference ? fabric.cloth : undefined,
      ...(custom ? { localChecks: [], patternReferences: [] } : {}),
      parametricDials: volume.dials, localCrafts: details.crafts,
      measurements: details.sized ? {
        ...spec.measurements, locked: true, baseSize: details.size,
        pom: { ...spec.measurements.pom, ...FIT_POM_TABLE[details.fit][details.size] },
      } : spec.measurements,
    },
  };
}
