import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";

/* ------------------------------------------------------------------
   Zero-dependency RFC-1951 / PKZIP archive builder
------------------------------------------------------------------ */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries) {
  // entries: Array<{ name: string, data: Buffer }>
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data, "utf8");
    const crc = crc32(raw);

    // Store already-compressed images (png/jpg/webp) without deflate for speed & zero bloat
    const alreadyCompressed = /\.(png|jpe?g|webp)$/i.test(entry.name);
    const compressed = alreadyCompressed ? raw : deflateRawSync(raw, { level: 6 });
    const method = alreadyCompressed ? 0 : 8;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8); // compression method
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localChunks.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

/* ------------------------------------------------------------------
   Plain-Language Zero-Context Worker Brief & Offline Image Gallery
   (Strictly ZERO internal UI preset IDs or app jargon!)
------------------------------------------------------------------ */
const PLAIN_MAP = {
  scopeTarget: {
    top_only: "仅制作上衣单品（严格剥离下装/裤装/半裙）",
    dress_only: "仅制作连衣裙单品（排除外套与配饰）",
    full_set: "整套上下装联合建模",
    bottom_only: "仅制作下装单品（排除上衣）",
  },
  surfaceFinish: {
    matte: "哑光雾面（Matte）",
    soft_sheen: "微光柔丝（Soft sheen）",
    glossy_satin: "高光缎面（Glossy satin）",
    washed_vintage: "水洗磨毛质感（Washed vintage）",
  },
  silhouette: {
    bodycon: "贴身塑形（Bodycon close-fitted）",
    skimming: "微松顺身（Skimming semi-fitted）",
    draped: "垂坠流动（Fluid draped）",
    architectural: "雕塑挺括（Structured architectural）",
  },
  length: {
    crop: "超短露腰款（Cropped）",
    waist: "齐腰常规款（Waist length）",
    hip: "盖胯标准款（Hip length）",
    tunic: "中长过臀款（Tunic length）",
    mini: "短款 / 迷你裙长（Mini）",
    midi: "过膝中长款（Midi）",
    maxi: "曳地长款（Maxi）",
    high_slit: "高开衩长款（Maxi with high slit）",
  },
  hemOcclusion: {
    visible_level: "下摆完整可见，水平平齐收口",
    visible_curved: "下摆完整可见，前后中略垂微弧摆",
    tucked_estimate: "参考图下摆被裤装/裙腰遮挡，按高胯塞入平齐下摆建模（不含裤装/裙装）",
    split_asymmetric: "侧缝开衩或前短后长非对称下摆",
  },
  hemFinish: {
    twin_needle: "双针平拷下摆",
    rib_band: "螺纹下摆收口",
    drawcord_hem: "抽绳可调下摆",
    blind_rolled: "暗缝细卷边下摆",
  },
  fabric: {
    satin: "液态真丝缎（Liquid silk satin）",
    jersey: "弹力平纹针织（Stretch jersey knit）",
    rib_knit: "坑条罗纹针织（Rib knit）",
    twill: "挺括斜纹梭织（Structured woven twill）",
    poplin: "纯棉府绸衬衫布（Crisp cotton poplin）",
    denim: "丹宁牛仔布（Woven denim）",
    lace_mesh: "蕾丝弹力网纱（Stretch lace & sheer mesh）",
    chiffon: "轻盈雪纺纱（Sheer chiffon）",
    heavy_knit: "厚实毛衣肌理针织（Heavy sweater knit）",
    french_terry: "卫衣毛圈抓绒（French terry fleece）",
  },
  surfaceSplicing: {
    solid_uniform: "通身同料纯色，无印花或异料拼接",
    sheer_sleeves_opaque_body: "透视网纱袖子/上片 + 不透明主身片分区拼接",
    lace_yoke_trim: "蕾丝花边拼接上胸、后背上缘与袖口边缘",
    contrast_collar_cuff: "撞色领口与袖口拼边",
    chest_placed_graphic: "前胸定位单花 / 局部印花",
    allover_placed_print: "满印循环 / 条纹格纹铺贴",
  },
  lining: {
    full_lined: "全里衬不透光",
    half_lined: "半里衬（主体内衬，局部微透）",
    unlined_sheer: "单层无里衬",
  },
  neckline: {
    crew: "经典圆领（Crew neckline）",
    v_neck: "V 字领（V-neckline）",
    boat: "船领 / 一字横领（Boat neckline）",
    square: "柔方领（Soft square neckline）",
    sweetheart: "心形领（Sweetheart neckline）",
    stand_collar: "立领 / 半高领（Stand / Mock collar）",
    polo_collar: "翻领 / Polo 领（Turn-down collar）",
    halter: "挂脖领（Halter neckline）",
    criss_cross: "交叉缠绕领（Criss-cross wrap neckline）",
    cowl_off: "荡领 / 一字露肩（Cowl / Off-shoulder）",
  },
  sleeveStyle: {
    sleeveless: "无袖（Sleeveless）",
    cap_sleeve: "盖肩小飞袖（Cap sleeve）",
    short_cap: "短袖（Short sleeve）",
    three_quarter: "七分袖（Three-quarter sleeve）",
    wrist_long: "贴腕长袖（Full wrist-length sleeve）",
  },
  sleeveCut: {
    set_in: "正肩合体装袖（Set-in）",
    drop_shoulder: "落肩宽松肩线（Drop shoulder）",
    raglan: "插肩袖（Raglan）",
    bishop_puff: "灯笼泡泡袖（Bishop / Puff）",
    bell_flare: "喇叭微喇袖（Bell flare）",
    dolman: "蝙蝠连身袖（Dolman）",
  },
  cuffFinish: {
    straight_hem: "直筒净口袖口",
    rib_cuff: "螺纹收口袖口",
    elastic_gather: "松紧橡筋收口",
    button_cuff: "衬衫扣克夫袖口",
    slit_thumbhole: "开衩 / 拇指洞袖口",
  },
  strapStyle: {
    spaghetti: "细肩带（Spaghetti straps）",
    halter_tie: "颈后系带挂脖（Halter tie）",
    off_shoulder: "一字露肩防滑锚点（Off-shoulder）",
    strapless_grip: "无肩带抹胸防滑上口（Strapless grip）",
  },
  closure: {
    pull_on: "高弹套穿，无外露拉链或纽扣（Pull-on）",
    invisible_zip: "后中隐形拉链（Center-back invisible zip）",
    side_zip: "左侧缝隐形拉链（Left side-seam zip）",
    front_half_zip: "前中半拉链门襟（Center-front half-zip）",
    front_full_zip: "前中全开拉链（Full center-front zip）",
    button_placket: "前门襟排扣（Front button placket）",
    lace_up: "后背束身穿孔绑带（Corset lace-up back）",
    open_tie: "露背系带 / 暗扣（Open tie-back）",
  },
  closureLocation: {
    none: "无开合口",
    center_front: "前中线",
    center_back: "后中线",
    left_side: "左侧缝",
  },
  hardwareFinish: {
    none: "无金属五金",
    dyed_to_match: "同色隐形配饰",
    silver_metal: "亮银金属五金",
    matte_black: "哑黑金属五金",
    antique_brass: "古铜 / 淡金五金",
  },
  edgeFinish: {
    clean_faced: "净面暗包边（无外露明线）",
    rib_binding: "螺纹滚领包边",
    lace_trim: "蕾丝波齿花边饰边",
    lettuce_ruffle: "木耳卷边 / 荷叶花边",
    ruched: "抽褶结饰与软褶边缘",
    boned_seam: "鱼骨通道与结构明线",
    piping_bound: "嵌条滚边工艺",
    raw_fringe: "毛边 / 流苏工艺",
  },
  corsetBoning: {
    none: "无鱼骨柔顺身片",
    front_twin: "前片双鱼骨通道",
    full_boned: "全周束身鱼骨通道",
    cup_darts: "立体胸杯省道塑形",
  },
  ruchingStyle: {
    smooth: "平滑无抽褶",
    side_gather: "腰侧集中抽褶结饰",
    center_drawstring: "前中抽绳褶皱",
    elastic_shirred: "细密橡筋抽褶通道",
    box_pleat: "工字褶 / 刀褶",
    accordion_pleat: "风琴压褶褶裥",
  },
  ruchingZone: {
    center_bust: "前胸中线区域",
    side_waist: "腰侧缝区域",
    shoulder_cap: "肩头 / 袖山区域",
    all_over: "全身均匀分布",
  },
  avatarStandard: {
    mia_apose: "标准女装 A-Pose (Mia)",
    cn_165_84a: "国标女装 165/84A",
    us_4_std: "欧美标准女装 US 4",
  },
};

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hexToRgbTuple(hex) {
  const clean = String(hex || "#16151a").replace("#", "");
  if (clean.length !== 6) return "RGB(22, 21, 26)";
  return `RGB(${parseInt(clean.slice(0, 2), 16)}, ${parseInt(clean.slice(2, 4), 16)}, ${parseInt(clean.slice(4, 6), 16)})`;
}

