import { LOCAL_CHECK_ZONE_PRESETS, LOCAL_CHECK_ZONES } from "../../../shared/garment-spec.mjs";
import { getDefaultClothForTier, LOCKED_COMPARE_CLOTHS } from "../../../shared/fabric-stretch-tiers.mjs";
import { computeLiveSubgraph } from "../../../shared/graph-lineage.mjs";
import { getGarmentSpec, buildGarmentFeel } from "../../lib/garmentSpec.ts";
import type { CompareSetup } from "../elements/DesignerFabricCompare";
import type { DrapeSetup } from "../elements/MultiFabricDrapeStage";
import type {
  ApprovalArtifact, ApprovalPresetId, FabricDrapeCompareReceipt, FabricElasticityTier, FabricSelection,
  GarmentPackage, LiningChoice, LocalCraftSelection, ParametricDialReceipt, QualityTier,
} from "../../lib/types";

export const STEPS = ["photo", "views", "fabric", "volume", "details", "tryon", "send"] as const;
export type Step = typeof STEPS[number];
export const SATELLITE_KINDS = [
  "craft_detail",
  "pattern_2d",
  "views_controls",
  "fabric_controls",
  "volume_controls",
  "tryon_controls",
] as const;
export type SatelliteKind = typeof SATELLITE_KINDS[number];
export type ControlSatelliteKind = "views_controls" | "fabric_controls" | "volume_controls" | "tryon_controls";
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
export type ViewsControlsNode = {
  kind: "views_controls";
  parentNodeId: string;
};
export type FabricControlsNode = {
  kind: "fabric_controls";
  parentNodeId: string;
};
export type VolumeControlsNode = {
  kind: "volume_controls";
  parentNodeId: string;
};
export type TryOnControlsNode = {
  kind: "tryon_controls";
  parentNodeId: string;
};
export type Satellite =
  | CraftDetailNode
  | Pattern2dNode
  | ViewsControlsNode
  | FabricControlsNode
  | VolumeControlsNode
  | TryOnControlsNode;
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
export type SendSlotId = "front" | "back" | "fabric" | "tryon" | "detail";
export const SEND_SLOT_ORDER: readonly SendSlotId[] = [
  "front",
  "back",
  "fabric",
  "tryon",
  "detail",
] as const;

export type SendSlotLedgerEntry = {
  slotId: SendSlotId;
  sourceNodeIds: string[];
  wired: boolean;
  hasAsset: boolean;
  status: "ready" | "missing_asset" | "unwired";
  zipPath: string;
  assetUrl?: string;
};

export type Output = {
  kind: "tryon" | "send";
  saved?: Choices;
  sourceIds?: Record<Input["kind"], string>;
  /** Multi-node upstream IDs wired directly into this output node */
  inputIds?: string[];
  /** Explicit per-image-slot bindings for `send` delivery pack (1-to-1 visual <-> ZIP ledger) */
  slotInputs?: Partial<Record<SendSlotId, string[]>>;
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
  /** Explicit diamond-merge conflict winner override per input step */
  preferredByStep?: Partial<Record<Input["kind"], string>>;
};
export type NodeExcludeReason =
  | "no_input_source"
  | "no_image_set_target"
  | "both_unwired"
  | "other_image_set";
