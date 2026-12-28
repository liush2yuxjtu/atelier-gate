import {
  getShirtChestMinimum,
  hasCompleteTopology,
  hasLockedV2Measurements,
  hasReadyV2Fabric,
} from "./garment-spec.mjs";
import { formatClothTestReceiptLine } from "./clo3d-cloth-test.mjs";

const GATE_PASS_THRESHOLD = 0.72;

export const GATE_REWORK_META = Object.freeze({
  views: {
    key: "views",
    card: "view_pair",
    tier: "P1",
    rank: 1,
    zh: "改裁片 · 正背真源",
    en: "P1 · Front & back views",
  },
  silhouette: {
    key: "silhouette",
    card: "silhouette_stage",
    tier: "P1",
    rank: 2,
    zh: "改裁片 · 廓形下摆",
    en: "P1 · Silhouette & hem",
  },
  closure: {
    key: "closure",
    card: "closure_studio",
    tier: "P1",
    rank: 3,
    zh: "改穿脱 · 开合结构",
    en: "P1 · Donning & closure",
  },
  pattern: {
    key: "pattern",
    card: "dxf_frame",
    tier: "P1",
    rank: 4,
    zh: "改基码 · 尺寸量法",
    en: "P1 · Base size & POM",
  },
  sleeve: {
    key: "sleeve",
    card: "sleeve_armhole",
    tier: "P2",
    rank: 5,
    zh: "改领袖 · 袖型肩线",
    en: "P2 · Sleeve & armhole",
  },
  fabric: {
    key: "fabric",
    card: "fabric_drape",
    tier: "P2",
    rank: 6,
    zh: "改用料 · 面料里衬",
    en: "P2 · Fabric & lining",
  },
  trim: {
    key: "trim",
    card: "landmark_pins",
    tier: "P3",
    rank: 7,
    zh: "改边饰 · 领口止口",
    en: "P3 · Neckline & edge",
  },
  color: {
    key: "color",
    card: "color_sampling",
    tier: "P4",
    rank: 8,
    zh: "改表面 · 基准取色",
    en: "P4 · Color & surface",
  },
});

export const MEASUREMENT_METHODS = Object.freeze([
  {
    key: "chest",
    labelZh: "胸围",
    labelEn: "Chest",
    methodZh: "腋下 2.5 cm 处平量整圈",
    methodEn: "Flat circumference 2.5 cm below armhole",
  },
  {
    key: "waist",
    labelZh: "腰围",
    labelEn: "Waist",
    methodZh: "最细腰节处平量整圈",
    methodEn: "Flat circumference at natural narrowest waist",
  },
  {
    key: "hip",
    labelZh: "下摆/臀围",
    labelEn: "Hip / Hem",
    methodZh: "高腰下 20 cm 或下摆止口平量",
    methodEn: "Flat circumference 20 cm below waist or at hem edge",
  },
  {
    key: "shoulder",
    labelZh: "肩宽",
    labelEn: "Shoulder",
    methodZh: "左右肩骨点间直线平量",
    methodEn: "Straight line between left and right shoulder points",
  },
  {
    key: "armhole",
    labelZh: "袖窿深",
    labelEn: "Armhole Depth",
    methodZh: "侧颈点垂直量至腋底线",
    methodEn: "Vertical drop from side neck point to underarm line",
  },
  {
    key: "neckCirc",
    labelZh: "领围",
    labelEn: "Neckline",
    methodZh: "沿净领窝线弧量整圈",
    methodEn: "Curved total along finished neckline seam",
  },
  {
    key: "cuff",
    labelZh: "袖口",
    labelEn: "Cuff",
    methodZh: "袖口止口放松状态平量整圈",
    methodEn: "Relaxed flat circumference along cuff opening",
  },
  {
    key: "length",
    labelZh: "衣长",
    labelEn: "Garment Length",
    methodZh: "后中领窝点顺垂量至下摆止口",
    methodEn: "Center-back neck point straight down to finished hem",
  },
]);

function isEnLocale(locale) {
  return typeof locale === "string" && locale.toLowerCase().startsWith("en");
}

function pickText(en, zh, locale) {
  return isEnLocale(locale) ? en : zh;
}

const WOVEN_LEGACY_FABRICS = new Set(["satin", "chiffon", "twill", "poplin", "denim"]);
const SHEER_LEGACY_FABRICS = new Set(["lace_mesh", "chiffon"]);

function isNonStretchWoven(garment) {
  const specFabric = garment?.garmentSpec?.fabric;
  if (specFabric) {
    return (
      specFabric.elasticityTier === "none" ||
      specFabric.elasticityTier === "slight" ||
      specFabric.prototypeRoute === "woven_positive_ease"
    );
  }
  return Boolean(garment?.fabric && WOVEN_LEGACY_FABRICS.has(garment.fabric));
}