export function buildZeroContextSpecs(garment) {
  const pinSummary =
    Array.isArray(garment.pins) && garment.pins.length > 0
      ? garment.pins
          .map(
            (p) =>
              `${p.label}（${p.side === "back" ? "背面" : "正面"} ${Math.round(p.x)}%,${Math.round(p.y)}%）`,
          )
          .join(" · ")
      : null;

  const secondaryColor = garment.secondaryColorHex
    ? ` / 撞色副色 ${garment.secondaryColorName || ""} ${garment.secondaryColorHex.toUpperCase()}`
    : "";

  const physicsParts = [];
  if (typeof garment.gsmWeight === "number") physicsParts.push(`${garment.gsmWeight} GSM`);
  if (typeof garment.drapeLevel === "number") physicsParts.push(`垂坠 ${garment.drapeLevel}/100`);
  if (typeof garment.stretchLevel === "number") physicsParts.push(`弹力 ${garment.stretchLevel}/100`);
  if (typeof garment.sheerOpacity === "number" && garment.sheerOpacity > 0) {
    physicsParts.push(`透视度 ${garment.sheerOpacity}%`);
  }

  const measureParts = [];
  if (typeof garment.garmentLengthCm === "number") {
    measureParts.push(`衣长 ${garment.garmentLengthCm} cm`);
  }
  if (typeof garment.chestEaseCm === "number") {
    measureParts.push(`胸围松量 +${garment.chestEaseCm} cm`);
  }

  const rows = [
    ["款名 / Garment", garment.title || "Untitled Garment"],
    [
      "目标范围 / Scope",
      PLAIN_MAP.scopeTarget[garment.scopeTarget] || "按参考图主款执行",
    ],
    [
      "基准主色与光泽 / Base Color",
      `${garment.baseColorName || "未指定"} · ${(garment.baseColorHex || "#16151a").toUpperCase()} · ${hexToRgbTuple(garment.baseColorHex)} · ${PLAIN_MAP.surfaceFinish[garment.surfaceFinish] || "哑光雾面"}${secondaryColor}`,
    ],
    [
      "廓形与松紧 / Silhouette",
      PLAIN_MAP.silhouette[garment.silhouette] || garment.silhouette || "按参考图",
    ],
    [
      "衣长与裙长 / Length",
      PLAIN_MAP.length[garment.garmentLength] || garment.garmentLength || "按参考图",
    ],
    [
      "下摆与工艺 / Hem & Finish",
      `${PLAIN_MAP.hemOcclusion[garment.hemOcclusion] || "自然下摆"} · ${PLAIN_MAP.hemFinish[garment.hemFinish] || "双针平拷"}`,
    ],
    [
      "主面料与物理参数 / Fabric",
      `${PLAIN_MAP.fabric[garment.fabric] || garment.fabric || "按参考图"}${physicsParts.length ? `（${physicsParts.join(" · ")}）` : ""}`,
    ],
    [
      "拼料与印花分区 / Splicing",
      PLAIN_MAP.surfaceSplicing[garment.surfaceSplicing] || "通身同料纯色",
    ],
    [
      "里衬与透度 / Lining",
      PLAIN_MAP.lining[garment.lining] || "按参考图",
    ],
    [
      "领型与边饰 / Neckline & Trim",
      `${PLAIN_MAP.neckline[garment.neckline] || garment.neckline || "按参考图"} · ${PLAIN_MAP.edgeFinish[garment.edgeFinish] || "净面暗包边"}`,
    ],
    [
      "袖型、肩线与袖口 / Sleeves",
      `${PLAIN_MAP.sleeveStyle[garment.sleeveStyle] || garment.sleeveStyle || "按参考图"} · ${PLAIN_MAP.sleeveCut[garment.sleeveCut] || "正肩合体"} · ${PLAIN_MAP.cuffFinish[garment.cuffFinish] || "直筒净口"}`,
    ],
    [
      "肩带与支撑 / Straps",
      garment.sleeveStyle === "sleeveless"
        ? PLAIN_MAP.strapStyle[garment.strapStyle] || "按参考图"
        : "随袖身自然承托",
    ],
    [
      "穿脱、位置与五金 / Closure",
      `${PLAIN_MAP.closure[garment.closure] || garment.closure || "按参考图"} · ${PLAIN_MAP.closureLocation[garment.closureLocation] || "按图"} · ${PLAIN_MAP.hardwareFinish[garment.hardwareFinish] || "同色隐形"}`,
    ],
    [
      "内部结构与褶皱 / Structure",
      `${PLAIN_MAP.corsetBoning[garment.corsetBoning] || "无鱼骨"} · ${PLAIN_MAP.ruchingStyle[garment.ruchingStyle] || "平滑"}${garment.ruchingStyle && garment.ruchingStyle !== "smooth" && garment.ruchingZone ? `（${PLAIN_MAP.ruchingZone[garment.ruchingZone] || garment.ruchingZone}）` : ""}`,
    ],
    [
      "基码人台与纸样 / Pattern",
      `${garment.sizeBase || "M"} · ${PLAIN_MAP.avatarStandard[garment.avatarStandard] || "标准 A-Pose"}${measureParts.length ? ` · ${measureParts.join(" / ")}` : ""}${garment.dxfName ? `（附 DXF：${garment.dxfName}）` : ""}`,
    ],
    [
      "背面与搭配剥离 / Exclusions",
      `${garment.backNote || "按背面参考图执行"}。${garment.excludeLowerGarment === false ? "" : "排除非本款下装。"}${garment.excludeAccessories === false ? "" : "排除人物、头发、鞋包与首饰。"}`,
    ],
  ];
  if (pinSummary) {
    rows.push(["图上视觉标注点 / Photo Pins", pinSummary]);
  }
  return rows;
}

