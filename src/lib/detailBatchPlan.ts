import type { MessageKey } from "./i18n/locales/en.ts";
import type {
  ApprovalArtifact,
  ApprovalGroup,
  ApprovalPresetId,
  GarmentPackage,
  SpecImageRole,
} from "./types";

export interface DetailBatchSlotPlan {
  id: string;
  presetId: ApprovalPresetId;
  group: ApprovalGroup;
  specRole: SpecImageRole;
  titleKey: MessageKey;
  reasonKey: MessageKey;
  detailHintEn: string;
}

/**
 * Deterministic fingerprint of every user-selected garment design attribute.
 * Excludes approval artifacts / galleries so finalizing an image-set does not
 * alter the design signature.
 */
export function computeGarmentDetailSignature(garment: GarmentPackage): string {
  const normalizedPins = Array.isArray(garment.pins)
    ? garment.pins.map((p) => ({
        id: p.id,
        side: p.side,
        x: Math.round(p.x),
        y: Math.round(p.y),
        gate: p.gate,
        role: p.role ?? "craft",
        label: p.label,
      }))
    : [];
  return JSON.stringify({
    id: garment.id,
    frontImage: garment.frontImage || "",
    backImage: garment.backImage || "",
    technicalSvg: garment.technicalSvg,
    dxfName: garment.dxfName,
    dxfEntityCount: garment.dxfEntityCount,
    scopeTarget: garment.scopeTarget ?? null,
    excludeLowerGarment: garment.excludeLowerGarment !== false,
    excludeAccessories: garment.excludeAccessories !== false,
    baseColorHex: garment.baseColorHex || "",
    surfaceFinish: garment.surfaceFinish ?? "matte",
    secondaryColorHex: garment.secondaryColorHex ?? null,
    fabric: garment.fabric ?? null,
    garmentSpec: garment.garmentSpec,
    lining: garment.lining,
    drapeLevel: garment.drapeLevel,
    stretchLevel: garment.stretchLevel,
    gsmWeight: garment.gsmWeight ?? null,
    surfaceSplicing: garment.surfaceSplicing,
    sheerOpacity: garment.sheerOpacity ?? 0,
    neckline: garment.neckline ?? null,
    edgeFinish: garment.edgeFinish ?? null,
    sleeveStyle: garment.sleeveStyle,
    sleeveCut: garment.sleeveCut ?? "set_in",
    cuffFinish: garment.cuffFinish ?? "straight_hem",
    armholeEase: garment.armholeEase,
    strapStyle: garment.strapStyle,
    silhouette: garment.silhouette ?? null,
    garmentLength: garment.garmentLength,
    easeLevel: garment.easeLevel,
    hemOcclusion: garment.hemOcclusion,
    hemFinish: garment.hemFinish ?? "twin_needle",
    corsetBoning: garment.corsetBoning,
    ruchingStyle: garment.ruchingStyle,
    ruchingZone: garment.ruchingZone ?? "side_waist",
    ruchingDensity: garment.ruchingDensity,
    closure: garment.closure ?? null,
    closureLocation: garment.closureLocation ?? "none",
    hardwareFinish: garment.hardwareFinish ?? "none",
    sizeBase: garment.sizeBase ?? null,
    avatarStandard: garment.avatarStandard ?? "mia_apose",
    garmentLengthCm: garment.garmentLengthCm ?? null,
    chestEaseCm: garment.chestEaseCm ?? null,
    pins: normalizedPins,
  });
}

/**
 * Counts distinct approved detail/angle plates that are NOT duplicates of the
 * front or back reference photos (and excludes missing_back fill plates).
 */
export function countDistinctDetailPlates(
  garment: Pick<
    GarmentPackage,
    "frontImage" | "backImage" | "approvalGallery" | "approvalArtifact"
  >,
): number {
  const refUrls = new Set<string>();
  if (garment.frontImage) refUrls.add(garment.frontImage);
  if (garment.backImage) refUrls.add(garment.backImage);

  const seenUrls = new Set<string>();
  const seenPresets = new Set<string>();
  const items: ApprovalArtifact[] = [];

  for (const item of garment.approvalGallery ?? []) {
    if (item) items.push(item);
  }
  if (garment.approvalArtifact) {
    items.push(garment.approvalArtifact);
  }

  let count = 0;
  for (const item of items) {
    if (item.status !== "approved" || !item.imageUrl) continue;
    if (item.presetId === "missing_back") continue;
    if (refUrls.has(item.imageUrl)) continue;
    if (seenUrls.has(item.imageUrl)) continue;
    const presetKey = item.presetId || item.id;
    if (seenPresets.has(presetKey)) continue;
    seenUrls.add(item.imageUrl);
    seenPresets.add(presetKey);
    count += 1;
  }
  return count;
}

