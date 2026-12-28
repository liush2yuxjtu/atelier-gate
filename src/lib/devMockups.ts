import type { MessageKey } from "./i18n";
import { enMessages } from "./i18n/locales/en";
import { zhCNMessages } from "./i18n/locales/zh-CN";
import type {
  ApprovalArtifact,
  ApprovalGroup,
  ApprovalPresetId,
  GarmentPackage,
  SpecImageRole,
} from "./types";

const MOCK_IMAGES_STORAGE_KEY = "ag_dev_mock_images";

export function isDevDxSurface(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mock") === "1" || params.get("dev") === "1" || params.get("ag_dev") === "1") {
      return true;
    }
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
      return true;
    }
    if (window.localStorage.getItem("ag_dev_claim") === "1") {
      return true;
    }
    return document.cookie.split(";").some((c) => c.trim() === "ag_dev=1");
  } catch {
    return false;
  }
}

export function readInitialMockImagesEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mock") === "1") {
      window.localStorage.setItem(MOCK_IMAGES_STORAGE_KEY, "1");
      return true;
    }
    if (params.get("mock") === "0") {
      window.localStorage.setItem(MOCK_IMAGES_STORAGE_KEY, "0");
      return false;
    }
    return window.localStorage.getItem(MOCK_IMAGES_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistMockImagesEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOCK_IMAGES_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}

interface CropSpec {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  source?: "front" | "back" | "flat";
  group: ApprovalGroup;
  specRole: SpecImageRole;
  labelKey: MessageKey;
  optAKey: MessageKey;
  optBKey: MessageKey;
}

