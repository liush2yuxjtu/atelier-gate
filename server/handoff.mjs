import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { identifyRasterImage } from "./images.mjs";
import { getTeeFitTier, INTERLINING_ZONES, LEGACY_POM_KEYS, POM_KEYS, isPomValue } from "../shared/garment-spec.mjs";
import { inspections } from "../shared/atlas-inspections.mjs";
import { isCountReference, patternReferences } from "../shared/pattern-reference.mjs";
import { buildPatternWorkOrder } from "../shared/module01-clarifier.mjs";
import { LOCKED_COMPARE_CLOTHS, getErpStretchTier } from "../shared/fabric-stretch-tiers.mjs";

const GALLERY_SCRIPT = `document.getElementById("copy-brief").addEventListener("click", async ({ currentTarget }) => {
  const brief = document.getElementById("brief-md");
  try {
    await navigator.clipboard.writeText(brief.textContent);
  } catch {
    brief.closest("details").open = true;
    const range = document.createRange();
    range.selectNodeContents(brief);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    if (!document.execCommand("copy")) return;
  }
  currentTarget.textContent = currentTarget.dataset.copied;
});`;
const scriptHash = createHash("sha256").update(GALLERY_SCRIPT).digest("base64");
const INLINE_GALLERY_CSP = `default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'; base-uri 'none'; form-action 'none'`;
export const GALLERY_CSP = `${INLINE_GALLERY_CSP}; frame-ancestors 'none'; sandbox allow-scripts allow-downloads allow-popups`;
import { deflateRawSync } from "node:zlib";

export async function readLocalCheckPng(path) {
  if (typeof path !== "string" || !/\.png$/i.test(path)) return null;
  const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  const file = await open(path, flags).catch(() => null);
  if (!file) return null;
  try {
    if (!(await file.stat()).isFile()) return null;
    const buffer = await file.readFile();
    const image = identifyRasterImage(buffer);
    return image?.mime === "image/png" ? { buffer, ...image } : null;
  } finally {
    await file.close();
  }
}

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

const PLAIN_MAP_EN = {
  scopeTarget: {
    top_only: "Top garment only (strictly exclude trousers, skirts, and lower garments)",
    dress_only: "One-piece dress only (exclude outerwear and accessories)",
    full_set: "Full coordinated upper and lower set",
    bottom_only: "Lower garment only (exclude upper-body tops)",
  },
  surfaceFinish: {
    matte: "Matte",
    soft_sheen: "Soft sheen",
    glossy_satin: "Glossy satin",
    washed_vintage: "Washed vintage",
  },
  silhouette: {
    bodycon: "Bodycon close-fitted",
    skimming: "Skimming semi-fitted",
    draped: "Fluid draped",
    architectural: "Structured architectural",
  },
  length: {
    crop: "Cropped (waist-above)",
    waist: "Waist length",
    hip: "Hip length",
    tunic: "Tunic length (mid-thigh)",
    mini: "Mini length",
    midi: "Midi length (below knee)",
    maxi: "Maxi length (floor-skimming)",
    high_slit: "Maxi length with high leg slit",
  },
  hemOcclusion: {
    visible_level: "Fully visible level straight hem",
    visible_curved: "Fully visible softly curved hem",
    tucked_estimate:
      "Hem tucked behind trousers/skirt in reference; model as clean hip-level straight hem (exclude lower garment)",
    split_asymmetric: "Side-split or high-low asymmetric hem",
  },
  hemFinish: {
    twin_needle: "Twin-needle coverstitch hem",
    rib_band: "Rib-knit hem band",
    drawcord_hem: "Adjustable drawcord hem",
    blind_rolled: "Blind rolled hem",
  },
  fabric: {
    satin: "Liquid silk satin",
    jersey: "Stretch jersey knit",
    rib_knit: "Ribbed knit",
    twill: "Structured woven twill",
    poplin: "Crisp cotton poplin",
    denim: "Woven denim",
    lace_mesh: "Stretch lace and sheer mesh",
    chiffon: "Lightweight sheer chiffon",
    heavy_knit: "Heavy sweater rib knit",
    french_terry: "French terry fleece",
  },
  surfaceSplicing: {
    solid_uniform: "Solid uniform single-fabric construction, no prints or splicing",
    sheer_sleeves_opaque_body: "Sheer mesh sleeves/yoke spliced onto opaque bodice",
    lace_yoke_trim: "Lace trim spliced along upper chest, back yoke, and cuffs",
    contrast_collar_cuff: "Contrast collar and cuff trim",
    chest_placed_graphic: "Placed front-chest graphic motif",
    allover_placed_print: "All-over repeat print, stripe, or plaid",
  },
  lining: {
    full_lined: "Fully lined opaque interior",
    half_lined: "Half-lined bodice with light lower drape",
    unlined_sheer: "Single-layer unlined construction",
  },
  neckline: {
    crew: "Classic crew neckline",
    v_neck: "V-neckline",
    boat: "Boat neckline",
    square: "Soft square neckline",
    sweetheart: "Sweetheart neckline",
    stand_collar: "Stand / mock collar",
    polo_collar: "Turn-down polo collar",
    halter: "Halter neckline",
    criss_cross: "Criss-cross wrapped neckline",
    cowl_off: "Draped cowl / off-shoulder neckline",
  },
  sleeveStyle: {
    sleeveless: "Sleeveless",
    cap_sleeve: "Cap sleeve",
    short_cap: "Short sleeve",
    three_quarter: "Three-quarter sleeve",
    wrist_long: "Full wrist-length sleeve",
  },
  sleeveCut: {
    set_in: "Set-in fitted shoulder",
    drop_shoulder: "Relaxed drop-shoulder",
    raglan: "Raglan sleeve",
    bishop_puff: "Bishop / puff sleeve",
    bell_flare: "Bell flare sleeve",
    dolman: "Dolman batwing sleeve",
  },
  cuffFinish: {
    straight_hem: "Clean straight cuff hem",
    rib_cuff: "Rib-knit cuff",
    elastic_gather: "Elasticated gathered cuff",
    button_cuff: "Buttoned shirt cuff",
    slit_thumbhole: "Slit / thumbhole cuff",
  },
  strapStyle: {
    spaghetti: "Spaghetti shoulder straps",
    halter_tie: "Halter back-neck tie straps",
    off_shoulder: "Off-shoulder grip anchor band",
    strapless_grip: "Strapless sculpted non-slip upper edge",
  },
  closure: {
    pull_on: "High-stretch pull-on entry (no exposed zipper or buttons)",
    invisible_zip: "Center-back invisible zipper",
    side_zip: "Left side-seam invisible zipper",
    front_half_zip: "Center-front half-zip placket",
    front_full_zip: "Full center-front zipper placket",
    button_placket: "Front button placket",
    lace_up: "Corset eyelet lace-up back",
    open_tie: "Open tie-back / concealed hook",
  },
  closureLocation: {
    none: "No opening",
    center_front: "Center front",
    center_back: "Center back",
    left_side: "Left side seam",
  },
  hardwareFinish: {
    none: "No metal hardware",
    dyed_to_match: "Dyed-to-match concealed hardware",
    silver_metal: "Polished silver metal",
    matte_black: "Matte black metal",
    antique_brass: "Antique brass / light gold",
  },
  edgeFinish: {
    clean_faced: "Clean concealed faced edge (no topstitch)",
    rib_binding: "Rib-knit neck binding",
    lace_trim: "Scalloped lace edge trim",
    lettuce_ruffle: "Lettuce-edge / ruffled trim",
    ruched: "Gathered ruching and soft folded edge",
    boned_seam: "Structured boning seam channels",
    piping_bound: "Piped edge binding",
    raw_fringe: "Raw / fringed edge finish",
  },
  corsetBoning: {
    none: "Soft unboned bodice",
    front_twin: "Twin front boning channels",
    full_boned: "Full-perimeter corset boning channels",
    cup_darts: "Sculpted contoured bust cup darts",
  },
  ruchingStyle: {
    smooth: "Smooth flat surface without gathers",
    side_gather: "Focused side-waist gathered ruching and knot",
    center_drawstring: "Center-front drawstring gathers",
    elastic_shirred: "Fine elastic shirred channel gathers",
    box_pleat: "Box / knife pleats",
    accordion_pleat: "Accordion pressed pleats",
  },
  ruchingZone: {
    center_bust: "Center bust line",
    side_waist: "Side waist seams",
    shoulder_cap: "Shoulder cap / sleeve head",
    all_over: "Evenly distributed all over",
  },
  avatarStandard: {
    mia_apose: "Standard Womenswear A-Pose (Mia)",
    cn_165_84a: "CN Womenswear 165/84A",
    us_4_std: "US Womenswear Size 4",
  },
};