function isSheerOrLace(garment) {
  return (
    garment?.surfaceSplicing === "sheer_sleeves_opaque_body" ||
    garment?.surfaceSplicing === "lace_yoke_trim" ||
    (garment?.fabric && SHEER_LEGACY_FABRICS.has(garment.fabric)) ||
    Number(garment?.sheerOpacity ?? 0) >= 20
  );
}

/**
 * Panorama 02A / 02B: Universal & conditional-trigger contradiction checks.
 */
export function detectGarmentContradictions(
  garment = {},
  { hasFront = Boolean(garment?.frontImage), hasBack = Boolean(garment?.backImage), locale = "zh-CN" } = {},
) {
  const items = [];
  const spec = garment?.garmentSpec;
  const fabric = spec?.fabric ?? null;
  const measurements = spec?.measurements ?? null;

  if (hasFront && !hasBack) {
    items.push({
      id: "missing_back_closure_trigger",
      tier: "P1",
      kind: "trigger",
      gate: "views",
      card: "view_pair",
      title: pickText(
        "Missing back view blocks back-structure lock",
        "缺背面参考图，后背开合与省道无法核实",
        locale,
      ),
      summary: pickText(
        "Upload a real back photo or generate a marked back view before finalizing back darts and closure.",
        "须补真实背面图或生成标明来源的背面视图，再确认后背省道与开合。",
        locale,
      ),
      resolutionHint: pickText(
        "Add back photo or hold back zone",
        "补齐背面图或暂缓后片作图",
        locale,
      ),
      holdZone: pickText("Back bodice & closure", "后衣片与后开合", locale),
    });
  }

  if (
    isNonStretchWoven(garment) &&
    (garment.closure === "pull_on" ||
      (garment.silhouette === "bodycon" && !garment.closure))
  ) {
    items.push({
      id: "woven_pull_on_conflict",
      tier: "P1",
      kind: "conflict",
      gate: "closure",
      card: "closure_studio",
      title: pickText(
        "Non-stretch woven conflicts with pull-on fit",
        "无弹/微弹梭织与套头穿脱冲突",
        locale,
      ),
      summary: pickText(
        "Low-stretch woven fabric cannot pass head or bust safely without a back zip, side zip, or placket.",
        "低弹梭织若无后中拉链、侧拉链或门襟开口，套头穿脱会卡头或卡胸。",
        locale,
      ),
      resolutionHint: pickText(
        "Switch closure to invisible zip / placket or choose stretch knit",
        "改配隐形拉链/门襟，或改选弹力针织",
        locale,
      ),
      holdZone: pickText("Closure opening & waist ease", "穿脱开合与胸腰松量", locale),
    });
  }

  if (
    measurements?.category === "shirt" &&
    measurements.baseSize &&
    Number.isFinite(measurements.pom?.chest)
  ) {
    const floor = getShirtChestMinimum(measurements.baseSize, fabric);
    if (measurements.pom.chest < floor) {
      const shortfall = Math.round((floor - measurements.pom.chest) * 100) / 100;
      items.push({
        id: "shirt_chest_floor_conflict",
        tier: "P1",
        kind: "conflict",
        gate: "pattern",
        card: "dxf_frame",
        title: pickText(
          `Shirt chest is ${shortfall} cm below fabric ease floor`,
          `衬衫成衣胸围低于面料最小松量 ${shortfall} cm`,
          locale,
        ),
        summary: pickText(
          `Current chest ${measurements.pom.chest} cm is under the ${floor} cm minimum for ${measurements.baseSize}.`,
          `当前胸围 ${measurements.pom.chest} cm 低于 ${measurements.baseSize} 码下限 ${floor} cm。`,
          locale,
        ),
        resolutionHint: pickText(
          `Raise chest to >= ${floor} cm or pick higher elasticity`,
          `将胸围调至不小于 ${floor} cm，或换更高弹力面料`,
          locale,
        ),
        holdZone: pickText("Chest ease & bodice block", "胸围松量与衣身基型", locale),
      });
    }
  }

  if (
    (garment.strapStyle === "strapless_grip" || garment.neckline === "sweetheart") &&
    (!garment.corsetBoning || garment.corsetBoning === "none")
  ) {
    items.push({
      id: "strapless_support_conflict",
      tier: "P1",
      kind: "conflict",
      gate: "silhouette",
      card: "corset_shaping",
      title: pickText(
        "Strapless neckline lacks boning or bust support",
        "抹胸/无肩带结构缺少鱼骨或承托支撑",
        locale,
      ),
      summary: pickText(
        "Without boning channels, cup darts, or silicone grip tape, strapless bodices slip during wear.",
        "无鱼骨通道或胸省承托时，抹胸上衣在试穿与活动时易下滑走位。",
        locale,
      ),
      resolutionHint: pickText(
        "Add twin/full boning or cup darts before drafting",
        "起版前确认双鱼骨、全鱼骨或内置胸垫结构",
        locale,
      ),
      holdZone: pickText("Upper bust support & boning", "上胸承托与鱼骨位", locale),
    });
  }

  if (isSheerOrLace(garment) && (!garment.lining || garment.lining === "unlined_sheer")) {
    items.push({
      id: "sheer_unlined_trigger",
      tier: "P2",
      kind: "trigger",
      gate: "fabric",
      card: "fabric_drape",
      title: pickText(
        "Sheer mesh or lace requires lining & seam-allowance decision",
        "透视网纱/蕾丝需明确里衬范围与止口做法",
        locale,
      ),
      summary: pickText(
        "Confirm whether the bodice uses full lining, double mesh, or sheer bound seams.",
        "请确认衣身做全里衬、双层网纱叠衬，还是全透视细滚边止口。",
        locale,
      ),
      resolutionHint: pickText(
        "Confirm lining scope in Fabric & Lining",
        "在面料与里衬中锁定里布与止口工艺",
        locale,
      ),
      holdZone: pickText("Body lining & sheer seam finish", "衣身里衬与透视止口", locale),
    });
  }

  if (
    (garment.silhouette === "draped" ||
      (garment.ruchingStyle && garment.ruchingStyle !== "smooth")) &&
    (!spec?.feel?.volumeTier || spec.feel.volumeTier === "fitted")
  ) {
    items.push({
      id: "drape_fullness_trigger",
      tier: "P2",
      kind: "trigger",
      gate: "trim",
      card: "ruching_pleats",
      title: pickText(
        "Draped or ruched zone needs fullness ratio & cut split",
        "抽褶/荡领部位需明确褶量倍率与连裁分裁",
        locale,
      ),
      summary: pickText(
        "Clarify whether the drape is cut-on or separate and confirm its fullness ratio before slotting seams.",
        "起版前需确认抽褶或荡领与衣身连裁还是分裁，并定下褶量倍率。",
        locale,
      ),
      resolutionHint: pickText(
        "Select drape fullness tier or mark provisional for toile",
        "选定量感褶率，或标为暂定待试样验证",
        locale,
      ),
      holdZone: pickText("Drape / ruching fullness", "抽褶/荡领褶量展开", locale),
    });
  }

  if (
    (garment.sleeveStyle === "sleeveless" || spec?.topology?.sleeve === "sleeveless_cutout") &&
    ((garment.cuffFinish && garment.cuffFinish !== "straight_hem") ||
      Number(measurements?.pom?.cuff ?? 0) > 0)
  ) {
    items.push({
      id: "sleeveless_cuff_conflict",
      tier: "P2",
      kind: "conflict",
      gate: "sleeve",
      card: "sleeve_armhole",
      title: pickText(
        "Sleeveless cut conflicts with cuff finish or cuff POM",
        "无袖结构与袖口工艺或袖口尺寸冲突",
        locale,
      ),
      summary: pickText(
        "Remove the cuff finish and set cuff POM to 0, or switch the sleeve cut to a sleeved block.",
        "请清除袖口工艺并将袖口尺寸置 0，或改为有袖结构。",
        locale,
      ),
      resolutionHint: pickText(
        "Align sleeve cut with cuff measurement",
        "统一无袖结构与袖口参数",
        locale,
      ),
      holdZone: pickText("Armhole & cuff spec", "袖窿与袖口规格", locale),
    });
  }

  if (garment.hemOcclusion === "tucked_estimate" && !garment.silhouetteConfirmed) {
    items.push({
      id: "tucked_hem_trigger",
      tier: "P2",
      kind: "trigger",
      gate: "silhouette",
      card: "hem_occlusion",
      title: pickText(
        "Tucked hem hides finished length and hem shape",
        "下摆塞入下装被遮挡，成衣衣长与摆型未定",
        locale,
      ),
      summary: pickText(
        "Confirm exact untucked length and straight vs curved hem before cutting body panels.",
        "裁衣身前需定下自然垂放衣长，以及平下摆还是弧形下摆。",
        locale,
      ),
      resolutionHint: pickText(
        "Choose hem shape or mark provisional",
        "选定下摆做法或标为暂定待试样",
        locale,
      ),
      holdZone: pickText("Hem length & contour", "下摆长度与轮廓", locale),
    });
  }

  return items;
}