export function hasFinalizedDetailSet(
  garment: Pick<
    GarmentPackage,
    "frontImage" | "backImage" | "humanApproved" | "approvalGallery" | "approvalArtifact"
  >,
): boolean {
  return Boolean(garment.humanApproved) && countDistinctDetailPlates(garment) > 0;
}

type ClosureMacroPreset =
  | "front_closure_macro"
  | "side_closure_macro"
  | "back_closure_macro"
  | "back_neck_hairup_zoom";

const closureMacroHints: Record<ClosureMacroPreset, string> = {
  front_closure_macro:
    "Magnify a short run of the center-front placket, the selected hardware and its stitching.",
  side_closure_macro:
    "Magnify the fastening and its stitching where the selected side seam opens.",
  back_closure_macro:
    "Magnify the center-back fastening, its hardware and the adjacent stitches from the rear.",
  back_neck_hairup_zoom:
    "Magnify the finished back neckline edge and entry seam with all hair outside the crop.",
};

export function getClosureMacroPreset(garment: {
  closure?: string | null;
  closureLocation?: string | null;
}): ClosureMacroPreset {
  if (garment.closure === "pull_on") return "back_neck_hairup_zoom";
  switch (garment.closureLocation) {
    case "center_front":
    case "front":
      return "front_closure_macro";
    case "left_side":
    case "side":
      return "side_closure_macro";
    case "center_back":
    case "back":
      return "back_closure_macro";
  }
  switch (garment.closure) {
    case "button_placket":
    case "front_half_zip":
    case "front_full_zip":
      return "front_closure_macro";
    case "side_zip":
      return "side_closure_macro";
    case "invisible_zip":
    case "lace_up":
    case "open_tie":
      return "back_closure_macro";
    default:
      return "back_neck_hairup_zoom";
  }
}

/**
 * Builds a tailored 5-plate batch generation plan synthesizing ALL selected
 * garment construction details into both zoom-in macros and alternate angles.
 * Every plate is distinct from Front/Back reference photos so the finalized
 * Design Spec Image Set contains Reference + Zoom-In + Different-Angle plates.
 */