export type LiveGraphConflict = {
  step: Input["kind"];
  liveCardIds: string[];
  winnerId: string;
  overriddenIds: string[];
  reason: "mainline" | "explicit_override" | "latest_wired";
};
export type LiveGraphEvaluation = {
  sinkIds: string[];
  sourcePhotoIds: string[];
  liveNodeIds: string[];
  liveEdges: string[];
  excludedReasons: Record<string, NodeExcludeReason>;
  conflicts: LiveGraphConflict[];
  winningByStep: Partial<Record<Input["kind"], string>>;
  liveGraphHash: string;
};
export type GraphLineageSnapshot = {
  sinkId: string;
  sinkIds: string[];
  sourcePhotoIds: string[];
  liveNodeIds: string[];
  excludedNodes: Array<{ id: string; reason: NodeExcludeReason }>;
  conflicts: LiveGraphConflict[];
  winningByStep: Partial<Record<Input["kind"], string>>;
  preferredByStep?: Partial<Record<Input["kind"], string>>;
  liveGraphHash: string;
  nodes: Array<{
    id: string;
    kind: NodeKind;
    hasInputImage: boolean;
    isMain: boolean;
    isSatellite: boolean;
    parentNodeId?: string;
    parentDetailsId?: string;
    orderIndex: number;
    fingerprint: string;
  }>;
  edges: Array<{ from: string; to: string }>;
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

// T2 Non-Linear Parallel Fan-Out Topology with 1-to-1 Delivery Image-Set Slots:
//   Col 0: photo (Input Image, vertically centered against the 4 parallel branches)
//   Col 1: parallel fan-out branches (views, fabric, volume, details) — ALL from photo, ZERO sequential chain
//   Col 2: tryon (Convergence Try-On Look, vertically centered)
//   Col 3: send (5-slot 1-to-1 Delivery Image-Set, vertically centered: each image slot pointed to individually!)
const origins: Record<Step, [number, number]> = {
  photo: [80, 865],
  views: [600, 60],
  fabric: [600, 590],
  volume: [600, 1120],
  details: [600, 1650],
  tryon: [1180, 840],
  send: [1780, 800],
};

// Scheme C · Freepik Spaces: compact pure-visual hero nodes + generously sized non-scrolling control satellites
const sizes: Record<NodeKind, [number, number]> = {
  photo: [340, 470],
  views: [360, 470],
  fabric: [380, 490],
  volume: [380, 490],
  details: [380, 490],
  tryon: [420, 520],
  send: [340, 580],
  craft_detail: [400, 560],
  pattern_2d: [580, 560],
  views_controls: [390, 390],
  fabric_controls: [450, 580],
  volume_controls: [460, 620],
  tryon_controls: [460, 620],
};

export function isStep(kind: NodeKind): kind is Step {
  return (STEPS as readonly string[]).includes(kind);
}

export function isSatellite(data: Content): data is Satellite {
  return (SATELLITE_KINDS as readonly string[]).includes(data.kind);
}

export function satelliteParentId(data: Satellite): string {
  if (data.kind === "craft_detail" || data.kind === "pattern_2d") {
    return data.parentDetailsId;
  }
  return data.parentNodeId;
}

export function controlSatelliteKindFor(step: Step): ControlSatelliteKind | null {
  switch (step) {
    case "views": return "views_controls";
    case "fabric": return "fabric_controls";
    case "volume": return "volume_controls";
    case "tryon": return "tryon_controls";
    default: return null;
  }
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
    { kind: "tryon", inputIds: ["photo", "views", "fabric", "volume", "details"] },
    {
      kind: "send",
      slotInputs: {
        front: ["photo"],
        back: ["views"],
        fabric: ["fabric"],
        tryon: ["tryon"],
        detail: ["volume", "details"],
      },
    },
  ];
  const initialParentsFor = (kind: Step): string[] => {
    if (kind === "photo") return [];
    if (kind === "views" || kind === "fabric" || kind === "volume" || kind === "details") return ["photo"];
    if (kind === "tryon") return ["photo", "views", "fabric", "volume", "details"];
    return ["photo", "views", "fabric", "tryon", "volume", "details"];
  };
  return {
    version: 1, preset: base.id,
    cards: values.map(data => ({
      id: data.kind,
      data,
      x: origins[data.kind][0],
      y: origins[data.kind][1],
      index: 0,
      parentIds: initialParentsFor(data.kind),
      ...(data.kind !== "photo" ? { targetImageId: "photo" } : {}),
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
  if (data.kind === "views" && (data.byPhoto[source]?.options[data.focus]?.length ?? 0) >= 2) w = 540;
  if (data.kind === "fabric" && data.mode === "single") [w, h] = [380, 490];
  if (data.kind === "volume" && data.mode === "local3d") [w, h] = [380, 490];
  if (data.kind === "details" && data.mode === "quick") [w, h] = [360, 490];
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
    const nextSat: Record<SatelliteKind, number> = {
      craft_detail: 1,
      pattern_2d: 1,
      views_controls: 1,
      fabric_controls: 1,
      volume_controls: 1,
      tryon_controls: 1,
      ...(road.nextSatellite ?? {}),
    };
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
    if (x + tw + 48 <= other.x || x >= other.x + ow + 48) continue;
    if (y + th + 56 <= other.y) break;
    if (y < other.y + oh + 56) y = other.y + oh + 76;
  }
  return { x, y };
}

/**
 * Strict fail-closed upstream photo resolver: walks ONLY real directed parent
 * edges (`resolveParentIds`) and returns `null` when a card has NO directed
 * path from any valid input `photo` card. Never trusts a stale `targetImageId`
 * unless that photo is genuinely reachable via directed parent edges.
 */
export function resolveCardSourcePhoto(
  road: Road,
  card: Card,
): { photoCardId: string; source: string; title: string; image: string; isBack: boolean } | null {
  const cardMap = new Map(road.cards.map((c) => [c.id, c]));
  const visited = new Set<string>();
  const queue: Card[] = [card];
  const reachablePhotos: Array<Card & { data: Photo }> = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    if (cur.data.kind === "photo" && cur.data.image && cur.data.image.trim().length > 0) {
      reachablePhotos.push(cur as Card & { data: Photo });
    }
    for (const pid of resolveParentIds(road, cur)) {
      const parent = cardMap.get(pid);
      if (parent && !visited.has(parent.id)) queue.push(parent);
    }
  }
  if (reachablePhotos.length === 0) return null;
  const preferred =
    card.targetImageId
      ? reachablePhotos.find(
          (p) => p.id === card.targetImageId || p.data.source === card.targetImageId,
        )
      : undefined;
  const chosen = preferred ?? reachablePhotos[0];
  return {
    photoCardId: chosen.id,
    source: chosen.data.source,
    title: chosen.data.title,
    image: chosen.data.image,
    isBack: false,
  };
}

export function resolveCardTargetImage(
  road: Road,
  card: Card,
): { photoCardId: string; source: string; title: string; image: string; isBack: boolean; grounded: boolean } {
  const strict = resolveCardSourcePhoto(road, card);
  if (strict) {
    if (card.data.kind === "views") {
      const vs = card.data.byPhoto[strict.source];
      if (vs?.back) {
        return { ...strict, image: vs.back, isBack: true, grounded: true };
      }
    }
    return { ...strict, grounded: true };
  }
  // Explicitly mark ungrounded (NEVER pretend a disconnected card belongs to main.photo)
  return {
    photoCardId: "",
    source: "",
    title: "",
    image: "",
    isBack: false,
    grounded: false,
  };
}

export function resolveParentIds(road: Road, card: Card): string[] {
  const existing = new Set(road.cards.map((c) => c.id));
  if (card.data.kind === "photo") {
    return [];
  }
  if (card.data.kind === "tryon" && card.data.inputIds !== undefined) {
    return card.data.inputIds.filter((id) => existing.has(id) && id !== card.id);
  }
  // CRITICAL: explicit `parentIds: []` means genuinely disconnected (NO silent fallback!)
  if (card.parentIds !== undefined) {
    return card.parentIds.filter((id) => existing.has(id) && id !== card.id);
  }
  if (isSatellite(card.data)) {
    const pid = satelliteParentId(card.data);
    return existing.has(pid) ? [pid] : [];
  }
  // Legacy fallback without hardcoded linear chain: parallel fan-out from photo -> tryon -> send
  const kind = card.data.kind;
  if (road.main[kind] === card.id) {
    if (kind === "views" || kind === "fabric" || kind === "volume" || kind === "details") {
      return existing.has(road.main.photo) ? [road.main.photo] : [];
    }
    if (kind === "tryon") {
      return [road.main.photo, road.main.views, road.main.fabric, road.main.volume, road.main.details]
        .filter((id) => existing.has(id) && id !== card.id);
    }
    if (kind === "send") {
      return [road.main.photo, road.main.views, road.main.fabric, road.main.tryon, road.main.volume, road.main.details]
        .filter((id) => existing.has(id) && id !== card.id);
    }
  }
  // Non-main legacy card with no explicit parentIds is fail-closed ungrounded!
  return [];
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
    parentIds: targetKind === "photo" ? [] : [realFrom.id],
    ...(targetKind !== "photo" && targetImg.grounded ? { targetImageId: targetImg.photoCardId } : {}),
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

export function spawnControlNode(
  road: Road,
  parentCard: Card,
): { road: Road; nodeId: string } | null {
  const realParent = road.cards.find((c) => c.id === parentCard.id) ?? parentCard;
  if (isSatellite(realParent.data)) return null;
  const ctrlKind = controlSatelliteKindFor(realParent.data.kind);
  if (!ctrlKind) return null;
  const existing = road.cards.find(
    (c) =>
      c.data.kind === ctrlKind &&
      isSatellite(c.data) &&
      satelliteParentId(c.data) === realParent.id,
  );
  if (existing) return { road, nodeId: existing.id };
  const targetImg = resolveCardTargetImage(road, realParent);
  const pos = spaceBeside(road, realParent, ctrlKind);
  const data: Satellite = { kind: ctrlKind, parentNodeId: realParent.id };
  const nextRoad = insert(road, realParent, data, pos, {
    parentIds: [realParent.id],
    ...(targetImg.grounded ? { targetImageId: targetImg.photoCardId } : {}),
  });
  return { road: nextRoad, nodeId: nextRoad.cards[nextRoad.cards.length - 1].id };
}

function cardDataFingerprint(card: Card): string {
  const d = card.data;
  switch (d.kind) {
    case "photo":
      return `photo:${d.source}:${d.title}:${d.image.slice(0, 40)}`;
    case "views":
      return `views:${d.focus}:${d.note}:${d.avoidNote ?? ""}:${(d.controlLocks ?? []).join(",")}:${Object.keys(d.byPhoto).sort().map(k => {
        const v = d.byPhoto[k];
        return `${k}:${v?.back?.slice(0, 24) ?? ""}:${v?.plates?.map(p => p.id).join(",") ?? ""}`;
      }).join("|")}`;
    case "fabric":
      return `fabric:${d.cloth}:${d.lining}:${d.fabric ?? ""}:${d.swatch?.skuId ?? ""}:${d.sloperId ?? ""}:${d.sloperPresetId ?? ""}:${d.sloperTier ?? ""}:${d.drape?.selectedPresetId ?? ""}:${d.drape?.grainDeg ?? 0}`;
    case "volume":
      return `volume:${d.zone}:${d.focusStyleId ?? ""}:${JSON.stringify(d.ratios)}:${d.dials.map(x => `${x.styleId}=${x.valueCm}`).join(",")}`;
    case "details":
      return `details:${d.sized ? `${d.fit}:${d.size}` : "unsized"}:${d.quality}:${d.closure ?? ""}:${d.crafts.map(c => `${c.id}:${c.status}`).join(",")}`;
    case "craft_detail":
      return `craft_detail:${d.parentDetailsId}:${d.zone}`;
    case "pattern_2d":
      return `pattern_2d:${d.parentDetailsId}:${d.entryId}:${d.atlasRefId}`;
    case "views_controls":
    case "fabric_controls":
    case "volume_controls":
    case "tryon_controls":
      return `${d.kind}:${d.parentNodeId}`;
    case "tryon":
    case "send":
      return `${d.kind}:${(d.controlLocks ?? []).join(",")}:${d.controlNote ?? ""}:${d.avoidNote ?? ""}:${JSON.stringify(d.preferredByStep ?? {})}`;
  }
}

export function evaluateLiveGraph(road: Road, sinkId?: string): LiveGraphEvaluation {
  const edges = collectAllEdges(road);
  const targetSink = sinkId ? road.cards.find((c) => c.id === sinkId) : undefined;
  const preferredByStep =
    targetSink && isOutput(targetSink.data) && targetSink.data.preferredByStep
      ? targetSink.data.preferredByStep
      : {};
  const nodes = road.cards.map((card) => ({
    id: card.id,
    kind: card.data.kind,
    hasInputImage: card.data.kind === "photo" ? Boolean(card.data.image?.trim()) : true,
    isMain: !isSatellite(card.data) && road.main[card.data.kind] === card.id,
    isSatellite: isSatellite(card.data),
    parentNodeId: isSatellite(card.data) ? satelliteParentId(card.data) : undefined,
    parentDetailsId: isSatellite(card.data) ? satelliteParentId(card.data) : undefined,
    orderIndex: card.index,
    fingerprint: cardDataFingerprint(card),
  }));
  return computeLiveSubgraph({
    nodes,
    edges,
    sinkIds: sinkId ? [sinkId] : undefined,
    preferredByStep,
  }) as LiveGraphEvaluation;
}

export function buildGraphLineageSnapshot(road: Road, sinkId: string): GraphLineageSnapshot {
  const evaluation = evaluateLiveGraph(road, sinkId);
  const edges = collectAllEdges(road);
  const targetSink = road.cards.find((c) => c.id === sinkId);
  const preferredByStep =
    targetSink && isOutput(targetSink.data) && targetSink.data.preferredByStep
      ? targetSink.data.preferredByStep
      : undefined;
  const nodes = road.cards.map((card) => ({
    id: card.id,
    kind: card.data.kind,
    hasInputImage: card.data.kind === "photo" ? Boolean(card.data.image?.trim()) : true,
    isMain: !isSatellite(card.data) && road.main[card.data.kind] === card.id,
    isSatellite: isSatellite(card.data),
    ...(isSatellite(card.data)
      ? {
          parentNodeId: satelliteParentId(card.data),
          parentDetailsId: satelliteParentId(card.data),
        }
      : {}),
    orderIndex: card.index,
    fingerprint: cardDataFingerprint(card),
  }));
  const excludedNodes = Object.entries(evaluation.excludedReasons)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, reason]) => ({ id, reason }));

  return {
    sinkId,
    sinkIds: evaluation.sinkIds,
    sourcePhotoIds: evaluation.sourcePhotoIds,
    liveNodeIds: evaluation.liveNodeIds,
    excludedNodes,
    conflicts: evaluation.conflicts,
    winningByStep: evaluation.winningByStep,
    ...(preferredByStep ? { preferredByStep } : {}),
    liveGraphHash: evaluation.liveGraphHash,
    nodes,
    edges,
  };
}