const KNOWN_BACK_NOTES_EN = {
  后中绑带调节: "Adjustable center-back lacing",
  宽U后领配双环蝴蝶结系带: "Wide U-back neckline with twin bow tie straps",
  后背对称斜片V领交叠: "Symmetrical diagonal overlapping V-back",
  大露背挂脖系带: "Open back with halter tie straps",
  后中隐形拉链: "Center-back invisible zipper",
  套穿针织后片: "Pull-on knit back panel",
  已通过视觉签核补齐同款背面图: "Matching back view filled via visual sign-off",
  已通过视觉签核确认同款背面图: "Matching back view confirmed via visual sign-off",
};

function normalizeHandoffLocale(locale) {
  if (!locale || typeof locale !== "string") return "zh-CN";
  const clean = locale.trim().toLowerCase().replace(/_/g, "-");
  if (clean === "en" || clean.startsWith("en-")) return "en";
  return "zh-CN";
}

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

const V2_LABELS = {
  knit_negative_ease: ["针织原型", "Knit block"],
  woven_positive_ease: ["梭织原型", "Woven block"],
  separate_collar: ["独立另裁领", "Separate collar"],
  integrated_collar: ["连裁立领", "Cut-on collar"],
  bound_collar: ["滚边捆条领", "Bound neckline"],
  set_in: ["装袖", "Set-in"],
  raglan: ["插肩袖", "Raglan"],
  kimono: ["连身袖", "Kimono"],
  sleeveless_cutout: ["无袖挖肩", "Cutout"],
  no_dart: ["无省", "No darts"],
  bust_waist_dart: ["胸省腰省", "Bust and waist darts"],
  underbust_seam: ["胸下横分割", "Underbust seam"],
  princess_seam: ["公主线", "Princess seams"],
  single_fabric: ["单料", "One fabric"],
  spliced_panels: ["异料拼片", "Spliced panels"],
  single_fold: ["单折卷边", "Single fold"],
  binding: ["滚边捆条", "Binding"],
  facing_rib: ["贴边罗纹", "Facing or rib"],
  fitted: ["直筒贴合", "Fitted"],
  soft_a: ["微 A", "Soft A-line"],
  balloon: ["蓬松灯笼", "Balloon"],
  full_flare: ["大摆流瀑", "Full flare"],
  loose: ["自然松口", "Loose cuff"],
  soft_gather: ["轻收贴腕", "Soft gather"],
  tight_balloon: ["紧收灯笼口", "Snug gather"],
  collarFuse: ["领衬", "Collar interlining"],
  placketFuse: ["门襟衬", "Placket interlining"],
  cuffFuse: ["袖口衬", "Cuff interlining"],
  basic: ["基础快反", "Basic tier"],
  standard: ["中档常规", "Standard tier"],
  premium: ["高档精工", "Premium tier"],
  hidden: ["暗线无明线", "Hidden seam"],
  single: ["单道压明线", "Single topstitch"],
  double: ["双道装饰明线", "Double topstitch"],
  soft: ["柔顺软衬", "Soft interlining"],
  medium: ["挺括中衬", "Medium interlining"],
  crisp: ["骨感硬衬", "Crisp interlining"],
  designer_estimate: ["设计师初估", "Designer estimate"],
  pattern_master_verified: ["版师核准", "Patternmaker verified"],
  chest: ["胸围", "Chest"],
  waist: ["腰围", "Waist"],
  hip: ["摆/臀围", "Hem / hip"],
  length: ["衣长", "Length"],
  shoulder: ["肩宽", "Shoulder"],
  sleeveLen: ["袖长", "Sleeve length"],
  bicep: ["袖肥", "Bicep"],
  armhole: ["袖窿深", "Armhole depth"],
  neckW: ["领宽", "Neck width"],
  neckCirc: ["领围", "Collar circumference"],
  cuff: ["长袖口", "Long-sleeve cuff"],
  tshirt: ["T恤", "T-shirt"],
  shirt: ["衬衫", "Shirt"],
};

const SHIRT_FIT_LABELS = {
  tight: ["紧身", "Close fit"],
  fitted: ["合体", "Fitted"],
  relaxed: ["较宽松", "Relaxed"],
  loose: ["宽松", "Loose"],
};