export function buildWorkerBriefMarkdown({
  packId,
  garment,
  imageEntries,
  evaluation,
  createdAt,
}) {
  const specs = buildZeroContextSpecs(garment);
  const lines = [
    `# Zero-Context Garment Handoff Brief · ${garment.title || "Garment"}`,
    "",
    `- **Pack ID**: \`${packId}\``,
    `- **Exported At**: ${new Date(createdAt).toISOString()}`,
    `- **Images Included**: ${imageEntries.length} self-contained files in \`images/\``,
    `- **Human Visual Sign-Off**: ${garment.humanApproved ? "APPROVED" : "REFERENCE_ONLY"}`,
    evaluation
      ? `- **Multimodal Gate Verification**: ${evaluation.model} (${evaluation.visionAttachedCount ?? 0} images inspected, overallReady=${Math.round((evaluation.overallReady ?? 0) * 100)}%)`
      : "- **Multimodal Gate Verification**: Not recorded",
    "",
    "## 1. Image Pack Manifest (Read Every Image Before Drafting)",
    "",
    "| # | File | Role | Description | SHA-256 (12) |",
    "|---:|---|---|---|---|",
    ...imageEntries.map(
      (img, idx) =>
        `| ${idx + 1} | \`${img.path}\` | \`${img.role}\` | ${img.label} | \`${img.sha256.slice(0, 12)}\` |`,
    ),
    "",
    "## 2. Plain-Language Garment Construction Specification",
    "",
    "This handoff requires ZERO prior chat context and ZERO proprietary UI preset knowledge. Follow the confirmed visual references and plain-language construction rules below:",
    "",
    "| Attribute | Confirmed Construction Rule |",
    "|---|---|",
    ...specs.map(([k, v]) => `| ${k} | ${v} |`),
    "",
    "## 3. Worker Execution Guardrails",
    "",
    "1. Model ONLY the target garment shown in `images/01_reference_front.*` and `images/02_reference_back.*`.",
    "2. Exclude separate styling items (trousers, skirts, belts, shoes, jewelry, hair, backdrop).",
    "3. If an approved visual sign-off render (`images/04_approved_*`) is present, treat its construction silhouette and key-part proportions as the final human-approved target.",
    "4. Match the confirmed base color hex and RGB values above, excluding photo highlights and cast shadows.",
    "",
  ];
  return lines.join("\n");
}