/**
 * Panorama 03: Rework-cost priority ordering (P1 -> P4), with active conflicts surfaced first.
 */
export function sortGatesByReworkCost(gates = {}, contradictions = [], locale = "zh-CN") {
  const conflictsByGate = new Map();
  for (const item of contradictions) {
    const list = conflictsByGate.get(item.gate) ?? [];
    list.push(item);
    conflictsByGate.set(item.gate, list);
  }

  return Object.values(GATE_REWORK_META)
    .map((meta) => {
      const score = Number(gates?.[meta.key] ?? 0);
      const passed = score >= GATE_PASS_THRESHOLD;
      const gateConflicts = conflictsByGate.get(meta.key) ?? [];
      const hasConflict = gateConflicts.some((c) => c.kind === "conflict");
      const hasTrigger = gateConflicts.length > 0;
      return {
        key: meta.key,
        card: meta.card,
        tier: meta.tier,
        rank: meta.rank,
        tierLabel: pickText(meta.en, meta.zh, locale),
        score,
        passed,
        hasConflict,
        hasTrigger,
        issueCount: gateConflicts.length,
        issues: gateConflicts,
      };
    })
    .sort((a, b) => {
      if (a.hasConflict !== b.hasConflict) return a.hasConflict ? -1 : 1;
      if (a.passed !== b.passed) return a.passed ? 1 : -1;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.score - b.score;
    });
}