const SHIRT_FIT_REVIEW = {
  relaxed: ["较宽松腰围待版师复核。肩宽上限待复核。", "Ask the patternmaker to review the relaxed waist and shoulder width limit."],
  loose: ["宽松臀围待版师复核。肩宽上限待复核。", "Ask the patternmaker to review the loose hip and shoulder width limit."],
};

const REFERENCE_NAMES = {
  heavy: ["硬挺厚料", "Heavy Leather"],
  woven: ["低弹梭织", "Woven Oxford"],
  sheer: ["轻薄斜裁", "Sheer Chiffon"],
  puffer: ["绗缝夹棉", "Quilted Knit"],
  knit: ["高弹针织", "High-Stretch Knit"],
};

function describeV2Spec(spec, isEn) {
  if (spec?.schemaVersion !== 2) return null;
  const label = (value) => typeof value === "string" && Object.hasOwn(V2_LABELS, value)
    ? V2_LABELS[value][isEn ? 1 : 0] : "";
  const format = (parts) => parts.filter(Boolean).join(" · ") || (isEn ? "Pending confirmation" : "待确认");
  const { fabric, topology, feel, measurements } = spec;
  const locale = isEn ? "en" : "zh-CN";
  const inline = (value) => typeof value === "string" ? value.replace(/[\r\n|]+/g, " ") : "";
  const { company } = fabric ?? {};
  const reference = !fabric && LOCKED_COMPARE_CLOTHS.find(c => c.id === spec.fabricReference);
  const comparison = spec.fabricDrapeCompare;
  const drape = !fabric && Array.isArray(comparison?.entries) && comparison.entries.find(entry =>
    entry?.presetId === comparison.selectedPresetId && entry?.grainDeg === comparison.grainDeg);
  const companyCode = [inline(company?.spu), inline(company?.colorCard)].filter(Boolean).join(" / ");
  const fabricCode = fabric?.availability === "sample"
    ? (isEn ? "Sample swatch" : "样布")
    : companyCode || inline(fabric?.skuId);
  const risk = Array.isArray(company?.risk) ? company.risk.map((item) => inline(item?.[locale])) : [];
  const isTee = measurements?.category === "tshirt";
  const fitTier = isTee ? getTeeFitTier(measurements.baseSize, measurements.pom?.chest) : measurements?.shirtFitTier;
  const fitLabel = Object.hasOwn(SHIRT_FIT_LABELS, fitTier) ? SHIRT_FIT_LABELS[fitTier][isEn ? 1 : 0] : "";
  const fitReview = !isTee && Object.hasOwn(SHIRT_FIT_REVIEW, fitTier) ? SHIRT_FIT_REVIEW[fitTier][isEn ? 1 : 0] : "";
  const weightNote = company?.gsmSource === "estimated" ? (isEn ? "AI-estimated weight" : "AI估算克重") : "";
  const pomKeys = measurements?.category === undefined ? LEGACY_POM_KEYS : POM_KEYS;
  return {
    fabric: reference ? format([REFERENCE_NAMES[reference.id][isEn ? 1 : 0],
      (isEn ? "Stretch reference " : "弹力参考 ") + getErpStretchTier(reference.tier).weftRange,
      isEn ? "Swatch pending" : "色卡待选"])
      : drape && [0, 45].includes(drape.grainDeg) ? format([inline(drape.label), drape.grainDeg + "°",
        isEn ? "Drape reference" : "悬垂参考"])
      : format([inline(fabric?.name?.[locale]), fabricCode, label(fabric?.prototypeRoute), weightNote, ...risk]),
    splicing: format([label(topology?.splicing)]),
    collar: format([label(topology?.collar), label(topology?.edgeFinish)]),
    sleeve: format([label(topology?.sleeve)]),
    dart: format([label(topology?.dart)]),
    feel: format([
      label(feel?.qualityTier), label(feel?.topstitch),
      feel?.customFullnessVerified && Number.isFinite(feel?.fullnessRatio)
        ? `${label(feel?.volumeTier)} (${Number(feel.fullnessRatio).toFixed(2)}× / +${Number(feel.flareExpansionCm ?? 0)} cm)`
        : label(feel?.volumeTier),
      label(feel?.cuffElasticTier),
      ...INTERLINING_ZONES.filter((zone) => feel?.interlining?.[zone] === true).map(label),
      INTERLINING_ZONES.some((zone) => feel?.interlining?.[zone] === true) ? label(feel?.interliningFirmness) : "",
      feel?.specialCraftAlert === true ? (isEn ? "Pre-cost screen required" : "需核价 1 分钟初筛") : "",
    ]),
    measurements: format([
      label(measurements?.category), measurements?.baseSize, fitLabel, label(measurements?.source),
      measurements?.locked ? (isEn ? "Locked" : "已锁定") : (isEn ? "Unlocked" : "未锁定"),
      ...pomKeys.filter((key) => isPomValue(key, measurements?.pom?.[key]))
        .map((key) => `${label(key)} ${measurements.pom[key]} cm`),
      fitReview,
    ]),
  };
}

