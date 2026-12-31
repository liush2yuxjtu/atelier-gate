const W = 300;
const CX = 150;

const CATEGORIES = new Set(["dress", "top", "shirt", "skirt", "pants", "outerwear", "jumpsuit"]);
const SLEEVES = new Set(["none", "regular", "puff", "flare"]);
const STATUSES = new Set(["confirmed", "missing", "suggested", "occluded", "stale", "deferred"]);
const SIZE_IDS = new Set([
  "length", "chest", "waist", "hip", "shoulder", "neckDepth", "neckWidth",
  "sleeveLength", "bicep", "cuff", "puffHeight", "hem", "backDepth",
  "rise", "inseam", "thigh", "knee", "armhole", "waistHeight", "slitLength",
]);
const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';

const STATUS_STYLE = {
  confirmed: { stroke: "#171614", badgeFill: "#FFFFFF", badgeStroke: "#0F7B4F", text: "#0F7B4F", dash: "" },
  missing: { stroke: "#D9381E", badgeFill: "#FEF2F0", badgeStroke: "#D9381E", text: "#B92B15", dash: "3.2 2.2" },
  suggested: { stroke: "#2563EB", badgeFill: "#EFF6FF", badgeStroke: "#2563EB", text: "#1D4ED8", dash: "3.5 2" },
  occluded: { stroke: "#B4690E", badgeFill: "#FFFBEB", badgeStroke: "#B4690E", text: "#92400E", dash: "2 2.2" },
  stale: { stroke: "#B4690E", badgeFill: "#FFFBEB", badgeStroke: "#B4690E", text: "#92400E", dash: "4 2" },
  deferred: { stroke: "#78756E", badgeFill: "#F5F4F0", badgeStroke: "#A8A49B", text: "#5C5B57", dash: "1.6 2.4" },
};

const ACTIVE_COLOR = "#D9381E";
const INK = "#171614";
const SEAM = "#8E8A82";
const GARMENT_FILL = "#FAF8F4";
const BACK_NECK_FILL = "#EDE9E0";

const LABELS = {
  "zh-CN": {
    category: {
      dress: "连衣裙",
      top: "上衣",
      shirt: "衬衫",
      skirt: "半身裙",
      pants: "长裤",
      outerwear: "外套",
      jumpsuit: "连体裤",
    },
    status: {
      confirmed: "已确认",
      missing: "待补全",
      suggested: "建议值",
      occluded: "局部遮挡",
      stale: "待复核",
      deferred: "暂缓",
    },
    item: {
      length: "衣长",
      chest: "胸围",
      waist: "腰围",
      hip: "臀围",
      shoulder: "肩宽",
      neckDepth: "前领深",
      neckWidth: "领宽",
      sleeveLength: "袖长",
      bicep: "袖肥",
      cuff: "袖口",
      puffHeight: "袖山抬高",
      hem: "下摆",
      backDepth: "后领深",
      rise: "立裆",
      inseam: "内长",
      thigh: "大腿围",
      knee: "膝围",
      armhole: "袖窿",
      waistHeight: "腰节高",
      slitLength: "开衩长",
      front: "正面整体",
      back: "背面结构",
      side: "侧面轮廓",
      silhouette: "廓形",
      neckline: "领型",
      sleeveShape: "袖型",
      waistShape: "腰型",
      hemMotion: "下摆动势",
      fabric: "面料质感",
      drape: "悬垂感",
      closure: "门襟闭合",
      lining: "里布内衬",
      finish: "工艺收边",
      detail: "局部细节",
      color: "色彩配色",
    },
    aria: (cat) => `${cat}尺寸量法与视觉部位示意图`,
  },
  en: {
    category: {
      dress: "Dress",
      top: "Top",
      shirt: "Shirt",
      skirt: "Skirt",
      pants: "Pants",
      outerwear: "Outerwear",
      jumpsuit: "Jumpsuit",
    },
    status: {
      confirmed: "Confirmed",
      missing: "Missing",
      suggested: "Suggested",
      occluded: "Occluded",
      stale: "Needs review",
      deferred: "Deferred",
    },
    item: {
      length: "Length",
      chest: "Chest",
      waist: "Waist",
      hip: "Hip",
      shoulder: "Shoulder",
      neckDepth: "Front neck drop",
      neckWidth: "Neck width",
      sleeveLength: "Sleeve length",
      bicep: "Bicep",
      cuff: "Cuff",
      puffHeight: "Puff crown height",
      hem: "Hem",
      backDepth: "Back neck drop",
      rise: "Rise",
      inseam: "Inseam",
      thigh: "Thigh",
      knee: "Knee",
      armhole: "Armhole",
      waistHeight: "Waist height",
      slitLength: "Slit length",
      front: "Front view",
      back: "Back view",
      side: "Side profile",
      silhouette: "Silhouette",
      neckline: "Neckline",
      sleeveShape: "Sleeve shape",
      waistShape: "Waist shape",
      hemMotion: "Hem motion",
      fabric: "Fabric",
      drape: "Drape",
      closure: "Closure",
      lining: "Lining",
      finish: "Edge finish",
      detail: "Detail",
      color: "Color",
    },
    aria: (cat) => `${cat} measurement and visual zone schematic`,
  },
};

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function n(v) {
  return Number.isFinite(v) ? Number(v.toFixed(2)) : 0;
}

function mx(x) {
  return 2 * CX - x;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function resolveLang(locale) {
  return typeof locale === "string" && /^en\b/i.test(locale.trim()) ? "en" : "zh-CN";
}

function formatValue(value, unit) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    const u = typeof unit === "string" && unit.trim() ? ` ${unit.trim()}` : "";
    return `${value}${u}`;
  }
  if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim();
    const u = typeof unit === "string" && unit.trim() ? ` ${unit.trim()}` : "";
    return u && !trimmed.endsWith(unit.trim()) ? `${trimmed}${u}` : trimmed;
  }
  return "";
}

function normalizeReport(report, lang) {
  const dict = LABELS[lang];
  const rawProfile = report && typeof report === "object" && report.profile && typeof report.profile === "object"
    ? report.profile
    : {};
  const category = CATEGORIES.has(rawProfile.category) ? rawProfile.category : "top";
  const rawSleeve = SLEEVES.has(rawProfile.sleeve) ? rawProfile.sleeve : "regular";
  const hasUpper = category !== "skirt" && category !== "pants";
  const sleeve = hasUpper ? rawSleeve : "none";

  const rawItems = report && typeof report === "object" && Array.isArray(report.items) ? report.items : [];
  const items = [];
  for (let i = 0; i < rawItems.length; i++) {
    const entry = rawItems[i];
    if (!entry || typeof entry !== "object") continue;
    const id = typeof entry.id === "string" ? entry.id : String(entry.id ?? "");
    const kind = entry.kind === "visual" ? "visual" : "size";
    const zone = typeof entry.zone === "string" ? entry.zone.trim().toLowerCase() : "";
    const label =
      typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : dict.item[id] || id || `#${i + 1}`;
    const status = STATUSES.has(entry.status) ? entry.status : "missing";
    items.push({
      index: i + 1,
      id,
      kind,
      zone,
      label,
      status,
      formattedValue: formatValue(entry.value, entry.unit),
    });
  }

  return { category, sleeve, hasUpper, items };
}

