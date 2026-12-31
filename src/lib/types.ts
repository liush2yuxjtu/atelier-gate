import type {
  CUFF_ELASTIC_TIERS,
  ELASTICITY_TIERS,
  INTERLINING_FIRMNESS,
  INTERLINING_ZONES,
  LEGACY_POM_KEYS,
  LOCAL_CHECK_MODES,
  LOCAL_CHECK_STATUSES,
  LOCAL_CHECK_ZONES,
  MEASUREMENT_CATEGORIES,
  MEASUREMENT_SOURCES,
  POM_KEYS,
  PROTOTYPE_ROUTES,
  QUALITY_TIERS,
  TOPOLOGY_OPTIONS,
  TOPSTITCH_OPTIONS,
  VOLUME_TIERS,
} from "../../shared/garment-spec.mjs";
import type { ShirtFitTier } from "./shirtEase";
import type { LOCKED_COMPARE_CLOTHS } from "../../shared/fabric-stretch-tiers.mjs";

export type ProviderId = "luna-decisions";

export type FixedPresetKind =
  | "view_pair"
  | "color_sampling"
  | "silhouette_stage"
  | "hem_occlusion"
  | "sleeve_armhole"
  | "strap_shoulder"
  | "landmark_pins"
  | "corset_shaping"
  | "ruching_pleats"
  | "fabric_drape"
  | "surface_splicing"
  | "closure_studio"
  | "dxf_frame";

export type ElementKind =
  | "source_board"
  | FixedPresetKind
  | "image_approval"
  | "ready_seal";

export type SpecImageRole = "zoom_in" | "different_angle";

export type ApprovalGroup =
  | "missing_view"
  | "composite_edit"
  | "part_macro"
  | "final_handoff";

export type ApprovalPresetId =
  // A: Missing view, different angle & de-occlusion (US-01..US-04 + VA-01)
  | "missing_back"
  | "unoccluded_front"
  | "front_straighten"
  | "sketch_to_real"
  | "untucked_hem_angle"
  // B: Cross-edit composite preview (US-05..US-08)
  | "fabric_silhouette"
  | "sleeve_proportion"
  | "length_slit"
  | "neckline_strap_edit"
  // C: High-craft key-part zoom-in macro approval (US-09..US-14 + ZS-01..ZS-02)
  | "collar_shoulder_zoom"
  | "back_neck_hairup_zoom"
  | "ruching_knot_macro"
  | "corset_boning_macro"
  | "lace_sheer_macro"
  | "front_closure_macro"
  | "side_closure_macro"
  | "back_closure_macro"
  // E: Final sign-off & 2D/3D handoff (US-17..US-20)
  | "final_signoff"
  | "style3d_target"
  | "size_base_fit"
  | "external_review_sheet";

export interface ApprovalArtifact {
  id: string;
  group: ApprovalGroup;
  presetId: ApprovalPresetId;
  storyCode: string;
  focusLabel: string;
  specRole?: SpecImageRole;
  variantLabel?: string;
  optionTitle?: string;
  optionTitleEn?: string;
  blindSpotId?: string;
  imageUrl: string;
  model: string;
  authSource: string;
  size: string;
  sha256: string;
  latencyMs: number;
  revisedPrompt: string;
  promptSummary: string;
  status: "pending" | "approved" | "rejected";
  revisionNote: string;
  createdAt: number;
  approvedAt?: number;
  designSignature?: string;
}

export interface SpecBlindSpot {
  id: string;
  pinId: string;
  presetId: ApprovalPresetId;
  group: ApprovalGroup;
  specRole: SpecImageRole;
  titleZh: string;
  titleEn: string;
  whyZh: string;
  whyEn: string;
  candidates: ApprovalArtifact[];
}

// 8 Empirically Converged Fixed Verification Gates (JEV + Luna 99.5% agreement on 36 CLO3D garments)
export type GateKey =
  | "views"
  | "color"
  | "fabric"
  | "trim"
  | "sleeve"
  | "silhouette"
  | "closure"
  | "pattern";

export type SilhouetteChoice = "bodycon" | "skimming" | "draped" | "architectural";
export type LengthChoice =
  | "crop"
  | "waist"
  | "hip"
  | "tunic"
  | "mini"
  | "midi"
  | "maxi"
  | "high_slit";