export function buildZeroContextSpecs(garment, locale = "zh-CN") {
  const isEn = normalizeHandoffLocale(locale) === "en";
  const map = isEn ? PLAIN_MAP_EN : PLAIN_MAP;
  const structured = describeV2Spec(garment.garmentSpec, isEn);

  const pinSummary =
    Array.isArray(garment.pins) && garment.pins.length > 0
      ? garment.pins
          .map((p) =>
            isEn
              ? `${p.label} (${p.side === "back" ? "Back" : "Front"} ${Math.round(p.x)}%, ${Math.round(p.y)}%)`
              : `${p.label}（${p.side === "back" ? "背面" : "正面"} ${Math.round(p.x)}%,${Math.round(p.y)}%）`,
          )
          .join(" · ")
      : null;

  const secondaryColor = garment.secondaryColorHex
    ? isEn
      ? ` / Contrast ${garment.secondaryColorName || ""} ${garment.secondaryColorHex.toUpperCase()}`
      : ` / 撞色副色 ${garment.secondaryColorName || ""} ${garment.secondaryColorHex.toUpperCase()}`
    : "";

  const physicsParts = [];
  if (typeof garment.gsmWeight === "number") physicsParts.push(`${garment.gsmWeight} GSM`);
  if (typeof garment.drapeLevel === "number") {
    physicsParts.push(isEn ? `Drape ${garment.drapeLevel}/100` : `垂坠 ${garment.drapeLevel}/100`);
  }
  if (typeof garment.stretchLevel === "number") {
    physicsParts.push(isEn ? `Stretch ${garment.stretchLevel}/100` : `弹力 ${garment.stretchLevel}/100`);
  }
  if (typeof garment.sheerOpacity === "number" && garment.sheerOpacity > 0) {
    physicsParts.push(isEn ? `Sheerness ${garment.sheerOpacity}%` : `透视度 ${garment.sheerOpacity}%`);
  }

  const measureParts = [];
  if (typeof garment.garmentLengthCm === "number") {
    measureParts.push(isEn ? `Length ${garment.garmentLengthCm} cm` : `衣长 ${garment.garmentLengthCm} cm`);
  }
  if (typeof garment.chestEaseCm === "number") {
    const ease = garment.chestEaseCm < 0 ? `${garment.chestEaseCm}` : `+${garment.chestEaseCm}`;
    measureParts.push(isEn ? `Chest ease ${ease} cm` : `胸围松量 ${ease} cm`);
  }

  if (isEn) {
    const resolvedBackNote = garment.backNote
      ? KNOWN_BACK_NOTES_EN[garment.backNote] || garment.backNote
      : "Follow back reference photograph.";
    const exclusions = [
      resolvedBackNote.endsWith(".") ? resolvedBackNote : `${resolvedBackNote}.`,
      garment.excludeLowerGarment === false ? "" : "Exclude non-target lower garments.",
      garment.excludeAccessories === false ? "" : "Exclude model body, hair, shoes, bags, and jewelry.",
    ]
      .filter(Boolean)
      .join(" ");

    const rows = [
      ["Garment", garment.title || "Untitled Garment"],
      ["Scope", map.scopeTarget[garment.scopeTarget] || "Follow main garment in reference photos"],
      [
        "Base Color",
        `${garment.baseColorName || "Unspecified"} · ${(garment.baseColorHex || "#16151a").toUpperCase()} · ${hexToRgbTuple(garment.baseColorHex)} · ${map.surfaceFinish[garment.surfaceFinish] || "Matte"}${secondaryColor}`,
      ],
      ["Silhouette", map.silhouette[garment.silhouette] || garment.silhouette || "Follow reference"],
      ["Length", map.length[garment.garmentLength] || garment.garmentLength || "Follow reference"],
      [
        "Hem & Finish",
        `${map.hemOcclusion[garment.hemOcclusion] || "Natural hem"} · ${map.hemFinish[garment.hemFinish] || "Twin-needle coverstitch hem"}`,
      ],
      [
        "Fabric",
        structured?.fabric ?? `${map.fabric[garment.fabric] || garment.fabric || "Follow reference"}${physicsParts.length ? ` (${physicsParts.join(" · ")})` : ""}`,
      ],
      ["Splicing", structured?.splicing ?? (map.surfaceSplicing[garment.surfaceSplicing] || "Solid uniform single-fabric construction")],
      ["Lining", map.lining[garment.lining] || "Follow reference"],
      [
        "Neckline & Trim",
        structured?.collar ?? `${map.neckline[garment.neckline] || garment.neckline || "Follow reference"} · ${map.edgeFinish[garment.edgeFinish] || "Clean concealed faced edge"}`,
      ],
      [
        "Sleeves",
        structured?.sleeve ?? `${map.sleeveStyle[garment.sleeveStyle] || garment.sleeveStyle || "Follow reference"} · ${map.sleeveCut[garment.sleeveCut] || "Set-in fitted shoulder"} · ${map.cuffFinish[garment.cuffFinish] || "Clean straight cuff hem"}`,
      ],
      [
        "Straps",
        garment.sleeveStyle === "sleeveless"
          ? map.strapStyle[garment.strapStyle] || "Follow reference"
          : "Naturally supported by sleeves",
      ],
      [
        "Closure",
        `${map.closure[garment.closure] || garment.closure || "Follow reference"} · ${map.closureLocation[garment.closureLocation] || "Follow reference"} · ${map.hardwareFinish[garment.hardwareFinish] || "Dyed-to-match concealed hardware"}`,
      ],
      [
        "Structure",
        `${map.corsetBoning[garment.corsetBoning] || "Soft unboned bodice"} · ${map.ruchingStyle[garment.ruchingStyle] || "Smooth flat surface"}${garment.ruchingStyle && garment.ruchingStyle !== "smooth" && garment.ruchingZone ? ` (${map.ruchingZone[garment.ruchingZone] || garment.ruchingZone})` : ""}`,
      ],
      [
        "Pattern",
        `${structured?.measurements ?? (garment.sizeBase || "M")} · ${map.avatarStandard[garment.avatarStandard] || "Standard A-Pose"}${!structured && measureParts.length ? ` · ${measureParts.join(" / ")}` : ""}${garment.dxfName ? ` (DXF attached: ${garment.dxfName})` : ""}`,
      ],
      ["Exclusions", exclusions],
    ];
    if (structured) rows.push(["Darts & seams", structured.dart], ["Fabric feel", structured.feel]);
    if (pinSummary) {
      rows.push(["Photo Pins", pinSummary]);
    }
    return rows;
  }

  const rows = [
    ["款名 / Garment", garment.title || "Untitled Garment"],
    [
      "目标范围 / Scope",
      map.scopeTarget[garment.scopeTarget] || "按参考图主款执行",
    ],
    [
      "基准主色与光泽 / Base Color",
      `${garment.baseColorName || "未指定"} · ${(garment.baseColorHex || "#16151a").toUpperCase()} · ${hexToRgbTuple(garment.baseColorHex)} · ${map.surfaceFinish[garment.surfaceFinish] || "哑光雾面"}${secondaryColor}`,
    ],
    [
      "廓形与松紧 / Silhouette",
      map.silhouette[garment.silhouette] || garment.silhouette || "按参考图",
    ],
    [
      "衣长与裙长 / Length",
      map.length[garment.garmentLength] || garment.garmentLength || "按参考图",
    ],
    [
      "下摆与工艺 / Hem & Finish",
      `${map.hemOcclusion[garment.hemOcclusion] || "自然下摆"} · ${map.hemFinish[garment.hemFinish] || "双针平拷"}`,
    ],
    [
      structured ? "主面料 / Fabric" : "主面料与物理参数 / Fabric",
      structured?.fabric ?? `${map.fabric[garment.fabric] || garment.fabric || "按参考图"}${physicsParts.length ? `（${physicsParts.join(" · ")}）` : ""}`,
    ],
    [
      "拼料与印花分区 / Splicing",
      structured?.splicing ?? (map.surfaceSplicing[garment.surfaceSplicing] || "通身同料纯色"),
    ],
    [
      "里衬与透度 / Lining",
      map.lining[garment.lining] || "按参考图",
    ],
    [
      "领型与边饰 / Neckline & Trim",
      structured?.collar ?? `${map.neckline[garment.neckline] || garment.neckline || "按参考图"} · ${map.edgeFinish[garment.edgeFinish] || "净面暗包边"}`,
    ],
    [
      "袖型、肩线与袖口 / Sleeves",
      structured?.sleeve ?? `${map.sleeveStyle[garment.sleeveStyle] || garment.sleeveStyle || "按参考图"} · ${map.sleeveCut[garment.sleeveCut] || "正肩合体"} · ${map.cuffFinish[garment.cuffFinish] || "直筒净口"}`,
    ],
    [
      "肩带与支撑 / Straps",
      garment.sleeveStyle === "sleeveless"
        ? map.strapStyle[garment.strapStyle] || "按参考图"
        : "随袖身自然承托",
    ],
    [
      "穿脱、位置与五金 / Closure",
      `${map.closure[garment.closure] || garment.closure || "按参考图"} · ${map.closureLocation[garment.closureLocation] || "按图"} · ${map.hardwareFinish[garment.hardwareFinish] || "同色隐形"}`,
    ],
    [
      "内部结构与褶皱 / Structure",
      `${map.corsetBoning[garment.corsetBoning] || "无鱼骨"} · ${map.ruchingStyle[garment.ruchingStyle] || "平滑"}${garment.ruchingStyle && garment.ruchingStyle !== "smooth" && garment.ruchingZone ? `（${map.ruchingZone[garment.ruchingZone] || garment.ruchingZone}）` : ""}`,
    ],
    [
      "基码人台与纸样 / Pattern",
      `${structured?.measurements ?? (garment.sizeBase || "M")} · ${map.avatarStandard[garment.avatarStandard] || "标准 A-Pose"}${!structured && measureParts.length ? ` · ${measureParts.join(" / ")}` : ""}${garment.dxfName ? `（附 DXF：${garment.dxfName}）` : ""}`,
    ],
    [
      "背面与搭配剥离 / Exclusions",
      `${garment.backNote || "按背面参考图执行"}。${garment.excludeLowerGarment === false ? "" : "排除非本款下装。"}${garment.excludeAccessories === false ? "" : "排除人物、头发、鞋包与首饰。"}`,
    ],
  ];
  if (structured) rows.push(["省道与分割 / Darts & seams", structured.dart], ["量感与衬片 / Fabric feel", structured.feel]);
  if (pinSummary) {
    rows.push(["图上视觉标注点 / Photo Pins", pinSummary]);
  }
  return rows;
}