function buildGeometry(category, sleeve) {
  const isTall = category === "dress" || category === "outerwear" || category === "pants" || category === "jumpsuit";
  const height = isTall ? 360 : 310;

  if (category === "skirt") {
    const waistY = 50;
    const waistbandBotY = 65;
    const hipY = 122;
    const hemY = 250;
    const waistHW = 44;
    const hipHW = 62;
    const hemHW = 78;
    const bodyPath = [
      `M ${n(CX - waistHW)} ${waistY}`,
      `L ${n(CX + waistHW)} ${waistY}`,
      `L ${n(CX + waistHW + 2)} ${waistbandBotY}`,
      `C ${n(CX + hipHW - 4)} ${n(waistbandBotY + 22)} ${n(CX + hipHW)} ${n(hipY - 12)} ${n(CX + hipHW + 3)} ${hipY}`,
      `L ${n(CX + hemHW)} ${hemY}`,
      `Q ${CX} ${n(hemY + 8)} ${n(CX - hemHW)} ${hemY}`,
      `L ${n(CX - hipHW - 3)} ${hipY}`,
      `C ${n(CX - hipHW)} ${n(hipY - 12)} ${n(CX - hipHW + 4)} ${n(waistbandBotY + 22)} ${n(CX - waistHW - 2)} ${waistbandBotY}`,
      "Z",
    ].join(" ");
    const details = [
      `<line x1="${n(CX - waistHW - 2)}" y1="${waistbandBotY}" x2="${n(CX + waistHW + 2)}" y2="${waistbandBotY}" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<line x1="${n(CX - 18)}" y1="${waistbandBotY}" x2="${n(CX - 16)}" y2="${n(waistbandBotY + 30)}" stroke="${SEAM}" stroke-width="0.7"/>`,
      `<line x1="${n(CX + 18)}" y1="${waistbandBotY}" x2="${n(CX + 16)}" y2="${n(waistbandBotY + 30)}" stroke="${SEAM}" stroke-width="0.7"/>`,
      `<path d="M ${n(CX - hemHW + 2)} ${n(hemY - 7)} Q ${CX} ${n(hemY + 1)} ${n(CX + hemHW - 2)} ${n(hemY - 7)}" fill="none" stroke="${SEAM}" stroke-width="0.65" stroke-dasharray="2.5 2"/>`,
    ];
    return {
      width: W,
      height,
      hasUpper: false,
      hasLegs: false,
      sleeve: "none",
      topY: waistY,
      hpsY: waistY,
      neckHW: 22,
      frontNeckY: waistY + 15,
      backNeckY: waistY + 8,
      shoulderX: CX + waistHW,
      shoulderY: waistY,
      armholeX: CX + waistHW + 2,
      armholeY: waistbandBotY + 12,
      chestY: waistbandBotY + 18,
      chestHW: waistHW + 6,
      waistY,
      waistbandBotY,
      waistHW,
      hipY,
      hipHW,
      crotchY: hipY + 18,
      thighY: hipY + 40,
      kneeY: hemY - 46,
      hemY,
      hemHW,
      legInnerX: CX + 14,
      legOuterX: CX + hemHW,
      thighInnerX: CX + 8,
      thighOuterX: CX + hipHW + 5,
      kneeInnerX: CX + 12,
      kneeOuterX: CX + hemHW - 6,
      slitTopY: hemY - 48,
      slitX: CX + hemHW - 4,
      bodyPath,
      backNeckPath: "",
      sleevePaths: [],
      sleeveDetails: [],
      details,
      silhouettePaths: [bodyPath],
      sleeveGeom: null,
      leftEdge: CX - hemHW,
      rightEdge: CX + hemHW,
    };
  }

  if (category === "pants") {
    const waistY = 42;
    const waistbandBotY = 57;
    const hipY = 106;
    const crotchY = 132;
    const thighY = 154;
    const kneeY = 220;
    const hemY = 298;
    const waistHW = 46;
    const hipHW = 58;
    const thighOuter = CX + 56;
    const thighInner = CX + 5;
    const kneeOuter = CX + 49;
    const kneeInner = CX + 11;
    const legOuter = CX + 46;
    const legInner = CX + 14;
    const bodyPath = [
      `M ${n(CX - waistHW)} ${waistY}`,
      `L ${n(CX + waistHW)} ${waistY}`,
      `L ${n(CX + waistHW + 2)} ${waistbandBotY}`,
      `C ${n(CX + hipHW)} ${n(waistbandBotY + 16)} ${n(CX + hipHW)} ${n(hipY - 12)} ${n(CX + hipHW)} ${hipY}`,
      `C ${n(CX + hipHW)} ${n(hipY + 22)} ${n(thighOuter)} ${n(thighY - 10)} ${n(thighOuter)} ${thighY}`,
      `L ${n(kneeOuter)} ${kneeY}`,
      `L ${n(legOuter)} ${hemY}`,
      `L ${n(legInner)} ${hemY}`,
      `L ${n(kneeInner)} ${kneeY}`,
      `C ${n(thighInner + 3)} ${n(thighY + 12)} ${n(thighInner)} ${n(crotchY + 14)} ${CX} ${crotchY}`,
      `C ${n(mx(thighInner))} ${n(crotchY + 14)} ${n(mx(thighInner + 3))} ${n(thighY + 12)} ${n(mx(kneeInner))} ${kneeY}`,
      `L ${n(mx(legInner))} ${hemY}`,
      `L ${n(mx(legOuter))} ${hemY}`,
      `L ${n(mx(kneeOuter))} ${kneeY}`,
      `L ${n(mx(thighOuter))} ${thighY}`,
      `C ${n(mx(thighOuter))} ${n(thighY - 10)} ${n(CX - hipHW)} ${n(hipY + 22)} ${n(CX - hipHW)} ${hipY}`,
      `C ${n(CX - hipHW)} ${n(hipY - 12)} ${n(CX - hipHW)} ${n(waistbandBotY + 16)} ${n(CX - waistHW - 2)} ${waistbandBotY}`,
      "Z",
    ].join(" ");
    const details = [
      `<line x1="${n(CX - waistHW - 2)}" y1="${waistbandBotY}" x2="${n(CX + waistHW + 2)}" y2="${waistbandBotY}" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<circle cx="${CX}" cy="${n(waistY + 7.5)}" r="2" fill="none" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<path d="M ${CX} ${waistbandBotY} L ${CX} ${n(crotchY - 4)} M ${n(CX + 7)} ${waistbandBotY} L ${n(CX + 7)} ${n(crotchY - 22)} Q ${n(CX + 7)} ${n(crotchY - 14)} ${CX} ${n(crotchY - 12)}" fill="none" stroke="${SEAM}" stroke-width="0.75"/>`,
      `<path d="M ${n(CX - waistHW + 6)} ${waistbandBotY} Q ${n(CX - waistHW - 1)} ${n(waistbandBotY + 26)} ${n(CX - hipHW + 3)} ${n(hipY - 8)}" fill="none" stroke="${SEAM}" stroke-width="0.7"/>`,
      `<path d="M ${n(CX + waistHW - 6)} ${waistbandBotY} Q ${n(CX + waistHW + 1)} ${n(waistbandBotY + 26)} ${n(CX + hipHW - 3)} ${n(hipY - 8)}" fill="none" stroke="${SEAM}" stroke-width="0.7"/>`,
      `<line x1="${n((legInner + legOuter) / 2)}" y1="${n(hipY + 6)}" x2="${n((legInner + legOuter) / 2)}" y2="${n(hemY - 10)}" stroke="${SEAM}" stroke-width="0.6" stroke-dasharray="3 3" opacity="0.75"/>`,
      `<line x1="${n(mx((legInner + legOuter) / 2))}" y1="${n(hipY + 6)}" x2="${n(mx((legInner + legOuter) / 2))}" y2="${n(hemY - 10)}" stroke="${SEAM}" stroke-width="0.6" stroke-dasharray="3 3" opacity="0.75"/>`,
    ];
    return {
      width: W,
      height,
      hasUpper: false,
      hasLegs: true,
      sleeve: "none",
      topY: waistY,
      hpsY: waistY,
      neckHW: 22,
      frontNeckY: waistY + 15,
      backNeckY: waistY + 8,
      shoulderX: CX + waistHW,
      shoulderY: waistY,
      armholeX: CX + waistHW,
      armholeY: waistbandBotY + 12,
      chestY: waistbandBotY + 18,
      chestHW: waistHW + 6,
      waistY,
      waistbandBotY,
      waistHW,
      hipY,
      hipHW,
      crotchY,
      thighY,
      kneeY,
      hemY,
      hemHW: (legOuter - legInner) / 2,
      legInnerX: legInner,
      legOuterX: legOuter,
      thighInnerX: thighInner,
      thighOuterX: thighOuter,
      kneeInnerX: kneeInner,
      kneeOuterX: kneeOuter,
      slitTopY: hemY - 34,
      slitX: legOuter,
      bodyPath,
      backNeckPath: "",
      sleevePaths: [],
      sleeveDetails: [],
      details,
      silhouettePaths: [bodyPath],
      sleeveGeom: null,
      leftEdge: CX - hipHW,
      rightEdge: CX + hipHW,
    };
  }

  const specs = {
    dress: {
      hpsY: 38, neckHW: 22, frontNeckY: 64, backNeckY: 46,
      shoulderHW: 46, shoulderY: 48, armholeHW: 40, armholeY: 102,
      chestY: 108, chestHW: 42, waistY: 154, waistHW: 34,
      hipY: 204, hipHW: 54, hemY: 296, hemHW: 74, sleeveLen: 112,
    },
    top: {
      hpsY: 44, neckHW: 24, frontNeckY: 68, backNeckY: 52,
      shoulderHW: 48, shoulderY: 54, armholeHW: 42, armholeY: 110,
      chestY: 118, chestHW: 44, waistY: 178, waistHW: 42,
      hipY: 224, hipHW: 45, hemY: 244, hemHW: 46, sleeveLen: 106,
    },
    shirt: {
      hpsY: 44, neckHW: 20, frontNeckY: 62, backNeckY: 50,
      shoulderHW: 48, shoulderY: 54, armholeHW: 42, armholeY: 110,
      chestY: 118, chestHW: 45, waistY: 178, waistHW: 43,
      hipY: 224, hipHW: 46, hemY: 246, hemHW: 47, sleeveLen: 110,
    },
    outerwear: {
      hpsY: 38, neckHW: 22, frontNeckY: 104, backNeckY: 46,
      shoulderHW: 52, shoulderY: 48, armholeHW: 45, armholeY: 108,
      chestY: 116, chestHW: 47, waistY: 166, waistHW: 44,
      hipY: 218, hipHW: 51, hemY: 282, hemHW: 54, sleeveLen: 124,
    },
    jumpsuit: {
      hpsY: 36, neckHW: 22, frontNeckY: 64, backNeckY: 44,
      shoulderHW: 45, shoulderY: 46, armholeHW: 39, armholeY: 98,
      chestY: 102, chestHW: 40, waistY: 144, waistHW: 36,
      hipY: 184, hipHW: 52, hemY: 300, hemHW: 16, sleeveLen: 104,
    },
  }[category];

  const sx = CX + specs.shoulderHW;
  const sy = specs.shoulderY;
  const ax = CX + specs.armholeHW;
  const ay = specs.armholeY;
  const hasLegs = category === "jumpsuit";

  let bodyPath;
  if (category === "jumpsuit") {
    const crotchY = 202;
    const thighOuter = CX + 50;
    const thighInner = CX + 5;
    const kneeOuter = CX + 45;
    const kneeInner = CX + 11;
    const legOuter = CX + 44;
    const legInner = CX + 14;
    bodyPath = [
      `M ${n(CX - specs.neckHW)} ${specs.hpsY}`,
      `Q ${CX} ${n(specs.frontNeckY + 6)} ${n(CX + specs.neckHW)} ${specs.hpsY}`,
      `L ${sx} ${sy}`,
      `C ${n(sx - 3)} ${n(sy + (ay - sy) * 0.45)} ${n(ax - 1)} ${n(ay - 8)} ${ax} ${ay}`,
      `L ${n(CX + specs.waistHW)} ${specs.waistY}`,
      `C ${n(CX + specs.hipHW)} ${n(specs.waistY + 14)} ${n(CX + specs.hipHW)} ${n(specs.hipY - 10)} ${n(CX + specs.hipHW)} ${specs.hipY}`,
      `L ${n(thighOuter)} 220`,
      `L ${n(kneeOuter)} 258`,
      `L ${n(legOuter)} ${specs.hemY}`,
      `L ${n(legInner)} ${specs.hemY}`,
      `L ${n(kneeInner)} 258`,
      `C ${n(thighInner + 3)} 228 ${n(thighInner)} ${n(crotchY + 12)} ${CX} ${crotchY}`,
      `C ${n(mx(thighInner))} ${n(crotchY + 12)} ${n(mx(thighInner + 3))} 228 ${n(mx(kneeInner))} 258`,
      `L ${n(mx(legInner))} ${specs.hemY}`,
      `L ${n(mx(legOuter))} ${specs.hemY}`,
      `L ${n(mx(kneeOuter))} 258`,
      `L ${n(mx(thighOuter))} 220`,
      `C ${n(CX - specs.hipHW)} ${n(specs.hipY - 10)} ${n(CX - specs.hipHW)} ${n(specs.waistY + 14)} ${n(CX - specs.waistHW)} ${specs.waistY}`,
      `L ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 3))} ${n(sy + (ay - sy) * 0.45)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
  } else if (category === "outerwear") {
    bodyPath = [
      `M ${n(CX - specs.neckHW)} ${specs.hpsY}`,
      `L ${CX} ${specs.frontNeckY}`,
      `L ${n(CX + specs.neckHW)} ${specs.hpsY}`,
      `L ${sx} ${sy}`,
      `C ${n(sx - 2)} ${n(sy + (ay - sy) * 0.48)} ${n(ax - 1)} ${n(ay - 8)} ${ax} ${ay}`,
      `C ${n(CX + specs.chestHW)} ${n(ay + 24)} ${n(CX + specs.waistHW)} ${n(specs.waistY - 12)} ${n(CX + specs.waistHW)} ${specs.waistY}`,
      `C ${n(CX + specs.waistHW + 2)} ${n(specs.waistY + 24)} ${n(CX + specs.hipHW)} ${n(specs.hipY - 12)} ${n(CX + specs.hipHW)} ${specs.hipY}`,
      `L ${n(CX + specs.hemHW)} ${specs.hemY}`,
      `L ${n(CX - specs.hemHW)} ${specs.hemY}`,
      `L ${n(CX - specs.hipHW)} ${specs.hipY}`,
      `C ${n(CX - specs.hipHW)} ${n(specs.hipY - 12)} ${n(CX - specs.waistHW - 2)} ${n(specs.waistY + 24)} ${n(CX - specs.waistHW)} ${specs.waistY}`,
      `C ${n(CX - specs.waistHW)} ${n(specs.waistY - 12)} ${n(CX - specs.chestHW)} ${n(ay + 24)} ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 2))} ${n(sy + (ay - sy) * 0.48)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
  } else if (category === "dress") {
    bodyPath = [
      `M ${n(CX - specs.neckHW)} ${specs.hpsY}`,
      `Q ${CX} ${n(specs.frontNeckY + 6)} ${n(CX + specs.neckHW)} ${specs.hpsY}`,
      `L ${sx} ${sy}`,
      `C ${n(sx - 4)} ${n(sy + (ay - sy) * 0.45)} ${n(ax - 1)} ${n(ay - 8)} ${ax} ${ay}`,
      `C ${n(CX + specs.chestHW)} ${n(ay + 18)} ${n(CX + specs.waistHW)} ${n(specs.waistY - 12)} ${n(CX + specs.waistHW)} ${specs.waistY}`,
      `C ${n(CX + specs.hipHW - 2)} ${n(specs.waistY + 22)} ${n(CX + specs.hipHW)} ${n(specs.hipY - 8)} ${n(CX + specs.hipHW + 2)} ${specs.hipY}`,
      `L ${n(CX + specs.hemHW)} ${specs.hemY}`,
      `Q ${CX} ${n(specs.hemY + 8)} ${n(CX - specs.hemHW)} ${specs.hemY}`,
      `L ${n(CX - specs.hipHW - 2)} ${specs.hipY}`,
      `C ${n(CX - specs.hipHW)} ${n(specs.hipY - 8)} ${n(CX - specs.hipHW + 2)} ${n(specs.waistY + 22)} ${n(CX - specs.waistHW)} ${specs.waistY}`,
      `C ${n(CX - specs.waistHW)} ${n(specs.waistY - 12)} ${n(CX - specs.chestHW)} ${n(ay + 18)} ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 4))} ${n(sy + (ay - sy) * 0.45)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
  } else {
    const hemDip = category === "shirt" ? 8 : 3;
    bodyPath = [
      `M ${n(CX - specs.neckHW)} ${specs.hpsY}`,
      `Q ${CX} ${n(specs.frontNeckY + 5)} ${n(CX + specs.neckHW)} ${specs.hpsY}`,
      `L ${sx} ${sy}`,
      `C ${n(sx - 4)} ${n(sy + (ay - sy) * 0.45)} ${n(ax - 1)} ${n(ay - 8)} ${ax} ${ay}`,
      `C ${n(CX + specs.chestHW)} ${n(ay + 24)} ${n(CX + specs.waistHW)} ${n(specs.waistY - 16)} ${n(CX + specs.waistHW)} ${specs.waistY}`,
      `L ${n(CX + specs.hemHW)} ${specs.hemY}`,
      `Q ${CX} ${n(specs.hemY + hemDip)} ${n(CX - specs.hemHW)} ${specs.hemY}`,
      `L ${n(CX - specs.waistHW)} ${specs.waistY}`,
      `C ${n(CX - specs.waistHW)} ${n(specs.waistY - 16)} ${n(CX - specs.chestHW)} ${n(ay + 24)} ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 4))} ${n(sy + (ay - sy) * 0.45)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
  }

  const backNeckPath =
    category === "outerwear"
      ? `M ${n(CX - specs.neckHW)} ${specs.hpsY} Q ${CX} ${n(specs.backNeckY + 3)} ${n(CX + specs.neckHW)} ${specs.hpsY} L ${CX} ${specs.frontNeckY} Z`
      : `M ${n(CX - specs.neckHW)} ${specs.hpsY} Q ${CX} ${n(specs.backNeckY + 3)} ${n(CX + specs.neckHW)} ${specs.hpsY} Q ${CX} ${n(specs.frontNeckY + 5)} ${n(CX - specs.neckHW)} ${specs.hpsY} Z`;

  const sleevePaths = [];
  const sleeveDetails = [];
  let sleeveGeom = null;
  let rightEdge = Math.max(sx, CX + specs.hemHW);

  if (sleeve === "regular") {
    const cOx = sx + 34;
    const cOy = sy + specs.sleeveLen;
    const cIx = sx + 15;
    const cIy = cOy + 6;
    const rPath = [
      `M ${sx} ${sy}`,
      `C ${n(sx + 10)} ${n(sy + 14)} ${n(sx + 20)} ${n(sy + 48)} ${cOx} ${cOy}`,
      `L ${cIx} ${cIy}`,
      `C ${n(ax + 12)} ${n(ay + 24)} ${n(ax + 6)} ${n(ay + 8)} ${ax} ${ay}`,
      `C ${n(ax - 1)} ${n(ay - 8)} ${n(sx - 3)} ${n(sy + (ay - sy) * 0.45)} ${sx} ${sy}`,
      "Z",
    ].join(" ");
    const lPath = [
      `M ${n(mx(sx))} ${sy}`,
      `C ${n(mx(sx + 10))} ${n(sy + 14)} ${n(mx(sx + 20))} ${n(sy + 48)} ${n(mx(cOx))} ${cOy}`,
      `L ${n(mx(cIx))} ${cIy}`,
      `C ${n(mx(ax + 12))} ${n(ay + 24)} ${n(mx(ax + 6))} ${n(ay + 8)} ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 3))} ${n(sy + (ay - sy) * 0.45)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
    sleevePaths.push(rPath, lPath);
    if (category === "shirt" || category === "outerwear") {
      sleeveDetails.push(
        `<line x1="${n(cOx - 2)}" y1="${n(cOy - 9)}" x2="${n(cIx - 1)}" y2="${n(cIy - 9)}" stroke="${SEAM}" stroke-width="0.75"/>`,
        `<line x1="${n(mx(cOx - 2))}" y1="${n(cOy - 9)}" x2="${n(mx(cIx - 1))}" y2="${n(cIy - 9)}" stroke="${SEAM}" stroke-width="0.75"/>`,
      );
    }
    sleeveGeom = {
      type: "regular",
      rPath,
      cuffOuter: { x: cOx, y: cOy },
      cuffInner: { x: cIx, y: cIy },
      bicepInner: { x: ax + 7, y: ay + 12 },
      bicepOuter: { x: sx + 22, y: ay + 2 },
      puffPeak: { x: sx + 4, y: sy - 2 },
    };
    rightEdge = Math.max(rightEdge, cOx);
  } else if (sleeve === "puff") {
    const peakX = sx + 12;
    const peakY = sy - 12;
    const bulgeX = sx + 42;
    const bulgeY = sy + 34;
    const cOx = sx + 28;
    const cOy = sy + 76;
    const cIx = sx + 8;
    const cIy = cOy + 4;
    const rPath = [
      `M ${sx} ${sy}`,
      `C ${n(sx + 2)} ${n(peakY - 2)} ${n(peakX + 16)} ${n(peakY - 2)} ${bulgeX} ${bulgeY}`,
      `C ${n(bulgeX + 4)} ${n(bulgeY + 22)} ${n(cOx + 5)} ${n(cOy - 10)} ${cOx} ${cOy}`,
      `L ${cIx} ${cIy}`,
      `C ${n(ax + 12)} ${n(ay + 12)} ${n(ax + 4)} ${n(ay + 4)} ${ax} ${ay}`,
      `C ${n(ax - 1)} ${n(ay - 8)} ${n(sx - 3)} ${n(sy + (ay - sy) * 0.45)} ${sx} ${sy}`,
      "Z",
    ].join(" ");
    const lPath = [
      `M ${n(mx(sx))} ${sy}`,
      `C ${n(mx(sx + 2))} ${n(peakY - 2)} ${n(mx(peakX + 16))} ${n(peakY - 2)} ${n(mx(bulgeX))} ${bulgeY}`,
      `C ${n(mx(bulgeX + 4))} ${n(bulgeY + 22)} ${n(mx(cOx + 5))} ${n(cOy - 10)} ${n(mx(cOx))} ${cOy}`,
      `L ${n(mx(cIx))} ${cIy}`,
      `C ${n(mx(ax + 12))} ${n(ay + 12)} ${n(mx(ax + 4))} ${n(ay + 4)} ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 3))} ${n(sy + (ay - sy) * 0.45)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
    sleevePaths.push(rPath, lPath);
    sleeveDetails.push(
      `<path d="M ${n(sx + 3)} ${n(sy + 1)} L ${n(sx + 9)} ${n(sy - 4)} M ${n(sx + 5)} ${n(sy + 7)} L ${n(sx + 13)} ${n(sy + 3)} M ${n(sx + 5)} ${n(sy + 14)} L ${n(sx + 13)} ${n(sy + 11)}" stroke="${SEAM}" stroke-width="0.7" stroke-linecap="round"/>`,
      `<path d="M ${n(mx(sx + 3))} ${n(sy + 1)} L ${n(mx(sx + 9))} ${n(sy - 4)} M ${n(mx(sx + 5))} ${n(sy + 7)} L ${n(mx(sx + 13))} ${n(sy + 3)} M ${n(mx(sx + 5))} ${n(sy + 14)} L ${n(mx(sx + 13))} ${n(sy + 11)}" stroke="${SEAM}" stroke-width="0.7" stroke-linecap="round"/>`,
      `<line x1="${n(cOx - 1)}" y1="${n(cOy - 6)}" x2="${n(cIx + 1)}" y2="${n(cIy - 6)}" stroke="${SEAM}" stroke-width="0.8"/>`,
      `<line x1="${n(mx(cOx - 1))}" y1="${n(cOy - 6)}" x2="${n(mx(cIx + 1))}" y2="${n(cIy - 6)}" stroke="${SEAM}" stroke-width="0.8"/>`,
    );
    sleeveGeom = {
      type: "puff",
      rPath,
      cuffOuter: { x: cOx, y: cOy },
      cuffInner: { x: cIx, y: cIy },
      bicepInner: { x: ax + 6, y: ay - 2 },
      bicepOuter: { x: bulgeX, y: bulgeY + 8 },
      puffPeak: { x: peakX, y: peakY },
    };
    rightEdge = Math.max(rightEdge, bulgeX);
  } else if (sleeve === "flare") {
    const cOx = sx + 50;
    const cOy = sy + specs.sleeveLen - 2;
    const cIx = sx + 6;
    const cIy = cOy + 12;
    const midOx = sx + 22;
    const midOy = sy + 52;
    const rPath = [
      `M ${sx} ${sy}`,
      `C ${n(sx + 10)} ${n(sy + 14)} ${n(midOx - 4)} ${n(midOy - 10)} ${midOx} ${midOy}`,
      `C ${n(midOx + 10)} ${n(midOy + 24)} ${n(cOx - 6)} ${n(cOy - 18)} ${cOx} ${cOy}`,
      `Q ${n((cOx + cIx) / 2 + 4)} ${n(cIy + 4)} ${cIx} ${cIy}`,
      `C ${n(ax + 12)} ${n(ay + 24)} ${n(ax + 4)} ${n(ay + 8)} ${ax} ${ay}`,
      `C ${n(ax - 1)} ${n(ay - 8)} ${n(sx - 3)} ${n(sy + (ay - sy) * 0.45)} ${sx} ${sy}`,
      "Z",
    ].join(" ");
    const lPath = [
      `M ${n(mx(sx))} ${sy}`,
      `C ${n(mx(sx + 10))} ${n(sy + 14)} ${n(mx(midOx - 4))} ${n(midOy - 10)} ${n(mx(midOx))} ${midOy}`,
      `C ${n(mx(midOx + 10))} ${n(midOy + 24)} ${n(mx(cOx - 6))} ${n(cOy - 18)} ${n(mx(cOx))} ${cOy}`,
      `Q ${n(mx((cOx + cIx) / 2 + 4))} ${n(cIy + 4)} ${n(mx(cIx))} ${cIy}`,
      `C ${n(mx(ax + 12))} ${n(ay + 24)} ${n(mx(ax + 4))} ${n(ay + 8)} ${n(mx(ax))} ${ay}`,
      `C ${n(mx(ax - 1))} ${n(ay - 8)} ${n(mx(sx - 3))} ${n(sy + (ay - sy) * 0.45)} ${n(mx(sx))} ${sy}`,
      "Z",
    ].join(" ");
    sleevePaths.push(rPath, lPath);
    sleeveDetails.push(
      `<path d="M ${n(cOx - 8)} ${n(cOy - 6)} Q ${n((cOx + cIx) / 2)} ${n(cIy - 6)} ${n(cIx + 6)} ${n(cIy - 4)}" fill="none" stroke="${SEAM}" stroke-width="0.65" opacity="0.7"/>`,
      `<path d="M ${n(mx(cOx - 8))} ${n(cOy - 6)} Q ${n(mx((cOx + cIx) / 2))} ${n(cIy - 6)} ${n(mx(cIx + 6))} ${n(cIy - 4)}" fill="none" stroke="${SEAM}" stroke-width="0.65" opacity="0.7"/>`,
    );
    sleeveGeom = {
      type: "flare",
      rPath,
      cuffOuter: { x: cOx, y: cOy },
      cuffInner: { x: cIx, y: cIy },
      bicepInner: { x: ax + 6, y: ay + 8 },
      bicepOuter: { x: midOx + 2, y: midOy + 4 },
      puffPeak: { x: sx + 4, y: sy - 2 },
    };
    rightEdge = Math.max(rightEdge, cOx);
  }

  const details = [];
  if (category === "shirt") {
    const ny = specs.hpsY;
    const fny = specs.frontNeckY;
    details.push(
      `<path d="M ${n(CX - specs.neckHW)} ${ny} L ${n(CX - 25)} ${n(fny + 11)} L ${CX} ${n(fny + 2)} L ${n(CX + 25)} ${n(fny + 11)} L ${n(CX + specs.neckHW)} ${ny}" fill="${GARMENT_FILL}" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>`,
      `<line x1="${n(CX - 4.5)}" y1="${n(fny + 2)}" x2="${n(CX - 4.5)}" y2="${n(specs.hemY + 3)}" stroke="${SEAM}" stroke-width="0.7"/>`,
      `<line x1="${n(CX + 4.5)}" y1="${n(fny + 2)}" x2="${n(CX + 4.5)}" y2="${n(specs.hemY + 3)}" stroke="${SEAM}" stroke-width="0.7"/>`,
    );
    for (let by = fny + 22; by <= specs.hemY - 18; by += 34) {
      details.push(`<circle cx="${CX}" cy="${n(by)}" r="1.6" fill="${GARMENT_FILL}" stroke="${SEAM}" stroke-width="0.8"/>`);
    }
  } else if (category === "outerwear") {
    const ny = specs.hpsY;
    const fny = specs.frontNeckY;
    details.push(
      `<path d="M ${n(CX - specs.neckHW)} ${ny} L ${n(CX - 34)} ${n(ny + 26)} L ${n(CX - 24)} ${n(ny + 32)} L ${n(CX - 31)} ${n(ny + 42)} L ${CX} ${fny}" fill="${GARMENT_FILL}" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>`,
      `<path d="M ${n(CX + specs.neckHW)} ${ny} L ${n(CX + 34)} ${n(ny + 26)} L ${n(CX + 24)} ${n(ny + 32)} L ${n(CX + 31)} ${n(ny + 42)} L ${CX} ${fny}" fill="${GARMENT_FILL}" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>`,
      `<line x1="${CX}" y1="${fny}" x2="${CX}" y2="${specs.hemY}" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<circle cx="${n(CX - 7)}" cy="${n(specs.waistY - 4)}" r="2.1" fill="none" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<circle cx="${n(CX - 7)}" cy="${n(specs.waistY + 24)}" r="2.1" fill="none" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<line x1="${n(CX - 38)}" y1="${n(specs.hipY - 8)}" x2="${n(CX - 15)}" y2="${n(specs.hipY - 8)}" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<line x1="${n(CX + 15)}" y1="${n(specs.hipY - 8)}" x2="${n(CX + 38)}" y2="${n(specs.hipY - 8)}" stroke="${SEAM}" stroke-width="0.85"/>`,
    );
  } else if (category === "dress") {
    details.push(
      `<path d="M ${n(CX - specs.waistHW)} ${specs.waistY} Q ${CX} ${n(specs.waistY + 3)} ${n(CX + specs.waistHW)} ${specs.waistY}" fill="none" stroke="${SEAM}" stroke-width="0.8"/>`,
      `<line x1="${n(CX - 16)}" y1="${n(specs.waistY - 24)}" x2="${n(CX - 14)}" y2="${specs.waistY}" stroke="${SEAM}" stroke-width="0.65"/>`,
      `<line x1="${n(CX + 16)}" y1="${n(specs.waistY - 24)}" x2="${n(CX + 14)}" y2="${specs.waistY}" stroke="${SEAM}" stroke-width="0.65"/>`,
      `<path d="M ${n(CX - specs.hemHW + 3)} ${n(specs.hemY - 7)} Q ${CX} ${n(specs.hemY + 1)} ${n(CX + specs.hemHW - 3)} ${n(specs.hemY - 7)}" fill="none" stroke="${SEAM}" stroke-width="0.65" stroke-dasharray="2.5 2"/>`,
    );
  } else if (category === "top") {
    details.push(
      `<path d="M ${n(CX - specs.neckHW + 2)} ${n(specs.hpsY + 3)} Q ${CX} ${n(specs.frontNeckY + 10)} ${n(CX + specs.neckHW - 2)} ${n(specs.hpsY + 3)}" fill="none" stroke="${SEAM}" stroke-width="0.65"/>`,
      `<path d="M ${n(CX - specs.hemHW + 2)} ${n(specs.hemY - 7)} Q ${CX} ${n(specs.hemY - 4)} ${n(CX + specs.hemHW - 2)} ${n(specs.hemY - 7)}" fill="none" stroke="${SEAM}" stroke-width="0.65" stroke-dasharray="2.5 2"/>`,
    );
  } else if (category === "jumpsuit") {
    details.push(
      `<line x1="${n(CX - specs.waistHW)}" y1="${specs.waistY}" x2="${n(CX + specs.waistHW)}" y2="${specs.waistY}" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<line x1="${n(CX - specs.waistHW - 2)}" y1="${n(specs.waistY + 10)}" x2="${n(CX + specs.waistHW + 2)}" y2="${n(specs.waistY + 10)}" stroke="${SEAM}" stroke-width="0.85"/>`,
      `<line x1="${CX}" y1="${n(specs.waistY + 10)}" x2="${CX}" y2="${n(202 - 4)}" stroke="${SEAM}" stroke-width="0.7"/>`,
      `<line x1="${n(CX - 29)}" y1="196" x2="${n(CX - 29)}" y2="${n(specs.hemY - 10)}" stroke="${SEAM}" stroke-width="0.6" stroke-dasharray="3 3" opacity="0.7"/>`,
      `<line x1="${n(CX + 29)}" y1="196" x2="${n(CX + 29)}" y2="${n(specs.hemY - 10)}" stroke="${SEAM}" stroke-width="0.6" stroke-dasharray="3 3" opacity="0.7"/>`,
    );
  }

  return {
    width: W,
    height,
    hasUpper: true,
    hasLegs,
    sleeve,
    topY: specs.hpsY,
    hpsY: specs.hpsY,
    neckHW: specs.neckHW,
    frontNeckY: specs.frontNeckY,
    backNeckY: specs.backNeckY,
    shoulderX: sx,
    shoulderY: sy,
    armholeX: ax,
    armholeY: ay,
    chestY: specs.chestY,
    chestHW: specs.chestHW,
    waistY: specs.waistY,
    waistbandBotY: specs.waistY + 10,
    waistHW: specs.waistHW,
    hipY: specs.hipY,
    hipHW: specs.hipHW,
    crotchY: hasLegs ? 202 : specs.hipY + 16,
    thighY: hasLegs ? 220 : specs.hipY + 28,
    kneeY: hasLegs ? 258 : specs.hemY - 30,
    hemY: specs.hemY,
    hemHW: specs.hemHW,
    legInnerX: CX + 14,
    legOuterX: CX + 44,
    thighInnerX: CX + 5,
    thighOuterX: CX + 50,
    kneeInnerX: CX + 11,
    kneeOuterX: CX + 45,
    slitTopY: specs.hemY - 46,
    slitX: hasLegs ? CX + 44 : CX + specs.hemHW - 2,
    bodyPath,
    backNeckPath,
    sleevePaths,
    sleeveDetails,
    details,
    silhouettePaths: [bodyPath, ...sleevePaths],
    sleeveGeom,
    leftEdge: mx(rightEdge),
    rightEdge,
  };
}