function findPin(garment, matcher) {
  return (garment?.pins ?? []).find(matcher) ?? null;
}

/**
 * Panorama 04: On-photo visual doubts with 2-4 concrete options & explicit 3-axis impact
 * (appearance / pattern / seam), plus optional linked follow-up question.
 */
export function buildVisualDoubts(
  garment = {},
  { hasBack = Boolean(garment?.backImage), locale = "zh-CN" } = {},
) {
  const doubts = [];
  const resolutions = garment?.doubtResolutions ?? {};
  const provisionals = garment?.provisionalDecisions ?? {};
  const spec = garment?.garmentSpec;

  const collarPin = findPin(
    garment,
    (p) =>
      p.side === "front" &&
      (p.gate === "trim" || p.preset === "landmark_pins" || p.preset === "strap_shoulder" || p.y <= 34),
  );
  doubts.push({
    id: "doubt_collar_join",
    pinId: collarPin?.id ?? null,
    side: collarPin?.side ?? "front",
    x: collarPin?.x ?? 50,
    y: collarPin?.y ?? 22,
    gate: "trim",
    card: "landmark_pins",
    reworkTier: "P1",
    title: pickText("Neckline & collar construction", "领口与领片连裁/分裁做法", locale),
    question: pickText(
      "Is the neckline cut separately as a collar piece, grown-on with the bodice, or finished with clean binding?",
      "领口采用独立分裁领片、连身荡领/连裁，还是净口包边处理？",
      locale,
    ),
    status: provisionals.doubt_collar_join
      ? "provisional"
      : resolutions.doubt_collar_join
        ? "resolved"
        : "open",
    chosenOptionId:
      resolutions.doubt_collar_join?.optionId ??
      provisionals.doubt_collar_join?.optionId ??
      null,
    options: [
      {
        id: "separate_collar",
        title: pickText("Separate collar piece + facing", "独立分裁领片 + 贴边", locale),
        confidencePct: 68,
        impact: {
          appearance: pickText("Crisp neckline shape that holds height", "领口挺括有型，不易塌领", locale),
          pattern: pickText("Adds 1 collar piece + 1 fusible interlining piece", "新增 1 片领片 + 1 片领衬", locale),
          seam: pickText("Neckline join seam + collar stay-tape required", "领窝拼接缝需加烫朴条防拉伸", locale),
        },
        patch: {
          trimConfirmed: true,
          edgeFinish: "clean_faced",
          ...(spec?.schemaVersion === 2
            ? { garmentSpec: { ...spec, topology: { ...spec.topology, collar: "separate_collar" } } }
            : {}),
        },
        provisionalVerify: pickText(
          "Verify collar stand stiffness and neck comfort in 3D/first sample",
          "首件试样核验领口挺括度与贴颈舒适度",
          locale,
        ),
        followUp: {
          id: "fu_collar_interlining",
          zone: pickText("Collar interlining", "领衬硬度", locale),
          question: pickText(
            "Confirm whether the separate collar uses soft 30D or medium 50D fusible interlining.",
            "独立领片需确认贴 30D 软衬还是 50D 中硬衬。",
            locale,
          ),
          card: "fabric_drape",
        },
      },
      {
        id: "integrated_collar",
        title: pickText("Grown-on / draped integral neckline", "与衣身连裁（一体荡领/高领）", locale),
        confidencePct: 54,
        impact: {
          appearance: pickText("Soft continuous fall with zero neckline seam line", "领口自然垂坠，正面无断层接缝", locale),
          pattern: pickText("Extends front bodice upward; increases fabric yield", "前片向上延伸展开，单件耗料增加", locale),
          seam: pickText("Shifts join to shoulder/back neck; needs clear elastic", "接缝移至肩线与后领，肩缝需加透明条", locale),
        },
        patch: {
          trimConfirmed: true,
          edgeFinish: "ruched",
          ...(spec?.schemaVersion === 2
            ? { garmentSpec: { ...spec, topology: { ...spec.topology, collar: "integrated_collar" } } }
            : {}),
        },
        provisionalVerify: pickText(
          "Verify natural drape folds and shoulder slip on Mia/first sample",
          "试样核验自然垂褶层次与肩线是否滑落",
          locale,
        ),
        followUp: {
          id: "fu_shoulder_stay",
          zone: pickText("Shoulder stability", "肩缝防滑", locale),
          question: pickText(
            "Confirm shoulder stay-tape width to prevent wide/draped neckline slippage.",
            "连裁领口易拉宽，需确认肩缝防拉伸朴条宽度。",
            locale,
          ),
          card: "sleeve_armhole",
        },
      },
      {
        id: "bound_collar",
        title: pickText("Self-fabric / rib narrow binding", "同料/罗纹窄包边收口", locale),
        confidencePct: 48,
        impact: {
          appearance: pickText("Minimalist thin edge with casual clean silhouette", "极简窄边，线条利落轻薄", locale),
          pattern: pickText("Adds bias/rib binding strip (ratio 0.82–0.92)", "新增领口捆条（针织按 0.82–0.92 缩率）", locale),
          seam: pickText("Single-needle or coverstitch topstitch along binding", "拉捆压 0.2 cm 明线或双针砍车", locale),
        },
        patch: {
          trimConfirmed: true,
          edgeFinish: "rib_binding",
          ...(spec?.schemaVersion === 2
            ? { garmentSpec: { ...spec, topology: { ...spec.topology, collar: "bound_collar", edgeFinish: "binding" } } }
            : {}),
        },
        provisionalVerify: pickText(
          "Verify neck opening stretch passes head cleanly without rippling",
          "试样核验领口套头松度且不翻翘起波浪",
          locale,
        ),
        followUp: null,
      },
    ],
  });

  const needsClosureDoubt =
    !garment.closureConfirmed ||
    !hasBack ||
    (isNonStretchWoven(garment) && garment.closure === "pull_on");
  if (needsClosureDoubt) {
    const backPin = findPin(
      garment,
      (p) => p.gate === "closure" || p.side === "back",
    );
    doubts.push({
      id: "doubt_back_closure",
      pinId: backPin?.id ?? null,
      side: hasBack ? (backPin?.side ?? "back") : "front",
      x: backPin?.x ?? 52,
      y: backPin?.y ?? 42,
      gate: "closure",
      card: "closure_studio",
      reworkTier: "P1",
      title: pickText("Donning & closure placement", "穿脱方式与开口位置", locale),
      question: pickText(
        "Which closure lets the wearer dress easily while keeping the target silhouette clean?",
        "优先采用哪种穿脱开合，兼顾顺利过头过胸与外观整洁？",
        locale,
      ),
      status: provisionals.doubt_back_closure
        ? "provisional"
        : resolutions.doubt_back_closure
          ? "resolved"
          : "open",
      chosenOptionId:
        resolutions.doubt_back_closure?.optionId ??
        provisionals.doubt_back_closure?.optionId ??
        null,
      options: [
        {
          id: "cb_invisible_zip",
          title: pickText("Center-back concealed zipper", "后中隐形拉链", locale),
          confidencePct: 76,
          impact: {
            appearance: pickText("Clean front & side profile; seam hidden at center back", "正面与侧面完全无破缝，外观最整洁", locale),
            pattern: pickText("Splits back bodice into 2 pieces with CB seam allowance", "后片一分为二，后中加 1.5 cm 止口", locale),
            seam: pickText("Requires CB stay-tape + concealed zip foot + hook", "后中贴拉链朴条，装隐拉配顶钩", locale),
          },
          patch: {
            closure: "invisible_zip",
            closureLocation: "center_back",
            hardwareFinish: "dyed_to_match",
            closureConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify zip waist-seam flatness and smooth pull past waist join",
            "试样核验拉链过腰节顺滑度与后中不起拱",
            locale,
          ),
          followUp: {
            id: "fu_cb_zip_length",
            zone: pickText("Zipper stop & facing", "隐拉长度与贴边", locale),
            question: pickText(
              "Confirm center-back zipper length (40 cm top / 55 cm dress) and back neck facing lock.",
              "确认后中隐形拉链净长（上衣约 40 cm / 连衣裙约 55 cm）及后领贴边收口。",
              locale,
            ),
            card: "closure_studio",
          },
        },
        {
          id: "left_side_zip",
          title: pickText("Left-side concealed zipper", "左侧缝隐形拉链", locale),
          confidencePct: 61,
          impact: {
            appearance: pickText("Preserves seamless whole back panel", "保留整片无破缝后背效果", locale),
            pattern: pickText("Back stays 1 folded piece; widens left side-seam allowance", "后片保整片不破缝，左侧缝加宽止口", locale),
            seam: pickText("Left underarm-to-waist zip join; tricky on thick seams", "左腋下至腰间装隐拉，厚料处需削薄", locale),
          },
          patch: {
            closure: "side_zip",
            closureLocation: "left_side",
            hardwareFinish: "dyed_to_match",
            closureConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify side-seam drape symmetry between left zip side and right side",
            "试样核验左侧装拉链后左右侧缝垂感是否对称",
            locale,
          ),
          followUp: null,
        },
        {
          id: "back_keyhole_pullon",
          title: pickText("Pull-on + back-neck keyhole & button", "后领水滴洞单扣套头", locale),
          confidencePct: isNonStretchWoven(garment) ? 28 : 72,
          impact: {
            appearance: pickText("Lightweight back neck detail with zero long zip stiffness", "后领精致轻盈，无长拉链硬挺感", locale),
            pattern: pickText("Adds 8–10 cm CB keyhole slit + ear loop; requires stretch or bust ease", "后领开 8–10 cm 水滴洞配耳仔，需足够胸围松量或弹力", locale),
            seam: pickText("Rolled binding around keyhole + single pearl/covered button", "水滴洞细滚边加钉珍珠扣/包扣", locale),
          },
          patch: {
            closure: "pull_on",
            closureLocation: "center_back",
            closureConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify head & shoulder pass-through smoothly in first toile",
            "首件试穿实测头部与肩部套脱是否顺畅",
            locale,
          ),
          followUp: isNonStretchWoven(garment)
            ? {
                id: "fu_woven_keyhole_ease",
                zone: pickText("Bust pass-through ease", "套头胸围松量", locale),
                question: pickText(
                  "Non-stretch woven pull-on requires >= +10 cm bust ease; confirm bust POM.",
                  "无弹梭织改套头需确保胸围松量不小于 +10 cm，请复核成衣胸围。",
                  locale,
                ),
                card: "dxf_frame",
              }
            : null,
        },
      ],
    });
  }

  const hemPin = findPin(
    garment,
    (p) =>
      p.side === "front" &&
      (p.preset === "hem_occlusion" || p.role === "exclude" || p.y >= 65),
  );
  if (garment.hemOcclusion === "tucked_estimate" || hemPin) {
    doubts.push({
      id: "doubt_hem_length",
      pinId: hemPin?.id ?? null,
      side: hemPin?.side ?? "front",
      x: hemPin?.x ?? 52,
      y: hemPin?.y ?? 76,
      gate: "silhouette",
      card: "hem_occlusion",
      reworkTier: "P1",
      title: pickText("Occluded hem length & contour", "遮挡下摆长度与摆型确认", locale),
      question: pickText(
        "How should the lower hem finish when worn untucked?",
        "自然垂放不塞下装时，下摆长度与造型按哪种方案起版？",
        locale,
      ),
      status: provisionals.doubt_hem_length
        ? "provisional"
        : resolutions.doubt_hem_length
          ? "resolved"
          : "open",
      chosenOptionId:
        resolutions.doubt_hem_length?.optionId ??
        provisionals.doubt_hem_length?.optionId ??
        null,
      options: [
        {
          id: "hem_hip_level",
          title: pickText("Hip-skimming clean straight hem", "盖过胯骨平下摆（常规衣长）", locale),
          confidencePct: 72,
          impact: {
            appearance: pickText("Versatile length that works both tucked and untucked", "可扎穿可外放，遮胯显比例", locale),
            pattern: pickText("Standard body length (56–60 cm for M); straight hem fold", "M 码衣长 56–60 cm，平直下摆加 2 cm 折边", locale),
            seam: pickText("2 cm coverstitch or narrow rolled hem", "2 cm 砍车双针或细卷边", locale),
          },
          patch: {
            garmentLength: "hip",
            hemOcclusion: "visible_level",
            hemFinish: "twin_needle",
            silhouetteConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify hem does not ride up when arms lift during fitting",
            "试穿抬手核验下摆上移量与盖胯位置",
            locale,
          ),
          followUp: null,
        },
        {
          id: "hem_waist_crop",
          title: pickText("High-waist cropped clean hem", "齐腰短款净边下摆", locale),
          confidencePct: 58,
          impact: {
            appearance: pickText("Clean cropped waist line with no excess fabric bulk", "高腰利落无堆积感，突出腰线", locale),
            pattern: pickText("Shortens body 8–10 cm; reduces lower waist flare", "衣长缩短 8–10 cm，收紧下摆围度", locale),
            seam: pickText("Narrow 1.2 cm fold hem or clear elastic stabilizer", "1.2 cm 窄折边或内加防卷透明条", locale),
          },
          patch: {
            garmentLength: "waist",
            hemOcclusion: "visible_level",
            hemFinish: "blind_rolled",
            silhouetteConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify seated/raised-arm exposure at waistline in toile",
            "试样核验抬手与坐姿露腰幅度是否合意",
            locale,
          ),
          followUp: {
            id: "fu_crop_length_pom",
            zone: pickText("Cropped length POM", "短款成衣衣长", locale),
            question: pickText(
              "Shortening to waist hem changes finished length POM; confirm exact cm target.",
              "改齐腰短款后成衣衣长变化较大，请复核精准衣长厘米数。",
              locale,
            ),
            card: "dxf_frame",
          },
        },
        {
          id: "hem_curved_shirt",
          title: pickText("Curved shirt-tail hem", "前后微弧衬衫式下摆", locale),
          confidencePct: 49,
          impact: {
            appearance: pickText("Soft side rise elongates legs and eases hip movement", "两侧微弧提高腿部比例，活动不绷胯", locale),
            pattern: pickText("Curves side hem up 3–4 cm; requires curved bias fold", "侧缝起翘 3–4 cm，需按弧线收省/归拔", locale),
            seam: pickText("3–6 mm narrow baby-rolled hem to avoid puckering", "3–6 mm 极细卷边防止弧位起扭", locale),
          },
          patch: {
            garmentLength: "hip",
            hemOcclusion: "visible_curved",
            hemFinish: "blind_rolled",
            silhouetteConfirmed: true,
          },
          provisionalVerify: pickText(
            "Check curved hem roll flatness with zero puckering",
            "试样检查弧形下摆卷边是否平服无扭结",
            locale,
          ),
          followUp: null,
        },
      ],
    });
  }

  const splicePin = findPin(
    garment,
    (p) => p.role === "splice" || p.preset === "surface_splicing",
  );
  if (isSheerOrLace(garment) || splicePin) {
    doubts.push({
      id: "doubt_sheer_splice",
      pinId: splicePin?.id ?? null,
      side: splicePin?.side ?? "front",
      x: splicePin?.x ?? 28,
      y: splicePin?.y ?? 45,
      gate: "fabric",
      card: "surface_splicing",
      reworkTier: "P2",
      title: pickText("Sheer splicing & lining boundary", "透视拼料与里衬分界做法", locale),
      question: pickText(
        "How should the sheer/mesh area meet the opaque bodice and interior seams?",
        "网纱/蕾丝透视区与衣身里衬、内部缝份怎么收口？",
        locale,
      ),
      status: provisionals.doubt_sheer_splice
        ? "provisional"
        : resolutions.doubt_sheer_splice
          ? "resolved"
          : "open",
      chosenOptionId:
        resolutions.doubt_sheer_splice?.optionId ??
        provisionals.doubt_sheer_splice?.optionId ??
        null,
      options: [
        {
          id: "lined_body_sheer_sleeves",
          title: pickText("Opaque lined bodice + sheer single-layer sleeves", "衣身全里不透 + 袖子单层透视", locale),
          confidencePct: 79,
          impact: {
            appearance: pickText("Secure non-sheer torso with airy translucent sleeves", "衣身防透实穿，袖部保留轻盈透视感", locale),
            pattern: pickText("Adds front & back body lining pieces (-1.5 cm at hem)", "新增前后衣身里布裁片（里布比面料短 1.5 cm）", locale),
            seam: pickText("Armhole seam enclosed cleanly between shell and lining", "袖窿拼缝包进面里之间，外观不露毛边", locale),
          },
          patch: {
            surfaceSplicing: "sheer_sleeves_opaque_body",
            lining: "half_lined",
            fabricConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify armhole seam thickness & opacity contrast under studio light",
            "试样在自然光下核验袖窿接缝厚度与透视过渡",
            locale,
          ),
          followUp: null,
        },
        {
          id: "double_mesh_body",
          title: pickText("Double-layer self-mesh bodice (no separate lining)", "衣身双层同料网纱叠衬（省单独里布）", locale),
          confidencePct: 63,
          impact: {
            appearance: pickText("Unified color & stretch recovery with soft semi-sheer haze", "面里同色同弹不抽皱，呈柔和微透质感", locale),
            pattern: pickText("Duplicates front/back shell patterns at 1:1 stretch", "前后衣身按 1:1 裁双层同料网纱", locale),
            seam: pickText("4-thread fine overlock + concealed French seam on sleeves", "衣身四线密拷，透视袖做 3 mm 细来去缝", locale),
          },
          patch: {
            surfaceSplicing: "sheer_sleeves_opaque_body",
            lining: "full_lined",
            fabricConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify opacity level and dual-layer drape recovery",
            "试样核验双层网纱遮蔽度与回弹垂感",
            locale,
          ),
          followUp: null,
        },
        {
          id: "unlined_sheer_bound",
          title: pickText("Full single-layer sheer with 4 mm net binding", "通身单层透视 + 4 mm 细包边止口", locale),
          confidencePct: 38,
          impact: {
            appearance: pickText("Runway editorial sheer finish (worn over camisole)", "高定全透视轻薄效果（需内搭吊带）", locale),
            pattern: pickText("Zero lining pieces; minimal fabric & labor cost", "无里布裁片，用料与工时最少", locale),
            seam: pickText("All internal seams finished with 4 mm mesh binding", "全部内部接缝改用 4 mm 网纱细包边", locale),
          },
          patch: {
            lining: "unlined_sheer",
            fabricConfirmed: true,
          },
          provisionalVerify: pickText(
            "Verify 4 mm seam binding does not scratch skin at armhole",
            "试穿核验袖窿细包边贴肤是否磨人",
            locale,
          ),
          followUp: null,
        },
      ],
    });
  }

  return doubts;
}