function neutralChoices(): Choices {
  return {
    photo: { kind: "photo", source: "", title: "", image: "" },
    views: { kind: "views", focus: "back", note: "", byPhoto: {} },
    fabric: {
      kind: "fabric",
      mode: "sloper3d",
      cloth: "woven",
      view: "front",
      lining: "full_lined",
      swatch: null,
      fabric: null,
      reference: false,
    },
    volume: { kind: "volume", mode: "silhouettes", zone: "hem-drape", ratios: {}, dials: [] },
    details: {
      kind: "details",
      mode: "crafts",
      dot: "collar",
      fit: "regular",
      size: "M",
      sized: false,
      quality: "standard",
      closure: null,
      crafts: [],
    },
  };
}

function compileChoicesFromEvaluation(
  road: Road,
  sinkCard: Card,
  evaluation: LiveGraphEvaluation,
): {
  choices: Choices;
  inputCards: Card[];
  excludedCards: Array<{ card: Card; reason: NodeExcludeReason }>;
  conflicts: LiveGraphConflict[];
  evaluation: LiveGraphEvaluation;
} {
  const cardMap = new Map(road.cards.map((c) => [c.id, c]));
  // Start strictly from neutral inert defaults (or immutable saved snapshot for archived copies).
  // NEVER read excluded cards from `road.cards` — guarantees ExcludedNonInterference!
  const isArchivedSnapshot =
    isOutput(sinkCard.data) &&
    Boolean(sinkCard.data.saved) &&
    road.main[sinkCard.data.kind] !== sinkCard.id;
  const merged: Choices = isArchivedSnapshot && isOutput(sinkCard.data) && sinkCard.data.saved
    ? { ...sinkCard.data.saved }
    : neutralChoices();

  const liveSet = new Set(evaluation.liveNodeIds);
  const inputCards: Card[] = [];

  for (const step of ["photo", "views", "fabric", "volume", "details"] as const) {
    const winnerId = evaluation.winningByStep[step];
    if (winnerId && liveSet.has(winnerId)) {
      const winnerCard = cardMap.get(winnerId);
      if (winnerCard && !isOutput(winnerCard.data) && !isSatellite(winnerCard.data)) {
        Object.assign(merged, { [step]: winnerCard.data });
      }
    }
  }

  for (const id of evaluation.liveNodeIds) {
    const card = cardMap.get(id);
    if (!card || isOutput(card.data) || isSatellite(card.data)) continue;
    inputCards.push(card);
  }

  const excludedCards: Array<{ card: Card; reason: NodeExcludeReason }> = [];
  for (const [id, reason] of Object.entries(evaluation.excludedReasons)) {
    const card = cardMap.get(id);
    if (card) excludedCards.push({ card, reason });
  }

  return {
    choices: merged,
    inputCards,
    excludedCards,
    conflicts: evaluation.conflicts,
    evaluation,
  };
}