function arrowHeadPath(x, y, ux, uy, size = 4.6) {
  const px = -uy;
  const py = ux;
  const bx = x - ux * size;
  const by = y - uy * size;
  const half = size * 0.56;
  return `M ${n(bx + px * half)} ${n(by + py * half)} L ${n(x)} ${n(y)} L ${n(bx - px * half)} ${n(by - py * half)}`;
}

function renderDimLine(x1, y1, x2, y2, color, strokeWidth, dash, ticks = [], arrowSize = 4.4) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const headSize = Math.min(arrowSize, Math.max(2.6, len * 0.3));
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
  const parts = [];
  for (const t of ticks) {
    parts.push(
      `<line x1="${n(t[0])}" y1="${n(t[1])}" x2="${n(t[2])}" y2="${n(t[3])}" stroke="${color}" stroke-width="${n(strokeWidth * 0.65)}" stroke-dasharray="2 2" opacity="0.68"/>`,
    );
  }
  parts.push(
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${color}" stroke-width="${n(strokeWidth)}" stroke-linecap="round"${dashAttr}/>`,
    `<path d="${arrowHeadPath(x1, y1, -ux, -uy, headSize)}" fill="none" stroke="${color}" stroke-width="${n(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${arrowHeadPath(x2, y2, ux, uy, headSize)}" fill="none" stroke="${color}" stroke-width="${n(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
  return parts.join("");
}

function zoneAnchor(g, zone) {
  switch (zone) {
    case "shoulder":
      return { x: g.shoulderX - 10, y: g.shoulderY + 2 };
    case "neck":
    case "collar":
    case "neckline":
      return { x: CX, y: (g.hpsY + g.frontNeckY) / 2 };
    case "chest":
    case "bust":
      return { x: CX, y: g.chestY };
    case "waist":
      return { x: CX, y: g.waistY };
    case "sleeve":
    case "arm":
      return g.sleeveGeom
        ? { x: (g.sleeveGeom.bicepInner.x + g.sleeveGeom.bicepOuter.x) / 2, y: (g.sleeveGeom.bicepInner.y + g.sleeveGeom.bicepOuter.y) / 2 }
        : { x: g.armholeX + 4, y: (g.shoulderY + g.armholeY) / 2 };
    case "cuff":
      return g.sleeveGeom
        ? { x: (g.sleeveGeom.cuffInner.x + g.sleeveGeom.cuffOuter.x) / 2, y: (g.sleeveGeom.cuffInner.y + g.sleeveGeom.cuffOuter.y) / 2 }
        : { x: g.armholeX + 6, y: g.armholeY };
    case "hip":
      return { x: CX, y: g.hipY };
    case "hem":
    case "bottom":
      return { x: CX, y: g.hemY - 4 };
    case "back":
      return { x: CX, y: g.hasUpper ? g.hpsY + 24 : g.waistY + 22 };
    case "leg":
    case "thigh":
      return { x: g.hasLegs ? mx((g.thighInnerX + g.thighOuterX) / 2) : CX - 24, y: g.thighY };
    case "knee":
      return { x: g.hasLegs ? mx((g.kneeInnerX + g.kneeOuterX) / 2) : CX - 24, y: g.kneeY };
    case "front":
    default:
      return { x: CX, y: (g.topY + g.hemY) / 2 };
  }
}

function sizeSpec(g, id, zone) {
  const lx = Math.max(26, g.leftEdge - 20);
  const sg = g.sleeveGeom;

  switch (id) {
    case "length": {
      const topTargetX = g.hasUpper ? CX - g.neckHW : CX - g.waistHW;
      const botTargetX = g.hasLegs ? mx(g.legOuterX) : CX - g.hemHW;
      const midY = (g.topY + g.hemY) / 2;
      return {
        anchor: { x: lx, y: midY },
        preferred: { x: lx - 2, y: midY },
        render: (c, sw, dash) =>
          renderDimLine(lx, g.topY, lx, g.hemY, c, sw, dash, [
            [lx - 3, g.topY, topTargetX, g.topY],
            [lx - 3, g.hemY, botTargetX, g.hemY],
          ]),
      };
    }
    case "chest": {
      const x1 = CX - g.chestHW;
      const x2 = CX + g.chestHW;
      return {
        anchor: { x: CX, y: g.chestY },
        preferred: { x: CX, y: g.chestY },
        render: (c, sw, dash) => renderDimLine(x1, g.chestY, x2, g.chestY, c, sw, dash),
      };
    }
    case "waist": {
      const x1 = CX - g.waistHW;
      const x2 = CX + g.waistHW;
      return {
        anchor: { x: CX, y: g.waistY },
        preferred: { x: CX, y: g.waistY },
        render: (c, sw, dash) => renderDimLine(x1, g.waistY, x2, g.waistY, c, sw, dash),
      };
    }
    case "hip": {
      const x1 = CX - g.hipHW;
      const x2 = CX + g.hipHW;
      return {
        anchor: { x: CX, y: g.hipY },
        preferred: { x: CX, y: g.hipY },
        render: (c, sw, dash) => renderDimLine(x1, g.hipY, x2, g.hipY, c, sw, dash),
      };
    }
    case "shoulder": {
      const y = Math.max(18, g.hpsY - 14);
      const x1 = mx(g.shoulderX);
      const x2 = g.shoulderX;
      return {
        anchor: { x: CX, y },
        preferred: { x: CX - 26, y },
        render: (c, sw, dash) =>
          renderDimLine(x1, y, x2, y, c, sw, dash, [
            [x1, y - 2, x1, g.shoulderY],
            [x2, y - 2, x2, g.shoulderY],
          ]),
      };
    }
    case "neckWidth": {
      const y = Math.max(20, g.hpsY - 4);
      const x1 = CX - g.neckHW;
      const x2 = CX + g.neckHW;
      return {
        anchor: { x: CX, y },
        preferred: { x: CX + 28, y: y - 4 },
        render: (c, sw, dash) =>
          renderDimLine(x1, y, x2, y, c, sw, dash, [
            [x1, y - 2, x1, g.hpsY + 2],
            [x2, y - 2, x2, g.hpsY + 2],
          ], 3.4),
      };
    }
    case "neckDepth": {
      const y1 = g.hpsY;
      const y2 = g.frontNeckY;
      return {
        anchor: { x: CX, y: (y1 + y2) / 2 },
        preferred: { x: CX - 14, y: (y1 + y2) / 2 + 6 },
        render: (c, sw, dash) =>
          `<line x1="${n(CX - g.neckHW)}" y1="${n(y1)}" x2="${n(CX + g.neckHW)}" y2="${n(y1)}" stroke="${c}" stroke-width="${n(sw * 0.6)}" stroke-dasharray="2 2" opacity="0.65"/>` +
          renderDimLine(CX, y1, CX, y2, c, sw, dash, [], 3.4),
      };
    }
    case "backDepth": {
      const y1 = g.hpsY;
      const y2 = Math.max(y1 + 9, g.backNeckY + 2);
      const bx = CX + 8;
      return {
        anchor: { x: bx, y: (y1 + y2) / 2 },
        preferred: { x: CX + 34, y: y2 + 2 },
        render: (c, sw, dash) =>
          `<path d="M ${n(CX - g.neckHW)} ${n(y1)} Q ${CX} ${n(g.backNeckY + 3)} ${n(CX + g.neckHW)} ${n(y1)}" fill="none" stroke="${c}" stroke-width="${n(sw * 0.85)}" stroke-dasharray="2.5 2"/>` +
          `<line x1="${n(CX - g.neckHW)}" y1="${n(y1)}" x2="${n(CX + g.neckHW)}" y2="${n(y1)}" stroke="${c}" stroke-width="${n(sw * 0.55)}" stroke-dasharray="2 2" opacity="0.6"/>` +
          renderDimLine(bx, y1, bx, y2, c, sw, dash, [], 3),
      };
    }
    case "sleeveLength": {
      if (sg) {
        const dx = sg.cuffOuter.x - g.shoulderX;
        const dy = sg.cuffOuter.y - g.shoulderY;
        const len = Math.hypot(dx, dy) || 1;
        const nx = dy / len;
        const ny = -dx / len;
        const off = sg.type === "puff" ? 20 : 12;
        const x1 = g.shoulderX + nx * off;
        const y1 = g.shoulderY + ny * off;
        const x2 = sg.cuffOuter.x + nx * off;
        const y2 = sg.cuffOuter.y + ny * off;
        return {
          anchor: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
          preferred: { x: (x1 + x2) / 2 + 12, y: (y1 + y2) / 2 - 4 },
          render: (c, sw, dash) =>
            renderDimLine(x1, y1, x2, y2, c, sw, dash, [
              [g.shoulderX, g.shoulderY, x1, y1],
              [sg.cuffOuter.x, sg.cuffOuter.y, x2, y2],
            ]),
        };
      }
      const x1 = g.shoulderX + 10;
      const y1 = g.shoulderY;
      const y2 = g.armholeY;
      return {
        anchor: { x: x1, y: (y1 + y2) / 2 },
        preferred: { x: x1 + 14, y: (y1 + y2) / 2 },
        render: (c, sw, dash) => renderDimLine(x1, y1, x1, y2, c, sw, dash || "2.5 2"),
      };
    }
    case "bicep": {
      if (sg) {
        const p1 = sg.bicepInner;
        const p2 = sg.bicepOuter;
        return {
          anchor: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
          preferred: { x: p2.x + 14, y: p2.y + 8 },
          render: (c, sw, dash) => renderDimLine(p1.x, p1.y, p2.x, p2.y, c, sw, dash, [], 3.5),
        };
      }
      const x = g.armholeX + 8;
      return {
        anchor: { x, y: g.armholeY - 12 },
        preferred: { x: x + 16, y: g.armholeY - 12 },
        render: (c, sw, dash) => renderDimLine(g.armholeX, g.armholeY - 12, g.armholeX + 18, g.armholeY - 12, c, sw, dash || "2.5 2", [], 3.4),
      };
    }
    case "cuff": {
      if (sg) {
        const dx = sg.cuffOuter.x - sg.cuffInner.x;
        const dy = sg.cuffOuter.y - sg.cuffInner.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const off = 9;
        const x1 = sg.cuffInner.x + nx * off;
        const y1 = sg.cuffInner.y + ny * off;
        const x2 = sg.cuffOuter.x + nx * off;
        const y2 = sg.cuffOuter.y + ny * off;
        return {
          anchor: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
          preferred: { x: (x1 + x2) / 2 + 8, y: (y1 + y2) / 2 + 12 },
          render: (c, sw, dash) =>
            renderDimLine(x1, y1, x2, y2, c, sw, dash, [
              [sg.cuffInner.x, sg.cuffInner.y, x1, y1],
              [sg.cuffOuter.x, sg.cuffOuter.y, x2, y2],
            ], 3.4),
        };
      }
      const x = g.armholeX + 8;
      return {
        anchor: { x, y: g.armholeY + 2 },
        preferred: { x: x + 16, y: g.armholeY + 6 },
        render: (c, sw, dash) => renderDimLine(g.armholeX, g.armholeY, g.armholeX + 16, g.armholeY + 4, c, sw, dash || "2.5 2", [], 3.4),
      };
    }
    case "puffHeight": {
      const peakX = sg ? sg.puffPeak.x : g.shoulderX + 6;
      const peakY = sg ? sg.puffPeak.y : g.shoulderY - 8;
      const baseY = g.shoulderY;
      const px = peakX + 14;
      return {
        anchor: { x: px, y: (peakY + baseY) / 2 },
        preferred: { x: px + 16, y: peakY },
        render: (c, sw, dash) =>
          `<line x1="${n(g.shoulderX - 4)}" y1="${n(baseY)}" x2="${n(px + 3)}" y2="${n(baseY)}" stroke="${c}" stroke-width="${n(sw * 0.6)}" stroke-dasharray="2 2" opacity="0.7"/>` +
          `<line x1="${n(peakX - 4)}" y1="${n(peakY)}" x2="${n(px + 3)}" y2="${n(peakY)}" stroke="${c}" stroke-width="${n(sw * 0.6)}" stroke-dasharray="2 2" opacity="0.7"/>` +
          renderDimLine(px, peakY, px, baseY, c, sw, dash, [], 3.2),
      };
    }
    case "hem": {
      const y = Math.min(g.height - 28, g.hemY + 14);
      const x1 = g.hasLegs ? g.legInnerX : CX - g.hemHW;
      const x2 = g.hasLegs ? g.legOuterX : CX + g.hemHW;
      return {
        anchor: { x: (x1 + x2) / 2, y },
        preferred: { x: (x1 + x2) / 2, y },
        render: (c, sw, dash) =>
          renderDimLine(x1, y, x2, y, c, sw, dash, [
            [x1, g.hemY, x1, y + 2],
            [x2, g.hemY, x2, y + 2],
          ]),
      };
    }
    case "armhole": {
      const lsx = mx(g.shoulderX);
      const lax = mx(g.armholeX);
      const c1x = lsx + 3;
      const c1y = g.shoulderY + (g.armholeY - g.shoulderY) * 0.45;
      const c2x = lax + 1;
      const c2y = g.armholeY - 8;
      const midX = (lsx + lax) / 2 - 4;
      const midY = (g.shoulderY + g.armholeY) / 2;
      return {
        anchor: { x: midX, y: midY },
        preferred: { x: midX - 18, y: midY },
        render: (c, sw, dash) => {
          const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
          const topHead = arrowHeadPath(lsx, g.shoulderY, 0.25, -0.97, 3.8);
          const botHead = arrowHeadPath(lax, g.armholeY, 0.35, 0.94, 3.8);
          return [
            `<path d="M ${n(lsx)} ${n(g.shoulderY)} C ${n(c1x)} ${n(c1y)} ${n(c2x)} ${n(c2y)} ${n(lax)} ${n(g.armholeY)}" fill="none" stroke="${c}" stroke-width="${n(sw)}" stroke-linecap="round"${dashAttr}/>`,
            `<path d="${topHead}" fill="none" stroke="${c}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`,
            `<path d="${botHead}" fill="none" stroke="${c}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`,
          ].join("");
        },
      };
    }
    case "waistHeight": {
      const x = CX - 22;
      const y1 = g.topY;
      const y2 = g.hasUpper ? g.waistY : g.waistbandBotY;
      return {
        anchor: { x, y: (y1 + y2) / 2 },
        preferred: { x: x - 12, y: (y1 + y2) / 2 },
        render: (c, sw, dash) =>
          renderDimLine(x, y1, x, y2, c, sw, dash, [
            [x - 4, y1, CX - g.neckHW, y1],
            [x - 4, y2, CX + g.waistHW, y2],
          ], 3.8),
      };
    }
    case "rise": {
      const y1 = g.waistY;
      const y2 = g.crotchY;
      return {
        anchor: { x: CX, y: (y1 + y2) / 2 },
        preferred: { x: CX + 14, y: (y1 + y2) / 2 },
        render: (c, sw, dash) =>
          renderDimLine(CX, y1, CX, y2, c, sw, dash, [
            [CX - 10, y1, CX + 10, y1],
            [CX - 10, y2, CX + 10, y2],
          ], 3.8),
      };
    }
    case "inseam": {
      const x1 = g.hasLegs ? CX + 6 : CX + 8;
      const y1 = g.crotchY + 3;
      const x2 = g.hasLegs ? g.legInnerX - 5 : CX + 8;
      const y2 = g.hemY;
      return {
        anchor: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
        preferred: { x: (x1 + x2) / 2 + 12, y: (y1 + y2) / 2 },
        render: (c, sw, dash) =>
          renderDimLine(x1, y1, x2, y2, c, sw, dash, [
            [CX, g.crotchY, x1 + 2, y1],
            [g.hasLegs ? g.legInnerX : x2 + 6, y2, x2 - 2, y2],
          ]),
      };
    }
    case "thigh": {
      const x1 = g.hasLegs ? mx(g.thighOuterX) : CX - g.hipHW * 0.85;
      const x2 = g.hasLegs ? mx(g.thighInnerX) : CX - 4;
      const y = g.thighY;
      return {
        anchor: { x: (x1 + x2) / 2, y },
        preferred: { x: x1 - 14, y },
        render: (c, sw, dash) => renderDimLine(x1, y, x2, y, c, sw, dash, [], 3.6),
      };
    }
    case "knee": {
      const x1 = g.hasLegs ? mx(g.kneeOuterX) : CX - g.hipHW * 0.78;
      const x2 = g.hasLegs ? mx(g.kneeInnerX) : CX - 6;
      const y = g.kneeY;
      return {
        anchor: { x: (x1 + x2) / 2, y },
        preferred: { x: x1 - 14, y },
        render: (c, sw, dash) => renderDimLine(x1, y, x2, y, c, sw, dash, [], 3.6),
      };
    }
    case "slitLength": {
      const sx = Math.min(W - 22, g.slitX + 10);
      const y1 = g.slitTopY;
      const y2 = g.hemY;
      return {
        anchor: { x: sx, y: (y1 + y2) / 2 },
        preferred: { x: sx + 14, y: (y1 + y2) / 2 },
        render: (c, sw, dash) =>
          `<path d="M ${n(g.slitX - 1)} ${n(y1)} L ${n(g.slitX - 4)} ${n(y2)} M ${n(g.slitX - 1)} ${n(y1)} L ${n(g.slitX + 2)} ${n(y2)}" fill="none" stroke="${c}" stroke-width="${n(sw * 0.9)}" stroke-linecap="round"/>` +
          renderDimLine(sx, y1, sx, y2, c, sw, dash, [
            [g.slitX - 1, y1, sx + 2, y1],
            [g.slitX + 2, y2, sx + 2, y2],
          ], 3.4),
      };
    }
    default: {
      const p = zoneAnchor(g, zone);
      return {
        anchor: p,
        preferred: { x: p.x + 18, y: p.y },
        render: (c, sw, dash) => renderDimLine(p.x - 16, p.y, p.x + 16, p.y, c, sw, dash, [], 3.4),
      };
    }
  }
}