/**
 * Panorama 05: Structured Pattern Work Order aggregating confirmed specs,
 * contradictions, held zones, provisional-to-verify items, linked follow-ups, and POM methods.
 */
export function buildPatternWorkOrder(
  garment = {},
  { gates = {}, hasFront = Boolean(garment?.frontImage), hasBack = Boolean(garment?.backImage), locale = "zh-CN" } = {},
) {
  const contradictions = detectGarmentContradictions(garment, { hasFront, hasBack, locale });
  const reworkQueue = sortGatesByReworkCost(gates, contradictions, locale);
  const visualDoubts = buildVisualDoubts(garment, { hasBack, locale });

  const heldZones = [];
  if (garment?.draftHoldReason) {
    heldZones.push({
      zone: pickText("Designer manual drafting hold", "设计师手动暂缓起版", locale),
      reason: garment.draftHoldReason,
      card: "view_pair",
    });
  }
  for (const item of contradictions) {
    if (item.tier === "P1") {
      heldZones.push({
        zone: item.holdZone,
        reason: item.title,
        card: item.card,
      });
    }
  }

  const provisionalItems = Object.entries(garment?.provisionalDecisions ?? {})
    .filter(([, value]) => Boolean(value))
    .map(([doubtId, value]) => ({
      doubtId,
      zone: value.zone || doubtId,
      chosenOption: value.optionTitle || value.optionId || "",
      verifyInSample: value.verifyInSample || "",
      card: value.card || "source_board",
    }));

  const followUpMap = new Map();
  for (const doubt of visualDoubts) {
    const resolved = garment?.doubtResolutions?.[doubt.id];
    const prov = garment?.provisionalDecisions?.[doubt.id];
    const pickedId = resolved?.optionId ?? prov?.optionId;
    if (!pickedId) continue;
    const option = doubt.options.find((opt) => opt.id === pickedId);
    if (option?.followUp) {
      followUpMap.set(option.followUp.id, {
        ...option.followUp,
        triggeredBy: `${doubt.title} → ${option.title}`,
      });
    }
  }
  const followUpQuestions = [...followUpMap.values()];

  const spec = garment?.garmentSpec;
  const pom = spec?.measurements?.pom ?? {};
  const measurementMethods = MEASUREMENT_METHODS.map((item) => ({
    key: item.key,
    label: pickText(item.labelEn, item.labelZh, locale),
    valueCm: Number.isFinite(pom[item.key]) ? pom[item.key] : null,
    method: pickText(item.methodEn, item.methodZh, locale),
  }));

  const passedCount = reworkQueue.filter((g) => g.passed).length;
  const hasV2Ready =
    spec === undefined ||
    (hasReadyV2Fabric(spec) && hasLockedV2Measurements(spec) && hasCompleteTopology(spec.topology));

  let status = "IN_CLARIFICATION";
  if (heldZones.length > 0) {
    status = "HOLD_KEY_ZONES";
  } else if (provisionalItems.length > 0) {
    status = "PROVISIONAL_DRAFT";
  } else if (passedCount === 8 && hasV2Ready) {
    status = "READY_TO_DRAFT";
  }

  const statusLabels = {
    HOLD_KEY_ZONES: pickText(
      "Hold key zones — resolve conflicts first",
      "关键部位暂缓作图（先解冲突）",
      locale,
    ),
    PROVISIONAL_DRAFT: pickText(
      "Provisional work order — verify marked items on sample",
      "可按暂定起版（含待试样验证项）",
      locale,
    ),
    READY_TO_DRAFT: pickText(
      "Ready to draft — zero conflicts",
      "可正式起版（零冲突）",
      locale,
    ),
    IN_CLARIFICATION: pickText(
      "Clarifying structure by rework cost",
      "按返版代价澄清中",
      locale,
    ),
  };

  const clothTestReceipt = spec?.fabric?.clothTestReceipt ?? null;
  const clothTestSummary = clothTestReceipt
    ? formatClothTestReceiptLine(clothTestReceipt, locale)
    : null;

  return {
    status,
    statusLabel: statusLabels[status],
    passedGateCount: passedCount,
    totalGateCount: reworkQueue.length,
    contradictionCount: contradictions.filter((c) => c.kind === "conflict").length,
    triggerCount: contradictions.filter((c) => c.kind === "trigger").length,
    contradictions,
    reworkQueue,
    visualDoubts,
    heldZones,
    provisionalItems,
    followUpQuestions,
    measurementMethods,
    clothTestReceipt,
    clothTestSummary,
  };
}

export function buildGarmentClarification(garment, options = {}) {
  const workOrder = buildPatternWorkOrder(garment, options);
  const topPriority = workOrder.reworkQueue.find((g) => !g.passed || g.hasConflict) ?? null;
  return {
    status: workOrder.status,
    statusLabel: workOrder.statusLabel,
    topPriorityGate: topPriority?.key ?? null,
    topPriorityCard: topPriority?.card ?? "ready_seal",
    contradictions: workOrder.contradictions,
    reworkQueue: workOrder.reworkQueue,
    visualDoubts: workOrder.visualDoubts,
    heldZones: workOrder.heldZones,
    provisionalItems: workOrder.provisionalItems,
    followUpQuestions: workOrder.followUpQuestions,
    measurementMethods: workOrder.measurementMethods,
  };
}