export function resolveTryOnInputs(
  road: Road,
  tryonCard: Card,
): {
  choices: Choices;
  inputCards: Card[];
  excludedCards: Array<{ card: Card; reason: NodeExcludeReason }>;
  conflicts: LiveGraphConflict[];
  evaluation: LiveGraphEvaluation;
} {
  const evaluation = evaluateLiveGraph(road, tryonCard.id);
  return compileChoicesFromEvaluation(road, tryonCard, evaluation);
}

export function sendSlotForStep(kind: NodeKind): SendSlotId | null {
  switch (kind) {
    case "photo": return "front";
    case "views": return "back";
    case "fabric": return "fabric";
    case "tryon": return "tryon";
    case "volume":
    case "details": return "detail";
    default: return null;
  }
}

export function resolveSendSlotLedger(
  road: Road,
  sendCard: Card,
  garment?: GarmentPackage,
): SendSlotLedgerEntry[] {
  const evaluation = evaluateLiveGraph(road, sendCard.id);
  const liveSet = new Set(evaluation.liveNodeIds);
  const directParents = new Set(resolveParentIds(road, sendCard));
  const cardById = new Map(road.cards.map((c) => [c.id, c]));
  const compiled = compileChoicesFromEvaluation(road, sendCard, evaluation);

  const explicitSlots = sendCard.data.kind === "send" ? sendCard.data.slotInputs : undefined;

  const resolveSourcesFor = (slotId: SendSlotId): string[] => {
    const rawIds = explicitSlots?.[slotId]
      ? explicitSlots[slotId]!.filter((id) => directParents.has(id))
      : Array.from(directParents).filter((id) => {
          const c = cardById.get(id);
          return Boolean(c && sendSlotForStep(c.data.kind) === slotId);
        });
    return rawIds.filter((id) => liveSet.has(id));
  };

  const frontSources = resolveSourcesFor("front");
  const backSources = resolveSourcesFor("back");
  const fabricSources = resolveSourcesFor("fabric");
  const tryonSources = resolveSourcesFor("tryon");
  const detailSources = resolveSourcesFor("detail");

  const viewSet = currentViews(compiled.choices);
  const frontUrl = compiled.choices.photo.image || garment?.frontImage || "";
  const backUrl = viewSet.back || garment?.backImage || "";

  const tryonCard = tryonSources
    .map((id) => cardById.get(id))
    .find((c) => c && c.data.kind === "tryon");
  const tryonJob =
    tryonCard && tryonCard.data.kind === "tryon"
      ? (tryonCard.data.job?.stage === "ready"
          ? tryonCard.data.job
          : tryonCard.data.jobHistory?.[0] ?? null)
      : null;
  const tryonAssetUrl = tryonJob?.tryonPhotoUrl || tryonJob?.sloperPngUrl || "";

  const fabricAssetUrl = `${compiled.choices.fabric.cloth}/${compiled.choices.fabric.view}`;
  const detailHasPlate = Boolean(viewSet.plates[0]?.imageUrl);
  const detailHasVolumeOrFlat = Boolean(
    Object.keys(compiled.choices.volume.ratios).length > 0 ||
      compiled.choices.volume.dials.length > 0 ||
      compiled.choices.details.crafts.length > 0 ||
      garment?.technicalSvg,
  );

  const makeEntry = (
    slotId: SendSlotId,
    sourceNodeIds: string[],
    hasAsset: boolean,
    zipPath: string,
    assetUrl?: string,
  ): SendSlotLedgerEntry => {
    const wired = sourceNodeIds.length > 0;
    const status = !wired ? "unwired" : hasAsset ? "ready" : "missing_asset";
    return {
      slotId,
      sourceNodeIds,
      wired,
      hasAsset,
      status,
      zipPath,
      ...(assetUrl ? { assetUrl } : {}),
    };
  };

  return [
    makeEntry("front", frontSources, Boolean(frontUrl), "images/01_reference_front.jpg", frontUrl || undefined),
    makeEntry("back", backSources, Boolean(backUrl), "images/02_reference_back.jpg", backUrl || undefined),
    makeEntry("fabric", fabricSources, Boolean(fabricAssetUrl), "images/03_fabric_drape.webp", fabricAssetUrl || undefined),
    makeEntry("tryon", tryonSources, Boolean(tryonAssetUrl), "images/05_tryon_look.png", tryonAssetUrl || undefined),
    makeEntry("detail", detailSources, detailHasPlate || detailHasVolumeOrFlat, "images/04_technical_flat.svg", viewSet.plates[0]?.imageUrl || garment?.technicalSvg || undefined),
  ];
}