function visualSpec(g, id, zone) {
  const z = zoneAnchor(g, zone);
  const softFill = "rgba(217, 56, 30, 0.12)";
  const accent = ACTIVE_COLOR;

  switch (id) {
    case "front":
      return {
        anchor: { x: CX, y: (g.topY + g.hemY) / 2 },
        preferred: { x: CX, y: g.chestY + 12 },
        renderActive: () =>
          `<path d="${g.bodyPath}" fill="${softFill}" stroke="${accent}" stroke-width="1.5" stroke-linejoin="round"/>` +
          `<line x1="${CX}" y1="${n(g.topY + 8)}" x2="${CX}" y2="${n(g.hemY - 8)}" stroke="${accent}" stroke-width="1" stroke-dasharray="3 3" opacity="0.7"/>`,
      };
    case "back": {
      const topY = g.hasUpper ? g.backNeckY : g.waistY + 6;
      const botY = g.hasUpper ? g.waistY : g.hipY + 16;
      const hw = g.hasUpper ? g.chestHW * 0.68 : g.waistHW * 0.72;
      return {
        anchor: { x: CX, y: (topY + botY) / 2 },
        preferred: { x: CX + hw + 14, y: topY + 24 },
        renderActive: () => [
          g.hasUpper
            ? `<path d="M ${n(CX - g.neckHW)} ${n(g.hpsY)} Q ${CX} ${n(g.backNeckY + 4)} ${n(CX + g.neckHW)} ${n(g.hpsY)}" fill="none" stroke="${accent}" stroke-width="2.1" stroke-linecap="round"/>`
            : "",
          `<rect x="${n(CX - hw)}" y="${n(topY + 6)}" width="${n(hw * 2)}" height="${n(Math.max(28, botY - topY - 12))}" rx="8" fill="${softFill}" stroke="${accent}" stroke-width="1.35" stroke-dasharray="4 2.5"/>`,
          `<line x1="${CX}" y1="${n(topY + 6)}" x2="${CX}" y2="${n(botY - 6)}" stroke="${accent}" stroke-width="1.2" stroke-dasharray="3 2"/>`,
        ].join(""),
      };
    }
    case "side": {
      const rx = g.hasUpper ? CX + g.waistHW : CX + g.hipHW;
      const lx = mx(rx);
      const y1 = g.hasUpper ? g.armholeY : g.waistY;
      const y2 = g.hemY;
      const rBot = g.hasLegs ? g.legOuterX : CX + g.hemHW;
      const lBot = mx(rBot);
      return {
        anchor: { x: rx + 6, y: (y1 + y2) / 2 },
        preferred: { x: Math.min(W - 22, rBot + 16), y: (y1 + y2) / 2 },
        renderActive: () => [
          `<path d="M ${n(g.hasUpper ? g.armholeX : CX + g.waistHW)} ${n(y1)} Q ${n(rx + 6)} ${n((y1 + y2) / 2)} ${n(rBot)} ${n(y2)}" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>`,
          `<path d="M ${n(mx(g.hasUpper ? g.armholeX : CX + g.waistHW))} ${n(y1)} Q ${n(lx - 6)} ${n((y1 + y2) / 2)} ${n(lBot)} ${n(y2)}" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>`,
          `<path d="M ${n(rBot + 9)} ${n((y1 + y2) / 2 - 12)} Q ${n(rBot + 15)} ${n((y1 + y2) / 2)} ${n(rBot + 9)} ${n((y1 + y2) / 2 + 12)}" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="2.5 2"/>`,
        ].join(""),
      };
    }
    case "silhouette":
      return {
        anchor: { x: g.rightEdge + 6, y: (g.topY + g.hemY) / 2 },
        preferred: { x: Math.min(W - 20, g.rightEdge + 16), y: g.waistY },
        renderActive: () =>
          g.silhouettePaths
            .map(
              (d) =>
                `<path d="${d}" fill="${softFill}" stroke="${accent}" stroke-width="2.6" stroke-dasharray="5 3" stroke-linejoin="round" opacity="0.92"/>`,
            )
            .join(""),
      };
    case "neckline":
      return {
        anchor: { x: CX, y: (g.hpsY + g.frontNeckY) / 2 },
        preferred: { x: CX, y: g.frontNeckY + 14 },
        renderActive: () =>
          g.hasUpper
            ? `<ellipse cx="${CX}" cy="${n((g.hpsY + g.frontNeckY) / 2 + 2)}" rx="${n(g.neckHW + 9)}" ry="${n(Math.max(14, (g.frontNeckY - g.hpsY) * 0.68))}" fill="${softFill}" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3.5 2"/>` +
              `<path d="M ${n(CX - g.neckHW)} ${n(g.hpsY)} Q ${CX} ${n(g.frontNeckY + 6)} ${n(CX + g.neckHW)} ${n(g.hpsY)}" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>`
            : `<rect x="${n(CX - g.waistHW)}" y="${n(g.waistY - 4)}" width="${n(g.waistHW * 2)}" height="18" rx="6" fill="${softFill}" stroke="${accent}" stroke-width="1.5"/>`,
      };
    case "sleeveShape":
      return {
        anchor: g.sleeveGeom
          ? { x: (g.sleeveGeom.bicepInner.x + g.sleeveGeom.bicepOuter.x) / 2, y: (g.sleeveGeom.bicepInner.y + g.sleeveGeom.bicepOuter.y) / 2 }
          : { x: g.armholeX + 4, y: (g.shoulderY + g.armholeY) / 2 },
        preferred: g.sleeveGeom
          ? { x: Math.min(W - 20, g.sleeveGeom.cuffOuter.x + 12), y: (g.shoulderY + g.sleeveGeom.cuffOuter.y) / 2 }
          : { x: g.armholeX + 20, y: (g.shoulderY + g.armholeY) / 2 },
        renderActive: () =>
          g.sleeveGeom
            ? `<path d="${g.sleeveGeom.rPath}" fill="${softFill}" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>`
            : `<path d="M ${n(g.shoulderX)} ${n(g.shoulderY)} C ${n(g.shoulderX - 3)} ${n(g.shoulderY + (g.armholeY - g.shoulderY) * 0.45)} ${n(g.armholeX - 1)} ${n(g.armholeY - 8)} ${n(g.armholeX)} ${n(g.armholeY)}" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linecap="round"/>`,
      };
    case "waistShape":
      return {
        anchor: { x: CX, y: g.waistY },
        preferred: { x: CX + g.waistHW + 20, y: g.waistY },
        renderActive: () =>
          `<rect x="${n(CX - g.waistHW - 4)}" y="${n(g.waistY - 9)}" width="${n(g.waistHW * 2 + 8)}" height="18" rx="9" fill="${softFill}" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3.5 2"/>` +
          `<path d="M ${n(CX - g.waistHW - 11)} ${n(g.waistY - 9)} Q ${n(CX - g.waistHW - 4)} ${n(g.waistY)} ${n(CX - g.waistHW - 11)} ${n(g.waistY + 9)} M ${n(CX + g.waistHW + 11)} ${n(g.waistY - 9)} Q ${n(CX + g.waistHW + 4)} ${n(g.waistY)} ${n(CX + g.waistHW + 11)} ${n(g.waistY + 9)}" fill="none" stroke="${accent}" stroke-width="1.5" stroke-linecap="round"/>`,
      };
    case "hemMotion": {
      const x1 = g.hasLegs ? mx(g.legOuterX) : CX - g.hemHW;
      const x2 = g.hasLegs ? g.legOuterX : CX + g.hemHW;
      const y = g.hemY;
      return {
        anchor: { x: CX, y: y - 2 },
        preferred: { x: CX, y: Math.min(g.height - 24, y + 14) },
        renderActive: () => [
          `<path d="M ${n(x1)} ${n(y - 12)} L ${n(x2)} ${n(y - 12)} L ${n(x2)} ${n(y + 2)} Q ${CX} ${n(y + 9)} ${n(x1)} ${n(y + 2)} Z" fill="${softFill}" stroke="none"/>`,
          `<path d="M ${n(x1)} ${n(y)} Q ${n(CX - (x2 - x1) * 0.25)} ${n(y + 8)} ${CX} ${n(y + 2)} Q ${n(CX + (x2 - x1) * 0.25)} ${n(y - 4)} ${n(x2)} ${n(y + 3)}" fill="none" stroke="${accent}" stroke-width="2.1" stroke-linecap="round"/>`,
          `<path d="M ${n(x1 + 10)} ${n(y + 10)} Q ${CX} ${n(y + 17)} ${n(x2 - 10)} ${n(y + 10)}" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="3 2.5" stroke-linecap="round"/>`,
        ].join(""),
      };
    }
    case "fabric": {
      const fx = zone ? z.x : CX;
      const fy = zone ? z.y : g.hasUpper ? (g.chestY + g.waistY) / 2 : (g.hipY + g.hemY) / 2;
      const s = 18;
      return {
        anchor: { x: fx, y: fy },
        preferred: { x: fx + 30, y: fy - 10 },
        renderActive: () => [
          `<rect x="${n(fx - s)}" y="${n(fy - s)}" width="${n(s * 2)}" height="${n(s * 2)}" rx="6" fill="${softFill}" stroke="${accent}" stroke-width="1.5"/>`,
          `<path d="M ${n(fx - s + 5)} ${n(fy - 6)} L ${n(fx + s - 5)} ${n(fy - 6)} M ${n(fx - s + 5)} ${n(fy)} L ${n(fx + s - 5)} ${n(fy)} M ${n(fx - s + 5)} ${n(fy + 6)} L ${n(fx + s - 5)} ${n(fy + 6)} M ${n(fx - 6)} ${n(fy - s + 5)} L ${n(fx - 6)} ${n(fy + s - 5)} M ${n(fx)} ${n(fy - s + 5)} L ${n(fx)} ${n(fy + s - 5)} M ${n(fx + 6)} ${n(fy - s + 5)} L ${n(fx + 6)} ${n(fy + s - 5)}" stroke="${accent}" stroke-width="0.9" opacity="0.72"/>`,
        ].join(""),
      };
    }
    case "drape": {
      const y1 = g.hasUpper ? g.waistY + 6 : g.hipY;
      const y2 = g.hemY - 6;
      return {
        anchor: { x: CX, y: (y1 + y2) / 2 },
        preferred: { x: CX + 28, y: (y1 + y2) / 2 },
        renderActive: () => [
          `<path d="M ${n(CX - 22)} ${n(y1)} C ${n(CX - 26)} ${n((y1 + y2) / 2)} ${n(CX - 16)} ${n((y1 + y2) / 2 + 12)} ${n(CX - 24)} ${n(y2)}" fill="none" stroke="${accent}" stroke-width="1.7" stroke-linecap="round"/>`,
          `<path d="M ${CX} ${n(y1)} C ${n(CX - 4)} ${n((y1 + y2) / 2)} ${n(CX + 5)} ${n((y1 + y2) / 2 + 12)} ${CX} ${n(y2)}" fill="none" stroke="${accent}" stroke-width="1.7" stroke-linecap="round"/>`,
          `<path d="M ${n(CX + 22)} ${n(y1)} C ${n(CX + 18)} ${n((y1 + y2) / 2)} ${n(CX + 28)} ${n((y1 + y2) / 2 + 12)} ${n(CX + 24)} ${n(y2)}" fill="none" stroke="${accent}" stroke-width="1.7" stroke-linecap="round"/>`,
        ].join(""),
      };
    }
    case "closure": {
      const y1 = g.hasUpper ? g.frontNeckY : g.waistY;
      const y2 = g.hasLegs ? g.crotchY - 6 : g.hasUpper ? g.hemY - 10 : g.hipY + 12;
      return {
        anchor: { x: CX, y: (y1 + y2) / 2 },
        preferred: { x: CX + 24, y: (y1 + y2) / 2 },
        renderActive: () => [
          `<rect x="${n(CX - 6)}" y="${n(y1)}" width="12" height="${n(Math.max(24, y2 - y1))}" rx="4" fill="${softFill}" stroke="${accent}" stroke-width="1.5"/>`,
          `<line x1="${CX}" y1="${n(y1 + 4)}" x2="${CX}" y2="${n(y2 - 4)}" stroke="${accent}" stroke-width="1.1" stroke-dasharray="2.5 2"/>`,
          `<circle cx="${CX}" cy="${n(y1 + (y2 - y1) * 0.25)}" r="2.2" fill="${accent}"/>`,
          `<circle cx="${CX}" cy="${n(y1 + (y2 - y1) * 0.55)}" r="2.2" fill="${accent}"/>`,
          `<circle cx="${CX}" cy="${n(y1 + (y2 - y1) * 0.82)}" r="2.2" fill="${accent}"/>`,
        ].join(""),
      };
    }
    case "lining": {
      const rx = g.hasLegs ? g.legOuterX : CX + g.hemHW - 4;
      const lx = g.hasLegs ? g.legInnerX : CX - g.hemHW + 4;
      const y = g.hemY;
      return {
        anchor: { x: rx - 14, y: y - 14 },
        preferred: { x: Math.min(W - 22, rx + 12), y: y - 22 },
        renderActive: () => [
          `<line x1="${n(lx + 4)}" y1="${n(y - 14)}" x2="${n(rx - 4)}" y2="${n(y - 14)}" stroke="${accent}" stroke-width="1.35" stroke-dasharray="4 2.5"/>`,
          `<path d="M ${n(rx - 22)} ${n(y)} L ${n(rx)} ${n(y)} L ${n(rx)} ${n(y - 22)} Z" fill="${softFill}" stroke="${accent}" stroke-width="1.4" stroke-linejoin="round"/>`,
          `<path d="M ${n(rx - 22)} ${n(y)} L ${n(rx - 14)} ${n(y - 14)} L ${n(rx)} ${n(y - 22)}" fill="none" stroke="${accent}" stroke-width="1.4" stroke-linejoin="round"/>`,
        ].join(""),
      };
    }
    case "finish": {
      const p = zone ? z : { x: CX, y: g.hemY - 8 };
      const x1 = g.hasLegs ? mx(g.legOuterX) : CX - g.hemHW + 4;
      const x2 = g.hasLegs ? g.legOuterX : CX + g.hemHW - 4;
      return {
        anchor: p,
        preferred: { x: Math.min(W - 22, p.x + 26), y: p.y },
        renderActive: () => [
          `<line x1="${n(x1)}" y1="${n(g.hemY - 7)}" x2="${n(x2)}" y2="${n(g.hemY - 7)}" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2"/>`,
          `<line x1="${n(x1)}" y1="${n(g.hemY - 3.5)}" x2="${n(x2)}" y2="${n(g.hemY - 3.5)}" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2"/>`,
          zone
            ? `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="15" fill="${softFill}" stroke="${accent}" stroke-width="1.4" stroke-dasharray="3 2"/>`
            : "",
        ].join(""),
      };
    }
    case "color": {
      const p = zone ? z : { x: CX + 18, y: g.hasUpper ? g.chestY + 14 : g.hipY + 12 };
      return {
        anchor: p,
        preferred: { x: Math.min(W - 22, p.x + 24), y: p.y },
        renderActive: () => [
          `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="15" fill="${softFill}" stroke="${accent}" stroke-width="1.8"/>`,
          `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="8" fill="${accent}" opacity="0.28"/>`,
          `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="3.2" fill="${accent}"/>`,
        ].join(""),
      };
    }
    case "detail":
    default: {
      const p = zone ? z : { x: CX, y: (g.topY + g.hemY) / 2 };
      return {
        anchor: p,
        preferred: { x: Math.min(W - 22, p.x + 24), y: p.y - 10 },
        renderActive: () => [
          `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="18" fill="${softFill}" stroke="${accent}" stroke-width="1.6" stroke-dasharray="4 2.5"/>`,
          `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="3" fill="${accent}"/>`,
        ].join(""),
      };
    }
  }
}