const LOCAL_CHECK_HEADING = "局部 3D 参数核验 / Local 3D Checks";
const LOCAL_CHECK_LABELS = {
  "flare-sleeve": ["喇叭袖", "Flare sleeve"],
  "pleated-collar": ["褶领", "Pleated collar"],
  "local-pleat": ["局部褶", "Local pleat"],
  "hem-drape": ["下摆垂坠", "Hem drape"],
  "elastic-cuff": ["松紧袖口", "Elastic cuff"],
};

export function localCheckZoneLabel(zone, isEn) {
  if (typeof zone !== "string" || !zone.trim()) return isEn ? "Local check" : "局部核验";
  return Object.hasOwn(LOCAL_CHECK_LABELS, zone) ? LOCAL_CHECK_LABELS[zone][isEn ? 1 : 0] : zone;
}

function localCheckRows(garment, imageEntries) {
  const checks = garment.garmentSpec?.localChecks;
  if (!Array.isArray(checks)) return [];
  const receipts = new Map(imageEntries.filter((img) => img.role === "local_check").map((img) => [img.localCheckIndex, img]));
  return checks.flatMap((check, index) => {
    if (!check || typeof check !== "object" || Array.isArray(check)) return [];
    return [[check.zone, check.ratio, check.finishedEdgeCm, check.pairedEdgeCm, check.precisionMm,
      check.backend, check.status, receipts.get(index)?.sha256 ?? check.receiptSha256]];
  });
}

function patternNotes(garment, isEn) {
  const tag = isEn
    ? { PASS: "Measurements within limits", FAIL: "Measurements out of range", UNVERIFIED: "Unverified" }
    : { PASS: "量项符合", FAIL: "量项超限", UNVERIFIED: "未验证" };
  const rows = patternReferences(garment.garmentSpec).map((r) => {
    const text = (obj, body = false) => Object.entries(obj).map(([key, value]) => {
      const field = !body && inspections.get(r.id)?.inspection.fields.find(f => f.key === key);
      if (field) {
        const name = isEn ? key : field.name;
        if (field.unit === "bool") return name + "=" + (isEn ? (value ? "yes" : "no") : (value ? "是" : "否"));
        const units = { "次":"times", "包":"packs", "片":"pcs", "处":"spots", "个":"pcs", "针":"stitches", "件":"pcs" };
        return name + "=" + value + " " + (isEn ? units[field.unit] ?? field.unit : field.unit);
      }
      const count = key === "folds" || (["target", "actual"].includes(key) && isCountReference(r.id));
      const unit = body ? (key === "shoulderSlope" ? "°" : " mm") :
        typeof value === "boolean" ? "" : key === "ratio" ? "×" : count ? (isEn ? " pcs" : " 个") : " cm";
      return key + "=" + value + unit;
    }).join(" ");
    const sample = r.kind === "sample" || (r.kind === "part" && r.measurements.width != null);
    const note = sample ? (isEn ? "Net sample, no seam allowance" : "示例净样 · 无缝份") : "";
    return [r.label, r.id, tag[r.status], note, text(r.values), text(r.measurements, true)].filter(Boolean).join(" · ");
  });
  const title = isEn ? "Pattern atlas · Fit unverified" : "纸样图谱 · 合体未验证";
  return { rows, title };
}

function localCheckHeaders(isEn) {
  return isEn
    ? ["Zone", "Ratio", "Finished edge (cm)", "Paired edge (cm)", "Precision (mm)", "Backend", "Status", "SHA-256"]
    : ["部位", "倍率", "成品边 (cm)", "配对边 (cm)", "精度 (mm)", "后端", "状态", "SHA-256"];
}

function localCheckCell(value) {
  return typeof value === "string" || Number.isFinite(value) ? String(value) : "—";
}

function localCheckMarkdownCell(value) {
  return escapeHtml(localCheckCell(value)).replace(/\|/g, "&#124;").replace(/[\r\n]+/g, " ");
}