export function resolveSendInputs(
  road: Road,
  sendCard: Card,
): {
  choices: Choices;
  inputCards: Card[];
  excludedCards: Array<{ card: Card; reason: NodeExcludeReason }>;
  conflicts: LiveGraphConflict[];
  evaluation: LiveGraphEvaluation;
  slotLedger: SendSlotLedgerEntry[];
} {
  const evaluation = evaluateLiveGraph(road, sendCard.id);
  const base = compileChoicesFromEvaluation(road, sendCard, evaluation);
  const slotLedger = resolveSendSlotLedger(road, sendCard);
  return { ...base, slotLedger };
}

export function selectConflictWinner(
  road: Road,
  sinkId: string,
  step: Input["kind"],
  winnerCardId: string,
): Road {
  const sink = road.cards.find((c) => c.id === sinkId);
  const winner = road.cards.find((c) => c.id === winnerCardId);
  if (!sink || !isOutput(sink.data) || !winner || winner.data.kind !== step) return road;
  const evalNow = evaluateLiveGraph(road, sinkId);
  if (!evalNow.liveNodeIds.includes(winnerCardId)) return road;
  return {
    ...road,
    cards: road.cards.map((c) =>
      c.id === sinkId && isOutput(c.data)
        ? {
            ...c,
            data: {
              ...c.data,
              preferredByStep: { ...(c.data.preferredByStep ?? {}), [step]: winnerCardId },
            },
          }
        : c,
    ),
  };
}