function resolveBadgeLayout(nodes, width, height, bottomReserve) {
  const padX = 14;
  const padTop = 14;
  const padBot = height - bottomReserve;
  const radius = node => node.item.kind === "visual" ? node.r * Math.SQRT2 : node.r;
  const gap = 3;

  const placed = nodes
    .map((node, idx) => ({
      ...node,
      x: clamp(node.preferred.x, padX + node.r, width - padX - node.r),
      y: clamp(node.preferred.y, padTop + node.r, padBot - node.r),
      order: idx,
    }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.order - b.order);

  for (let pass = 0; pass < 90; pass++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = radius(a) + radius(b) + gap;
        if (dist < minDist) {
          if (dist < 0.001) {
            const angle = ((i * 7 + j * 13) % 16) * (Math.PI / 8);
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            dist = 1;
          }
          const overlap = (minDist - dist) * 0.54;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x = clamp(a.x - ux * overlap, padX + a.r, width - padX - a.r);
          a.y = clamp(a.y - uy * overlap, padTop + a.r, padBot - a.r);
          b.x = clamp(b.x + ux * overlap, padX + b.r, width - padX - b.r);
          b.y = clamp(b.y + uy * overlap, padTop + b.r, padBot - b.r);
          moved = true;
        }
      }
    }
    if (pass < 45) {
      for (const a of placed) {
        a.x = clamp(a.x + (a.preferred.x - a.x) * 0.08, padX + a.r, width - padX - a.r);
        a.y = clamp(a.y + (a.preferred.y - a.y) * 0.08, padTop + a.r, padBot - a.r);
      }
    }
    if (!moved && pass > 10) break;
  }

  const fits = (candX, candY, r, upto) => {
    if (candX < padX + r || candX > width - padX - r || candY < padTop + r || candY > padBot - r) {
      return false;
    }
    for (let k = 0; k < upto; k++) {
      const other = placed[k];
      if (Math.hypot(candX - other.x, candY - other.y) < radius(placed[upto]) + radius(other) + 2.4) return false;
    }
    return true;
  };

  for (let i = 1; i < placed.length; i++) {
    const cur = placed[i];
    if (fits(cur.x, cur.y, cur.r, i)) continue;
    let found = false;
    for (let radius = 4; radius <= 220 && !found; radius += 4) {
      const steps = Math.max(12, Math.round((2 * Math.PI * radius) / 8));
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const cx = cur.preferred.x + Math.cos(ang) * radius;
        const cy = cur.preferred.y + Math.sin(ang) * radius;
        if (fits(cx, cy, cur.r, i)) {
          cur.x = cx;
          cur.y = cy;
          found = true;
          break;
        }
      }
    }
  }

  return placed;
}

