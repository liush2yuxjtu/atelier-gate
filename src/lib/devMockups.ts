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
  group: ApprovalGroup;
  specRole: SpecImageRole;
  labelKey: MessageKey;
  optAKey: MessageKey;
  optBKey: MessageKey;
}

const PRESET_CROPS: Partial<Record<ApprovalPresetId, CropSpec>> = {
  missing_back: {
    sx: 0.04, sy: 0.02, sw: 0.92, sh: 0.94,
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockBackLabel",
    optAKey: "dx.mockBackOptA",
    optBKey: "dx.mockBackOptB",
  },
  collar_shoulder_zoom: {
    sx: 0.16, sy: 0.04, sw: 0.68, sh: 0.44,
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockCollarLabel",
    optAKey: "dx.mockCollarOptA",
    optBKey: "dx.mockCollarOptB",
  },
  back_neck_hairup_zoom: {
    sx: 0.18, sy: 0.06, sw: 0.64, sh: 0.42,
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockBackNeckLabel",
    optAKey: "dx.mockBackNeckOptA",
    optBKey: "dx.mockBackNeckOptB",
  },
  ruching_knot_macro: {
    sx: 0.20, sy: 0.26, sw: 0.60, sh: 0.46,
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockRuchingLabel",
    optAKey: "dx.mockRuchingOptA",
    optBKey: "dx.mockRuchingOptB",
  },
  lace_sheer_macro: {
    sx: 0.12, sy: 0.14, sw: 0.66, sh: 0.50,
    group: "part_macro", specRole: "zoom_in",
    labelKey: "dx.mockSheerLabel",
    optAKey: "dx.mockSheerOptA",
    optBKey: "dx.mockSheerOptB",
  },
  untucked_hem_angle: {
    sx: 0.10, sy: 0.46, sw: 0.80, sh: 0.50,
    group: "missing_view", specRole: "different_angle",
    labelKey: "dx.mockHemLabel",
    optAKey: "dx.mockHemOptA",
    optBKey: "dx.mockHemOptB",
  },
  sleeve_proportion: {
    sx: 0.02, sy: 0.14, sw: 0.52, sh: 0.72,
    group: "composite_edit", specRole: "different_angle",
    labelKey: "dx.mockSleeveLabel",
    optAKey: "dx.mockSleeveOptA",
    optBKey: "dx.mockSleeveOptB",
  },
};

const DEFAULT_CROP: CropSpec = {
  sx: 0.08, sy: 0.08, sw: 0.84, sh: 0.84,
  group: "part_macro", specRole: "zoom_in",
  labelKey: "dx.mockDefaultLabel",
  optAKey: "dx.mockDefaultOptA",
  optBKey: "dx.mockDefaultOptB",
};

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
      const shiftX = variant === "A" ? 0 : 0.035;
      const shiftY = variant === "A" ? 0 : 0.018;
      const sx = Math.max(0, Math.min(0.6, crop.sx + shiftX)) * img.naturalWidth;
      const sy = Math.max(0, Math.min(0.6, crop.sy + shiftY)) * img.naturalHeight;
      const sw = Math.min(img.naturalWidth - sx, crop.sw * img.naturalWidth);
      const sh = Math.min(img.naturalHeight - sy, crop.sh * img.naturalHeight);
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
  const crop = PRESET_CROPS[presetId] ?? DEFAULT_CROP;

  const primarySrc =
    presetId === "missing_back"
      ? sampleBackAsset || targetGarment.backImage || targetGarment.frontImage
      : presetId === "back_neck_hairup_zoom"
        ? targetGarment.backImage || sampleBackAsset || targetGarment.frontImage
        : targetGarment.frontImage || targetGarment.backImage;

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