export function wireNodeToInputSource(road: Road, cardId: string): Road {
  const card = road.cards.find((c) => c.id === cardId);
  if (!card || card.data.kind === "photo" || isSatellite(card.data)) return road;
  // Non-linear fan-out: wire directly from main photo (or tryon for send)
  const candidates = card.data.kind === "send"
    ? [road.main.tryon, road.main.photo]
    : [road.main.photo];
  for (const sourceId of candidates) {
    if (canConnectNodes(road, sourceId, cardId)) {
      const next = connectNodes(road, sourceId, cardId);
      if (resolveCardSourcePhoto(next, next.cards.find((c) => c.id === cardId)!) !== null) {
        return next;
      }
    }
  }
  return road;
}

export function wireNodeToImageSet(road: Road, cardId: string, preferredSinkId?: string): Road {
  const card = road.cards.find((c) => c.id === cardId);
  if (!card || isSatellite(card.data)) return road;
  if (card.data.kind === "send") return road;
  const sinkOrder =
    card.data.kind === "tryon"
      ? [preferredSinkId, road.main.send].filter(Boolean) as string[]
      : [preferredSinkId, road.main.tryon, road.main.send].filter(Boolean) as string[];
  for (const sinkId of sinkOrder) {
    if (canConnectNodes(road, cardId, sinkId)) {
      return connectNodes(road, cardId, sinkId);
    }
  }
  return road;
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
        ? (resolveCardSourcePhoto(road, from)?.photoCardId ?? to.targetImageId)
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
      if (c.data.kind === "send") {
        const slot = sendSlotForStep(from.data.kind);
        if (slot) {
          const prevSlots = c.data.slotInputs ?? {};
          const prevForSlot = prevSlots[slot] ?? [];
          nextData = {
            ...c.data,
            slotInputs: {
              ...prevSlots,
              [slot]: Array.from(new Set([...prevForSlot, fromId])),
            },
          };
        }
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
  // Preserve at least the primary photo anchor on main send if it is the sole remaining parent
  if (target.data.kind === "send" && road.main.send === toId && fromId === road.main.photo) {
    const parents = resolveParentIds(road, target);
    if (parents.length <= 1) return road;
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
      } else if (c.data.kind === "send" && c.data.slotInputs) {
        const nextSlots: Partial<Record<SendSlotId, string[]>> = {};
        for (const [k, list] of Object.entries(c.data.slotInputs)) {
          nextSlots[k as SendSlotId] = (list ?? []).filter((id) => id !== fromId);
        }
        nextData = { ...c.data, slotInputs: nextSlots };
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
      : resolveCardSourcePhoto(road, targetPhoto)?.photoCardId;
  if (!resolvedPhotoId) return road;
  // Wire a genuine directed parent edge from the chosen photo so strict reachability matches!
  const prevParents = resolveParentIds(road, card);
  const nonDirectPhotoParents = prevParents.filter((pid) => {
    const p = road.cards.find((c) => c.id === pid);
    return Boolean(p && p.data.kind !== "photo");
  });
  const nextParents =
    !wouldCreateCycle(road, resolvedPhotoId, cardId)
      ? Array.from(new Set([...nonDirectPhotoParents, resolvedPhotoId]))
      : prevParents;
  return {
    ...road,
    cards: road.cards.map((c) =>
      c.id === cardId
        ? { ...c, parentIds: nextParents, targetImageId: resolvedPhotoId }
        : c,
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

  const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
  const registerBox = (id: string, pos: Position) => {
    const sz = cardSize(road.cards.find((c) => c.id === id)!.data, mainPhoto.source);
    posById.set(id, pos);
    placedBoxes.push({ x: pos.x, y: pos.y, w: sz.w, h: sz.h });
  };
  const resolveFreeSpot = (desiredX: number, desiredY: number, w: number, h: number): Position => {
    let y = desiredY;
    const padX = 48;
    const padY = 68;
    for (const box of [...placedBoxes].sort((a, b) => a.y - b.y)) {
      if (desiredX + w + padX <= box.x || desiredX >= box.x + box.w + padX) continue;
      if (y + h + padY <= box.y) break;
      if (y < box.y + box.h + padY) y = box.y + box.h + 76;
    }
    return { x: desiredX, y };
  };

  // 1. Keep locked cards anchored in place
  for (const card of road.cards) {
    if (card.locked) {
      registerBox(card.id, { x: card.x, y: card.y });
    }
  }

  // 2. Align unlocked mainline cards to clean canonical origins
  for (const step of STEPS) {
    const id = road.main[step];
    if (!posById.has(id)) {
      registerBox(id, { x: origins[step][0], y: origins[step][1] });
    }
  }

  // 3. Place unlocked sibling option cards cleanly below their column without colliding with Try-On or Send
  const fanOutSteps: readonly Step[] = ["views", "fabric", "volume", "details"];
  let fanOutFloorY = Math.max(
    ...fanOutSteps.map((s) => {
      const id = road.main[s];
      const pos = posById.get(id) ?? { x: origins[s][0], y: origins[s][1] };
      const cardObj = road.cards.find((c) => c.id === id);
      const sz = cardObj ? cardSize(cardObj.data, mainPhoto.source) : { w: 380, h: 490 };
      return pos.y + sz.h;
    }),
  );
  for (const step of STEPS) {
    const mainId = road.main[step];
    const anchor = posById.get(mainId) ?? { x: origins[step][0], y: origins[step][1] };
    const mainCardObj = road.cards.find((c) => c.id === mainId)!;
    const mainSz = cardSize(mainCardObj.data, mainPhoto.source);
    const siblings = road.cards
      .filter((c) => !isSatellite(c.data) && c.data.kind === step && c.id !== mainId)
      .sort((a, b) => a.index - b.index);
    if (fanOutSteps.includes(step)) {
      for (const sib of siblings) {
        if (posById.has(sib.id)) continue;
        const sibSz = cardSize(sib.data, mainPhoto.source);
        const spot = resolveFreeSpot(anchor.x, fanOutFloorY + 76, sibSz.w, sibSz.h);
        registerBox(sib.id, spot);
        fanOutFloorY = Math.max(fanOutFloorY, spot.y + sibSz.h);
      }
    } else {
      let cursorY = anchor.y + mainSz.h + 120;
      for (const sib of siblings) {
        if (posById.has(sib.id)) continue;
        const sibSz = cardSize(sib.data, mainPhoto.source);
        const spot = resolveFreeSpot(anchor.x, cursorY, sibSz.w, sibSz.h);
        registerBox(sib.id, spot);
        cursorY = spot.y + sibSz.h + 120;
      }
    }
  }

  // 4. Place unlocked satellites beside their parent while clearing ALL placed nodes (zero overlap with Send/Try-On)
  for (const card of road.cards) {
    if (!isSatellite(card.data) || posById.has(card.id)) continue;
    const parentId = satelliteParentId(card.data);
    const parentCard = road.cards.find((c) => c.id === parentId) ?? mainCard(road, "details");
    const parentPos = posById.get(parentCard.id) ?? { x: parentCard.x, y: parentCard.y };
    const parentSize = cardSize(parentCard.data, mainPhoto.source);
    const satSize = cardSize(card.data, mainPhoto.source);
    const spot = resolveFreeSpot(parentPos.x + parentSize.w + 76, parentPos.y, satSize.w, satSize.h);
    registerBox(card.id, spot);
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
  const inheritedParents = data.kind === "photo" ? [] : resolveParentIds(road, from);
  const srcPhoto = data.kind === "photo" ? null : resolveCardSourcePhoto(road, from);
  return insert(
    road,
    from,
    isOutput(data) ? capture(road, data.kind) : data,
    position,
    {
      parentIds: inheritedParents,
      ...(srcPhoto ? { targetImageId: srcPhoto.photoCardId } : {}),
    },
  );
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
  const prevMainId = road.main[data.kind];
  const prevMainCard = road.cards.find(c => c.id === prevMainId);
  const prevMainParents = prevMainCard ? resolveParentIds(road, prevMainCard) : [];
  const main = { ...road.main, [data.kind]: id };
  if (isOutput(data) && data.saved) {
    // Turn the previous live result into a comparison. Restore edits as additional
    // options when the original source was removed or changed after capture.
    road = editCard(road, road.main[data.kind], capture(road, data.kind));
    road = editCard(road, id, {
      kind: data.kind,
      ...(data.inputIds ? { inputIds: data.inputIds } : {}),
      ...(data.job ? { job: data.job } : {}),
      ...(data.jobHistory ? { jobHistory: data.jobHistory } : {}),
      ...(data.controlLocks ? { controlLocks: data.controlLocks } : {}),
      ...(data.controlNote !== undefined ? { controlNote: data.controlNote } : {}),
      ...(data.avoidNote !== undefined ? { avoidNote: data.avoidNote } : {}),
      ...(data.preferredByStep ? { preferredByStep: data.preferredByStep } : {}),
    });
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
  const isFanOutStep =
    data.kind === "views" || data.kind === "fabric" || data.kind === "volume" || data.kind === "details";

  return {
    ...road,
    main,
    cards: road.cards.map((c) => {
      // Displaced old main keeps its explicit upstream parents so it becomes a clean dangling draft
      if (c.id === prevMainId && c.data.kind !== "photo" && c.parentIds === undefined) {
        return { ...c, parentIds: prevMainParents };
      }
      // Promoted card reconnects to photo if it was ungrounded
      if (c.id === id && isFanOutStep && c.parentIds !== undefined && c.parentIds.length === 0) {
        return { ...c, parentIds: [main.photo] };
      }
      // Retarget tryon / send parents, inputIds, and slotInputs from old main to promoted card
      if (isFanOutStep && c.id === main.tryon) {
        const nextParentIds = c.parentIds
          ? Array.from(new Set(c.parentIds.map((pid) => (pid === prevMainId ? id : pid))))
          : undefined;
        const nextInputIds =
          c.data.kind === "tryon" && c.data.inputIds
            ? Array.from(new Set(c.data.inputIds.map((pid) => (pid === prevMainId ? id : pid))))
            : undefined;
        return {
          ...c,
          ...(nextParentIds ? { parentIds: nextParentIds } : {}),
          ...(nextInputIds && c.data.kind === "tryon"
            ? { data: { ...c.data, inputIds: nextInputIds } }
            : {}),
        };
      }
      if (c.id === main.send && c.data.kind === "send") {
        const nextParentIds = c.parentIds?.includes(prevMainId)
          ? Array.from(new Set(c.parentIds.map((pid) => (pid === prevMainId ? id : pid))))
          : c.parentIds;
        let nextSlotInputs = c.data.slotInputs;
        if (c.data.slotInputs) {
          const updated: Partial<Record<SendSlotId, string[]>> = {};
          for (const [slotKey, list] of Object.entries(c.data.slotInputs)) {
            updated[slotKey as SendSlotId] = Array.from(
              new Set((list ?? []).map((pid) => (pid === prevMainId ? id : pid))),
            );
          }
          nextSlotInputs = updated;
        }
        return {
          ...c,
          ...(nextParentIds ? { parentIds: nextParentIds } : {}),
          data: { ...c.data, ...(nextSlotInputs ? { slotInputs: nextSlotInputs } : {}) },
        };
      }
      return c;
    }),
  };
}

export function removeOption(road: Road, id: string): Road {
  if (Object.values(road.main).includes(id)) return road;
  return {
    ...road,
    cards: road.cards
      .filter(c => c.id !== id && !(isSatellite(c.data) && satelliteParentId(c.data) === id))
      .map(c => {
        const nextParentIds = c.parentIds?.filter(pid => pid !== id);
        const nextInputIds = isOutput(c.data) && c.data.inputIds
          ? c.data.inputIds.filter(pid => pid !== id)
          : undefined;
        let nextSlotInputs = c.data.kind === "send" ? c.data.slotInputs : undefined;
        if (c.data.kind === "send" && c.data.slotInputs) {
          const updated: Partial<Record<SendSlotId, string[]>> = {};
          for (const [k, list] of Object.entries(c.data.slotInputs)) {
            updated[k as SendSlotId] = (list ?? []).filter(pid => pid !== id);
          }
          nextSlotInputs = updated;
        }
        if (
          nextParentIds === c.parentIds &&
          nextInputIds === undefined &&
          nextSlotInputs === (c.data.kind === "send" ? c.data.slotInputs : undefined)
        ) {
          return c;
        }
        return {
          ...c,
          ...(c.parentIds ? { parentIds: nextParentIds } : {}),
          ...(isOutput(c.data)
            ? {
                data: {
                  ...c.data,
                  ...(nextInputIds !== undefined ? { inputIds: nextInputIds } : {}),
                  ...(nextSlotInputs !== undefined ? { slotInputs: nextSlotInputs } : {}),
                },
              }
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
      if (
        (c.data.kind === "views_controls" ||
          c.data.kind === "fabric_controls" ||
          c.data.kind === "volume_controls" ||
          c.data.kind === "tryon_controls") &&
        typeof c.data.parentNodeId !== "string"
      ) {
        return false;
      }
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