export type FabricChoice =
  | "satin"
  | "jersey"
  | "rib_knit"
  | "twill"
  | "poplin"
  | "denim"
  | "lace_mesh"
  | "chiffon"
  | "heavy_knit"
  | "french_terry";
export type LiningChoice = "full_lined" | "half_lined" | "unlined_sheer";
export type ClosureChoice =
  | "pull_on"
  | "invisible_zip"
  | "side_zip"
  | "front_half_zip"
  | "front_full_zip"
  | "button_placket"
  | "lace_up"
  | "open_tie";
export type ClosureLocationChoice = "none" | "center_front" | "center_back" | "left_side";
export type HardwareFinishChoice =
  | "none"
  | "dyed_to_match"
  | "silver_metal"
  | "matte_black"
  | "antique_brass";
export type NecklineChoice =
  | "crew"
  | "v_neck"
  | "boat"
  | "square"
  | "sweetheart"
  | "stand_collar"
  | "polo_collar"
  | "halter"
  | "criss_cross"
  | "cowl_off";
export type EdgeFinishChoice =
  | "clean_faced"
  | "rib_binding"
  | "lace_trim"
  | "lettuce_ruffle"
  | "ruched"
  | "boned_seam"
  | "piping_bound"
  | "raw_fringe";
export type SizeBaseChoice =
  | "XS"
  | "S"
  | "M"
  | "L"
  | "XL"
  | "F"
  | "US 0"
  | "US 4"
  | "US 8"
  | "M / US 10";
export type AvatarStandardChoice = "mia_apose" | "cn_165_84a" | "us_4_std";
export type SleeveChoice =
  | "sleeveless"
  | "cap_sleeve"
  | "short_cap"
  | "three_quarter"
  | "wrist_long";
export type SleeveCutChoice =
  | "set_in"
  | "drop_shoulder"
  | "raglan"
  | "bishop_puff"
  | "bell_flare"
  | "dolman";
export type CuffFinishChoice =
  | "straight_hem"
  | "rib_cuff"
  | "elastic_gather"
  | "button_cuff"
  | "slit_thumbhole";
export type StrapChoice = "spaghetti" | "halter_tie" | "off_shoulder" | "strapless_grip";
export type CorsetChoice = "none" | "front_twin" | "full_boned" | "cup_darts";
export type RuchingChoice =
  | "smooth"
  | "side_gather"
  | "center_drawstring"
  | "elastic_shirred"
  | "box_pleat"
  | "accordion_pleat";
export type RuchingZoneChoice = "center_bust" | "side_waist" | "shoulder_cap" | "all_over";
export type HemOcclusionChoice =
  | "visible_level"
  | "visible_curved"
  | "tucked_estimate"
  | "split_asymmetric";
export type HemFinishChoice =
  | "twin_needle"
  | "rib_band"
  | "drawcord_hem"
  | "blind_rolled";
export type SurfaceSplicingChoice =
  | "solid_uniform"
  | "sheer_sleeves_opaque_body"
  | "lace_yoke_trim"
  | "contrast_collar_cuff"
  | "chest_placed_graphic"
  | "allover_placed_print";
export type SurfaceFinishChoice = "matte" | "soft_sheen" | "glossy_satin" | "washed_vintage";
export type ScopeTargetChoice = "top_only" | "dress_only" | "full_set" | "bottom_only";
export type PinRole = "craft" | "splice" | "exclude" | "color";

export interface LandmarkPin {
  id: string;
  label: string;
  x: number;
  y: number;
  side: "front" | "back";
  gate: GateKey;
  preset?: FixedPresetKind;
  role?: PinRole;
}