export function buildWorkerBriefMarkdown({
  packId,
  garment,
  imageEntries,
  evaluation,
  workOrder: suppliedWorkOrder,
  createdAt,
  locale = "zh-CN",
}) {
  const isEn = normalizeHandoffLocale(locale) === "en";
  const specs = buildZeroContextSpecs(garment, locale);
  const hasFront = imageEntries.some((img) => img.role === "front_reference") || Boolean(garment?.frontImage);
  const hasBack = imageEntries.some((img) => img.role === "back_reference") || Boolean(garment?.backImage);
  const workOrder =
    suppliedWorkOrder ??
    buildPatternWorkOrder(garment, {
      gates: evaluation?.gates,
      hasFront,
      hasBack,
      locale: isEn ? "en" : "zh-CN",
    });

  const zoomCount = imageEntries.filter(
    (img) => img.specRole === "zoom_in" || img.role === "spec_zoom_in",
  ).length;
  const angleCount = imageEntries.filter(
    (img) => img.specRole === "different_angle" || img.role === "spec_different_angle",
  ).length;
  const receiptCount = imageEntries.filter((img) => img.role === "local_check").length;
  const refCount = imageEntries.length - zoomCount - angleCount - receiptCount;
  const localChecks = localCheckRows(garment, imageEntries);
  const receiptTable = localChecks.length ? [
    "",
    `## ${LOCAL_CHECK_HEADING}`,
    "",
    `| ${localCheckHeaders(isEn).join(" | ")} |`,
    "|---|---:|---:|---:|---:|---|---|---|",
    ...localChecks.map((row) => `| ${row.map(localCheckMarkdownCell).join(" | ")} |`),
    "",
  ] : [];

  const atlas = patternNotes(garment, isEn);
  if (atlas.rows.length) receiptTable.push("", "## " + atlas.title, "",
    ...atlas.rows.map((r) => "- " + localCheckMarkdownCell(r)), "");

  const dials = Array.isArray(garment.garmentSpec?.parametricDials) ? garment.garmentSpec.parametricDials : [];
  if (dials.length) {
    receiptTable.push(
      "",
      isEn ? "## Parametric Silhouette Dials" : "## 廓形连续调节锁定项",
      "",
      ...dials.map((d) => `- ${localCheckMarkdownCell(d.label)} (${localCheckMarkdownCell(d.styleId)}): ${d.valueCm} cm (${isEn ? "baseline" : "基准"} ${d.baselineCm} cm)`),
      "",
    );
  }

  const crafts = Array.isArray(garment.garmentSpec?.localCrafts) ? garment.garmentSpec.localCrafts : [];
  if (crafts.length) {
    receiptTable.push(
      "",
      isEn ? "## 6-Family Local Craft Selections" : "## 原书六大族局部工艺清单",
      "",
      ...crafts.map((c) => `- ${localCheckMarkdownCell(c.label)} [${localCheckMarkdownCell(c.familyId)} / ${localCheckMarkdownCell(c.tier)}]${c.bookRef ? ` · ${localCheckMarkdownCell(c.bookRef)}` : ""}`),
      "",
    );
  }

  const drapeCompare = garment.garmentSpec?.fabricDrapeCompare;
  if (drapeCompare && Array.isArray(drapeCompare.entries) && drapeCompare.entries.length) {
    receiptTable.push(
      "",
      isEn ? "## Multi-Fabric Live Drape Comparison" : "## 多面料实测垂坠对照",
      "",
      ...drapeCompare.entries.map((e) => `- ${localCheckMarkdownCell(e.label)} (${e.grainDeg}°): ${isEn ? "drape" : "垂坠比"} ${e.drapeRatio} · ${isEn ? "hem" : "摆宽"} ${e.hemWidthCm} cm · ${isEn ? "folds" : "褶数"} ${e.foldCount}`),
      "",
    );
  }

  if (!isEn) {
    const workOrderLines = [
      "## 4. 起版工单与澄清结论",
      "",
      `- **工单状态**：${workOrder.statusLabel}`,
      `- **冲突与条件检查**：${workOrder.contradictionCount === 0 ? "0 处阻断冲突" : `${workOrder.contradictionCount} 处冲突待解`} · ${workOrder.triggerCount} 项条件提醒`,
      ...(workOrder.clothTestSummary
        ? [`- **测布与弹力核验**：${workOrder.clothTestSummary}`]
        : []),
    ];
    if (workOrder.heldZones.length > 0) {
      workOrderLines.push(
        "",
        "### 暂缓作图部位",
        ...workOrder.heldZones.map((hz) => `- **${hz.zone}**：${hz.reason}`),
      );
    }
    if (workOrder.provisionalItems.length > 0) {
      workOrderLines.push(
        "",
        "### 暂定做法与试样待验效果",
        ...workOrder.provisionalItems.map(
          (item) =>
            `- **${item.zone}**：暂定「${item.chosenOption}」｜试样验证：${item.verifyInSample}`,
        ),
      );
    }
    if (workOrder.followUpQuestions.length > 0) {
      workOrderLines.push(
        "",
        "### 关联追问",
        ...workOrder.followUpQuestions.map(
          (fq) => `- **${fq.zone}**：${fq.question}`,
        ),
      );
    }
    workOrderLines.push(
      "",
      "### 核心部位量法口径",
      "",
      "| 部位 | 目标尺寸 (cm) | 量法口径 |",
      "|---|---:|---|",
      ...workOrder.measurementMethods.map(
        (m) => `| ${m.label} | ${m.valueCm != null ? m.valueCm : "待核"} | ${m.method} |`,
      ),
      "",
    );

    const lines = [
      `# 打版规格图集 · ${garment.title || "Garment"}`,
      "",
      `- **导出日期**：${new Date(createdAt).toLocaleDateString("zh-CN")}`,
      `- **图集组成**：${refCount} 张参考原图 · ${zoomCount} 张局部放大特写 · ${angleCount} 张不同视角图${receiptCount ? ` · ${receiptCount} 张局部 3D 回执` : ""}`,
      `- **定稿状态**：${garment.humanApproved ? "设计师已选图确认" : "参考图"}`,
      "",
      "## 1. 图集清单",
      "",
      "| # | 文件 | 视图类型 | 说明 |",
      "|---:|---|---|---|",
      ...imageEntries.map(
        (img, idx) =>
          `| ${idx + 1} | \`${img.path}\` | ${img.role === "local_check" ? "局部 3D 回执" : img.specRole === "zoom_in" || img.role === "spec_zoom_in" ? "局部特写" : img.specRole === "different_angle" || img.role === "spec_different_angle" ? "不同视角" : "参考原图"} | ${img.role === "local_check" ? localCheckMarkdownCell(img.label) : img.label} |`,
      ),
      "",
      "## 2. 制版要点",
      "",
      "1. 以正面与背面原图作为成衣整体比例与审美基准。",
      "2. 原图遮挡或细节不清处，以设计师选定的局部特写与不同视角图为准。",
      "3. 排除非本款搭配单品（裤装、半裙、腰带、鞋包、首饰、头发与背景）。",
      "4. 可直接打开同目录图库页面放大检视全部高清原图。",
      "",
      "## 3. 辅助工艺摘要",
      "",
      "| 规格项 | 说明 |",
      "|---|---|",
      ...specs.map(([k, v]) => `| ${k} | ${v} |`),
      "",
      ...workOrderLines,
      ...receiptTable,
    ];
    return lines.join("\n");
  }

  const workOrderLinesEn = [
    "## 4. Pattern Work Order & Clarification",
    "",
    `- **Work Order Status**: ${workOrder.statusLabel}`,
    `- **Conflict & Trigger Audit**: ${workOrder.contradictionCount === 0 ? "0 blocking conflicts" : `${workOrder.contradictionCount} blocking conflict(s)`} · ${workOrder.triggerCount} conditional notice(s)`,
    ...(workOrder.clothTestSummary
      ? [`- **Cloth & Stretch Audit**: ${workOrder.clothTestSummary}`]
      : []),
  ];
  if (workOrder.heldZones.length > 0) {
    workOrderLinesEn.push(
      "",
      "### Held Drafting Zones",
      ...workOrder.heldZones.map((hz) => `- **${hz.zone}**: ${hz.reason}`),
    );
  }
  if (workOrder.provisionalItems.length > 0) {
    workOrderLinesEn.push(
      "",
      "### Provisional Decisions (Verify on Sample)",
      ...workOrder.provisionalItems.map(
        (item) =>
          `- **${item.zone}**: Provisional "${item.chosenOption}" | Sample Check: ${item.verifyInSample}`,
      ),
    );
  }
  if (workOrder.followUpQuestions.length > 0) {
    workOrderLinesEn.push(
      "",
      "### Linked Follow-Up Questions",
      ...workOrder.followUpQuestions.map(
        (fq) => `- **${fq.zone}**: ${fq.question}`,
      ),
    );
  }
  workOrderLinesEn.push(
    "",
    "### POM Measurement Methods",
    "",
    "| Point | Target (cm) | Method |",
    "|---|---:|---|",
    ...workOrder.measurementMethods.map(
      (m) => `| ${m.label} | ${m.valueCm != null ? m.valueCm : "TBD"} | ${m.method} |`,
    ),
    "",
  );

  const lines = [
    `# Design Spec Image Set · ${garment.title || "Garment"}`,
    "",
    `- **Date**: ${new Date(createdAt).toLocaleDateString("en-US")}`,
    `- **Plates**: ${refCount} reference · ${zoomCount} zoom-in detail · ${angleCount} different-angle${receiptCount ? ` · ${receiptCount} local 3D check` : ""}`,
    `- **Status**: ${garment.humanApproved ? "Designer Approved" : "Reference Only"}`,
    "",
    "## 1. Image Index",
    "",
    "| # | File | View Type | Description |",
    "|---:|---|---|---|",
    ...imageEntries.map(
      (img, idx) =>
        `| ${idx + 1} | \`${img.path}\` | ${img.role === "local_check" ? "Local 3D Check" : img.specRole === "zoom_in" || img.role === "spec_zoom_in" ? "Zoom-In" : img.specRole === "different_angle" || img.role === "spec_different_angle" ? "Different Angle" : "Reference"} | ${img.role === "local_check" ? localCheckMarkdownCell(img.label) : img.label} |`,
    ),
    "",
    "## 2. Pattern-Making Notes",
    "",
    "1. Follow the front and back reference photos as the overall garment baseline.",
    "2. Resolve every occluded or ambiguous detail directly from the chosen zoom-in and different-angle images.",
    "3. Exclude non-target styling items (trousers, skirts, belts, shoes, jewelry, hair, backdrop).",
    "4. Open the bundled offline visual gallery to inspect every full-resolution plate.",
    "",
    "## 3. Supporting Notes",
    "",
    "| Attribute | Note |",
    "|---|---|",
    ...specs.map(([k, v]) => `| ${k} | ${v} |`),
    "",
    ...workOrderLinesEn,
    ...receiptTable,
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
  locale = "zh-CN",
}) {
  const resolvedLocale = normalizeHandoffLocale(locale);
  const isEn = resolvedLocale === "en";
  const displayImages = imageEntries.filter((img) =>
    (img.trustedTechnicalFlat === true && img.mime === "image/svg+xml") ||
    (Buffer.isBuffer(img.buffer) && identifyRasterImage(img.buffer)?.mime === img.mime),
  );

  const ui = isEn
    ? {
        htmlLang: "en",
        docTitle: `Design Spec Image Set · ${garment.title || "Garment"}`,
        clickFull: "Click to view full size",
        downloadZip: "Download Pack (.zip)",
        copyBrief: "Copy Image Index",
        copied: "Copied",
        imageCount: `${displayImages.length} ${displayImages.length === 1 ? "image" : "images"}`,
        approvalStatus: garment.humanApproved ? "Design Spec Image Set · Locked" : "Reference Pack",
        dateStr: new Date(createdAt).toLocaleDateString("en-US"),
        galleryAria: "Design spec image set gallery",
        secRef: "Reference Photos",
        secZoom: "Zoom-In Details",
        secAngle: "Additional Angles",
        badgeRef: "Reference",
        badgeZoom: "Zoom-In",
        badgeAngle: "Angle",
        indexHeading: "Pattern Notes",
      }
    : {
        htmlLang: "zh-CN",
        docTitle: `打版规格图集 · ${garment.title || "Garment"}`,
        clickFull: "点击查看大图",
        downloadZip: "下载交付包 (.zip)",
        copyBrief: "复制制版说明",
        copied: "已复制",
        imageCount: `${displayImages.length} 张图片`,
        approvalStatus: garment.humanApproved ? "已确认" : "参考图",
        dateStr: new Date(createdAt).toLocaleDateString("zh-CN"),
        galleryAria: "打版规格图集画廊",
        secRef: "原始参考图",
        secZoom: "局部放大特写",
        secAngle: "不同视角图",
        badgeRef: "原图",
        badgeZoom: "特写",
        badgeAngle: "视角",
        indexHeading: "制版说明",
      };

  const renderCard = (img, idx) => {
    const dataUrl = escapeHtml(`data:${img.mime};base64,${img.buffer.toString("base64")}`);
    const isLocalCheck = img.role === "local_check";
    const roleTag =
      img.specRole === "zoom_in" || img.role === "spec_zoom_in"
        ? { text: ui.badgeZoom, cls: "badge-zoom" }
        : img.specRole === "different_angle" || img.role === "spec_different_angle"
          ? { text: ui.badgeAngle, cls: "badge-angle" }
          : { text: ui.badgeRef, cls: "badge-ref" };
    const thumbnail = `<img src="${dataUrl}" alt="${escapeHtml(img.label)}" />${isLocalCheck
      ? "" : `<span class="role-badge ${roleTag.cls}">${escapeHtml(roleTag.text)}</span>`}`;
    const stage = img.trustedTechnicalFlat
      ? `<div class="stage">${thumbnail}</div>`
      : `<a href="${dataUrl}" target="_blank" rel="noopener noreferrer" class="stage" title="${escapeHtml(ui.clickFull)}">${thumbnail}</a>`;
    return `
      <figure class="card">
        ${stage}
        <figcaption class="caption">
          <div class="caption-top">
            ${isLocalCheck ? "" : `<span class="idx">0${idx + 1}</span>`}
            <strong>${escapeHtml(img.label)}</strong>
          </div>
        </figcaption>
      </figure>`;
  };

  const indexed = displayImages.map((img, idx) => ({ img, idx }));
  const zoomItems = indexed.filter(
    ({ img }) => img.specRole === "zoom_in" || img.role === "spec_zoom_in",
  );
  const angleItems = indexed.filter(
    ({ img }) =>
      img.specRole === "different_angle" || img.role === "spec_different_angle",
  );
  const refItems = indexed.filter(
    ({ img }) =>
      img.specRole !== "zoom_in" &&
      img.role !== "spec_zoom_in" &&
      img.specRole !== "different_angle" &&
      img.role !== "spec_different_angle" &&
      img.role !== "local_check",
  );
  const localItems = indexed.filter(({ img }) => img.role === "local_check");
  const localChecks = localCheckRows(garment, imageEntries);
  const localSection = localChecks.length ? `
    <section class="group-section">
      <h2 class="group-title">${LOCAL_CHECK_HEADING}</h2>
      ${localItems.length ? `<div class="grid">${localItems.map(({ img, idx }) => renderCard(img, idx)).join("\n")}</div>` : ""}
      <div class="local-check-table">
        <table aria-label="${LOCAL_CHECK_HEADING}">
          <thead><tr>${localCheckHeaders(isEn).map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join("")}</tr></thead>
          <tbody>${localChecks.map(([zone, ...values]) => `<tr data-zone="${escapeHtml(localCheckCell(zone))}">
            <th scope="row">${escapeHtml(localCheckZoneLabel(zone, isEn))}</th>
            ${values.map((value) => `<td>${escapeHtml(localCheckCell(value))}</td>`).join("")}
          </tr>`).join("")}</tbody>
        </table>
      </div>
    </section>` : "";

  const atlas = patternNotes(garment, isEn);
  const sectionsHtml = [
    zoomItems.length > 0
      ? `<section class="group-section"><h2 class="group-title">${escapeHtml(ui.secZoom)} (${zoomItems.length})</h2><div class="grid">${zoomItems.map(({ img, idx }) => renderCard(img, idx)).join("\n")}</div></section>`
      : "",
    angleItems.length > 0
      ? `<section class="group-section"><h2 class="group-title">${escapeHtml(ui.secAngle)} (${angleItems.length})</h2><div class="grid">${angleItems.map(({ img, idx }) => renderCard(img, idx)).join("\n")}</div></section>`
      : "",
    refItems.length > 0
      ? `<section class="group-section"><h2 class="group-title">${escapeHtml(ui.secRef)} (${refItems.length})</h2><div class="grid">${refItems.map(({ img, idx }) => renderCard(img, idx)).join("\n")}</div></section>`
      : "",
    localSection,
    atlas.rows.length ? `<section class="group-section"><h2 class="group-title">${atlas.title}</h2>
      ${atlas.rows.map((r) => `<p>${escapeHtml(r)}</p>`).join("")}</section>` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const downloadBtnHtml = /^\/api\/handoff\/[a-zA-Z0-9_-]+\/download\.zip$/.test(zipDownloadHref || "")
    ? `<a class="btn-primary" href="${escapeHtml(zipDownloadHref)}" download>${escapeHtml(ui.downloadZip)}</a>`
    : "";

  return `<!doctype html>
<html lang="${ui.htmlLang}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(INLINE_GALLERY_CSP)}" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(ui.docTitle)}</title>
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
  .group-section { margin-bottom: 28px; }
  .group-title { margin: 0 0 14px; font-size: 16px; font-weight: 700; letter-spacing: -0.01em; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
    gap: 20px;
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
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--subtle);
    min-height: 500px;
    height: 540px;
    padding: 12px;
  }
  .stage img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    border-radius: 12px;
  }
  .role-badge {
    position: absolute;
    top: 14px;
    left: 14px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    color: #fff;
  }
  .badge-zoom { background: var(--accent); }
  .badge-angle { background: var(--pass); }
  .badge-ref { background: var(--ink); }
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
  .local-check-table { margin-top: 14px; overflow-x: auto; background: var(--surface); }
  .local-check-table table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  .local-check-table th, .local-check-table td { padding: 8px 12px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--border); }
  .local-check-table td:last-child { overflow-wrap: anywhere; white-space: normal; min-width: 16ch; }
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 20px 24px;
    margin-bottom: 20px;
  }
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
        <p class="sub">${escapeHtml(ui.imageCount)} · ${escapeHtml(ui.approvalStatus)} · ${escapeHtml(ui.dateStr)}</p>
      </div>
      <div class="actions">
        ${downloadBtnHtml}
        <button id="copy-brief" class="btn-secondary" type="button" data-copied="${escapeHtml(ui.copied)}">${escapeHtml(ui.copyBrief)}</button>
      </div>
    </header>

    <div aria-label="${escapeHtml(ui.galleryAria)}">
      ${sectionsHtml}
    </div>

    <section class="panel">
      <details>
        <summary>${escapeHtml(ui.indexHeading)}</summary>
        <pre id="brief-md">${escapeHtml(workerBriefMd)}</pre>
      </details>
    </section>
  </main>
  <script>${GALLERY_SCRIPT}</script>
</body>
</html>`;
}

export function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}