export function buildDetailBatchPlan(garment: GarmentPackage): DetailBatchSlotPlan[] {
  const slots: DetailBatchSlotPlan[] = [];
  const usedPresets = new Set<ApprovalPresetId>();

  const pushSlot = (slot: DetailBatchSlotPlan) => {
    if (usedPresets.has(slot.presetId)) return;
    usedPresets.add(slot.presetId);
    slots.push(slot);
  };

  // Plate 1: Full-garment definitive sign-off front synthesizing all 8 gates
  pushSlot({
    id: "batch-final_signoff",
    presetId: "final_signoff",
    group: "final_handoff",
    specRole: "different_angle",
    titleKey: "batch.slot.final_signoff.title",
    reasonKey: "batch.slot.final_signoff.reason",
    detailHintEn:
      "Synthesize every selected garment attribute faithfully: exact base color, surface luster, fabric handfeel, splicing zones, neckline geometry, sleeve cut and cuff, silhouette ease, hem finish, and overall proportions.",
  });

  // Plate 2: Alternate 3/4 angle resolving hem/length/silhouette proportions
  if (
    garment.hemOcclusion === "tucked_estimate" ||
    garment.scopeTarget === "top_only"
  ) {
    pushSlot({
      id: "batch-untucked_hem_angle",
      presetId: "untucked_hem_angle",
      group: "missing_view",
      specRole: "different_angle",
      titleKey: "batch.slot.untucked_hem_angle.title",
      reasonKey: "batch.slot.untucked_hem_angle.reason",
      detailHintEn:
        "Show a clean 3/4 side-front angle with the top worn completely untucked so the chosen hem shape, hem finish, side seam balance, and sleeve profile are 100% unobstructed.",
    });
  } else if (
    garment.garmentLength === "maxi" ||
    garment.garmentLength === "midi" ||
    garment.garmentLength === "high_slit"
  ) {
    pushSlot({
      id: "batch-length_slit",
      presetId: "length_slit",
      group: "composite_edit",
      specRole: "different_angle",
      titleKey: "batch.slot.length_slit.title",
      reasonKey: "batch.slot.length_slit.reason",
      detailHintEn:
        "Show a full-length 3/4 standing angle highlighting the chosen garment length, skirt hem movement, slit height, and waist-to-hem proportion.",
    });
  } else {
    pushSlot({
      id: "batch-fabric_silhouette",
      presetId: "fabric_silhouette",
      group: "composite_edit",
      specRole: "different_angle",
      titleKey: "batch.slot.fabric_silhouette.title",
      reasonKey: "batch.slot.fabric_silhouette.reason",
      detailHintEn:
        "Show a crisp 3/4 studio angle highlighting the chosen fabric drape, surface luster, bodice ease, and overall silhouette balance.",
    });
  }

  // Plate 3: Neckline, collar & shoulder construction zoom-in macro
  if (
    garment.neckline === "stand_collar" ||
    garment.strapStyle === "off_shoulder" ||
    garment.neckline === "cowl_off"
  ) {
    pushSlot({
      id: "batch-collar_shoulder_zoom",
      presetId: "collar_shoulder_zoom",
      group: "part_macro",
      specRole: "zoom_in",
      titleKey: "batch.slot.collar_shoulder_zoom.title",
      reasonKey: "batch.slot.collar_shoulder_zoom.reason",
      detailHintEn:
        "Magnify the collar fold or cutout edge where it meets the shoulder seam.",
    });
  } else {
    pushSlot({
      id: "batch-neckline_strap_edit",
      presetId: "neckline_strap_edit",
      group: "composite_edit",
      specRole: "zoom_in",
      titleKey: "batch.slot.neckline_strap_edit.title",
      reasonKey: "batch.slot.neckline_strap_edit.reason",
      detailHintEn:
        "Magnify one section of the neckline edge and its facing, binding or strap attachment.",
    });
  }

  // Plate 4: Primary craft / fabric / sleeve construction detail
  const hasSheerOrLace =
    garment.fabric === "lace_mesh" ||
    garment.fabric === "chiffon" ||
    garment.edgeFinish === "lace_trim" ||
    garment.surfaceSplicing === "sheer_sleeves_opaque_body" ||
    garment.surfaceSplicing === "lace_yoke_trim" ||
    garment.lining === "unlined_sheer" ||
    (garment.sheerOpacity ?? 0) >= 20;

  if (hasSheerOrLace) {
    pushSlot({
      id: "batch-lace_sheer_macro",
      presetId: "lace_sheer_macro",
      group: "part_macro",
      specRole: "zoom_in",
      titleKey: "batch.slot.lace_sheer_macro.title",
      reasonKey: "batch.slot.lace_sheer_macro.reason",
      detailHintEn:
        "Macro close-up showcasing the floral lace texture, sheer mesh splicing opacity, inner lining boundary, and delicate edge trim stitching.",
    });
  } else if (garment.corsetBoning && garment.corsetBoning !== "none") {
    pushSlot({
      id: "batch-corset_boning_macro",
      presetId: "corset_boning_macro",
      group: "part_macro",
      specRole: "zoom_in",
      titleKey: "batch.slot.corset_boning_macro.title",
      reasonKey: "batch.slot.corset_boning_macro.reason",
      detailHintEn:
        "Magnify a short section of the selected boning channel or cup dart and its stitches.",
    });
  } else if (garment.ruchingStyle && garment.ruchingStyle !== "smooth") {
    pushSlot({
      id: "batch-ruching_knot_macro",
      presetId: "ruching_knot_macro",
      group: "part_macro",
      specRole: "zoom_in",
      titleKey: "batch.slot.ruching_knot_macro.title",
      reasonKey: "batch.slot.ruching_knot_macro.reason",
      detailHintEn:
        "Macro close-up magnifying the chosen ruching/pleat zone, gather fold density, and clean seam anchoring.",
    });
  } else if (garment.sleeveStyle && garment.sleeveStyle !== "sleeveless") {
    pushSlot({
      id: "batch-sleeve_proportion",
      presetId: "sleeve_proportion",
      group: "composite_edit",
      specRole: "different_angle",
      titleKey: "batch.slot.sleeve_proportion.title",
      reasonKey: "batch.slot.sleeve_proportion.reason",
      detailHintEn:
        "Crisp three-quarter detail angle highlighting the chosen sleeve length, sleeve cut, armhole ease, and cuff finish.",
    });
  } else {
    pushSlot({
      id: "batch-style3d_target",
      presetId: "style3d_target",
      group: "final_handoff",
      specRole: "different_angle",
      titleKey: "batch.slot.style3d_target.title",
      reasonKey: "batch.slot.style3d_target.reason",
      detailHintEn:
        "Pure-white neutral standing A-pose target reference engineered for accurate 2D pattern and 3D simulation comparison.",
    });
  }

  // Plate 5: Closure construction at the chosen location, or the back entry edge
  // for a pull-on garment.
  const closurePreset = getClosureMacroPreset(garment);
  pushSlot({
    id: `batch-${closurePreset}`,
    presetId: closurePreset,
    group: "part_macro",
    specRole: "zoom_in",
    titleKey: `batch.slot.${closurePreset}.title`,
    reasonKey: `batch.slot.${closurePreset}.reason`,
    detailHintEn: closureMacroHints[closurePreset],
  });

  return slots;
}