export interface DxfSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DxfPreviewData {
  name: string;
  segments: DxfSegment[];
  entityCount: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export type FabricElasticityTier = (typeof ELASTICITY_TIERS)[number];
export type PrototypeRoute = (typeof PROTOTYPE_ROUTES)[number];
export type TopologyField = keyof typeof TOPOLOGY_OPTIONS;
export type GarmentTopology = {
  [Field in TopologyField]: (typeof TOPOLOGY_OPTIONS)[Field][number] | null;
};
export type TopologyHintField = `topology_${TopologyField}`;
export type VolumeTier = keyof typeof VOLUME_TIERS;
export type CuffElasticTier = keyof typeof CUFF_ELASTIC_TIERS;
export type Interlining = Record<(typeof INTERLINING_ZONES)[number], boolean>;
export type QualityTier = (typeof QUALITY_TIERS)[number];
export type TopstitchOption = (typeof TOPSTITCH_OPTIONS)[number];
export type InterliningFirmness = (typeof INTERLINING_FIRMNESS)[number];

export interface FabricPhysics {
  warpStretchPct: number | null;
  weftStretchPct: number | null;
  gsm: number;
  bending: { warpMicroNm: number; weftMicroNm: number } | null;
}

export interface CompanyFabricDetails {
  spu: string;
  colorCard: string;
  composition: string;
  widthCm?: number;
  gsm: number;
  gsmSource?: "measured" | "listed" | "estimated";
  elasticityTier: string;
  elasticitySource?: "table" | "inventory" | "estimated";
  k: number;
  drapeHint: string;
  weightTier?: string;
  physicsPresetId?: string;
  risk: readonly { "zh-CN": string; en: string }[];
  isHeavyShirting?: boolean;
}

export interface L4DrapeAudit {
  cornerHeightsCm: [number, number, number, number];
  realCornerCm: number | null;
  maxCornerDiffCm: number | null;
  realFolds: number | null;
  digitalFolds: number;
  status: "pass" | "fail" | "review";
}

export interface SloperTryOnAudit {
  sloperType: "tshirt" | "shirt";
  strainPct: number;
  stressKpa: number;
  tightPct: number;
  cantWearPct: number;
  status: "pass" | "tight" | "cant_wear";
}

export interface ClothTestReceipt {
  forceAt1mmKgf: number;
  tensileBranch: "step_10mm" | "step_1mm";
  inspectedRigs: string[];
  inspectedViews: string[];
  inspectedGrains: string[];
  weftStretchPct: number;
  warpStretchPct: number;
  l4Drape?: L4DrapeAudit;
  sloperTryOn?: SloperTryOnAudit;
  verifiedAt: string;
}

export interface FabricSelection {
  skuId: string;
  availability: "in_stock" | "sample";
  name: { "zh-CN": string; en: string };
  elasticityTier: FabricElasticityTier;
  prototypeRoute: PrototypeRoute;
  physics: FabricPhysics;
  company?: CompanyFabricDetails;
  clothTestReceipt?: ClothTestReceipt;
}

export type LocalCheckZone = (typeof LOCAL_CHECK_ZONES)[number] | (string & {});
export type LocalCheckStatus = (typeof LOCAL_CHECK_STATUSES)[number];
export type LocalCheckMode = (typeof LOCAL_CHECK_MODES)[number];

export interface LocalCheckReceipt {
  id: string;
  zone: LocalCheckZone;
  label?: string;
  ratio: number;
  finishedEdgeCm?: number | null;
  pairedEdgeCm?: number | null;
  fabricTier?: FabricElasticityTier;
  mode: LocalCheckMode;
  backend: "webgpu" | "wasm" | "metal" | "native" | "cpu";
  precisionMm: number;
  status: LocalCheckStatus;
  confidencePct?: number | null;
  sourceFile?: string | null;
  pieceName?: string | null;
  receiptImageDataUrl?: string | null;
  receiptPath?: string | null;
  receiptSha256?: string | null;
  verifiedAt: string;
}

export interface GarmentFeel {
  volumeTier: VolumeTier;
  cuffElasticTier: CuffElasticTier;
  interlining: Interlining;
  qualityTier?: QualityTier;
  topstitch?: TopstitchOption;
  interliningFirmness?: InterliningFirmness;
  specialCraftAlert?: boolean;
  customFullnessVerified?: boolean;
  customCuffVerified?: boolean;
  flareExpansionCm: number;
  fullnessRatio: number;
  cuffContractionRatio: number;
}

export type PomKey = (typeof POM_KEYS | typeof LEGACY_POM_KEYS)[number];
export type GarmentPom = Partial<Record<PomKey, number | null>>;
export type MeasurementSource = (typeof MEASUREMENT_SOURCES)[number];
export type MeasurementCategory = (typeof MEASUREMENT_CATEGORIES)[number];

export interface GarmentMeasurements {
  category?: MeasurementCategory;
  baseSize: SizeBaseChoice | null;
  source: MeasurementSource;
  locked: boolean;
  pom: GarmentPom;
  shirtFitTier?: ShirtFitTier;
  shirtAutoPom?: PomKey[];
}

export interface PatternReference {
  id: string;
  label: string;
  kind: string;
  status: "PASS" | "FAIL" | "UNVERIFIED";
  values: Record<string, number | boolean>;
  measurements: Record<string, number>;
  fitVerified: false;
}

export type BookCraftFamilyId =
  | "darts_seams_pleats"
  | "necklines_collars"
  | "sleeves_cuffs"
  | "hoods_shoulders"
  | "skirts_trousers_hems"
  | "closures_edges_linings";

export type LocalCraftTier = "tier_a_3d" | "tier_b_2d" | "tier_c_spec";

export interface LocalCraftSelection {
  id: string;
  familyId: BookCraftFamilyId;
  tier: LocalCraftTier;
  label: string;
  bookRef?: string;
  local3dZone?: string | null;
  status: "confirmed" | "provisional";
  notes?: string;
  selectedAt: string;
}

export interface ParametricDialReceipt {
  styleId: string;
  group: string;
  label: string;
  measureKey: string;
  valueCm: number;
  baselineCm: number;
  minCm: number;
  maxCm: number;
  status: "confirmed" | "guessed";
  updatedAt: string;
}

export interface FabricDrapeCompareEntry {
  slot: number;
  presetId: string;
  label: string;
  grainDeg: 0 | 45 | 90;
  drapeRatio: number;
  hemWidthCm: number;
  foldCount: number;
  verticalDropCm: number;
}

export interface FabricDrapeCompareReceipt {
  form: "flare_skirt" | "lantern_sleeve" | "bias_drape" | "bodice_hem";
  selectedPresetId: string;
  grainDeg: 0 | 45 | 90;
  entries: FabricDrapeCompareEntry[];
  bookAdviceIds: string[];
  comparedAt: string;
}

export interface GarmentSpecV2 {
  patternReferences?: PatternReference[];
  schemaVersion: 2;
  fabric: FabricSelection | null;
  topology: GarmentTopology;
  feel: GarmentFeel;
  measurements: GarmentMeasurements;
  localChecks?: LocalCheckReceipt[];
  parametricDials?: ParametricDialReceipt[];
  localCrafts?: LocalCraftSelection[];
  fabricDrapeCompare?: FabricDrapeCompareReceipt | null;
  fabricReference?: (typeof LOCKED_COMPARE_CLOTHS)[number]["id"];
}

export interface GarmentPackage {
  designIntent?: import("../../shared/design-intent.mjs").DesignIntent;
  intentSignals?: import("../../shared/design-intent.mjs").IntentSignals;
  id: string;
  title: string;
  subtitle: string;
  frontImage: string;
  backImage: string | null;
  technicalSvg: string | null;
  viewsConfirmed: boolean;
  backNote: string;
  silhouette: SilhouetteChoice | null;
  garmentLength: LengthChoice;
  easeLevel: number;
  silhouetteConfirmed: boolean;
  fabric: FabricChoice | null;
  lining: LiningChoice;
  drapeLevel: number;
  stretchLevel?: number;
  garmentSpec?: GarmentSpecV2;
  fabricConfirmed: boolean;
  closure: ClosureChoice | null;
  closureConfirmed: boolean;
  neckline: NecklineChoice | null;
  edgeFinish: EdgeFinishChoice | null;
  pins: LandmarkPin[];
  trimConfirmed: boolean;
  sizeBase: SizeBaseChoice | null;
  dxfName: string | null;
  dxfEntityCount: number;
  dxfPreview: DxfPreviewData | null;
  patternConfirmed: boolean;
  // Converged JEV + LLM preset attributes (including 36-garment CLO3D appended buckets)
  sleeveStyle: SleeveChoice;
  armholeEase: number;
  sleeveConfirmed: boolean;
  strapStyle: StrapChoice;
  corsetBoning: CorsetChoice;
  ruchingStyle: RuchingChoice;
  ruchingDensity: number;
  baseColorHex: string;
  baseColorName: string;
  colorConfirmed: boolean;
  hemOcclusion: HemOcclusionChoice;
  surfaceSplicing: SurfaceSplicingChoice;
  // Extended zero-text-input production specs
  scopeTarget?: ScopeTargetChoice;
  excludeLowerGarment?: boolean;
  excludeAccessories?: boolean;
  surfaceFinish?: SurfaceFinishChoice;
  secondaryColorHex?: string | null;
  secondaryColorName?: string | null;
  gsmWeight?: number;
  sheerOpacity?: number;
  sleeveCut?: SleeveCutChoice;
  cuffFinish?: CuffFinishChoice;
  hemFinish?: HemFinishChoice;
  ruchingZone?: RuchingZoneChoice;
  closureLocation?: ClosureLocationChoice;
  hardwareFinish?: HardwareFinishChoice;
  avatarStandard?: AvatarStandardChoice;
  garmentLengthCm?: number;
  chestEaseCm?: number;
  // Visual image-generation human approval state & Design Spec Image Set blind spots
  humanApproved?: boolean;
  approvalArtifact?: ApprovalArtifact | null;
  approvalGallery?: ApprovalArtifact[];
  specBlindSpots?: SpecBlindSpot[];
  // Back-view provenance & drafting hold ticket
  backImageSource?: "real_photo" | "ai_generated" | "missing";
  draftHoldReason?: string | null;
  // Module 01 visual doubt decisions & provisional-to-verify assumptions
  doubtResolutions?: Record<string, DoubtResolution>;
  provisionalDecisions?: Record<string, ProvisionalDecision>;
}

export type ReworkTier = "P1" | "P2" | "P3" | "P4";

export interface DoubtResolution {
  optionId: string;
  optionTitle: string;
  decidedAt: number;
}

export interface ProvisionalDecision {
  optionId: string;
  optionTitle: string;
  zone: string;
  verifyInSample: string;
  card: FixedPresetKind | "source_board";
  markedAt: number;
}

export interface GarmentContradiction {
  id: string;
  tier: "P1" | "P2";
  kind: "conflict" | "trigger";
  gate: GateKey;
  card: FixedPresetKind;
  title: string;
  summary: string;
  resolutionHint: string;
  holdZone: string;
}

export interface ReworkGateItem {
  key: GateKey;
  card: FixedPresetKind;
  tier: ReworkTier;
  rank: number;
  tierLabel: string;
  score: number;
  passed: boolean;
  hasConflict: boolean;
  hasTrigger: boolean;
  issueCount: number;
  issues: GarmentContradiction[];
}

export interface VisualDoubtFollowUp {
  id: string;
  zone: string;
  question: string;
  card: FixedPresetKind;
  triggeredBy?: string;
}

export interface VisualDoubtOption {
  id: string;
  title: string;
  confidencePct?: number;
  impact: {
    appearance: string;
    pattern: string;
    seam: string;
  };
  patch: Partial<GarmentPackage>;
  provisionalVerify: string;
  followUp: VisualDoubtFollowUp | null;
}

export interface VisualDoubt {
  id: string;
  pinId: string | null;
  side: "front" | "back";
  x: number;
  y: number;
  gate: GateKey;
  card: FixedPresetKind;
  reworkTier: "P1" | "P2";
  title: string;
  question: string;
  status: "open" | "resolved" | "provisional";
  chosenOptionId: string | null;
  options: VisualDoubtOption[];
}

export interface MeasurementMethodEntry {
  key: string;
  label: string;
  valueCm: number | null;
  method: string;
}

export interface PatternWorkOrder {
  status: "HOLD_KEY_ZONES" | "PROVISIONAL_DRAFT" | "READY_TO_DRAFT" | "IN_CLARIFICATION";
  statusLabel: string;
  passedGateCount: number;
  totalGateCount: number;
  contradictionCount: number;
  triggerCount: number;
  contradictions: GarmentContradiction[];
  reworkQueue: ReworkGateItem[];
  visualDoubts: VisualDoubt[];
  heldZones: Array<{ zone: string; reason: string; card: FixedPresetKind }>;
  provisionalItems: Array<{
    doubtId: string;
    zone: string;
    chosenOption: string;
    verifyInSample: string;
    card: FixedPresetKind | "source_board";
  }>;
  followUpQuestions: VisualDoubtFollowUp[];
  measurementMethods: MeasurementMethodEntry[];
}

export interface GarmentClarificationSummary {
  status: PatternWorkOrder["status"];
  statusLabel: string;
  topPriorityGate: GateKey | null;
  topPriorityCard: Exclude<ElementKind, "source_board">;
  contradictions: GarmentContradiction[];
  reworkQueue: ReworkGateItem[];
  visualDoubts: VisualDoubt[];
  heldZones: PatternWorkOrder["heldZones"];
  provisionalItems: PatternWorkOrder["provisionalItems"];
  followUpQuestions: VisualDoubtFollowUp[];
  measurementMethods: MeasurementMethodEntry[];
}

export interface HandoffPackFileEntry {
  path: string;
  role: string;
  specRole?: SpecImageRole | "reference";
  label: string;
  bytes: number;
  sha256: string;
}

export interface HandoffPackReceipt {
  packId: string;
  garmentTitle: string;
  garmentSpec?: GarmentSpecV2;
  imageCount: number;
  zoomInCount?: number;
  differentAngleCount?: number;
  handoffFormat?: "design_spec_image_set";
  zipUrl: string;
  galleryUrl: string;
  manifestUrl?: string;
  zipBytes: number;
  zipBase64?: string;
  galleryHtml?: string;
  workOrder?: PatternWorkOrder;
  files: HandoffPackFileEntry[];
  createdAt: number;
}

export interface GateProbabilities {
  views: number;
  color: number;
  fabric: number;
  trim: number;
  sleeve: number;
  silhouette: number;
  closure: number;
  pattern: number;
}

export interface RouteCandidate {
  preset: FixedPresetKind;
  probability: number;
}

export type OptionHintField =
  | "scopeTarget"
  | "silhouette"
  | "garmentLength"
  | "fabric"
  | "lining"
  | "neckline"
  | "edgeFinish"
  | "sleeveStyle"
  | "sleeveCut"
  | "cuffFinish"
  | "surfaceFinish"
  | "strapStyle"
  | "corsetBoning"
  | "ruchingStyle"
  | "ruchingZone"
  | "hemOcclusion"
  | "hemFinish"
  | "surfaceSplicing"
  | "closure"
  | "closureLocation"
  | "hardwareFinish"
  | "feel_volume"
  | TopologyHintField;

export interface OptionProbabilityHint {
  value: string;
  probability: number;
}

export interface FieldHintResult {
  status: "primary" | "split" | "abstain";
  top: OptionProbabilityHint[];
  distribution?: OptionProbabilityHint[];
  maxProbability: number;
  reasonCode?: "missing_back" | "low_confidence";
}

export type OptionHintMap = Partial<Record<OptionHintField, FieldHintResult>>;

export interface NodeHintProps {
  optionHints?: OptionHintMap;
  showHints?: boolean;
  isEvaluatingHints?: boolean;
}

export interface EvaluationResponse {
  provider: ProviderId;
  model: string;
  label: string;
  endpoint?: string;
  visionAttachedCount?: number;
  costUsd?: number;
  visualSignals?: {
    hemOccluded: number;
    sheerSplicing: number;
  };
  latencyMs: number;
  usage: { input_tokens?: number; output_tokens?: number } | null;
  gates: GateProbabilities;
  overallReady: number;
  clarityScore: number;
  nextElement: Exclude<ElementKind, "source_board">;
  nextElementConfidence: number;
  nextElementProbs: Record<string, number>;
  routedPreset: FixedPresetKind | null;
  routedConfidence: number;
  uncertainSplit: boolean;
  topCandidates: RouteCandidate[];
  intentPatch: Partial<GarmentPackage>;
  intentMeta: { area: string; confidence: number; latencyMs: number } | null;
  optionHints?: OptionHintMap;
  optionHintsLatencyMs?: number;
  clarification?: GarmentClarificationSummary;
  timestamp: number;
}

export interface CanvasNode {
  id: string;
  kind: ElementKind;
  x: number;
  y: number;
  width: number;
  gate?: GateKey;
  spawnedBy?: ProviderId;
  spawnedAt: number;
}