export function buildOfflineGalleryHtml({
  packId,
  garment,
  imageEntries,
  workerBriefMd,
  evaluation,
  zipDownloadHref,
  createdAt,
}) {
  const specs = buildZeroContextSpecs(garment);
  const cardsHtml = imageEntries
    .map((img, idx) => {
      const dataUrl = `data:${img.mime};base64,${img.buffer.toString("base64")}`;
      return `
      <figure class="card">
        <a href="${dataUrl}" target="_blank" rel="noreferrer" class="stage" title="点击查看大图">
          <img src="${dataUrl}" alt="${escapeHtml(img.label)}" />
        </a>
        <figcaption class="caption">
          <div class="caption-top">
            <span class="idx">0${idx + 1}</span>
            <strong>${escapeHtml(img.label)}</strong>
          </div>
          <div class="caption-meta">${escapeHtml(img.path)}</div>
        </figcaption>
      </figure>`;
    })
    .join("\n");

  const specItemsHtml = specs
    .map(
      ([k, v]) =>
        `<div class="spec-item"><dt>${escapeHtml(k.split(" / ")[0])}</dt><dd>${escapeHtml(v)}</dd></div>`,
    )
    .join("\n");

  const downloadBtnHtml = zipDownloadHref
    ? `<a class="btn-primary" href="${escapeHtml(zipDownloadHref)}" download>下载交付包 (.zip)</a>`
    : "";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>交付图库 · ${escapeHtml(garment.title || "Garment")}</title>
<style>
  :root {
    --bg: #f5f4f0;
    --surface: #ffffff;
    --subtle: #efede6;
    --ink: #111214;
    --muted: #56585e;
    --border: #e1dfd6;
    --accent: #d9381e;
    --pass: #0f7b4f;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "Instrument Sans", "Noto Sans SC", sans-serif;
    font-size: 15px;
    line-height: 1.45;
  }
  .wrap { max-width: 1280px; margin: 0 auto; padding: 28px 24px 64px; }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 18px 24px;
    margin-bottom: 24px;
  }
  h1 { margin: 0 0 4px; font-size: 18px; letter-spacing: -0.02em; }
  .sub { margin: 0; font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .btn-primary {
    display: inline-flex;
    align-items: center;
    padding: 9px 18px;
    border-radius: 999px;
    background: var(--pass);
    color: #fff;
    text-decoration: none;
    font-size: 13px;
    font-weight: 600;
  }
  .btn-secondary {
    display: inline-flex;
    align-items: center;
    padding: 9px 16px;
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--border);
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
    gap: 24px;
    margin-bottom: 28px;
  }
  .card {
    margin: 0;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 22px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .stage {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--subtle);
    min-height: 480px;
    height: 520px;
    padding: 16px;
  }
  .stage img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    border-radius: 12px;
  }
  .caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px;
    border-top: 1px solid var(--border);
  }
  .caption-top { display: flex; align-items: center; gap: 8px; font-size: 15px; }
  .idx { font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 700; color: var(--accent); }
  .caption-meta { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 20px 24px;
    margin-bottom: 20px;
  }
  .panel h2 { margin: 0 0 14px; font-size: 18px; }
  .spec-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 12px 24px;
    margin: 0;
  }
  .spec-item {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--border);
  }
  .spec-item dt { color: var(--muted); font-size: 13px; flex-shrink: 0; }
  .spec-item dd { margin: 0; font-size: 13px; font-weight: 500; text-align: right; }
  details summary {
    cursor: pointer;
    font-size: 15px;
    font-weight: 600;
    color: var(--ink);
  }
  pre {
    margin: 14px 0 0;
    padding: 16px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow-x: auto;
    font-size: 13px;
    line-height: 1.55;
    white-space: pre-wrap;
  }
  @media (max-width: 640px) {
    .grid { grid-template-columns: 1fr; }
    .stage { min-height: 360px; height: 400px; }
  }
</style>
</head>
<body>
  <main class="wrap">
    <header>
      <div>
        <h1>${escapeHtml(garment.title || "Garment")}</h1>
        <p class="sub">${escapeHtml(packId)} · ${imageEntries.length} 张原图 · ${garment.humanApproved ? "已签核" : "参考图包"} · ${escapeHtml(new Date(createdAt).toLocaleDateString("zh-CN"))}${evaluation?.model ? ` · ${escapeHtml(evaluation.model)}` : ""}</p>
      </div>
      <div class="actions">
        ${downloadBtnHtml}
        <button class="btn-secondary" type="button" onclick="navigator.clipboard?.writeText(document.getElementById('brief-md').textContent); this.textContent='已复制';">复制 Brief</button>
      </div>
    </header>

    <section class="grid" aria-label="交付成衣图库">
      ${cardsHtml}
    </section>

    <section class="panel">
      <h2>规格清单</h2>
      <dl class="spec-grid">
        ${specItemsHtml}
      </dl>
    </section>

    <section class="panel">
      <details>
        <summary>WORKER_BRIEF.md</summary>
        <pre id="brief-md">${escapeHtml(workerBriefMd)}</pre>
      </details>
    </section>
  </main>
</body>
</html>`;
}

export function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}