function renderBadge(node, isActive, dimmed, statusLabel) {
  const st = STATUS_STYLE[node.item.status] || STATUS_STYLE.missing;
  const fill = isActive ? ACTIVE_COLOR : st.badgeFill;
  const stroke = isActive ? ACTIVE_COLOR : st.badgeStroke;
  const textColor = isActive ? "#FFFFFF" : st.text;
  const opacityAttr = dimmed ? ' opacity="0.52"' : "";
  const r = node.r;
  const fontSize = isActive ? 11.5 : node.item.index >= 10 ? 9.5 : 10.5;
  const distToAnchor = Math.hypot(node.x - node.anchor.x, node.y - node.anchor.y);

  const parts = [];
  if (distToAnchor > r + 4.5) {
    const ux = (node.anchor.x - node.x) / distToAnchor;
    const uy = (node.anchor.y - node.y) / distToAnchor;
    const sx = node.x + ux * (r + 1);
    const sy = node.y + uy * (r + 1);
    parts.push(
      `<line x1="${n(sx)}" y1="${n(sy)}" x2="${n(node.anchor.x)}" y2="${n(node.anchor.y)}" stroke="${stroke}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.72"/>`,
      `<circle cx="${n(node.anchor.x)}" cy="${n(node.anchor.y)}" r="2" fill="${stroke}" opacity="0.85"/>`,
    );
  }

  if (isActive) {
    parts.push(
      `<circle cx="${n(node.x)}" cy="${n(node.y)}" r="${n(r + 3.5)}" fill="none" stroke="${ACTIVE_COLOR}" stroke-width="1.2" opacity="0.32"/>`,
    );
  }

  if (node.item.kind === "visual") {
    const side = r * 1.92;
    parts.push(
      `<rect x="${n(node.x - side / 2)}" y="${n(node.y - side / 2)}" width="${n(side)}" height="${n(side)}" rx="4.5" fill="${fill}" stroke="${stroke}" stroke-width="${isActive ? "1.6" : "1.2"}" data-badge-x="${n(node.x)}" data-badge-y="${n(node.y)}" data-badge-r="${n(r)}"/>`,
    );
  } else {
    parts.push(
      `<circle cx="${n(node.x)}" cy="${n(node.y)}" r="${n(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${isActive ? "1.6" : "1.2"}" data-badge-x="${n(node.x)}" data-badge-y="${n(node.y)}" data-badge-r="${n(r)}"/>`,
    );
  }

  parts.push(
    `<text x="${n(node.x)}" y="${n(node.y + 0.5)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(FONT_STACK)}" font-size="${n(fontSize)}" font-weight="700" fill="${textColor}" style="font-variant-numeric:tabular-nums;user-select:none">${node.item.index}</text>`,
  );

  const detail = node.item.formattedValue || statusLabel;
  const titleText = `${node.item.index}. ${node.item.label}${detail ? ` (${detail})` : ""}`;
  return `<g data-intent-id="${esc(node.item.id)}" data-intent-kind="${node.item.kind}" data-intent-index="${node.item.index}" data-intent-status="${node.item.status}"${isActive ? ' data-intent-active="true"' : ""} cursor="pointer"${opacityAttr}><title>${esc(titleText)}</title>${parts.join("")}</g>`;
}

