import { buildDesignIntent as buildReport } from "../shared/design-intent.mjs";
import { intentDrawing as renderDrawing } from "../shared/intent-drawing.mjs";
import { localCheckZoneLabel, sha256Hex } from "./handoff.mjs";
import { identifyRasterImage, resolveLocalImageBuffer } from "./images.mjs";

const ALLOWED_STATUSES = new Set(["missing", "occluded", "suggested", "confirmed", "deferred", "stale"]);
const ALLOWED_EVIDENCE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

export const INTENT_VIEW_CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

const UNSAFE_SVG_RE =
  /<(?:script|foreignObject|iframe|object|embed)\b|\bon[a-z]{2,}\s*=|\b(?:javascript|vbscript):|expression\s*\(|url\s*\(\s*["']?\s*(?:https?:|\/\/)|(?:xlink:)?href\s*=\s*["']\s*(?:https?:|\/\/)/i;

const STATUS_LABELS = {
  confirmed: ["已确认", "Confirmed", "pass"],
  missing: ["待补", "Missing", "accent"],
  occluded: ["被遮挡", "Occluded", "warn"],
  suggested: ["待核建议", "Suggested", "hint"],
  deferred: ["暂缓待核", "Deferred", "warn"],
  stale: ["已过期待复核", "Stale", "accent"],
};

const HISTORY_STATUS_LABELS = {
  ...STATUS_LABELS,
  reopen: ["已退回", "Returned", "warn"],
  locked: ["已锁定", "Locked", "pass"],
  unlocked: ["已解锁", "Unlocked", "warn"],
  updated: ["已修订", "Updated", "hint"],
};

const LOCAL_CHECK_STATUS_LABELS = {
  confirmed: ["已确认", "Confirmed"],
  guessed: ["待核", "Estimated"],
  conflict: ["冲突", "Conflict"],
};

const PROFILE_LABELS = {
  tshirt: ["T恤", "T-shirt"],
  shirt: ["衬衫", "Shirt"],
  top: ["上衣", "Top"],
  dress: ["连衣裙", "Dress"],
  outerwear: ["外套", "Outerwear"],
  skirt: ["半裙", "Skirt"],
  pants: ["长裤", "Pants"],
  trousers: ["裤装", "Trousers"],
  jumpsuit: ["连体裤", "Jumpsuit"],
  none: ["无袖", "Sleeveless"],
  regular: ["常规袖", "Regular sleeve"],
  puff: ["泡泡袖", "Puff sleeve"],
  flare: ["喇叭袖", "Flare sleeve"],
  sleeveless: ["无袖", "Sleeveless"],
  cap: ["盖肩袖", "Cap sleeve"],
  cap_sleeve: ["盖肩袖", "Cap sleeve"],
  short: ["短袖", "Short sleeve"],
  short_cap: ["短袖", "Short sleeve"],
  three_quarter: ["七分袖", "Three-quarter sleeve"],
  long: ["长袖", "Long sleeve"],
  wrist_long: ["长袖", "Long sleeve"],
  set_in: ["装袖", "Set-in sleeve"],
  raglan: ["插肩袖", "Raglan sleeve"],
  kimono: ["连身袖", "Kimono sleeve"],
  drop_shoulder: ["落肩袖", "Drop shoulder"],
};

const ZONE_LABELS = {
  chest: ["胸围", "Chest"],
  waist: ["腰围", "Waist"],
  hip: ["下摆 / 臀围", "Hem / Hip"],
  hem: ["下摆", "Hem"],
  shoulder: ["肩宽", "Shoulder"],
  armhole: ["袖窿深", "Armhole depth"],
  neck: ["领口", "Neckline"],
  neckline: ["领口", "Neckline"],
  neckCirc: ["领围", "Neck circumference"],
  neckW: ["领宽", "Neck width"],
  neckWidth: ["领宽", "Neck width"],
  neckDrop: ["前领深", "Front neck drop"],
  neckDepth: ["前领深", "Front neck drop"],
  backDepth: ["后领深", "Back neck drop"],
  collar: ["领型", "Collar"],
  sleeve: ["袖型", "Sleeve"],
  sleeveLen: ["袖长", "Sleeve length"],
  sleeveLength: ["袖长", "Sleeve length"],
  bicep: ["袖肥", "Bicep"],
  cuff: ["袖口", "Cuff"],
  puffHeight: ["袖山抬高", "Puff crown height"],
  length: ["衣长", "Garment length"],
  waistHeight: ["腰节高", "Waist height"],
  rise: ["立裆", "Rise"],
  inseam: ["内长", "Inseam"],
  thigh: ["大腿围", "Thigh"],
  knee: ["膝围", "Knee"],
  slitLength: ["开衩长", "Slit length"],
  back: ["后背", "Back"],
  front: ["前片", "Front"],
  closure: ["穿脱开合", "Closure"],
  fabric: ["面料", "Fabric"],
  lining: ["里衬", "Lining"],
  splicing: ["拼料", "Splicing"],
  detail: ["局部细节", "Detail"],
  side: ["侧缝", "Side seam"],
  slit: ["开衩", "Slit"],
  strap: ["肩带", "Strap"],
};

const FALLBACK_METHODS = {
  chest: ["腋下 2.5 cm 处平量整圈", "Flat circumference 2.5 cm below armhole"],
  waist: ["最细腰节处平量整圈", "Flat circumference at natural narrowest waist"],
  hip: ["高腰下 20 cm 或下摆止口平量整圈", "Flat circumference 20 cm below waist or at hem edge"],
  hem: ["沿下摆止口平铺量整圈", "Flat circumference along finished hem edge"],
  shoulder: ["左右肩骨点间直线平量", "Straight line between left and right shoulder points"],
  armhole: ["侧颈点垂直量至腋底线", "Vertical drop from side neck point to underarm line"],
  neckCirc: ["沿净领窝线弧量整圈", "Curved total along finished neckline seam"],
  neckW: ["左右侧颈点之间直线平量", "Straight horizontal width between side neck points"],
  neckWidth: ["左右侧颈点之间直线平量", "Straight horizontal width between side neck points"],
  neckDrop: ["侧颈高点垂直量至前领中下沿", "Vertical drop from high shoulder point to front neck edge"],
  neckDepth: ["侧颈高点垂直量至前领中下沿", "Vertical drop from high shoulder point to front neck edge"],
  backDepth: ["侧颈高点垂直量至后领中下沿", "Vertical drop from high shoulder point to back neck edge"],
  sleeveLen: ["肩点沿袖外侧顺量至袖口止口", "Along outer sleeve from shoulder point to cuff edge"],
  sleeveLength: ["肩点沿袖外侧顺量至袖口止口", "Along outer sleeve from shoulder point to cuff edge"],
  bicep: ["袖底向下 2.5 cm 处垂直袖中线平量整圈", "Flat circumference 2.5 cm below underarm perpendicular to sleeve"],
  cuff: ["袖口止口放松状态平量整圈", "Relaxed flat circumference along cuff opening"],
  puffHeight: ["肩点向上垂直量至袖山最高弧顶", "Vertical rise from shoulder seam to sleeve crown apex"],
  length: ["后中领窝点顺垂量至下摆止口", "Center-back neck point straight down to finished hem"],
  waistHeight: ["侧颈高点顺垂量至自然腰节线", "Vertical drop from high shoulder point to natural waist"],
  rise: ["前腰上口沿前浪弧量至十字裆底", "Curved front rise from top waistband edge to crotch intersection"],
  inseam: ["十字裆底沿内侧缝顺量至裤脚止口", "Along inner leg seam from crotch intersection to hem edge"],
  thigh: ["裆底向下 2.5 cm 处平量腿围整圈", "Flat thigh circumference 2.5 cm below crotch"],
  knee: ["裆底向下至膝线处平量整圈", "Flat circumference at knee level"],
  slit: ["下摆止口沿开衩线向上量至止点", "From hem edge upward along slit to top tack"],
  slitLength: ["下摆止口沿开衩线向上量至止点", "From hem edge upward along slit to top tack"],
  strap: ["前片接缝点顺肩带量至后片接缝点", "Along strap from front attachment to back attachment"],
};

const ELASTICITY_LABELS = {
  high: ["高弹", "High stretch"],
  medium: ["中弹", "Medium stretch"],
  slight: ["微弹", "Slight stretch"],
  none: ["无弹", "Rigid / Non-stretch"],
};

const AVAILABILITY_LABELS = {
  in_stock: ["现货面料", "In-stock fabric"],
  sample: ["样布确认", "Sample swatch"],
};

export function normalizeIntentLocale(locale) {
  if (!locale || typeof locale !== "string") return "zh-CN";
  const clean = locale.trim().toLowerCase().replace(/_/g, "-");
  return clean === "en" || clean.startsWith("en-") ? "en" : "zh-CN";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function cleanValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function lookupLabel(table, key, isEn) {
  if (typeof key !== "string" || !key.trim()) return "";
  return Object.hasOwn(table, key) ? table[key][isEn ? 1 : 0] : key.trim();
}

function statusMeta(status, isEn) {
  const safe = ALLOWED_STATUSES.has(status) ? status : "missing";
  const [zh, en, tone] = STATUS_LABELS[safe];
  return { status: safe, label: isEn ? en : zh, tone };
}

function historyStatusMeta(status, isEn) {
  if (typeof status === "string" && Object.hasOwn(HISTORY_STATUS_LABELS, status)) {
    const [zh, en, tone] = HISTORY_STATUS_LABELS[status];
    return { label: isEn ? en : zh, tone };
  }
  return { label: cleanText(status) || (isEn ? "Updated" : "已修订"), tone: "hint" };
}

function fallbackMethod(item, isEn) {
  const key = Object.hasOwn(FALLBACK_METHODS, item.id)
    ? item.id
    : Object.hasOwn(FALLBACK_METHODS, item.zone)
      ? item.zone
      : null;
  if (!key) return "";
  return FALLBACK_METHODS[key][isEn ? 1 : 0];
}

function formatMeasurement(item, isEn) {
  if (item.value === null) return isEn ? "Pending" : "待核";
  if (typeof item.value === "number") {
    return item.unit ? `${item.value} ${item.unit}` : String(item.value);
  }
  return item.unit && !item.value.includes(item.unit) ? `${item.value} ${item.unit}` : item.value;
}

export async function verifyInlineEvidenceDataUrl(raw) {
  if (typeof raw !== "string" || !raw.startsWith("data:")) return null;
  const resolved = await resolveLocalImageBuffer(raw);
  if (!resolved || !ALLOWED_EVIDENCE_MIMES.has(resolved.mime)) return null;
  return {
    mime: resolved.mime,
    ext: resolved.ext,
    bytes: resolved.buffer.length,
    sha256: sha256Hex(resolved.buffer),
    dataUrl: `data:${resolved.mime};base64,${resolved.buffer.toString("base64")}`,
  };
}

export function sanitizeIntentDrawingSvg(svg) {
  if (typeof svg !== "string") return "";
  const trimmed = svg.trim();
  if (!/^<svg\b[^>]*>[\s\S]*<\/svg>$/i.test(trimmed)) return "";
  if (UNSAFE_SVG_RE.test(trimmed)) return "";
  return trimmed;
}

export async function recomputeDesignIntent(garment, locale = "zh-CN", { buildDesignIntent } = {}) {
  const resolvedLocale = normalizeIntentLocale(locale);
  const isEn = resolvedLocale === "en";
  const builder = typeof buildDesignIntent === "function" ? buildDesignIntent : buildReport;
  const raw = builder(garment, resolvedLocale);
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) {
    throw new Error("buildDesignIntent must return a report with an items array");
  }

  let sizeCounter = 0;
  const items = [];
  for (const [idx, entry] of raw.items.entries()) {
    if (!entry || typeof entry !== "object") continue;
    const kind = entry.kind === "size" ? "size" : "visual";
    const sizeIndex = kind === "size" ? ++sizeCounter : null;
    const status = ALLOWED_STATUSES.has(entry.status) ? entry.status : "missing";
    const id = cleanText(entry.id) || `item-${idx + 1}`;
    const zone = cleanText(entry.zone) || (kind === "size" ? id : "detail");
    const sample = entry.evidence?.startsWith?.("/samples/") ? await resolveLocalImageBuffer(entry.evidence) : null;
    const verifiedEvidence = await verifyInlineEvidenceDataUrl(sample
      ? "data:" + sample.mime + ";base64," + sample.buffer.toString("base64") : entry.evidence);
    const methodText = cleanText(entry.method) || (kind === "size" ? fallbackMethod({ id, zone }, isEn) : "");

    items.push({
      index: items.length + 1,
      sizeIndex,
      id,
      kind,
      label: cleanText(entry.label) || lookupLabel(ZONE_LABELS, zone, isEn) || id,
      reason: cleanText(entry.reason),
      action: cleanText(entry.action),
      status: entry.evidence && !verifiedEvidence && status === "confirmed" ? "stale" : status,
      confirmed: status === "confirmed" && (!entry.evidence || !!verifiedEvidence),
      value: cleanValue(entry.value),
      unit: cleanText(entry.unit) || (kind === "size" && typeof entry.value === "number" ? "cm" : ""),
      source: cleanText(entry.source),
      note: cleanText(entry.note),
      zone,
      method: methodText,
      ...(verifiedEvidence ? { evidence: verifiedEvidence.dataUrl } : {}),
      evidenceMeta: verifiedEvidence
        ? { mime: verifiedEvidence.mime, bytes: verifiedEvidence.bytes, sha256: verifiedEvidence.sha256 }
        : null,
    });
  }

  const history = (Array.isArray(raw.history) ? raw.history : [])
    .filter((entry) => entry && typeof entry === "object")
    .map((entry) => {
      const val = cleanValue(entry.value);
      const note = cleanText(entry.note);
      return {
        id: cleanText(entry.id) || "unknown",
        status: ALLOWED_STATUSES.has(entry.status) ? entry.status : cleanText(entry.status) || "updated",
        ...(val !== null ? { value: val } : {}),
        ...(note ? { note } : {}),
        ...(cleanText(entry.source) ? {source:cleanText(entry.source)} : {}),
        ...(cleanText(entry.evidenceKey) ? {evidenceKey:cleanText(entry.evidenceKey)} : {}),
        at: cleanText(entry.at),
      };
    });

  const unconfirmedItems = items.filter((item) => !item.confirmed);
  const rawPending = Number.isInteger(raw.pending) && raw.pending >= 0 ? raw.pending : unconfirmedItems.length;
  const pending = Math.max(rawPending, unconfirmedItems.length);
  const ready = raw.ready === true && pending === 0 && unconfirmedItems.length === 0;
  const locked = raw.locked === true && ready;

  const profile = {
    category: cleanText(raw.profile?.category) || "top",
    sleeve: cleanText(raw.profile?.sleeve) || "set_in",
  };

  return {
    locale: resolvedLocale,
    items,
    pending,
    unresolved: unconfirmedItems.length,
    confirmed: items.length - unconfirmedItems.length,
    total: items.length,
    ready,
    locked,
    canIssueFinal: locked,
    unconfirmedIds: unconfirmedItems.map((item) => item.id),
    profile,
    history,
  };
}

function toDrawingReport(report) {
  return {
    items: report.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      label: item.label,
      reason: item.reason,
      action: item.action,
      status: item.status,
      ...(item.value !== null ? { value: item.value } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
      ...(item.source ? { source: item.source } : {}),
      ...(item.note ? { note: item.note } : {}),
      ...(item.evidence ? { evidence: item.evidence } : {}),
      zone: item.zone,
      ...(item.method ? { method: item.method } : {}),
    })),
    pending: report.pending,
    ready: report.ready,
    locked: report.locked,
    profile: report.profile,
    history: report.history,
  };
}

function isVerifiedPackImage(img) {
  return (
    (img?.trustedTechnicalFlat === true && img.mime === "image/svg+xml" && Buffer.isBuffer(img.buffer)) ||
    (Buffer.isBuffer(img?.buffer) && identifyRasterImage(img.buffer)?.mime === img.mime)
  );
}

function sanitizeSpecDisplay(value) {
  return String(value ?? "")
    .replace(/\b(?:SPU|ERP|WASM|kPa|SMV|MCP)\b/gi, "")
    .replace(/需核价\s*1\s*分钟初筛|Pre-cost screen required/gi, "")
    .replace(/\s*·\s*(?=·|$)/g, "")
    .replace(/^\s*·\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function extractFabricAndCraft(garment, imageEntries, locale, report) {
  const isEn = locale === "en";
  const spec = garment?.garmentSpec;
  const rawRows = report.items
    .filter(item => item.kind === "visual" && item.confirmed && item.value)
    .map(item => [item.label,item.value]);

  const specRows = rawRows
    .map(([k, v]) => [sanitizeSpecDisplay(k), sanitizeSpecDisplay(v)])
    .filter(([k, v]) => k && v);

  const selectedFabric = spec?.fabric
    ? {
        name: cleanText(spec.fabric.name?.[locale]) || cleanText(spec.fabric.name?.["zh-CN"]) || cleanText(spec.fabric.name?.en),
        availability: lookupLabel(AVAILABILITY_LABELS, spec.fabric.availability, isEn),
        elasticity: lookupLabel(ELASTICITY_LABELS, spec.fabric.elasticityTier, isEn),
        gsm: Number.isFinite(spec.fabric.physics?.gsm) ? spec.fabric.physics.gsm : null,
        warpStretchPct: Number.isFinite(spec.fabric.physics?.warpStretchPct) ? spec.fabric.physics.warpStretchPct : null,
        weftStretchPct: Number.isFinite(spec.fabric.physics?.weftStretchPct) ? spec.fabric.physics.weftStretchPct : null,
      }
    : null;

  const localCrafts = (Array.isArray(spec?.localCrafts) ? spec.localCrafts : [])
    .filter((c) => c && typeof c === "object" && cleanText(c.label))
    .map((c) => ({ label: cleanText(c.label) }));

  const parametricDials = (Array.isArray(spec?.parametricDials) ? spec.parametricDials : [])
    .filter((d) => d && typeof d === "object" && cleanText(d.label) && Number.isFinite(d.valueCm))
    .map((d) => ({
      label: cleanText(d.label),
      valueCm: d.valueCm,
      baselineCm: Number.isFinite(d.baselineCm) ? d.baselineCm : null,
    }));

  const drapeCompare = Array.isArray(spec?.fabricDrapeCompare?.entries)
    ? spec.fabricDrapeCompare.entries
        .filter((e) => e && typeof e === "object" && cleanText(e.label))
        .map((e) => ({
          label: cleanText(e.label),
          grainDeg: Number.isFinite(e.grainDeg) ? e.grainDeg : null,
          drapeRatio: Number.isFinite(e.drapeRatio) ? e.drapeRatio : null,
          hemWidthCm: Number.isFinite(e.hemWidthCm) ? e.hemWidthCm : null,
          foldCount: Number.isFinite(e.foldCount) ? e.foldCount : null,
        }))
    : [];

  const receiptsByIndex = new Map(
    imageEntries.filter((img) => img.role === "local_check").map((img) => [img.localCheckIndex, img]),
  );
  const localChecks = (Array.isArray(spec?.localChecks) ? spec.localChecks : [])
    .filter((check) => check && typeof check === "object" && !Array.isArray(check))
    .map((check, idx) => ({
      zone: localCheckZoneLabel(check.zone, isEn),
      ratio: Number.isFinite(check.ratio) ? check.ratio : null,
      finishedEdgeCm: Number.isFinite(check.finishedEdgeCm) ? check.finishedEdgeCm : null,
      pairedEdgeCm: Number.isFinite(check.pairedEdgeCm) ? check.pairedEdgeCm : null,
      precisionMm: Number.isFinite(check.precisionMm) ? check.precisionMm : null,
      status: cleanText(check.status),
      sha256: receiptsByIndex.get(idx)?.sha256 ?? cleanText(check.receiptSha256),
    }));

  return {
    baseColorHex: garment.colorConfirmed && /^#[0-9a-fA-F]{6}$/.test(garment?.baseColorHex || "") ? garment.baseColorHex : null,
    baseColorName: garment.colorConfirmed ? cleanText(garment?.baseColorName) : "",
    selectedFabric,
    specRows,
    localCrafts,
    parametricDials,
    drapeCompare,
    localChecks,
  };
}

function renderStyles() {
  return `
  :root {
    --bg: #f5f4f0;
    --surface: #ffffff;
    --subtle: #efede6;
    --ink: #111214;
    --ink-editorial: #171614;
    --muted: #5c5b57;
    --hairline: rgba(23, 22, 20, 0.08);
    --border: #e1dfd6;
    --accent: #d9381e;
    --pass: #0f7b4f;
    --warn: #b4690e;
    --hint: #2563eb;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
    font-size: 15px;
    line-height: 1.5;
  }
  .wrap { max-width: 1320px; margin: 0 auto; padding: 20px 24px 64px; }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 16px;
    min-height: 56px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 12px 20px;
    margin-bottom: 20px;
  }
  .topbar-main { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 14px; }
  h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; color: var(--ink-editorial); }
  .meta { margin: 0; font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .nav { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .pill-link {
    display: inline-flex;
    align-items: center;
    padding: 7px 14px;
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink-editorial);
    border: 1px solid var(--border);
    text-decoration: none;
    font-size: 13px;
    font-weight: 600;
  }
  .pill-link.active { background: var(--ink-editorial); color: #ffffff; border-color: var(--ink-editorial); }
  .status-dot {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    padding: 4px 11px;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
  }
  .tone-pass { background: rgba(15, 123, 79, 0.1); color: var(--pass); }
  .tone-warn { background: rgba(180, 105, 14, 0.12); color: var(--warn); }
  .tone-accent { background: rgba(217, 56, 30, 0.11); color: var(--accent); }
  .tone-hint { background: rgba(37, 99, 235, 0.11); color: var(--hint); }
  .section { margin-bottom: 24px; }
  .section-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;
  }
  h2 { margin: 0; font-size: 17px; font-weight: 700; letter-spacing: -0.015em; color: var(--ink-editorial); }
  .section-sub { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .notice {
    background: var(--surface);
    border: 1px solid var(--border);
    border-left: 3px solid var(--warn);
    border-radius: 14px;
    padding: 12px 16px;
    margin-bottom: 20px;
    font-size: 14px;
    color: var(--ink-editorial);
  }
  .notice.locked { border-left-color: var(--pass); }
  .hero-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: 16px;
  }
  .photo-card {
    margin: 0;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 18px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .photo-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(180deg, #f6f4ef 0%, #f1eee7 56%, #eae6de 100%);
    min-height: 400px;
    height: 460px;
    padding: 12px;
  }
  .photo-stage img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    border-radius: 10px;
  }
  .photo-cap {
    padding: 11px 16px;
    border-top: 1px solid var(--hairline);
    font-size: 14px;
    font-weight: 600;
    color: var(--ink-editorial);
  }
  .split-workbench {
    display: grid;
    grid-template-columns: minmax(340px, 1.15fr) minmax(360px, 1.35fr);
    gap: 18px;
    align-items: start;
  }
  .surface {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 18px;
    overflow: hidden;
  }
  .drawing-stage {
    background: linear-gradient(180deg, #f6f4ef 0%, #f1eee7 56%, #eae6de 100%);
    padding: 18px;
    min-height: 420px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .drawing-stage svg { width: 100%; height: auto; max-height: 540px; display: block; }
  .drawing-foot {
    padding: 12px 16px;
    border-top: 1px solid var(--hairline);
    font-size: 13px;
    color: var(--muted);
    display: flex;
    justify-content: space-between;
    gap: 10px;
  }
  .items-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    gap: 14px;
  }
  .item-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .item-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .item-title { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; color: var(--ink-editorial); }
  .num-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    height: 26px;
    padding: 0 7px;
    border-radius: 999px;
    background: var(--ink-editorial);
    color: #ffffff;
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .num-badge.visual { border-radius: 7px; }
  .item-val { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--ink-editorial); }
  .item-meta { font-size: 13px; color: var(--muted); }
  .item-row { font-size: 14px; color: var(--ink); }
  .item-label { color: var(--muted); font-size: 13px; margin-right: 6px; }
  .evidence-thumb {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: var(--ink-editorial);
    border: 1px solid var(--hairline);
    border-radius: 12px;
    padding: 6px;
    background: var(--subtle);
    width: fit-content;
  }
  .evidence-thumb img {
    width: 72px;
    height: 72px;
    object-fit: cover;
    border-radius: 8px;
    display: block;
  }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
  th, td {
    padding: 11px 14px;
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid var(--hairline);
  }
  th { font-size: 13px; font-weight: 600; color: var(--muted); background: #faf9f6; }
  tr:last-child td, tr:last-child th { border-bottom: none; }
  tr:target { background: rgba(217, 56, 30, 0.06); }
  .swatch-dot {
    display: inline-block;
    width: 14px;
    height: 14px;
    border-radius: 999px;
    border: 1px solid rgba(23, 22, 20, 0.2);
    vertical-align: -2px;
    margin-right: 6px;
  }
  .spec-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
    gap: 1px;
    background: var(--hairline);
  }
  .spec-cell { background: var(--surface); padding: 12px 16px; }
  .spec-k { font-size: 13px; color: var(--muted); margin-bottom: 2px; }
  .spec-v { font-size: 14px; font-weight: 600; color: var(--ink-editorial); }
  .chip-row { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 16px; border-top: 1px solid var(--hairline); }
  .chip {
    display: inline-flex;
    align-items: center;
    padding: 5px 12px;
    border-radius: 999px;
    background: var(--subtle);
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-editorial);
  }
  .empty-note { padding: 16px; font-size: 14px; color: var(--muted); }
  @media (max-width: 960px) {
    .split-workbench { grid-template-columns: minmax(0,1fr); }
    .wrap { padding-inline: 12px; overflow-wrap:anywhere; }
    .items-grid,.spec-list,.photo-grid { grid-template-columns: minmax(0,1fr); }
    .section-head,.topbar,.heading,.nav-links { flex-wrap:wrap; }
    .section-sub { white-space:normal; }
    .table-wrap { max-width:100%; }
  }
  .drawing-stage [data-intent-kind="visual"] { display:none; }
  @media (max-width:620px) {
    .split-workbench :is(table,tbody) { display:block; width:100%; }
    .split-workbench thead { display:none; }
    .split-workbench tr {
      display:grid; grid-template-columns:32px minmax(0,1fr) auto;
      align-items:baseline; padding:12px; border-bottom:1px solid var(--line);
    }
    .split-workbench td { padding:4px; border:0; }
    .split-workbench td:nth-child(n+4) { grid-column:2/-1; }
    .split-workbench td:nth-child(3) { text-align:right; }
    .split-workbench td:nth-child(2) .item-meta { display:none; }
    .table-wrap:not(.split-workbench .table-wrap) table { min-width:540px; }
    .photo-stage { min-height: 320px; height: 360px; }
  }`;
}

function renderEvidenceLink(item, isEn) {
  if (!item.evidence) return "";
  const safeSrc = escapeHtml(item.evidence);
  const alt = escapeHtml(item.label);
  const caption = isEn ? "Attached reference" : "参考附图";
  return `<a class="evidence-thumb" href="${safeSrc}" target="_blank" rel="noopener noreferrer"><img src="${safeSrc}" alt="${alt}" /><span>${escapeHtml(caption)}</span></a>`;
}

function renderReferenceGallery(imageEntries, isEn) {
  const verified = imageEntries.filter(isVerifiedPackImage);
  if (verified.length === 0) {
    return `<div class="surface"><div class="empty-note">${escapeHtml(isEn ? "No verified reference photos attached." : "暂无已核验的参考原图。")}</div></div>`;
  }
  const hasFront = verified.some((img) => img.role === "front_reference");
  const hasBack = verified.some((img) => img.role === "back_reference");
  const missingNote = !hasFront || !hasBack
    ? `<div class="notice">${escapeHtml(
        isEn
          ? (!hasFront && !hasBack ? "Front and back reference photos pending." : !hasFront ? "Front reference photo pending." : "Back reference photo pending.")
          : (!hasFront && !hasBack ? "正背面参考图待补。" : !hasFront ? "正面参考图待补。" : "背面参考图待补。"),
      )}</div>`
    : "";
  const cards = verified.map((img) => {
    const dataUrl = escapeHtml(`data:${img.mime};base64,${img.buffer.toString("base64")}`);
    const stage = img.trustedTechnicalFlat
      ? `<div class="photo-stage"><img src="${dataUrl}" alt="${escapeHtml(img.label)}" /></div>`
      : `<a class="photo-stage" href="${dataUrl}" target="_blank" rel="noopener noreferrer"><img src="${dataUrl}" alt="${escapeHtml(img.label)}" /></a>`;
    return `<figure class="photo-card">${stage}<figcaption class="photo-cap">${escapeHtml(img.label)}</figcaption></figure>`;
  }).join("\n");
  return `${missingNote}<div class="hero-grid">${cards}</div>`;
}

function renderFabricAndCraftSection(fabricCraft, isEn) {
  const colorChip = fabricCraft.baseColorHex
    ? `<span class="swatch-dot" style="background:${escapeHtml(fabricCraft.baseColorHex)}"></span>`
    : "";
  const fabricHeader = fabricCraft.selectedFabric
    ? `<div class="chip-row">
        ${fabricCraft.selectedFabric.name ? `<span class="chip">${colorChip}${escapeHtml(fabricCraft.selectedFabric.name)}</span>` : ""}
        ${fabricCraft.selectedFabric.elasticity ? `<span class="chip">${escapeHtml(fabricCraft.selectedFabric.elasticity)}</span>` : ""}
        ${fabricCraft.selectedFabric.availability ? `<span class="chip">${escapeHtml(fabricCraft.selectedFabric.availability)}</span>` : ""}
        ${fabricCraft.selectedFabric.gsm ? `<span class="chip">${escapeHtml(`${fabricCraft.selectedFabric.gsm} GSM`)}</span>` : ""}
        ${fabricCraft.selectedFabric.weftStretchPct !== null ? `<span class="chip">${escapeHtml(isEn ? `Weft ${fabricCraft.selectedFabric.weftStretchPct}%` : `纬向弹力 ${fabricCraft.selectedFabric.weftStretchPct}%`)}</span>` : ""}
        ${fabricCraft.selectedFabric.warpStretchPct !== null ? `<span class="chip">${escapeHtml(isEn ? `Warp ${fabricCraft.selectedFabric.warpStretchPct}%` : `经向弹力 ${fabricCraft.selectedFabric.warpStretchPct}%`)}</span>` : ""}
      </div>`
    : "";

  const cells = fabricCraft.specRows.map(([k, v]) => {
    const dot = v === fabricCraft.baseColorHex ? colorChip : "";
    return `<div class="spec-cell"><div class="spec-k">${escapeHtml(k)}</div><div class="spec-v">${dot}${escapeHtml(v)}</div></div>`;
  }).join("");

  const craftChips = fabricCraft.localCrafts.length > 0
    ? `<div class="chip-row">${fabricCraft.localCrafts.map((c) => `<span class="chip">${escapeHtml(c.label)}</span>`).join("")}</div>`
    : "";

  const dialChips = fabricCraft.parametricDials.length > 0
    ? `<div class="chip-row">${fabricCraft.parametricDials.map((d) =>
        `<span class="chip">${escapeHtml(d.label)}: ${escapeHtml(`${d.valueCm} cm`)}${d.baselineCm !== null ? ` (${escapeHtml(isEn ? "base" : "基准")} ${escapeHtml(`${d.baselineCm} cm`)})` : ""}</span>`,
      ).join("")}</div>`
    : "";

  const drapeChips = fabricCraft.drapeCompare.length > 0
    ? `<div class="chip-row">${fabricCraft.drapeCompare.map((e) =>
        `<span class="chip">${escapeHtml(e.label)}${e.grainDeg !== null ? ` ${escapeHtml(`${e.grainDeg}°`)}` : ""}${e.hemWidthCm !== null ? ` · ${escapeHtml(isEn ? "hem" : "摆宽")} ${escapeHtml(`${e.hemWidthCm} cm`)}` : ""}${e.foldCount !== null ? ` · ${escapeHtml(isEn ? "folds" : "褶数")} ${escapeHtml(String(e.foldCount))}` : ""}</span>`,
      ).join("")}</div>`
    : "";

  const localChecksHtml = fabricCraft.localChecks.length > 0
    ? `<div class="table-wrap"><table>
        <thead><tr>
          <th>${escapeHtml(isEn ? "Zone" : "部位")}</th>
          <th>${escapeHtml(isEn ? "Ratio" : "倍率")}</th>
          <th>${escapeHtml(isEn ? "Finished edge" : "成品边")}</th>
          <th>${escapeHtml(isEn ? "Paired edge" : "配对边")}</th>
          <th>${escapeHtml(isEn ? "Status" : "状态")}</th>
        </tr></thead>
        <tbody>${fabricCraft.localChecks.map((c) => `<tr>
          <td>${escapeHtml(c.zone)}</td>
          <td>${escapeHtml(c.ratio ?? "—")}</td>
          <td>${escapeHtml(c.finishedEdgeCm !== null ? `${c.finishedEdgeCm} cm` : "—")}</td>
          <td>${escapeHtml(c.pairedEdgeCm !== null ? `${c.pairedEdgeCm} cm` : "—")}</td>
          <td>${escapeHtml(lookupLabel(LOCAL_CHECK_STATUS_LABELS, c.status, isEn) || "—")}</td>
        </tr>`).join("")}</tbody>
      </table></div>`
    : "";

  return `<div class="surface">
    ${fabricHeader}
    <div class="spec-list">${cells || (!fabricHeader && !craftChips && !dialChips && !drapeChips && !localChecksHtml ? '<div class="empty-note">' + (isEn ? "Pending" : "待指定") + '</div>' : "")}</div>
    ${craftChips}
    ${dialChips}
    ${drapeChips}
    ${localChecksHtml}
  </div>`;
}

function renderHistorySection(report, isEn) {
  const labelById = new Map(report.items.map((item) => [item.id, item.label]));
  if (report.history.length === 0) {
    return `<div class="surface"><div class="empty-note">${escapeHtml(isEn ? "No revisions recorded yet." : "暂无修订记录。")}</div></div>`;
  }
  const rows = report.history.map((entry) => {
    const st = historyStatusMeta(entry.status, isEn);
    const displayLabel = labelById.get(entry.id) || (entry.id==="lock" ? (isEn?"Design":"设计") : entry.id==="profile" ? (isEn?"Category":"品类") : entry.id);
    const value = entry.id === "profile" ? String(entry.value ?? "").split(" / ").map(k=>lookupLabel(PROFILE_LABELS,k,isEn)).join(" · ") : entry.value;
    return `<tr>
      <td>${escapeHtml(entry.at || "—")}</td>
      <td>${escapeHtml(displayLabel)}</td>
      <td><span class="status-dot tone-${st.tone}">${escapeHtml(st.label)}</span></td>
      <td>${escapeHtml(value ?? "—")}</td>
      <td>${escapeHtml(entry.note || "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="surface table-wrap"><table>
    <thead><tr>
      <th>${escapeHtml(isEn ? "Time" : "时间")}</th>
      <th>${escapeHtml(isEn ? "Item" : "项目")}</th>
      <th>${escapeHtml(isEn ? "Status" : "状态")}</th>
      <th>${escapeHtml(isEn ? "Value" : "取值")}</th>
      <th>${escapeHtml(isEn ? "Note" : "说明")}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderIntentItemCard(item, isEn) {
  const st = statusMeta(item.status, isEn);
  const badgeClass = item.kind === "visual" ? "num-badge visual" : "num-badge";
  const kindLabel = item.kind === "size" ? (isEn ? "Size" : "尺寸") : (isEn ? "Visual" : "视觉");
  const zoneLabel = lookupLabel(ZONE_LABELS, item.zone, isEn);
  const valText = formatMeasurement(item, isEn);
  const evidenceHtml = renderEvidenceLink(item, isEn);
  return `<article class="item-card" id="item-${escapeHtml(item.id)}" data-item-id="${escapeHtml(item.id)}" data-intent-index="${escapeHtml(String(item.index))}" data-status="${escapeHtml(item.status)}">
    <div class="item-head">
      <div class="item-title">
        <span class="${badgeClass}">${escapeHtml(String(item.index))}</span>
        <span>${escapeHtml(item.label)}</span>
      </div>
      <span class="status-dot tone-${st.tone}">${escapeHtml(st.label)}</span>
    </div>
    <div class="item-val">${escapeHtml(valText)}</div>
    <div class="item-meta">${escapeHtml(kindLabel)} · ${escapeHtml(zoneLabel)}${item.source ? ` · ${escapeHtml(item.source)}` : ""}</div>
    ${item.method ? `<div class="item-row"><span class="item-label">${escapeHtml(isEn ? "Direction" : "量法方向")}</span>${escapeHtml(item.method)}</div>` : ""}
    ${item.reason ? `<div class="item-row"><span class="item-label">${escapeHtml(isEn ? "Reason" : "依据 / 缺口")}</span>${escapeHtml(item.reason)}</div>` : ""}
    ${item.action && item.action !== item.method ? `<div class="item-row"><span class="item-label">${escapeHtml(isEn ? "Action" : "处理要求")}</span>${escapeHtml(item.action)}</div>` : ""}
    ${item.note ? `<div class="item-row"><span class="item-label">${escapeHtml(isEn ? "Note" : "备注")}</span>${escapeHtml(item.note)}</div>` : ""}
    ${evidenceHtml}
  </article>`;
}

export function buildDesignerViewHtml({ garment, report, imageEntries, fabricCraft, createdAt, draft }) {
  const isEn = report.locale === "en";
  const dateStr = new Date(createdAt).toLocaleDateString(isEn ? "en-US" : "zh-CN");
  const categoryLabel = lookupLabel(PROFILE_LABELS, report.profile.category, isEn);
  const sleeveLabel = lookupLabel(PROFILE_LABELS, report.profile.sleeve, isEn);
  const openItems = report.items.filter((item) => !item.confirmed);
  const confirmedItems = report.items.filter((item) => item.confirmed);

  const statusTone = report.canIssueFinal && !draft ? "pass" : "warn";
  const statusText = report.canIssueFinal && !draft
    ? (isEn ? "Locked for Handoff" : "意图已锁定 · 可签发")
    : (isEn
        ? `Draft · ${openItems.length} Open`
        : `草稿 · ${openItems.length} 项待核`);

  const bannerText = report.canIssueFinal && !draft
    ? (isEn
        ? `All ${report.confirmed} items are confirmed and locked for sample-maker handoff.`
        : `全部 ${report.confirmed} 项尺寸与视觉依据已确认并锁定，可供车版师直接照图做样。`)
    : (isEn
        ? `${openItems.length} open or unconfirmed item(s) retained in this draft. Final handoff stays blocked until every item is confirmed and locked.`
        : `当前为草稿视图，保留 ${openItems.length} 项未知或待核项。未全部确认并锁定前不可签发定稿。`);

  return `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${INTENT_VIEW_CSP}" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(isEn ? `Designer View · ${garment.title || "Garment"}` : `设计师视图 · ${garment.title || "Garment"}`)}</title>
<style>${renderStyles()}</style>
</head>
<body>
  <main class="wrap">
    <header class="topbar">
      <div class="topbar-main">
        <h1>${escapeHtml(garment.title || "Garment")}</h1>
        <span class="status-dot tone-${statusTone}">${escapeHtml(statusText)}</span>
        <p class="meta">${escapeHtml(`${categoryLabel} · ${sleeveLabel} · ${dateStr}`)}</p>
      </div>
      <nav class="nav" aria-label="${escapeHtml(isEn ? "Handoff views" : "交接视图导航")}">
        <a class="pill-link" href="gallery.html">${escapeHtml(isEn ? "Gallery" : "图包画廊")}</a>
        <a class="pill-link active" href="designer.html">${escapeHtml(isEn ? "Designer View" : "设计师视图")}</a>
        <a class="pill-link" href="sample-maker.html">${escapeHtml(isEn ? "Sample-Maker View" : "车版师视图")}</a>
      </nav>
    </header>

    <div class="notice ${report.canIssueFinal && !draft ? "locked" : ""}">${escapeHtml(bannerText)}</div>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Reference Visuals" : "款式与细节参考")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${imageEntries.filter(isVerifiedPackImage).length} plates` : `${imageEntries.filter(isVerifiedPackImage).length} 张参考图`)}</span>
      </div>
      ${renderReferenceGallery(imageEntries, isEn)}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Open Decisions & Unknowns" : "待核对")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${openItems.length} pending` : `${openItems.length} 项待核`)}</span>
      </div>
      ${openItems.length > 0
        ? `<div class="items-grid">${openItems.map((item) => renderIntentItemCard(item, isEn)).join("\n")}</div>`
        : `<div class="surface"><div class="empty-note">${escapeHtml(isEn ? "No open items remain." : "当前无未决项。")}</div></div>`}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Confirmed Intent & Evidence" : "已确认尺寸与视觉依据")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${confirmedItems.length} confirmed` : `${confirmedItems.length} 项已确认`)}</span>
      </div>
      ${confirmedItems.length > 0
        ? `<div class="items-grid">${confirmedItems.map((item) => renderIntentItemCard(item, isEn)).join("\n")}</div>`
        : `<div class="surface"><div class="empty-note">${escapeHtml(isEn ? "No confirmed items yet." : "暂无已确认项。")}</div></div>`}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Fabric & craft references" : "面料与工艺参考")}</h2>
      </div>
      ${renderFabricAndCraftSection(fabricCraft, isEn)}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Revision History" : "修订记录")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${report.history.length} records` : `${report.history.length} 条记录`)}</span>
      </div>
      ${renderHistorySection(report, isEn)}
    </section>
  </main>
</body>
</html>`;
}

export function buildSampleMakerViewHtml({ garment, report, drawingSvg, imageEntries, fabricCraft, createdAt, draft }) {
  const isEn = report.locale === "en";
  const dateStr = new Date(createdAt).toLocaleDateString(isEn ? "en-US" : "zh-CN");
  const categoryLabel = lookupLabel(PROFILE_LABELS, report.profile.category, isEn);
  const sleeveLabel = lookupLabel(PROFILE_LABELS, report.profile.sleeve, isEn);
  const sizeItems = report.items.filter((item) => item.kind === "size");
  const visualItems = report.items.filter((item) => item.kind === "visual");
  const openItems = report.items.filter((item) => !item.confirmed);

  const statusTone = report.canIssueFinal && !draft ? "pass" : "warn";
  const statusText = report.canIssueFinal && !draft
    ? (isEn ? "Locked for Sampling" : "已锁定 · 可照图做样")
    : (isEn
        ? `Draft Preview · ${openItems.length} Unconfirmed`
        : `草稿预览 · ${openItems.length} 项未确认`);

  const bannerText = report.canIssueFinal && !draft
    ? (isEn
        ? `Match the numbered measurements to the diagram. Check visual decisions against the references below.`
        : `请按编号核对尺寸与量法。视觉要求见下方参考图。`)
    : (isEn
        ? `Draft only: ${openItems.length} item(s) remain unconfirmed. Do not treat pending values as final; confirm open items with the designer first.`
        : `当前为草稿包，仍有 ${openItems.length} 项未确认。待核项不可默认按定稿执行，做样前请先与设计师确认。`);

  const sizeTableRows = sizeItems.length > 0
    ? sizeItems.map((item) => {
        const st = statusMeta(item.status, isEn);
        const zoneLabel = lookupLabel(ZONE_LABELS, item.zone, isEn);
        const valueText = formatMeasurement(item, isEn);
        const detailNotes = [
          item.source,
          item.note,
          !item.confirmed ? item.reason : "",
          !item.confirmed && item.method !== item.action ? item.action : "",
        ].filter(Boolean).join(" · ");
        return `<tr id="measure-${escapeHtml(String(item.index))}" data-item-id="${escapeHtml(item.id)}" data-intent-index="${escapeHtml(String(item.index))}" data-zone="${escapeHtml(item.zone)}" data-status="${escapeHtml(item.status)}">
          <td><span class="num-badge">${escapeHtml(String(item.index))}</span></td>
          <td><strong>${escapeHtml(item.label)}</strong><div class="item-meta">${escapeHtml(zoneLabel)}</div></td>
          <td><strong>${escapeHtml(valueText)}</strong></td>
          <td>${escapeHtml(item.method || (isEn ? "Follow reference diagram" : "按图示位置平量"))}</td>
          <td>
            <span class="status-dot tone-${st.tone}">${escapeHtml(st.label)}</span>
            ${detailNotes ? `<div class="item-meta">${escapeHtml(detailNotes)}</div>` : ""}
          </td>
          <td>${renderEvidenceLink(item, isEn) || "—"}</td>
        </tr>`;
      }).join("\n")
    : `<tr><td colspan="6" class="empty-note">${escapeHtml(isEn ? "No size points recorded." : "暂无尺寸点记录。")}</td></tr>`;

  const drawingBlock = drawingSvg
    ? `<div class="drawing-stage" aria-label="${escapeHtml(isEn ? "Numbered garment dimension diagram" : "成衣编号尺寸示意图")}">${drawingSvg}</div>`
    : `<div class="empty-note">${escapeHtml(isEn ? "Dimension diagram unavailable." : "尺寸示意图暂不可用。")}</div>`;

  return `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${INTENT_VIEW_CSP}" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(isEn ? `Sample-Maker View · ${garment.title || "Garment"}` : `车版师视图 · ${garment.title || "Garment"}`)}</title>
<style>${renderStyles()}</style>
</head>
<body>
  <main class="wrap">
    <header class="topbar">
      <div class="topbar-main">
        <h1>${escapeHtml(garment.title || "Garment")}</h1>
        <span class="status-dot tone-${statusTone}">${escapeHtml(statusText)}</span>
        <p class="meta">${escapeHtml(`${categoryLabel} · ${sleeveLabel} · ${dateStr}`)}</p>
      </div>
      <nav class="nav" aria-label="${escapeHtml(isEn ? "Handoff views" : "交接视图导航")}">
        <a class="pill-link" href="gallery.html">${escapeHtml(isEn ? "Gallery" : "图包画廊")}</a>
        <a class="pill-link" href="designer.html">${escapeHtml(isEn ? "Designer View" : "设计师视图")}</a>
        <a class="pill-link active" href="sample-maker.html">${escapeHtml(isEn ? "Sample-Maker View" : "车版师视图")}</a>
      </nav>
    </header>

    <div class="notice ${report.canIssueFinal && !draft ? "locked" : ""}">${escapeHtml(bannerText)}</div>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Numbered Dimension Diagram & Measuring Directions" : "关键尺寸与量法")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${sizeItems.length} size points` : `${sizeItems.length} 个尺寸点`)}</span>
      </div>
      <div class="split-workbench">
        <div class="surface">
          ${drawingBlock}
          <div class="drawing-foot">
            <span>${escapeHtml(isEn ? "Numbers match the measurement table" : "编号对应尺寸表")}</span>
            <span>${escapeHtml(`${categoryLabel} · ${sleeveLabel}`)}</span>
          </div>
        </div>
        <div class="surface table-wrap">
          <table>
            <thead><tr>
              <th>#</th>
              <th>${escapeHtml(isEn ? "Point" : "部位")}</th>
              <th>${escapeHtml(isEn ? "Target" : "目标尺寸")}</th>
              <th>${escapeHtml(isEn ? "Measuring Direction" : "量法与方向说明")}</th>
              <th>${escapeHtml(isEn ? "Status & Source" : "确认 / 来源")}</th>
              <th>${escapeHtml(isEn ? "Evidence" : "证据附图")}</th>
            </tr></thead>
            <tbody>${sizeTableRows}</tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Reference Photos & Detail Evidence" : "款式与细节参考")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${imageEntries.filter(isVerifiedPackImage).length} plates` : `${imageEntries.filter(isVerifiedPackImage).length} 张参考图`)}</span>
      </div>
      ${renderReferenceGallery(imageEntries, isEn)}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Visual Construction Points & Open Items" : "视觉结构核对与未决项")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${visualItems.length} visual · ${openItems.length} open` : `${visualItems.length} 项视觉 · ${openItems.length} 项未决`)}</span>
      </div>
      ${visualItems.length > 0
        ? `<div class="items-grid">${visualItems.map((item) => renderIntentItemCard(item, isEn)).join("\n")}</div>`
        : `<div class="surface"><div class="empty-note">${escapeHtml(isEn ? "No separate visual callouts recorded." : "无额外视觉标注项。")}</div></div>`}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Fabric & craft references" : "面料与工艺参考")}</h2>
      </div>
      ${renderFabricAndCraftSection(fabricCraft, isEn)}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(isEn ? "Revision History" : "修订记录")}</h2>
        <span class="section-sub">${escapeHtml(isEn ? `${report.history.length} records` : `${report.history.length} 条记录`)}</span>
      </div>
      ${renderHistorySection(report, isEn)}
    </section>
  </main>
</body>
</html>`;
}

export function buildIntentBrief(garment, report, draft) {
  const en = report.locale === "en";
  const line = value => String(value ?? "").replace(/[\r\n]+/g," ").trim();
  const type = [report.profile.category,report.profile.sleeve].map(k=>lookupLabel(PROFILE_LABELS,k,en)).join(" · ");
  const list = [...report.items].sort((a,b) => Number(a.confirmed)-Number(b.confirmed));
  return [
    "# " + line(garment.title) + " · " + type,
    draft ? (en ? "Design draft. Confirm with the designer before sampling." : "设计草稿。做样前请核对设计师确认记录。")
          : (en ? "Approved handoff" : "已签核交付"),
    (en ? "Open items · " : "待核对 · ") + report.pending,
    "",
    ...list.map(i => "- " + i.index + ". " + [i.label,statusMeta(i.status,en).label,
      i.value != null ? formatMeasurement(i,en) : "",i.method || (!i.confirmed ? i.action : ""),i.source,i.note]
      .filter(Boolean).map(line).join(" · ")),
  ].join("\n");
}

export async function buildDesignIntentArtifacts({
  packId,
  garment,
  report,
  imageEntries,
  createdAt,
  draft = false,
  intentDrawing,
}) {
  const renderer = typeof intentDrawing === "function" ? intentDrawing : renderDrawing;
  const drawingReport = toDrawingReport(report);
  const rawSvg = renderer(drawingReport, null, report.locale);
  const drawingSvg = sanitizeIntentDrawingSvg(rawSvg);
  const fabricCraft = extractFabricAndCraft(garment, imageEntries, report.locale, report);

  const references = imageEntries
    .filter(isVerifiedPackImage)
    .map(({ path, role, specRole, label, sha256, bytes }) => ({
      path,
      role,
      specRole,
      label,
      sha256,
      bytes,
    }));

  const jsonPayload = {
    schemaVersion: 1,
    packId,
    mode: draft ? "draft" : "final",
    locale: report.locale,
    createdAt: new Date(createdAt).toISOString(),
    createdAtMs: createdAt,
    garment: {
      id: garment.id || "garment",
      title: garment.title || "Untitled Garment",
      sizeBase: garment.garmentSpec?.measurements?.baseSize || garment.sizeBase || null,
      humanApproved: garment.humanApproved === true,
    },
    profile: report.profile,
    summary: {
      total: report.total,
      confirmed: report.confirmed,
      pending: report.pending,
      unresolved: report.unresolved,
      ready: report.ready,
      locked: report.locked,
      canIssueFinal: !draft && report.canIssueFinal,
    },
    items: report.items.map((item) => ({
      index: item.index,
      sizeIndex: item.sizeIndex,
      id: item.id,
      kind: item.kind,
      label: item.label,
      zone: item.zone,
      status: item.status,
      ...(item.value !== null ? { value: item.value } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
      ...(item.method ? { method: item.method } : {}),
      ...(item.source ? { source: item.source } : {}),
      ...(item.reason ? { reason: item.reason } : {}),
      ...(item.action ? { action: item.action } : {}),
      ...(item.note ? { note: item.note } : {}),
      ...(item.evidence ? { evidence: item.evidence, evidenceSha256: item.evidenceMeta?.sha256 } : {}),
    })),
    fabricAndCraft: fabricCraft,
    references,
    history: report.history,
  };

  const designerHtml = buildDesignerViewHtml({
    garment,
    report,
    imageEntries,
    fabricCraft,
    createdAt,
    draft,
  });

  const sampleMakerHtml = buildSampleMakerViewHtml({
    garment,
    report,
    drawingSvg,
    imageEntries,
    fabricCraft,
    createdAt,
    draft,
  });

  return {
    designIntentJson: `${JSON.stringify(jsonPayload, null, 2)}\n`,
    designerHtml,
    sampleMakerHtml,
    summary: {
      total: report.total,
      confirmed: report.confirmed,
      pending: report.pending,
      unresolved: report.unresolved,
      ready: report.ready,
      locked: report.locked,
      profile: report.profile,
      files: ["designer.html", "sample-maker.html", "design-intent.json"],
    },
  };
}