const PRESET_CROPS: Record<ApprovalPresetId, CropSpec> = {
  // A: Missing view, different angle & de-occlusion
  missing_back: {
    sx: 0.04, sy: 0.02, sw: 0.92, sh: 0.94,
    source: "back",
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockBackLabel",
    optAKey: "dx.mockBackOptA",
    optBKey: "dx.mockBackOptB",
  },
  unoccluded_front: {
    sx: 0.05, sy: 0.04, sw: 0.90, sh: 0.90,
    source: "front",
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  front_straighten: {
    sx: 0.09, sy: 0.03, sw: 0.82, sh: 0.94,
    source: "front",
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  sketch_to_real: {
    sx: 0.04, sy: 0.04, sw: 0.92, sh: 0.92,
    source: "flat",
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  untucked_hem_angle: {
    sx: 0.10, sy: 0.46, sw: 0.80, sh: 0.50,
    source: "front",
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockHemLabel",
    optAKey: "dx.mockHemOptA",
    optBKey: "dx.mockHemOptB",
  },
  // B: Cross-edit composite preview
  fabric_silhouette: {
    sx: 0.02, sy: 0.06, sw: 0.96, sh: 0.86,
    source: "front",
    group: "composite_edit", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  sleeve_proportion: {
    sx: 0.02, sy: 0.14, sw: 0.52, sh: 0.72,
    source: "front",
    group: "composite_edit", specRole: "different_angle",
    labelKey: "dx.mockSleeveLabel",
    optAKey: "dx.mockSleeveOptA",
    optBKey: "dx.mockSleeveOptB",
  },
  length_slit: {
    sx: 0.08, sy: 0.36, sw: 0.84, sh: 0.62,
    source: "front",
    group: "composite_edit", specRole: "different_angle",
    labelKey: "dx.mockHemLabel",
    optAKey: "dx.mockHemOptA",
    optBKey: "dx.mockHemOptB",
  },
  neckline_strap_edit: {
    sx: 0.16, sy: 0.06, sw: 0.68, sh: 0.44,
    source: "front",
    group: "composite_edit", specRole: "zoom_in",
    labelKey: "dx.mockCollarLabel",
    optAKey: "dx.mockCollarOptA",
    optBKey: "dx.mockCollarOptB",
  },
  // C: High-craft key-part zoom-in macro approval
  collar_shoulder_zoom: {
    sx: 0.16, sy: 0.04, sw: 0.68, sh: 0.44,
    source: "front",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockCollarLabel",
    optAKey: "dx.mockCollarOptA",
    optBKey: "dx.mockCollarOptB",
  },
  back_neck_hairup_zoom: {
    sx: 0.18, sy: 0.06, sw: 0.64, sh: 0.42,
    source: "back",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockBackNeckLabel",
    optAKey: "dx.mockBackNeckOptA",
    optBKey: "dx.mockBackNeckOptB",
  },
  ruching_knot_macro: {
    sx: 0.22, sy: 0.28, sw: 0.56, sh: 0.44,
    source: "front",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockRuchingLabel",
    optAKey: "dx.mockRuchingOptA",
    optBKey: "dx.mockRuchingOptB",
  },
  corset_boning_macro: {
    sx: 0.18, sy: 0.18, sw: 0.64, sh: 0.48,
    source: "front",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockRuchingLabel",
    optAKey: "dx.mockRuchingOptA",
    optBKey: "dx.mockRuchingOptB",
  },
  lace_sheer_macro: {
    sx: 0.12, sy: 0.14, sw: 0.66, sh: 0.50,
    source: "front",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockSheerLabel",
    optAKey: "dx.mockSheerOptA",
    optBKey: "dx.mockSheerOptB",
  },
  front_closure_macro: {
    sx: 0.22, sy: 0.14, sw: 0.56, sh: 0.54,
    source: "front",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  side_closure_macro: {
    sx: 0.06, sy: 0.24, sw: 0.58, sh: 0.54,
    source: "front",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  back_closure_macro: {
    sx: 0.14, sy: 0.06, sw: 0.72, sh: 0.62,
    source: "back",
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockBackLabel",
    optAKey: "dx.mockBackOptA",
    optBKey: "dx.mockBackOptB",
  },
  // E: Final sign-off & 2D/3D handoff
  final_signoff: {
    sx: 0.06, sy: 0.02, sw: 0.88, sh: 0.96,
    source: "front",
    group: "final_handoff", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  style3d_target: {
    sx: 0.02, sy: 0.02, sw: 0.96, sh: 0.96,
    source: "flat",
    group: "final_handoff", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  size_base_fit: {
    sx: 0.10, sy: 0.10, sw: 0.80, sh: 0.80,
    source: "front",
    group: "final_handoff", specRole: "different_angle",
    labelKey: "dx.mockDefaultLabel",
    optAKey: "dx.mockDefaultOptA",
    optBKey: "dx.mockDefaultOptB",
  },
  external_review_sheet: {
    sx: 0.06, sy: 0.04, sw: 0.88, sh: 0.90,
    source: "back",
    group: "final_handoff", specRole: "different_angle",
    labelKey: "dx.mockBackLabel",
    optAKey: "dx.mockBackOptA",
    optBKey: "dx.mockBackOptB",
  },
};

function resolveCropSource(
  crop: CropSpec,
  presetId: ApprovalPresetId,
  targetGarment: GarmentPackage,
  sampleBackAsset?: string | null,
): string | null {
  if (presetId === "missing_back") {
    return sampleBackAsset || targetGarment.backImage || targetGarment.frontImage;
  }
  if (crop.source === "back") {
    return targetGarment.backImage || sampleBackAsset || targetGarment.frontImage;
  }
  if (crop.source === "flat") {
    return targetGarment.technicalSvg || targetGarment.frontImage || targetGarment.backImage;
  }
  return targetGarment.frontImage || targetGarment.backImage;
}

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + "mock";
}

async function renderCroppedMockDataUrl(
  sourceUrl: string | null,
  crop: CropSpec,
  variant: "A" | "B",
): Promise<string> {
  if (typeof document === "undefined") {
    return sourceUrl || "/samples/fit3d-mock/after-front.jpg";
  }
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 900;
  const ctx = canvas.getContext("2d");
  if (!ctx) return sourceUrl || "/samples/fit3d-mock/after-front.jpg";

  ctx.fillStyle = variant === "A" ? "#f5f4f0" : "#efede6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (sourceUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = sourceUrl;
      });
      const nw = img.naturalWidth || img.width || 720;
      const nh = img.naturalHeight || img.height || 900;
      const shiftX = variant === "A" ? 0 : 0.035;
      const shiftY = variant === "A" ? 0 : 0.018;
      const sx = Math.max(0, Math.min(0.6, crop.sx + shiftX)) * nw;
      const sy = Math.max(0, Math.min(0.6, crop.sy + shiftY)) * nh;
      const sw = Math.min(nw - sx, crop.sw * nw);
      const sh = Math.min(nh - sy, crop.sh * nh);
      if (variant === "B") {
        ctx.filter = "contrast(1.03) brightness(1.02)";
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      ctx.filter = "none";
    } catch {
      // Fallback solid card if image fails to decode
    }
  }

  return canvas.toDataURL("image/jpeg", 0.88);
}

const STUDIO_CANDIDATE_FALLBACKS: Partial<Record<ApprovalPresetId, readonly [string, string]>> = {
  collar_shoulder_zoom: [
    "/samples/clo-myz0571/candidates/collar-a.jpg",
    "/samples/clo-myz0571/candidates/collar-b.jpg",
  ],
  back_neck_hairup_zoom: [
    "/samples/clo-myz0571/candidates/backneck-a.jpg",
    "/samples/clo-myz0571/candidates/backneck-b.jpg",
  ],
  untucked_hem_angle: [
    "/samples/clo-myz0571/candidates/hem-a.jpg",
    "/samples/clo-myz0571/candidates/hem-b.jpg",
  ],
};

export async function generateInstantMockApprovalPlates({
  targetGarment,
  presetId,
  sampleBackAsset,
  revisionNote,
  candidateCount,
  locale,
  slotTitle,
  slotTitleEn,
}: {
  targetGarment: GarmentPackage;
  presetId: ApprovalPresetId;
  sampleBackAsset?: string | null;
  revisionNote: string;
  candidateCount: 1 | 2;
  locale: "en" | "zh-CN";
  slotTitle?: string;
  slotTitleEn?: string;
}): Promise<ApprovalArtifact[]> {
  const started = performance.now();
  const crop = PRESET_CROPS[presetId];

  const primarySrc = resolveCropSource(crop, presetId, targetGarment, sampleBackAsset);

  const caption =
    locale === "en"
      ? slotTitleEn || enMessages[crop.labelKey]
      : slotTitle || zhCNMessages[crop.labelKey];

  const variants: Array<"A" | "B"> = candidateCount === 2 ? ["A", "B"] : ["A"];
  const now = Date.now();
  const out: ApprovalArtifact[] = [];
  const studioPair =
    targetGarment.id === "clo-myz0571" ? STUDIO_CANDIDATE_FALLBACKS[presetId] : undefined;

  for (const variant of variants) {
    const useDirectBack =
      presetId === "missing_back" && variant === "A" && Boolean(sampleBackAsset);
    const studioSrc = studioPair ? studioPair[variant === "A" ? 0 : 1] : null;
    const imageUrl = studioSrc
      ? studioSrc
      : useDirectBack
        ? sampleBackAsset!
        : await renderCroppedMockDataUrl(primarySrc, crop, variant);
    const optKey = variant === "A" ? crop.optAKey : crop.optBKey;

    out.push({
      id: `mock-${presetId}-${variant.toLowerCase()}-${now}-${Math.random().toString(36).slice(2, 6)}`,
      group: crop.group,
      presetId,
      storyCode: "DX-MOCK",
      focusLabel: caption,
      specRole: crop.specRole,
      variantLabel: variant,
      optionTitle: zhCNMessages[optKey],
      optionTitleEn: enMessages[optKey],
      imageUrl,
      model: "instant-local-mockup",
      authSource: "dev-local-mockup",
      size: "720x900",
      sha256: quickHash(`${targetGarment.id}:${presetId}:${variant}:${revisionNote}:${now}`),
      latencyMs: Math.max(12, Math.round(performance.now() - started)),
      revisedPrompt: revisionNote || caption,
      promptSummary: `Instant local mockup (${variant})`,
      status: "pending",
      revisionNote,
      createdAt: now,
    });
  }

  return out;
}