export function intentDrawing(report, activeId = "", locale = "zh-CN") {
  const lang = resolveLang(locale);
  const dict = LABELS[lang];
  const norm = normalizeReport(report, lang);
  const activeKey = typeof activeId === "string" ? activeId : "";
  const g = buildGeometry(norm.category, norm.sleeve);

  const activeItem = activeKey ? norm.items.find((it) => it.id === activeKey) || null : null;
  const hasActiveMatch = Boolean(activeItem);
  const hasSyntheticActive = !hasActiveMatch && Boolean(activeKey) && Boolean(dict.item[activeKey]);
  const hasActive = hasActiveMatch || hasSyntheticActive;

  const itemEntries = norm.items.map((item) => {
    const spec = item.kind === "size" ? sizeSpec(g, item.id, item.zone) : visualSpec(g, item.id, item.zone);
    const isActive = hasActiveMatch && item.id === activeItem.id;
    return {
      item,
      spec,
      isActive,
      anchor: spec.anchor,
      preferred: spec.preferred,
      r: isActive ? 11 : item.kind === "size" ? 9 : 8.2,
    };
  });

  const bottomReserve = hasActive ? 26 : 10;
  const placedBadges = resolveBadgeLayout(itemEntries, g.width, g.height, bottomReserve);

  const garmentLayer = [];
  if (g.backNeckPath) {
    garmentLayer.push(`<path d="${g.backNeckPath}" fill="${BACK_NECK_FILL}" stroke="none"/>`);
    garmentLayer.push(
      `<path d="M ${n(CX - g.neckHW)} ${n(g.hpsY)} Q ${CX} ${n(g.backNeckY + 3)} ${n(CX + g.neckHW)} ${n(g.hpsY)}" fill="none" stroke="${SEAM}" stroke-width="0.85" stroke-dasharray="2.5 2"/>`,
    );
  }
  for (const sp of g.sleevePaths) {
    garmentLayer.push(
      `<path d="${sp}" fill="${GARMENT_FILL}" stroke="${INK}" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
  }
  garmentLayer.push(
    `<path d="${g.bodyPath}" fill="${GARMENT_FILL}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`,
  );
  if (g.sleeveDetails.length) garmentLayer.push(...g.sleeveDetails);
  if (g.details.length) garmentLayer.push(...g.details);

  const visualLayer = [];
  if (hasActiveMatch && activeItem.kind === "visual") {
    const activeEntry = itemEntries.find((e) => e.isActive);
    if (activeEntry) {
      visualLayer.push(
        `<g data-intent-highlight="${esc(activeItem.id)}" data-intent-id="${esc(activeItem.id)}" cursor="pointer">${activeEntry.spec.renderActive()}</g>`,
      );
    }
  } else if (hasSyntheticActive && !SIZE_IDS.has(activeKey)) {
    const vs = visualSpec(g, activeKey, "");
    visualLayer.push(`<g data-intent-highlight="${esc(activeKey)}" data-intent-id="${esc(activeKey)}">${vs.renderActive()}</g>`);
  }

  const measureLayer = [];
  if (hasActive) {
    for (const entry of itemEntries) {
      if (entry.item.kind !== "size" || entry.isActive) continue;
      measureLayer.push(
        `<g opacity="0.22" data-intent-id="${esc(entry.item.id)}" cursor="pointer">${entry.spec.render("#78756E", 0.9, "")}</g>`,
      );
    }
    if (hasActiveMatch && activeItem.kind === "size") {
      const activeEntry = itemEntries.find((e) => e.isActive);
      if (activeEntry) {
        measureLayer.push(
          `<g data-intent-highlight="${esc(activeItem.id)}" data-intent-id="${esc(activeItem.id)}" cursor="pointer">${activeEntry.spec.render(ACTIVE_COLOR, 1.9, "")}</g>`,
        );
      }
    } else if (hasSyntheticActive && SIZE_IDS.has(activeKey)) {
      const ss = sizeSpec(g, activeKey, "");
      measureLayer.push(`<g data-intent-highlight="${esc(activeKey)}" data-intent-id="${esc(activeKey)}">${ss.render(ACTIVE_COLOR, 1.9, "")}</g>`);
    }
  } else {
    for (const entry of itemEntries) {
      if (entry.item.kind !== "size") continue;
      const st = STATUS_STYLE[entry.item.status] || STATUS_STYLE.missing;
      measureLayer.push(
        `<g data-intent-id="${esc(entry.item.id)}" data-intent-measure="${esc(entry.item.id)}" cursor="pointer">${entry.spec.render(st.stroke, 1.05, st.dash)}</g>`,
      );
    }
  }

  const badgeLayer = [];
  for (const node of placedBadges) {
    if (node.isActive) continue;
    badgeLayer.push(renderBadge(node, false, hasActive, dict.status[node.item.status] || ""));
  }
  for (const node of placedBadges) {
    if (!node.isActive) continue;
    badgeLayer.push(renderBadge(node, true, false, dict.status[node.item.status] || ""));
  }

  const captionLayer = [];
  if (hasActiveMatch) {
    const detail = activeItem.formattedValue || dict.status[activeItem.status] || "";
    const text = `${activeItem.index} ${activeItem.label}${detail ? ` · ${detail}` : ""}`;
    captionLayer.push(
      `<text x="${CX}" y="${n(g.height - 9)}" text-anchor="middle" font-family="${esc(FONT_STACK)}" font-size="11.5" font-weight="600" fill="${INK}" data-intent-caption="true" style="font-variant-numeric:tabular-nums">${esc(text)}</text>`,
    );
  } else if (hasSyntheticActive) {
    captionLayer.push(
      `<text x="${CX}" y="${n(g.height - 9)}" text-anchor="middle" font-family="${esc(FONT_STACK)}" font-size="11.5" font-weight="600" fill="${INK}" data-intent-caption="true">${esc(dict.item[activeKey])}</text>`,
    );
  }

  const ariaLabel = dict.aria(dict.category[norm.category] || norm.category);
  const activeAttr = activeKey ? ` data-active-id="${esc(activeKey)}"` : "";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.width} ${g.height}" width="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(ariaLabel)}" data-intent-drawing="true" data-category="${esc(norm.category)}" data-sleeve="${esc(norm.sleeve)}"${activeAttr} style="display:block;width:100%;height:auto;max-width:100%">`,
    `<g data-layer="garment">${garmentLayer.join("")}</g>`,
    visualLayer.length ? `<g data-layer="visual">${visualLayer.join("")}</g>` : "",
    measureLayer.length ? `<g data-layer="measures">${measureLayer.join("")}</g>` : "",
    badgeLayer.length ? `<g data-layer="badges">${badgeLayer.join("")}</g>` : "",
    captionLayer.length ? `<g data-layer="caption">${captionLayer.join("")}</g>` : "",
    "</svg>",
  ]
    .filter(Boolean)
    .join("");
}
