import atlas from "../src/lib/data/garment-catalog/atlas.json" with { type: "json" };
import taxonomy from "../src/lib/data/garment-catalog/taxonomy.json" with { type: "json" };
import { BOOK_LOCAL_CRAFT_FAMILIES, LOCAL_CHECK_ZONES } from "./garment-spec.mjs";

/** @typedef {(typeof BOOK_LOCAL_CRAFT_FAMILIES)[number]} FamilyId */
/** @typedef {(typeof LOCAL_CHECK_ZONES)[number]} LocalZone */
/** @typedef {import("../src/lib/types").LocalCraftTier} Tier */
/** @typedef {"sleeve" | "collar" | "craft" | "part" | "book"} CraftKind */
/** @typedef {{ chapterId: string, fromPage: number, toPage: number }} PageLink */
/**
 * @typedef {{
 *   chapterId: string,
 *   chapterTitle: string,
 *   chapterTitleEn: string,
 *   volume: number,
 *   fromPage: number,
 *   toPage: number,
 *   pdfFromPage: number,
 *   pdfToPage: number,
 * }} BookReference
 */
/**
 * @typedef {{
 *   id: string,
 *   familyId: FamilyId,
 *   kind: CraftKind,
 *   label: string,
 *   labelEn: string,
 *   aliases: string[],
 *   tier: Tier,
 *   bookRefs: BookReference[],
 *   local3dZone: LocalZone | null,
 *   atlasRefId: string | null,
 *   solverKey: string | null,
 *   links: string[],
 *   hint: string | null,
 * }} LocalCraftEntry
 */

const [body, neck, sleeve, shoulder, lower, finish] = BOOK_LOCAL_CRAFT_FAMILIES;

export const LOCAL_CRAFT_TIERS = /** @type {const} */ ([
  "tier_a_3d", "tier_b_2d", "tier_c_spec",
]);

// Each chapter has a primary family. A chapter used by several families can
// also be cited from those families' individual cards.
const chaptersByFamily = {
  [body]: ["v1_c1", "v1_c3", "v1_c4", "v1_c6", "v1_c7", "v1_c8", "v1_c9", "v3_c1", "v3_c6", "v3_c8", "v4_c13"],
  [neck]: ["v2_c1", "v2_c2", "v2_c3"],
  [sleeve]: ["v2_c4", "v2_c5", "v2_c6", "v2_c7"],
  [shoulder]: ["v2_c8", "v2_c9", "v2_c10", "v2_c11", "v3_c9", "v3_c10", "v4_c1", "v4_c3"],
  [lower]: ["v3_c3", "v3_c4", "v3_c5", "v4_c6", "v4_c9", "v4_c11"],
  [finish]: ["v1_c2", "v1_c5", "v1_c10", "v3_c2", "v3_c7", "v4_c2", "v4_c4", "v4_c5", "v4_c7", "v4_c8", "v4_c10", "v4_c12"],
};

export const LOCAL_CRAFT_FAMILIES = BOOK_LOCAL_CRAFT_FAMILIES.map((id) => ({
  id,
  chapterIds: chaptersByFamily[id],
}));

const chapterFamilies = new Map(LOCAL_CRAFT_FAMILIES.flatMap(({ id, chapterIds }) =>
  chapterIds.map((chapterId) => [chapterId, id]),
));

// Match factory operations by their stable atlas groups and route exceptions
// by the specific operation. Pattern parts retain their own selectable IDs.
const familyByCraftGroup = {
  K01: finish, K02: body, K03: finish, K04: finish, K05: body, K06: finish,
  K07: finish, K08: finish, K09: finish, K10: finish, K11: finish,
  P01: body, P02: sleeve, P03: neck, P04: lower, P05: finish, P06: finish,
  P07: finish, P08: finish, P09: finish,
};

const familyExceptions = new Map([
  [body, ["K01-21", "K10-01", "K10-02", "P06-17"]],
  [neck, ["K04-04", "K04-05", "K04-06", "K04-08", "K06-08", "K07-14", "P07-07"]],
  [sleeve, ["K02-15", "K04-01", "K04-02", "K04-03", "K04-07", "K04-09", "K04-10", "K04-11",
    "K04-12", "K04-13", "K06-09", "K07-08", "K07-11", "K08-14", "P01-20", "P07-05", "P07-09"]],
  [shoulder, ["K02-13", "K05-09", "K07-10", "P01-08", "P01-12", "P03-13", "P03-14", "P03-15",
    "P03-16", "P03-17", "P03-18", "P03-19", "P07-12", "P07-15", "P09-11"]],
  [lower, ["K02-17", "K02-18", "K05-10", "P01-17", "P01-18", "P06-07", "P07-10"]],
  [finish, ["K02-01", "K02-02", "K02-03", "K02-04", "K02-05", "K02-06", "K02-07", "K02-08",
    "K02-09", "K02-10", "P02-12", "P03-11", "P03-12", "P04-23", "P04-24", "P04-25"]],
]);
const familyByItemId = new Map([...familyExceptions].flatMap(([familyId, ids]) =>
  ids.map((id) => [id, familyId]),
));

// English display glossary in stable atlas ID order. Chinese names and
// factory cues come from the synced atlas.
const englishByIdGroup = {
  S: [
    "One-piece set-in sleeve", "Two-piece tailored sleeve", "Pagoda sleeve", "Three-piece sleeve",
    "Flat set-in sleeve", "Drop-shoulder sleeve", "Puff sleeve", "Leg-of-mutton sleeve",
    "Bishop sleeve", "Flare sleeve", "Lantern sleeve", "Flutter sleeve", "Raglan sleeve",
    "Grown-on kimono sleeve", "Batwing sleeve", "Gusseted drop-shoulder sleeve",
    "Cap sleeve", "Petal sleeve", "Sleeveless armhole",
  ],
  C: [
    "Crew neck", "V-neck", "Square neck", "Boat neck", "Slash neck", "Off-shoulder neckline",
    "U-neck", "Sweetheart neckline", "Wide crew neck", "Mandarin collar", "Mock neck",
    "Band collar", "Notched stand collar", "Funnel neck", "Shirt collar", "Spread collar",
    "Button-down collar", "Peter Pan collar", "Camp collar", "Flat doll collar", "Sailor collar",
    "Ruffle collar", "Peak lapel", "Notched lapel", "Shawl collar", "Polo collar", "Trench collar",
    "Grown-on stand collar", "Cowl neckline", "Hooded collar", "Lace collar", "Frilled stand collar",
    "Tie-neck collar", "Bow collar",
  ],
  K01: [
    "Cut by material", "Match stripes and checks", "Match motifs", "One-way layout", "Nap direction",
    "Bias cutting", "Cut on fold", "Cut mirrored pairs", "Net pattern", "Pattern with allowances",
    "Seam allowance", "Pattern grading", "Grainline", "Notch", "Clip allowance", "Drill mark",
    "Match point", "Fold line", "Press line", "Stitch line", "Dart point mark",
  ],
  K02: [
    "Plain seam", "Four-thread overlock", "Three-thread overlock", "Five-thread safety stitch",
    "French seam", "Enclosed overlock seam", "Chain stitch", "Double-needle felled seam", "Backstitch",
    "Topstitch over seam", "Butted seam", "Curved seam", "Shoulder seam", "Side seam", "Underarm seam",
    "Center-back seam", "Trouser inseam", "Crotch seam",
  ],
  K03: [
    "Turned hem", "Single-fold hem", "Double-fold hem", "Rolled hem", "Coverstitch hem", "Narrow twin needle",
    "Topstitching", "Edgestitching", "Blind hem", "Triple-fold hem", "Double-fold binding", "Inside binding",
    "Outside binding", "Bias binding", "Knit binding", "Piping", "Corded piping", "Stretch-applied binding",
    "Clear elastic stay", "Applied tape",
  ],
  K04: [
    "Set in a sleeve", "Flat sleeve insertion", "Raglan seam", "Attach the collar", "Collar seam cover",
    "Stand collar construction", "Rib trim", "Shape the neckline opening", "Shirt cuff",
    "Double-layer cuff", "Sleeve vent", "Tower placket", "Bound sleeve placket", "Exposed placket",
    "Concealed placket", "Mock placket", "Half placket", "Clean-finished placket", "Back neck keyhole",
  ],
  K05: [
    "Sew a dart", "Bust dart transfer", "Waist dart", "Princess seam", "Curved back panel seam", "Gathering",
    "Gather onto tape", "Elastic shirring", "Shoulder pleat", "Waist pleat", "Inverted box pleat",
    "Knife pleat", "Opposing pleats", "Box pleat", "Accordion pleat", "Pintuck", "Pinch pleat",
    "Flounce", "Lettuce frill", "Draped fold", "Twist knot",
  ],
  K06: [
    "Insert lining", "Full lining", "Half lining", "Free-hanging lining", "Lining ease pleat",
    "Pocket lining", "Facing", "Neck facing", "Armhole facing", "Hem facing", "Stitched facing",
    "Turn-through opening", "Hanging loop",
  ],
  K07: [
    "Fuse interfacing", "Press interfacing", "50D knit fusible", "50D woven fusible", "30D lightweight fusible",
    "Nonwoven interfacing", "Stay tape", "Armhole stay tape", "Zipper tape interfacing", "Shoulder pad",
    "Sleeve head roll", "Boning", "Bust pad", "Grade collar interfacing",
  ],
  K08: [
    "Set a zipper", "Invisible zipper", "Two-way zipper", "Separating zipper", "Trouser fly",
    "Sew on buttons", "Buttonhole", "Decorative button", "Snap fastener", "Frog closure", "Hook and eye",
    "Thread loop", "Elastic band", "Elastic cuff", "Drawstring", "Tie closure", "Ribbon tie", "Bow",
    "Hook-and-loop tape",
  ],
  K09: [
    "Patch pocket", "In-seam pocket", "Slant pocket", "Welt pocket", "Single-welt pocket",
    "Double-welt pocket", "Pocket flap", "Bellows pocket", "Concealed zipper pocket", "Pocket bartack",
  ],
  K10: [
    "Mixed-fabric panels", "Color blocking", "Sheer mesh", "Stretch mesh insert", "Lace inset",
    "Flocked mesh", "Leather panel", "Pieced bra cup", "Inset lace trim", "Double-layer cutting", "Appliqué",
    "Embroidery", "Print", "Cutout", "Beading", "Quilting", "Down baffles", "Waterproof seam tape",
  ],
  K11: [
    "Shape pressing", "Set the shape", "Final pressing", "Trim threads", "Care label", "Size label",
    "Pull test", "Shrinkage check", "Measure finished garment", "Needle detection", "Packing",
  ],
  P01: [
    "Front bodice", "Back bodice", "Center front panel", "Center back panel", "Side panel", "Side front panel",
    "Side back panel", "Back yoke", "Yoke", "Bust dart panel", "Princess panel", "Shoulder panel", "Rib panel",
    "Splice panel", "Upper chest panel", "Bib panel", "Hem panel", "Hem flounce", "Gore", "Underarm gusset",
  ],
  P02: [
    "Sleeve piece", "Upper sleeve piece", "Under sleeve piece", "Upper sleeve", "Under sleeve", "Elbow patch",
    "Sleeve vent piece", "Upper tower placket", "Sleeve placket underlap", "Shirt cuff piece", "Rib cuff piece",
    "Sleeve lining", "Cuff facing", "Sleeve tab", "Sleeve head roll",
  ],
  P03: [
    "Collar piece", "Collar stand", "Collar band", "Top collar", "Undercollar", "Turn-down collar piece",
    "Lapel", "Gorge seam", "Neckband", "Rib neckband", "Neck facing piece", "Neck binding",
    "Hood shell", "Hood side", "Hood center panel", "Hood front", "Hood lining", "Hood visor", "Visor stiffener",
  ],
  P04: [
    "Trouser front", "Trouser back", "Trouser leg", "Inner leg panel", "Outer leg panel", "Knee panel",
    "Trouser yoke", "Crotch gusset", "Skirt panel", "Skirt front", "Skirt back", "Skirt side", "Skirt hem",
    "Skirt pleat panel", "Waistband", "Contoured waistband", "Inner waistband", "Belt", "Trouser belt loop",
    "Waist loop", "Trouser hem", "Rib leg cuff", "Fly facing", "Fly underlap", "Zipper shield",
  ],
  P05: [
    "Pocket bag", "Pocket flap piece", "Patch pocket piece", "Pocket welt", "Pocket bearer", "Pocket facing",
    "Pocket interfacing", "Pocket lining piece", "Front pocket", "Back pocket", "Chest pocket bag",
    "Inside pocket bag", "Cargo pocket", "Pocket tab",
  ],
  P06: [
    "Front placket", "Buttonhole placket", "Button placket", "Underlap", "Front facing", "Storm flap",
    "Vent panel", "Tab", "Thread loop piece", "Tie piece", "Ribbon piece", "Bow piece", "Drawstring casing",
    "Binding strip", "Piping strip", "Lace trim", "Flounce piece",
  ],
  P07: [
    "Front lining", "Back lining", "Skirt lining", "Trouser lining", "Armhole facing piece", "Hem facing piece",
    "Collar interfacing", "Placket interfacing", "Cuff interfacing", "Waistband interfacing", "Chest interfacing",
    "Shoulder interfacing", "Front interfacing", "Hem interfacing", "Shoulder pad piece", "Stay tape strip",
    "Inlay strip",
  ],
  P08: [
    "Bra cup", "Upper cup", "Lower cup", "Side cup", "Center gore", "Bra cradle", "Side wing", "Back wing",
    "Shoulder strap", "Strap tab", "Bra back closure", "Crotch lining", "Underwire casing", "Boning channel",
    "Power mesh panel",
  ],
  P09: [
    "Bag body", "Bag base", "Bag side", "Bag flap", "Bag strap", "Handle", "Inside bag pocket", "Wide tie blade",
    "Narrow tie blade", "Bow tie piece", "Hat crown", "Head piece", "Face piece", "Eye piece", "Tentacle panel",
  ],
};

const specificPages = {
  S02: ["v2_c6", 196, 197],
  S13: ["v2_c7", 229, 229],
  S15: ["v2_c7", 253, 254],
  S19: ["v2_c5", 150, 158],
  C01: ["v2_c2", 6, 6],
  C02: ["v2_c2", 10, 10],
  C03: ["v2_c2", 11, 11],
  C04: ["v2_c2", 8, 8],
  C05: ["v2_c2", 9, 9],
  C07: ["v2_c2", 7, 7],
  C08: ["v2_c2", 13, 13],
  C15: ["v2_c3", 84, 89],
  C22: ["v2_c3", 143, 147],
  C23: ["v2_c3", 97, 102],
  C28: ["v2_c3", 40, 44],
  C29: ["v2_c3", 139, 142],
  C33: ["v2_c3", 130, 133],
  C34: ["v3_c6", 134, 135],
  "K04-01": ["v2_c6", 162, 166],
  "K04-03": ["v2_c7", 229, 229],
  "K05-01": ["v1_c8", 142, 143],
  "K05-02": ["v1_c8", 144, 153],
  "K05-03": ["v1_c8", 153, 153],
  "K05-04": ["v1_c8", 155, 156],
  "K05-06": ["v1_c8", 161, 166],
  "K05-16": ["v1_c8", 166, 166],
  "K07-10": ["v3_c9", 222, 224],
  "K08-05": ["v3_c4", 66, 71],
  "K08-10": ["v4_c12", 546, 550],
  "K01-06": ["v4_c9", 478, 484],
  "P04-08": ["v3_c4", 68, 71],
  "P03-14": ["v2_c9", 269, 269],
  "P03-15": ["v2_c9", 269, 269],
};

const CHAPTER_END_PAGES = [203, 289, 303, 575];

const liveAtlasZones = /** @type {const} */ ({
  S10: "flare-sleeve",
  C22: "pleated-collar",
});

const bookCrafts = [
  // The explicit atlas target is a real chapter or section in the embedded
  // checker. A related page alone does not make a card parametric.
  [body, "bodice-balance", "上衣原型平衡", "Bodice block balance", "v1_c6", 108, 120, "v1_c6"],
  [body, "posture-correction", "体型与肩斜修正", "Posture and shoulder slope", "v1_c9", 168, 180, "v1_c9"],
  [body, "body-measurements", "原型人体量", "Body measurements for a block", "v1_c4", 45, 58, "v1_c4"],
  [body, "dart-rotation", "360° 胸省转移", "360° bust dart rotation", "v1_c8", 143, 153, "v1_c8"],
  [body, "dart-to-armhole", "胸省转袖窿", "Bust dart to armhole", "v1_c8", 147, 147, "v1_c8"],
  [body, "dart-to-shoulder", "胸省转肩", "Bust dart to shoulder", "v1_c8", 148, 148, "v1_c8"],
  [body, "dart-to-neck", "胸省转领窝", "Bust dart to neckline", "v1_c8", 149, 151, "v1_c8"],
  [body, "dart-to-cf", "胸省转前中", "Bust dart to center front", "v1_c8", 150, 150, "v1_c8"],
  [body, "dart-to-side", "胸省转侧缝", "Bust dart to side seam", "v1_c8", 151, 151, "v1_c8"],
  [body, "double-waist-dart", "双腰省", "Double waist darts", "v1_c8", 153, 153],
  [body, "princess-shoulder", "肩公主线", "Shoulder princess seam", "v3_c8", 188, 189, "v3_c8"],
  [body, "princess-armhole", "袖窿公主线", "Armhole princess seam", "v3_c8", 190, 191, "v3_c8"],
  [body, "bust-panel", "胸围分割线", "Bust-level panel seam", "v1_c8", 157, 157],
  [body, "t-yoke", "T 形育克", "T-shaped yoke", "v1_c8", 158, 158],
  [body, "boat-yoke", "船形育克", "Boat-shaped yoke", "v1_c8", 159, 159],
  [body, "shirt-yoke", "后过肩与工字褶", "Back yoke and box pleat", "v3_c6", 124, 129, "v3_c6"],
  [body, "local-pleat", "衣身局部试褶", "Local bodice pleats", "v1_c8", 161, 166, null, "local-pleat", ["局部褶", "局部抽褶"]],
  [neck, "collarless-contour", "无领隐省", "Collarless neckline contour", "v2_c2", 3, 13, "v2_c2"],
  [neck, "pentagon-neck", "五角领", "Pentagon neckline", "v2_c2", 12, 12],
  [neck, "collar-stand", "领座起翘", "Collar stand rise", "v2_c3", 21, 33, "v2_c3"],
  [neck, "roll-stand", "斜裁卷立领", "Bias rolled stand collar", "v2_c3", 21, 33],
  [neck, "two-way-collar", "两用翻领", "Convertible collar", "v2_c3", 69, 73],
  [neck, "wing-collar", "翅翻领", "Wing collar", "v2_c3", 74, 76],
  [neck, "pleated-collar", "褶皱领", "Pleated collar", "v2_c3", 134, 138, null, "pleated-collar", ["褶领", "领口褶"]],
  [neck, "suit-lapel", "西装驳口线", "Tailored lapel roll line", "v3_c9", 234, 250, "v3_c9"],
  [sleeve, "set-in-ease", "绱袖袖山吃势", "Set-in sleeve cap ease", "v2_c6", 162, 166, "v2_c6"],
  [sleeve, "sleeveless-lift", "无袖袖窿抬底", "Raised sleeveless armhole", "v2_c5", 150, 158, "v2_c5"],
  [sleeve, "strap-armhole", "吊带式无袖", "Strappy armhole", "v2_c5", 152, 152],
  [sleeve, "cutaway-armhole", "劈肩式无袖", "Cutaway armhole", "v2_c5", 154, 154],
  [sleeve, "one-shoulder", "单肩式无袖", "One-shoulder armhole", "v2_c5", 158, 158],
  [sleeve, "raglan-pitch", "连衣袖倾角与插角", "Grown-on sleeve pitch and gusset", "v2_c7", 226, 243, "v2_c7"],
  [sleeve, "elastic-cuff", "皮筋收口试褶", "Gathered elastic cuff", "v2_c7", 248, 249, null, "elastic-cuff", ["松紧袖口", "橡筋袖口"]],
  [shoulder, "sewn-hood", "缝合型连衣帽", "Seamed hood", "v2_c9", 261, 275, "v2_c9", null, ["卫衣帽", "hoodie hood"]],
  [shoulder, "grown-on-hood", "连衣型连衣帽", "Grown-on hood", "v2_c10", 276, 280, "v2_c10"],
  [shoulder, "detachable-hood", "可拆卸连衣帽", "Detachable hood", "v2_c11", 281, 289],
  [shoulder, "three-piece-hood", "三片式连衣帽", "Three-piece hood", "v2_c9", 269, 269],
  [shoulder, "shoulder-lift", "垫肩与肩点抬升", "Shoulder pad lift", "v3_c9", 222, 224, "v3_c9"],
  [shoulder, "dropped-shoulder", "落肩塑形", "Dropped shoulder shaping", "v3_c6", 136, 137],
  [shoulder, "extended-shoulder", "延长肩线", "Extended shoulder line", "v2_c7", 216, 228],
  [shoulder, "capelet", "肩部披肩", "Shoulder capelet", "v4_c2", 358, 360],
  [shoulder, "waistcoat-armhole", "外穿马甲袖窿", "Layered waistcoat armhole", "v3_c10", 285, 290, "v3_c10"],
  [lower, "skirt-flare", "省转裙摆放量", "Dart-to-skirt flare", "v3_c3", 34, 44, "v3_c3"],
  [lower, "a-line-skirt", "A 字裙摆", "A-line skirt hem", "v3_c3", 34, 35, "v3_c3", null, ["A姿裙"]],
  [lower, "circle-skirt", "圆弧喇叭裙摆", "Circle skirt sweep", "v3_c3", 38, 44, "v3_c3"],
  [lower, "tiered-skirt", "分层碎褶塔裙", "Tiered gathered skirt", "v3_c3", 36, 37, "v3_c3"],
  [lower, "fishtail-skirt", "鱼尾裙摆", "Fishtail skirt hem", "v3_c3", 26, 26, null, null, ["mermaid hem", "鱼尾裙"]],
  [lower, "pleated-skirt", "百褶裙摆", "Pleated skirt hem", "v3_c3", 45, 55],
  [lower, "skirt-slit", "裙摆开衩", "Skirt slit", "v4_c11", 538, 539],
  [lower, "hem-drape", "下摆垂感", "Hem drape", "v3_c3", 34, 44, null, "hem-drape"],
  [lower, "back-crotch", "女西裤后裆内斜与落裆", "Trouser back crotch slope and drop", "v3_c4", 68, 71, "v3_c4",
    null, ["后裆 5cm 内斜", "裤裆", "落裆"]],
  [lower, "contoured-waistband", "女裤曲腰头", "Contoured trouser waistband", "v3_c4", 84, 91],
  [lower, "flared-trouser-leg", "喇叭裤腿", "Flared trouser leg", "v3_c4", 86, 87],
  [lower, "wide-trouser-leg", "阔腿裤腿型", "Wide trouser leg", "v3_c4", 90, 91],
  [lower, "tapered-trouser-leg", "锥形裤腿", "Tapered trouser leg", "v3_c4", 100, 103],
  [lower, "culotte-pleat", "裙裤裤裆与前盖褶", "Culotte rise and cover pleat", "v3_c5", 109, 116, "v3_c5"],
  [lower, "petticoat-a", "A 型裙撑", "A-line petticoat", "v4_c11", 516, 517],
  [lower, "petticoat-bell", "钟型裙撑", "Bell petticoat", "v4_c11", 525, 525],
  [lower, "dress-train", "礼服后拖尾", "Dress train", "v4_c11", 528, 529],
  [finish, "right-angle", "转角缝份与刀口", "Seam corner and notches", "v1_c5", 94, 102, "v1_c5"],
  [finish, "shirt-overlap", "衬衫门襟搭门", "Shirt placket overlap", "v3_c6", 124, 129, "v3_c6"],
  [finish, "coat-lining", "全包里与后中跳褶", "Bagged coat lining and back ease pleat", "v4_c2", 320, 325, "v4_c2"],
  [finish, "qipao-placket", "旗袍斜开大襟", "Diagonal qipao placket", "v4_c12", 546, 555, "v4_c12", null, ["cheongsam"]],
  [finish, "corset-structure", "塑身衣鱼骨分布", "Corset boning layout", "v4_c4", 391, 397, "v4_c4"],
  [finish, "cup-volume", "罩杯容量", "Bra cup volume", "v4_c5", 402, 410, "v4_c5"],
  [finish, "bias-slip", "45° 斜裁衬裙", "45-degree bias slip", "v4_c9", 478, 484, "v4_c9"],
  [finish, "swim-negative-ease", "泳装负松量", "Swimwear negative ease", "v4_c7", 425, 432, "v4_c7"],
  [finish, "center-back-zip", "后中隐形拉链", "Center-back invisible zipper", null, null, null, null, null, ["concealed CB zipper"]],
  [finish, "coverstitch-20mm", "2 cm 砍车折边", "2 cm coverstitch hem", null, null, null, null, null, ["20 mm coverstitch"]],
  [finish, "inner-waist-stay", "礼服内腰固定带", "Inner waist stay", "v4_c11", 514, 515],
];

// Contents and printed/PDF starting pages from 熊能《世界经典服装设计与纸样》
// (2009 edition), matched to ask-pattern-design-book/assets/book_catalog.json.
// The last field holds every child ID suffix, title, and printed start page.
/** @type {Array<[string, string, string, number, number, string | null, Array<[string, string, number]>]>} */
const bookContents = [
  ["v1_c1", "服装设计与纸样概论", "Clothing design and patterns", 1, 15, "block_bodice", [
    ["s1", "服装设计概论", 2],
    ["s1_l1", "设计的涵义", 2],
    ["s1_l2", "设计中“美”的构成", 2],
    ["s1_l3", "设计中的“实用”与“美”", 3],
    ["s1_l4", "设计与艺术", 3],
    ["s1_l5", "设计中的感性与理性", 3],
    ["s1_l6", "设计中的传统与创新", 4],
    ["s1_l7", "服装设计的四项基本原则", 4],
    ["s1_l8", "服装设计的六个基本条件", 4],
    ["s1_l9", "服装设计与流行时尚", 5],
    ["s1_l10", "服装设计与绘画", 5],
    ["s1_l11", "服装设计与消费者的自我设计", 6],
    ["s2", "服装纸样概论", 7],
    ["s2_l1", "服装基本结构的构成", 7],
    ["s2_l2", "服装结构与纸样", 7],
    ["s2_l3", "服装纸样的起源", 7],
    ["s2_l4", "服装纸样与服装工业", 8],
    ["s2_l5", "服装纸样的设计原理", 8],
    ["s2_l6", "服装纸样的制作方法", 8],
  ]],
  ["v1_c2", "服装的制作程序", "Garment construction workflow", 13, 27, "block_bodice", [
    ["s1", "成衣生产的程序", 14],
    ["s1_l1", "企划设计", 14],
    ["s1_l2", "生产准备", 14],
    ["s1_l3", "生产流程", 16],
    ["s1_l4", "市场营销", 17],
    ["s2", "订做服装的程序", 18],
    ["s2_l1", "定样", 18],
    ["s2_l2", "裁剪", 18],
    ["s2_l3", "缝制", 19],
    ["s2_l4", "后整理", 19],
  ]],
  ["v1_c3", "服装构成与人体知识", "Garment fit and human anatomy", 20, 34, "anatomy_sizing", [
    ["s1", "人体体表的观察", 21],
    ["s1_l1", "人体方位的划分", 21],
    ["s1_l2", "人体体表的划分", 21],
    ["s2", "人体的构成", 24],
    ["s2_l1", "人体的骨骼", 24],
    ["s2_l2", "人体的关节与运动机能性", 27],
    ["s2_l3", "人体的肌肉组织", 28],
    ["s2_l4", "人体的脂肪", 30],
    ["s2_l5", "人体的表皮", 30],
    ["s3", "男女体型的特征及差异", 30],
    ["s3_l1", "男女体型特征及差异的形成要素", 30],
    ["s3_l2", "男女人体的骨骼特征及差异", 31],
    ["s3_l3", "男女人体肌肉、脂肪与体表组织的特征及差异", 32],
    ["s3_l4", "男女体型的特征及差异", 33],
    ["s3_l5", "男女侧身体型的特征及差异", 34],
    ["s3_l6", "男女人体横断面的体型差异", 36],
    ["s4", "人体不同时期的体型特征及变化", 37],
    ["s4_l1", "人体的形成与变化规律", 37],
    ["s4_l2", "人体不同时期的体型特征", 37],
    ["s5", "不同人体之间的体型差异", 40],
    ["s5_l1", "不同人体差异的形成因素", 40],
    ["s5_l2", "标准体型的参考", 40],
    ["s5_l3", "如何区分人体体型的差异", 41],
    ["s5_l4", "人体体型的分类", 42],
  ]],
  ["v1_c4", "人体参考尺寸", "Standard body measurements", 44, 58, "sizing_chart", [
    ["s1", "人体测量", 45],
    ["s1_l1", "人体测量的基准部位", 45],
    ["s1_l2", "人体测量的项目", 47],
    ["s1_l3", "人体测量时应注意的事项", 48],
    ["s1_l4", "人体各部位的测量方法", 48],
    ["s2", "服装的标准人体参考尺寸", 59],
    ["s2_l1", "男装的标准人体参考尺寸", 59],
    ["s2_l2", "女装的标准人体参考尺寸", 60],
    ["s3", "《服装号型系列》及人体参考尺寸", 61],
    ["s3_l1", "我国《服装号型系列》的建立", 61],
    ["s3_l2", "女子《服装号型系列》及人体参考尺寸", 62],
    ["s3_l3", "男子《服装号型系列》及人体参考尺寸", 69],
    ["s4", "附一 日本服装号型及人体参考尺寸", 76],
    ["s4_l1", "日本女装号型及人体参考尺寸", 76],
    ["s4_l2", "日本男装号型及人体参考尺寸", 79],
    ["s5", "附二 美国服装规格及人体参考尺寸", 83],
    ["s5_l1", "美国女装规格及人体参考尺寸", 83],
    ["s5_l2", "美国男装规格及人体参考尺寸", 86],
    ["s6", "附三 英国服装规格及人体参考尺寸", 88],
    ["s6_l1", "英国女装规格及人体参考尺寸", 89],
    ["s6_l2", "英国男装规格及人体参考尺寸", 90],
    ["s7", "附四 德国男装规格及人体参考尺寸", 91],
    ["s8", "附五 英寸与厘米的换算", 92],
    ["s8_l1", "英寸与厘米的换算", 92],
    ["s8_l2", "英寸读与写的表示方法", 92],
    ["s8_l3", "英寸与厘米的换算表与查询方法", 92],
  ]],
  ["v1_c5", "服装制图的基础", "Drafting fundamentals", 94, 108, "drafting_symbols", [
    ["s1", "服装制图的各部位名称", 95],
    ["s1_l1", "裙子原型制图的各部位名称", 95],
    ["s1_l2", "上衣原型制图的各部位名称", 96],
    ["s1_l3", "男西裤制图的各部位名称", 97],
    ["s1_l4", "男西服上衣制图的各部位名称", 98],
    ["s2", "服装制图符号与名称代号", 99],
    ["s2_l1", "服装制图符号", 99],
    ["s2_l2", "服装制图中的名称代号", 102],
    ["s3", "服装纸样绘制的工具", 103],
    ["s3_l1", "必备工具", 103],
    ["s3_l2", "非必备工具", 105],
  ]],
  ["v1_c6", "服装原型与制作", "Making pattern blocks", 106, 120, "block_bodice", [
    ["s1", "服装原型", 107],
    ["s1_l1", "服装原型的定义", 107],
    ["s1_l2", "服装原型的分类", 107],
    ["s1_l3", "服装原型的构成方法", 107],
    ["s2", "女装原型制作", 108],
    ["s2_l1", "女装上衣原型制作", 108],
    ["s2_l2", "女装袖子原型制作", 111],
    ["s2_l3", "女装裙子原型制作", 114],
    ["s2_l4", "女装裤子原型制作", 116],
    ["s3", "男装原型制作", 121],
    ["s3_l1", "男装上衣原型制作", 121],
  ]],
  ["v1_c7", "原型试样与“省”缝", "Fitting the block and darts", 124, 138, "dart_transfer", [
    ["s1", "上衣原型试样", 125],
    ["s1_l1", "上衣原型前后肩缝差的处理", 125],
    ["s1_l2", "上衣原型的裁剪与缝制", 126],
    ["s1_l3", "上衣原型试样的效果", 126],
    ["s1_l4", "上衣原型余量的修正", 127],
    ["s1_l5", "上衣原型中“省”缝的形成原理", 127],
    ["s1_l6", "上衣原型的成衣效果", 128],
    ["s2", "袖子原型试样", 129],
    ["s2_l1", "袖子原型的试样效果与修正", 129],
    ["s2_l2", "袖子原型的结构修正", 129],
    ["s2_l3", "袖子原型修正后的成衣效果", 132],
    ["s3", "裙子原型试样", 132],
    ["s3_l1", "裙子原型的裁剪与缝制", 132],
    ["s3_l2", "裙子原型试样的效果", 133],
    ["s3_l3", "裙子原型余量的修正", 134],
    ["s3_l4", "裙子原型中“省”缝的形成原理", 135],
    ["s3_l5", "裙子原型中腰省的制图", 135],
    ["s3_l6", "裙子原型的成衣效果", 136],
    ["s4", "裤子原型试样", 137],
    ["s4_l1", "裤子原型纸样的放缝与排版", 137],
    ["s4_l2", "裤子原型试样的效果", 138],
    ["s4_l3", "裤子原型的成衣效果", 139],
  ]],
  ["v1_c8", "“省”缝的形成、变化与应用", "Dart shaping and transformations", 140, 154, "dart_transfer", [
    ["s1", "“省”缝的形成", 142],
    ["s1_l1", "胸省的形成原理", 142],
    ["s1_l2", "“省”缝的定义", 143],
    ["s2", "“省”缝的变化", 143],
    ["s2_l1", "胸省的变化", 144],
    ["s2_l2", "胸省的变化方法", 145],
    ["s2_l3", "胸省省尖的修正原理", 147],
    ["s3", "“省”缝的应用", 154],
    ["s3_l1", "结构分割线的应用", 154],
    ["s3_l2", "结构分割线与省缝的应用", 154],
    ["s3_l3", "褶的应用", 154],
    ["s4", "（各种“省”缝的变化与应用实例）", 147],
    ["s4_l1", "1 袖窿省的变化", 147],
    ["s4_l2", "2 肩省的变化", 148],
    ["s4_l3", "3 侧颈省的变化", 149],
    ["s4_l4", "4 领窝省的变化", 149],
    ["s4_l5", "5 前中心省的变化（1）", 150],
    ["s4_l6", "6 前中心省的变化（2）", 150],
    ["s4_l7", "7 斜侧缝省的变化", 151],
    ["s4_l8", "8 后领窝省的变化", 151],
    ["s4_l9", "9 斜跨省的变化", 152],
    ["s4_l10", "10 双腰省的变化", 153],
    ["s4_l11", "11 双肩省的变化", 153],
    ["s4_l12", "12 肩公主线的变化", 155],
    ["s4_l13", "13 袖窿公主线的变化", 156],
    ["s4_l14", "14 胸围分割线的变化", 157],
    ["s4_l15", "15 T字形育克结构线的变化", 158],
    ["s4_l16", "16 船形育克结构线的变化", 159],
    ["s4_l17", "17 侧缝与侧缝省的变化", 160],
    ["s4_l18", "18 前过肩褶缝的变化", 161],
    ["s4_l19", "19 后育克褶缝的变化", 161],
    ["s4_l20", "20 前领窝褶缝的变化", 162],
    ["s4_l21", "21 前中心褶缝的变化", 162],
    ["s4_l22", "22 高腰线褶缝的变化", 163],
    ["s4_l23", "23 斜侧缝省褶缝的变化", 163],
    ["s4_l24", "24 胸褶缝的变化", 164],
    ["s4_l25", "25 肩公主线褶缝的变化", 164],
    ["s4_l26", "26 单肩褶缝的变化", 165],
    ["s4_l27", "27 塔克褶缝的变化", 166],
  ]],
  ["v1_c9", "不同体型的原型修正与制图", "Block adjustments for body shape", 167, 181, "anatomy_sizing", [
    ["s1", "不同体型的上衣原型修正", 168],
    ["s1_l1", "上衣原型修正的基准部位设立", 168],
    ["s1_l2", "挺胸体上衣原型修正", 169],
    ["s1_l3", "驼背体上衣原型修正", 171],
    ["s1_l4", "瘦体上衣原型修正", 173],
    ["s1_l5", "胖体上衣原型修正", 175],
    ["s1_l6", "平肩体上衣原型修正", 177],
    ["s1_l7", "溜肩体上衣原型修正", 179],
    ["s2", "不同体型的袖子原型修正", 181],
    ["s2_l1", "袖子原型修正的基准部位设立", 181],
    ["s2_l2", "袖山高不足的袖子原型修正", 182],
    ["s2_l3", "袖山高过高的袖子原型修正", 183],
    ["s3", "不同体型的裙子原型修正", 184],
    ["s3_l1", "裙子原型修正的基准部位设立", 184],
    ["s3_l2", "腹凸体裙子原型修正", 185],
    ["s3_l3", "翘臀体裙子原型修正", 187],
    ["s4", "不同体型的裤子原型修正", 189],
    ["s4_l1", "裤子原型修正的基准部位设立", 189],
    ["s4_l2", "胖体裤子原型修正", 190],
    ["s4_l3", "翘臀体裤子原型修正", 192],
    ["s4_l4", "瘦体裤子原型修正", 194],
  ]],
  ["v1_c10", "服装裁剪的基础", "Cutting fundamentals", 196, 210, "drafting_symbols", [
    ["s1", "服装用料的估算", 197],
    ["s1_l1", "女装用料的估算", 197],
    ["s1_l2", "男装用料的估算", 198],
    ["s2", "服装面料的正反面区分", 199],
    ["s2_l1", "平纹面料的正反面区分", 199],
    ["s2_l2", "斜纹面料的正反面区分", 199],
    ["s2_l3", "印花面料的正反面区分", 199],
    ["s2_l4", "色织面料的正反面区分", 199],
    ["s2_l5", "提花面料的正反面区分", 199],
    ["s2_l6", "毛绒面料的正反面区分", 199],
    ["s2_l7", "毛呢面料的正反面区分", 199],
    ["s2_l8", "牛仔面料的正反面区分", 199],
    ["s3", "服装面料的整理", 200],
    ["s3_l1", "整理面料的方法", 200],
    ["s3_l2", "整理面料和熨斗温度的关系", 200],
    ["s4", "服装面料的排版与裁剪", 201],
    ["s4_l1", "服装面料的排版", 201],
    ["s4_l2", "服装面料的裁剪", 201],
  ]],
  ["v2_c1", "领子的构成与分类", "Collar construction and classification", 2, 16, "collar_stand", [
  ]],
  ["v2_c2", "无领型领", "Collarless necklines", 3, 17, "collarless_contour", [
    ["s1", "无领型领的构成与分类", 4],
    ["s2", "领型设计与视错觉的应用", 5],
    ["s3", "圆领", 6],
    ["s4", "U字领", 7],
    ["s5", "船形领", 8],
    ["s6", "一字领", 9],
    ["s7", "V字领", 10],
    ["s8", "方形领", 11],
    ["s9", "五角形领", 12],
    ["s10", "鸡心领", 13],
  ]],
  ["v2_c3", "有领型领", "Constructed collars", 14, 28, "collar_stand", [
    ["s1", "有领型领的基本造型与分类", 17],
    ["s2", "领子的构成及结构变化规律", 17],
    ["s3", "立领", 21],
    ["s3_l1", "立领的造型种类与变化", 21],
    ["s3_l2", "基本立领", 22],
    ["s3_l3", "（各种基本立领设计与结构变化实例）", 26],
    ["s3_l4", "U字形立领", 34],
    ["s3_l5", "U字形前平贴立领", 34],
    ["s3_l6", "U字形前张口立领", 36],
    ["s3_l7", "（各种U字形立领设计与结构变化实例）", 38],
    ["s3_l8", "连衣立领", 40],
    ["s3_l9", "（各种连衣立领设计与结构变化实例）", 42],
    ["s4", "翻领", 45],
    ["s4_l1", "翻领的造型种类与变化", 45],
    ["s4_l2", "基本翻领", 46],
    ["s4_l3", "（各种基本翻领设计与结构变化实例）", 52],
    ["s4_l4", "登翻领", 54],
    ["s4_l5", "（各种登翻领设计与结构变化实例）", 58],
    ["s4_l6", "平翻领", 60],
    ["s4_l7", "（各种平翻领设计与结构变化实例）", 64],
    ["s4_l8", "两用翻领", 69],
    ["s4_l9", "（各种两用翻领设计与结构变化实例）", 72],
    ["s4_l10", "翅翻领", 74],
    ["s4_l11", "（各种翅翻领设计与结构变化实例）", 76],
    ["s4_l12", "叠翻领", 77],
    ["s4_l13", "（各种叠翻领设计与结构变化实例）", 78],
    ["s5", "立翻领", 80],
    ["s5_l1", "立翻领的造型种类与变化", 80],
    ["s5_l2", "基本（上衣型）立翻领", 81],
    ["s5_l3", "衬衣型立翻领", 84],
    ["s5_l4", "（各种立翻领设计与结构变化实例）", 86],
    ["s6", "翻驳领", 90],
    ["s6_l1", "翻驳领的造型种类与变化", 90],
    ["s6_l2", "基本翻驳领", 91],
    ["s6_l3", "（各种翻驳领设计与结构变化实例）", 95],
    ["s6_l4", "双排扣枪驳领的制图步骤", 97],
    ["s6_l5", "无串口翻驳领", 103],
    ["s6_l6", "登翻驳领", 104],
    ["s6_l7", "（各种登翻驳领设计与结构变化实例）", 106],
    ["s6_l8", "凹翻驳领", 108],
    ["s6_l9", "（各种凹翻驳领设计与结构变化实例）", 110],
    ["s6_l10", "分体翻驳领", 113],
    ["s6_l11", "（分体翻驳领设计与结构变化实例）", 114],
    ["s6_l12", "曲翻驳领", 115],
    ["s6_l13", "（各种曲翻驳领设计与结构变化实例）", 118],
    ["s6_l14", "连驳头翻驳领", 119],
    ["s6_l15", "（各种连驳头翻驳领设计与结构变化实例）", 120],
    ["s6_l16", "立驳领", 124],
    ["s6_l17", "（各种立驳领设计与结构变化实例）", 126],
    ["s7", "其他类领型", 129],
    ["s7_l1", "其他领型的造型分类与变化", 129],
    ["s7_l2", "系结领", 130],
    ["s7_l3", "系结领的造型种类与变化", 130],
    ["s7_l4", "（各种系结领设计与结构变化实例）", 130],
    ["s7_l5", "褶皱领", 134],
    ["s7_l6", "褶皱领的造型种类与变化", 134],
    ["s7_l7", "（各种褶皱领设计与结构变化实例）", 134],
    ["s7_l8", "荡褶领", 139],
    ["s7_l9", "荡褶领的造型种类与变化", 139],
    ["s7_l10", "（各种荡褶领设计与结构变化实例）", 139],
    ["s7_l11", "荷叶边领", 143],
    ["s7_l12", "荷叶边领的造型种类与变化", 143],
    ["s7_l13", "（各种荷叶边领设计与结构变化实例）", 143],
  ]],
  ["v2_c4", "袖子的构成与分类", "Sleeve construction and classification", 148, 162, "sleeve_setin", [
  ]],
  ["v2_c5", "无袖", "Sleeveless styles", 149, 163, "sleeveless_armhole", [
    ["s1", "无袖的造型种类与变化", 150],
    ["s1_l1", "基本型无袖", 151],
    ["s1_l2", "背（吊）带式无袖", 152],
    ["s1_l3", "背心式无袖", 153],
    ["s1_l4", "劈肩式无袖", 154],
    ["s1_l5", "无背式无袖", 155],
    ["s1_l6", "半肩式无袖", 156],
    ["s1_l7", "叠肩式无袖", 157],
    ["s1_l8", "单肩式无袖", 158],
  ]],
  ["v2_c6", "绱袖", "Set-in sleeves", 159, 173, "sleeve_setin", [
    ["s1", "绱袖的造型种类与变化", 160],
    ["s1_l1", "袖子的长短变化", 161],
    ["s1_l2", "绱袖类袖山高的形成", 162],
    ["s1_l3", "袖山高与袖宽的关系", 163],
    ["s1_l4", "袖山高与袖窿深的关系", 164],
    ["s1_l5", "袖山与袖窿结构的对应关系", 165],
    ["s1_l6", "袖山高及袖山吃势的确定", 166],
    ["s2", "夏季上衣袖", 167],
    ["s2_l1", "夏季上衣袖的造型种类与变化", 167],
    ["s2_l2", "（各种夏季上衣袖设计与结构变化实例）", 167],
    ["s3", "礼服袖", 176],
    ["s3_l1", "礼服袖的造型种类与变化", 176],
    ["s3_l2", "（各种礼服袖设计与结构变化实例）", 177],
    ["s4", "衬衫袖", 184],
    ["s4_l1", "衬衫袖的造型种类与变化", 184],
    ["s4_l2", "（各种衬衫袖设计与结构变化实例）", 187],
    ["s5", "套装袖", 193],
    ["s5_l1", "套装袖的造型种类与变化", 193],
    ["s5_l2", "一片套装袖的基本构成", 194],
    ["s5_l3", "两片套装袖的基本构成", 196],
    ["s5_l4", "（各种套装袖设计与结构变化实例）", 198],
    ["s6", "大衣袖", 211],
    ["s6_l1", "大衣袖的造型种类与变化", 211],
    ["s6_l2", "（各种大衣袖设计与结构变化实例）", 211],
  ]],
  ["v2_c7", "连衣袖", "Grown-on sleeves", 216, 230, "sleeve_raglan", [
    ["s1", "连衣袖的造型种类与变化", 217],
    ["s2", "连衣袖的构成原理", 218],
    ["s3", "连衣袖袖山高的确定与袖宽的变化", 226],
    ["s4", "连衣袖制图角度与袖宽的变化", 226],
    ["s5", "连衣袖的结构变化规律", 228],
    ["s6", "（各种连衣袖设计与结构变化实例）", 229],
    ["s6_l1", "1.半插肩袖", 229],
    ["s6_l2", "2.连育克袖", 230],
    ["s6_l3", "3.连育克拼袖", 231],
    ["s6_l4", "4.育克式外接袖", 232],
    ["s6_l5", "5.连肩章袖", 233],
    ["s6_l6", "6.连覆肩拼条衬衫袖", 234],
    ["s6_l7", "7.连过肩线拼条袖", 235],
    ["s6_l8", "8.破袖窿公主线的连衣袖", 236],
    ["s6_l9", "9.插袖底的连衣袖", 237],
    ["s6_l10", "10.插腋下三角的连衣袖", 238],
    ["s6_l11", "11.拼袖底条插角的连衣袖", 239],
    ["s7", "拼袖底条插角的连衣袖制图步骤", 240],
    ["s7_l1", "12.拼袖底侧缝条的连衣袖", 242],
    ["s7_l2", "13.拼腋下角的连衣袖", 243],
    ["s7_l3", "14.中式连衣袖", 244],
    ["s7_l4", "15.直肩线连衣袖", 245],
    ["s7_l5", "16.时装型连衣袖", 246],
    ["s8", "时装型连衣袖制图原理", 246],
    ["s8_l1", "17.插肩松紧褶袖", 248],
    ["s9", "插肩松紧褶袖制图原理", 248],
    ["s9_l1", "18.插肩荷叶边褶袖", 250],
    ["s10", "插肩荷叶边褶袖制图原理", 250],
    ["s10_l1", "19.短插肩褶袖", 252],
    ["s10_l2", "20.蝙蝠式连衣袖", 253],
    ["s10_l3", "21.蝙蝠式连衣衬衫袖", 254],
    ["s10_l4", "22.短连衣袖（1）", 255],
    ["s10_l5", "23.短连衣袖（2）", 255],
    ["s10_l6", "24.短连衣袖（3）", 256],
    ["s10_l7", "25.短连衣袖（4）", 256],
    ["s10_l8", "26.连过肩短连衣袖", 257],
    ["s10_l9", "27.前绱袖后插肩袖", 258],
  ]],
  ["v2_c8", "连衣帽的种类与造型变化", "Hood constructions", 260, 274, "hood_draft", [
  ]],
  ["v2_c9", "缝合型连衣帽", "Seamed hoods", 261, 275, "hood_draft", [
    ["s1", "缝合型连衣帽的造型种类与变化", 262],
    ["s2", "连衣帽结构及各部位的名称", 263],
    ["s3", "连衣帽的参考尺寸和机能性要求", 263],
    ["s4", "连衣帽的制图原理", 264],
    ["s5", "连衣帽的结构变化规律", 266],
    ["s6", "串绳式连衣帽", 268],
    ["s7", "三片式连衣帽", 269],
    ["s8", "立领式连衣帽", 270],
    ["s9", "翻驳领式连衣帽", 271],
    ["s10", "前止口重叠式连衣帽", 272],
    ["s11", "防寒型连衣帽", 273],
    ["s12", "斜破缝连衣帽", 274],
    ["s13", "披翻领式连衣帽", 275],
  ]],
  ["v2_c10", "连衣型连衣帽", "Grown-on hoods", 276, 290, "hood_draft", [
    ["s1", "连衣型连衣帽的造型种类与变化", 277],
    ["s2", "连衣型连衣帽的基本构成", 277],
    ["s3", "连衣型连衣帽的制图原理", 277],
    ["s4", "单排扣连衣型连衣帽", 279],
    ["s5", "大披肩领式连衣型连衣帽", 280],
  ]],
  ["v2_c11", "可拆卸型连衣帽", "Detachable hoods", 281, 295, "hood_draft", [
    ["s1", "可拆卸型连衣帽的造型种类与变化", 282],
    ["s2", "可拆卸型防寒连衣帽", 283],
    ["s3", "可拆卸（隐藏）型连衣帽", 284],
  ]],
  ["v3_c1", "女装的种类", "Womenswear types", 2, 20, null, [
    ["s1", "从服装的用途区分", 3],
    ["s2", "从服装的形态区分", 9],
    ["s3", "从服装的功能区分", 13],
    ["s4", "从服装的材料区分", 16],
  ]],
  ["v3_c2", "服饰品", "Accessories", 17, 35, null, [
    ["s1", "必备型服饰品", 18],
    ["s2", "装饰型服饰品", 20],
  ]],
  ["v3_c3", "裙子设计与纸样", "Skirts", 22, 40, "skirt_flare", [
    ["s1", "裙子的形成与发展", 23],
    ["s2", "裙子的设计与变化", 23],
    ["s3", "裙子的基本构成", 27],
    ["s4", "裙子各部位的机能性松量要求", 27],
    ["s5", "基本型直简裙", 28],
    ["s6", "裙片腰口吃势原理注解", 30],
    ["s7", "裙子纸样放缝及排版图", 30],
    ["s8", "侧腰松紧型筒裙", 31],
    ["s9", "连腰窄裙", 32],
    ["s10", "不同裙长的窄裙纸样变化规律", 33],
    ["s11", "A姿裙", 34],
    ["s12", "A姿裙的原型法制图及构成原理", 35],
    ["s13", "多层碎褶塔裙", 36],
    ["s14", "遮盖式多层碎褶裙", 37],
    ["s15", "喇叭裙系列", 38],
    ["s16", "1 小喇叭裙", 39],
    ["s17", "2 中喇叭裙", 41],
    ["s18", "3 大喇叭裙", 42],
    ["s19", "六片A姿裙", 43],
    ["s20", "八片喇叭裙", 44],
    ["s21", "灯笼褶裙", 45],
    ["s22", "反向褶裙", 46],
    ["s23", "对褶裙", 48],
    ["s24", "百褶裙（直筒形）", 50],
    ["s25", "百褶裙（A姿形）", 52],
    ["s26", "过腰褶裙", 54],
    ["s27", "螺旋裙", 56],
  ]],
  ["v3_c4", "裤子设计与纸样", "Trousers", 58, 76, "trouser_crotch", [
    ["s1", "女西裤的形成与发展", 59],
    ["s2", "女西裤的基本造型设计与变化", 59],
    ["s3", "女裤的基本构成与参考尺寸", 62],
    ["s4", "女裤各部位的机能性松量要求", 65],
    ["s5", "女西裤（基本型）", 66],
    ["s6", "女西裤基本纸样制图步骤及说明（前片）", 68],
    ["s7", "女西裤基本纸样制图步骤及说明（后片）", 68],
    ["s8", "女西裤后片落裆原理说明", 70],
    ["s9", "女西裤后片直裆斜线的确定", 70],
    ["s10", "女西裤基本纸样放缝与排版", 71],
    ["s11", "双褶女西裤（春秋装版）", 72],
    ["s12", "斜插袋女西裤（冬装版）", 74],
    ["s13", "直筒女西裤", 76],
    ["s14", "宽松型连腰女西裤", 78],
    ["s15", "牛仔裤", 80],
    ["s16", "低腰牛仔裤", 82],
    ["s17", "低腰女裤的结构变化原理", 84],
    ["s18", "宽松型休闲短西裤", 85],
    ["s19", "低曲腰头加长喇叭裤", 86],
    ["s20", "低曲腰头无省紧身女裤", 88],
    ["s21", "低曲腰头宽裤腿女裤", 90],
    ["s22", "踩脚裤", 92],
    ["s23", "运动型短西裤（基本型）", 94],
    ["s24", "短西裤后裤片落裆原理", 95],
    ["s25", "无腰省超短女裤", 96],
    ["s26", "低曲腰头超短牛仔裤", 97],
    ["s27", "中长女裤", 98],
    ["s28", "松紧腰锥形女裤", 100],
    ["s29", "萝卜裤", 102],
    ["s30", "女西裤（成衣）比例法制图", 104],
  ]],
  ["v3_c5", "裙裤设计与纸样", "Culottes", 106, 124, "culotte_draft", [
    ["s1", "裙裤的形成", 107],
    ["s2", "裙裤的基本造型设计与变化", 107],
    ["s3", "裙裤的基本构成", 108],
    ["s4", "裙裤各部位的机能性松量要求", 108],
    ["s5", "基本裙裤", 109],
    ["s6", "A姿裙裤", 110],
    ["s7", "超短对褶运动裙裤", 111],
    ["s8", "喇叭裙裤", 112],
    ["s9", "前盖裆裙裤", 113],
    ["s10", "裤型裙裤", 114],
    ["s11", "反向褶长裙裤", 115],
    ["s12", "瀑布形前盖裆长裙裤", 116],
  ]],
  ["v3_c6", "衬衫设计与纸样", "Shirts and blouses", 118, 136, "shirt_blouse", [
    ["s1", "女衬衫的形成", 119],
    ["s2", "衬衣型衬衫的造型设计与变化", 119],
    ["s3", "上衣型衬衫的造型设计与变化", 120],
    ["s4", "女衬衫的基本构成", 122],
    ["s5", "衬衫各部位的机能性松量要求", 122],
    ["s6", "女衬衫基本型纸样的设立", 124],
    ["s7", "日常基本型女衬衫", 126],
    ["s8", "日常翻领女衬衫", 128],
    ["s9", "日常曲摆女衬衫", 130],
    ["s10", "塔克褶缝立领女衬衫", 132],
    ["s11", "蝴蝶结领女衬衫", 134],
    ["s12", "宽松型落肩袖休闲衬衫", 136],
    ["s13", "前腰系结女衬衫", 138],
    ["s14", "荷叶边领女衬衫", 140],
    ["s15", "小驳领短袖女衬衫", 142],
    ["s16", "套头式水兵领短袖女衬衫", 143],
    ["s17", "缺口立翻领短袖女衬衫", 144],
    ["s18", "胸褶式女衬衫", 146],
    ["s19", "马蹄袖高腰线女衬衫", 148],
    ["s20", "半肩式系腰结女衬衫", 150],
    ["s21", "纱质套头式女衬衫", 152],
    ["s22", "针织套头式女衬衫", 154],
    ["s23", "短插肩泡袖女衬衫", 156],
    ["s24", "插肩褶袖女衬衫", 158],
    ["s25", "短连衣袖女衬衫", 160],
  ]],
  ["v3_c7", "胸衣设计与纸样", "Structured bodices", 161, 179, "dress_princess", [
    ["s1", "胸衣的基本构成", 162],
    ["s2", "胸衣的基本造型设计与变化", 162],
    ["s3", "胸衣的基本结构设计与变化", 163],
    ["s4", "胸衣面料的应用", 163],
    ["s5", "无肩式胸衣的构成原理", 163],
    ["s6", "无肩式上衣基本原型的设立", 165],
    ["s7", "无肩式基本型胸衣", 166],
    ["s8", "胸褶式胸衣", 168],
    ["s9", "半肩式立领胸衣", 169],
    ["s10", "背带式胸衣", 170],
    ["s11", "罩杯式胸衣", 171],
    ["s12", "不对称侧缝褶胸衣", 172],
  ]],
  ["v3_c8", "连衣裙设计与纸样", "Dresses", 173, 191, "dress_princess", [
    ["s1", "连衣裙的形成与演变", 174],
    ["s2", "连衣裙的种类", 174],
    ["s3", "连衣裙的结构构成与变化", 176],
    ["s4", "连衣裙各部位的机能性松量要求", 178],
    ["s5", "连衣裙的基本型纸样设立", 178],
    ["s6", "接腰与连腰连衣裙的结构差异", 181],
    ["s7", "系带式接腰型连衣裙", 182],
    ["s8", "背心式连衣裙", 184],
    ["s9", "背心式家庭装连衣裙", 186],
    ["s10", "肩公主线连衣裙", 188],
    ["s11", "袖窿公主线连衣裙", 190],
    ["s12", "方领背心式连衣裙", 192],
    ["s13", "运动装连衣裙", 194],
    ["s14", "短平泡灯笼袖连衣裙", 196],
    ["s15", "低腰休闲型连衣裙", 198],
    ["s16", "一字领连衣袖连衣裙", 200],
    ["s17", "连育克短袖连衣裙", 202],
    ["s18", "衬衫式连衣裙", 204],
    ["s19", "吊带式连衣裙", 206],
    ["s20", "背带式连衣裙", 208],
    ["s21", "大摆连衣裙", 210],
  ]],
  ["v3_c9", "套装（上衣）设计与纸样", "Tailored jackets", 213, 231, "suit_lapel", [
    ["s1", "女套装的形成", 214],
    ["s2", "女套装（上衣）的种类", 214],
    ["s3", "套装上衣的基本造型设计与变化", 217],
    ["s4", "套装上衣的基本结构设计与变化", 219],
    ["s5", "垫肩与套装上衣的构成", 222],
    ["s6", "套装上衣各部位的机能性松量要求", 225],
    ["s7", "套装上衣基本型纸样的设立", 226],
    ["s8", "圆领（裙套装）上衣", 234],
    ["s9", "小平驳领短袖（裙套装）上衣", 236],
    ["s10", "无搭门（裙套装）超短上衣", 238],
    ["s11", "钉形领（裙套装）短上衣", 240],
    ["s12", "翻领（裙套装）短上衣", 242],
    ["s13", "单排扣枪驳领加长女西服", 244],
    ["s14", "小青果领（裙套装）上衣", 246],
    ["s15", "登凹驳领（套装）上衣", 248],
    ["s16", "肩公主线（裙套装）上衣", 250],
    ["s17", "短插肩袖（裙套装）上衣", 252],
    ["s18", "连衣袖（裙套装）上衣", 254],
    ["s19", "立驳领连衣袖（裙套装）上衣", 257],
    ["s20", "褶变化（套装）上衣", 260],
    ["s21", "单排扣平驳领圆摆女西服", 262],
    ["s22", "女西服纸样修正", 264],
    ["s23", "女西服纸样放缝及排版", 265],
    ["s24", "双排扣枪驳领女西服", 266],
    ["s25", "立领（套装）上衣", 268],
    ["s26", "斜摆单扣短西服", 270],
    ["s27", "双排扣风衣领（套装）上衣", 274],
    ["s28", "十片结构（裙套装）短上衣", 276],
    ["s29", "凹驳领X型（套装）加长上衣", 278],
    ["s30", "曲驳领（裙套装）上衣", 280],
  ]],
  ["v3_c10", "马甲设计与纸样", "Waistcoats", 282, 300, "vest_waistcoat", [
    ["s1", "女装马甲的形成", 283],
    ["s2", "女装马甲的分类", 283],
    ["s3", "女装马甲的造型设计与变化", 284],
    ["s4", "女装马甲的基本构成", 285],
    ["s5", "女装马甲的机能性松量要求", 285],
    ["s6", "女套装基本型马甲", 286],
    ["s7", "女装休闲马甲", 288],
    ["s8", "背带胸衣式马甲", 289],
    ["s9", "吊带内衣式马甲", 290],
    ["s10", "套装上衣式马甲", 291],
    ["s11", "茄克式（记者）马甲", 292],
    ["s12", "茄克式运动休闲马甲", 293],
    ["s13", "茄克式防寒马甲", 294],
  ]],
  ["v4_c1", "休闲装设计与纸样", "Casualwear", 295, 19, "suit_lapel", [
    ["s1", "休闲装的造型设计与变化", 296],
    ["s2", "休闲装的基本构成", 297],
    ["s3", "休闲装各部位的机能性松量要求", 297],
    ["s4", "拉链式翻领基本型休闲装", 298],
    ["s5", "立领休闲装", 300],
    ["s6", "茄克式休闲装", 302],
    ["s7", "短茄克式休闲装", 304],
    ["s8", "摩托茄克式休闲装", 306],
    ["s9", "套装上衣式休闲装", 308],
    ["s10", "落肩短外套式休闲装", 310],
    ["s11", "插腋下角连衣袖休闲装", 312],
    ["s12", "拼袖底缝连衣袖休闲装", 314],
  ]],
  ["v4_c2", "大衣设计与纸样", "Coats", 316, 40, "coat_outerwear", [
    ["s1", "女装大衣的形成", 317],
    ["s2", "女装大衣的造型设计与变化", 317],
    ["s3", "女装大衣的装饰设计与变化", 319],
    ["s4", "以面料等变化的大衣", 319],
    ["s5", "以季节变化的大衣", 319],
    ["s6", "女装大衣的基本构成", 320],
    ["s7", "大衣各部位的机能性松量要求", 320],
    ["s8", "女装大衣的基本型纸样设立", 320],
    ["s9", "两用翻领春秋大衣", 326],
    ["s10", "连衣帽插肩袖X型大衣", 328],
    ["s11", "双排扣枪驳领西服式长大衣", 330],
    ["s12", "登翻领基本型大衣", 332],
    ["s13", "登翻领梯形长大衣", 334],
    ["s14", "双排扣青果领X型长大衣", 336],
    ["s15", "双排扣平驳领束腰式长大衣", 338],
    ["s16", "达夫尔连衣帽粗呢大衣", 340],
    ["s17", "连衣帽插肩袖箱型短大衣", 342],
    ["s18", "叠翻领A型大衣", 344],
    ["s19", "插肩袖长风衣", 347],
    ["s20", "插肩袖短风衣", 350],
    ["s21", "公主线长棉大衣", 352],
    ["s22", "连衣帽羽绒大衣", 354],
    ["s23", "连衣帽X型长羽绒大衣", 356],
    ["s24", "带披肩半插肩袖外套", 358],
  ]],
  ["v4_c3", "茄克设计与纸样", "Jackets", 361, 85, "suit_lapel", [
    ["s1", "茄克的形成", 362],
    ["s2", "茄克的基本造型设计与变化", 362],
    ["s3", "茄克的结构设计与变化", 362],
    ["s4", "茄克的装饰设计与变化", 363],
    ["s5", "茄克各部位的机能性松量要求", 363],
    ["s6", "茄克的基本型纸样设立", 364],
    ["s7", "牛仔式短茄克", 368],
    ["s8", "牛仔茄克", 370],
    ["s9", "插肩袖贴身型短茄克", 372],
    ["s10", "套头式连衣帽运动茄克", 374],
    ["s11", "立领茄克", 376],
    ["s12", "两用翻领茄克", 378],
    ["s13", "罗纹领茄克", 380],
    ["s14", "翻领插肩袖茄克", 382],
    ["s15", "V字形罗纹领茄克", 384],
    ["s16", "连风帽外套式茄克", 386],
  ]],
  ["v4_c4", "塑身胸衣设计与纸样", "Corsets", 388, 112, "bra_corset", [
    ["s1", "塑身胸衣的形成与演变", 389],
    ["s2", "塑身胸衣的种类", 391],
    ["s3", "塑身胸衣的基本构成", 391],
    ["s4", "塑身胸衣的基本型纸样设立", 392],
    ["s5", "后开襟拉链式塑身胸衣", 394],
    ["s6", "前开襟拉链式塑身胸衣", 395],
    ["s7", "前开襟系带式塑身胸衣", 396],
    ["s8", "塑腰衣", 397],
  ]],
  ["v4_c5", "乳罩设计与纸样", "Bras", 398, 122, "bra_corset", [
    ["s1", "乳罩的形成与演变", 399],
    ["s2", "乳罩的种类", 400],
    ["s3", "乳罩的基本构成", 402],
    ["s4", "乳罩的基本型纸样设立", 402],
    ["s5", "乳罩的规格与罩杯尺码确定", 404],
    ["s6", "不同罩杯尺寸的纸样变化", 404],
    ["s7", "三角形比基尼式乳罩", 405],
    ["s8", "全罩杯乳罩", 406],
    ["s9", "3/4罩杯乳罩", 407],
    ["s10", "半罩杯乳罩（1）", 408],
    ["s11", "半罩杯乳罩（2）", 409],
    ["s12", "半罩杯乳罩（3）", 410],
    ["s13", "隐形乳罩（POSES）", 411],
  ]],
  ["v4_c6", "内裤设计与纸样", "Briefs", 412, 136, "lingerie_swim", [
    ["s1", "女内裤的分类及变化", 413],
    ["s2", "女内裤的基本构成与基本纸样", 413],
    ["s3", "齐腰内裤", 414],
    ["s4", "低腰内裤", 416],
    ["s5", "中腰T字型（隐形）内裤", 417],
    ["s6", "三角（比基尼）内裤", 418],
    ["s7", "敞口内裤", 420],
    ["s8", "平脚口内裤", 422],
  ]],
  ["v4_c7", "泳装设计与纸样", "Swimwear", 423, 147, "lingerie_swim", [
    ["s1", "泳装的形成与演变", 424],
    ["s2", "泳装的种类及变化", 425],
    ["s3", "泳装的基本构成", 427],
    ["s4", "泳装的面料与辅料", 427],
    ["s5", "泳装的基本型纸样设立", 427],
    ["s6", "公主线高脚口连体泳装", 432],
    ["s7", "背心式高脚口分体泳装", 434],
    ["s8", "背心式平脚口连体泳装", 436],
    ["s9", "吊带式连体泳装", 438],
    ["s10", "吊带式无背连体泳装", 440],
    ["s11", "系带式连体泳装", 442],
    ["s12", "无肩式连体泳装", 444],
    ["s13", "无肩系串带式分体泳装", 446],
    ["s14", "单肩式连体泳装", 448],
  ]],
  ["v4_c8", "家居服（睡衣）设计与纸样", "Sleepwear", 450, 174, "lingerie_swim", [
    ["s1", "家居服（睡衣）的分类", 451],
    ["s2", "睡衣的基本构成", 453],
    ["s3", "睡衣各部位的机能性松量要求", 453],
    ["s4", "吊带式（连衣）睡裙", 454],
    ["s5", "吊带衣式短套装睡衣", 456],
    ["s6", "短插肩袖（连衣）睡裙", 458],
    ["s7", "短袖套装睡衣", 460],
    ["s8", "长袖套装睡衣", 463],
    ["s9", "系带式镶边浴衣", 466],
    ["s10", "青果领长睡袍", 468],
  ]],
  ["v4_c9", "衬裙设计与纸样", "Slips and underskirts", 470, 194, "lingerie_swim", [
    ["s1", "衬裙的演变", 471],
    ["s2", "衬裙的种类及变化", 472],
    ["s3", "连衣衬裙的基本构成", 472],
    ["s4", "连衣衬裙的基本型纸样设立", 472],
    ["s5", "A姿型齐腰衬裙", 474],
    ["s6", "直筒型齐腰衬裙", 475],
    ["s7", "背心式连衣衬裙", 476],
    ["s8", "吊带式公主线连衣衬裙（斜裁）", 478],
    ["s9", "吊带式公主线连衣衬裙（直裁）", 480],
    ["s10", "胸罩式连衣衬裙（斜裁）", 482],
    ["s11", "胸罩式连衣衬裙（弹性面料）", 484],
  ]],
  ["v4_c10", "情趣内衣设计与纸样", "Lingerie", 486, 210, "lingerie_swim", [
    ["s1", "情趣内衣的构成", 487],
    ["s2", "情趣内衣的种类及造型变化", 487],
    ["s3", "情趣内衣的基本型纸样设立", 488],
    ["s4", "短肚兜", 490],
    ["s5", "长肚兜", 491],
    ["s6", "吊带衣式短套装情趣内衣", 492],
    ["s7", "圆摆荷叶褶边式情趣内衣", 494],
    ["s8", "乳罩式情趣内衣", 496],
    ["s9", "套头睡裙式情趣内衣", 498],
    ["s10", "圆摆蝉翼式情趣内衣", 500],
    ["s11", "花边衬裙式长情趣内衣", 502],
    ["s12", "交叉圆摆睡裙式情趣内衣", 504],
    ["s13", "瀑布式大圆摆加长情趣内衣", 506],
  ]],
  ["v4_c11", "礼服设计与纸样", "Evening and bridal wear", 509, 233, "evening_qipao", [
    ["s1", "女装礼服的形成", 510],
    ["s2", "女装礼服的分类", 510],
    ["s3", "婚礼服的造型设计与变化", 513],
    ["s4", "礼服各部位的机能性松量要求", 513],
    ["s5", "无肩式公主线婚礼服", 514],
    ["s6", "A型裙撑", 516],
    ["s7", "无肩式半袖窿短袖婚礼服", 518],
    ["s8", "袒肩式高腰线婚礼服", 520],
    ["s9", "无肩式V字形低腰婚礼服", 522],
    ["s10", "钟型裙撑", 525],
    ["s11", "羊腿袖V字形低腰婚礼服", 526],
    ["s12", "后拖裙", 528],
    ["s13", "袒肩式鸡心领长袖婚礼服", 530],
    ["s14", "短灯笼袖午后装连衣裙", 532],
    ["s15", "低腰塔褶连衣裙（半正式晚礼服）", 534],
    ["s16", "吊带式全长型接腰礼服裙", 536],
    ["s17", "无肩式前侧开衩晚礼服", 538],
    ["s18", "露背式长裙晚礼服", 540],
  ]],
  ["v4_c12", "中式服装设计与纸样", "Chinese dress", 543, 267, "evening_qipao", [
    ["s1", "中式服装的演变", 544],
    ["s2", "中式（传统）服装的种类", 544],
    ["s3", "中式（现代）服装的种类", 545],
    ["s4", "中式服装的门襟变化", 546],
    ["s5", "中式服装的机能性松量要求", 546],
    ["s6", "中式斜开襟（夏季）罩衫", 548],
    ["s7", "中式斜开襟服装裁剪方法说明", 550],
    ["s8", "中式对襟（春秋）罩衫", 552],
    ["s9", "中式旗袍", 554],
    ["s10", "中西式斜开襟罩衫", 556],
    ["s11", "中西式连领对襟（春秋）罩衫", 558],
    ["s12", "中西式侧开襟（春秋）罩衫", 560],
    ["s13", "中西式七分袖（夏季）时装罩衫", 562],
    ["s14", "中西式旗袍", 564],
    ["s15", "中西式露肩晚礼服旗袍", 566],
  ]],
  ["v4_c13", "附：女装原型制图", "Womenswear block appendix", 568, 292, "block_bodice", [
    ["s1", "上衣原型制图", 568],
    ["s2", "裙子原型制图", 569],
  ]],
];

export const LOCAL_CRAFT_BOOK_CHAPTERS = bookContents.map((row, index) => {
  const [id, title, titleEn, fromPage, pdfFromPage, solverKey, sectionRows] = row;
  const volume = Number(id[1]);
  const next = bookContents[index + 1];
  const toPage = next?.[0][1] === id[1] ? next[3] - 1 : CHAPTER_END_PAGES[volume - 1];
  const pdfOffset = pdfFromPage - fromPage;

  return {
    id,
    familyId: chapterFamilies.get(id),
    volume,
    title,
    titleEn,
    fromPage,
    toPage,
    pdfFromPage,
    pdfToPage: toPage + pdfOffset,
    solverKey,
    sections: sectionRows.map(([suffix, sectionTitle, page]) => ({
      id: id + "_" + suffix,
      title: sectionTitle,
      page,
      pdfPage: page + pdfOffset,
    })),
  };
});
const chapterById = new Map(LOCAL_CRAFT_BOOK_CHAPTERS.map((chapter) => [chapter.id, chapter]));

const taxonomyAxes = {};
for (const row of taxonomy) {
  if (row.axis) (taxonomyAxes[row.axis] ??= []).push(row);
}

export const LOCAL_CRAFT_TAXONOMY = {
  axes: taxonomyAxes,
  operations: taxonomy.filter((row) => row.kind === "operation"),
};

const atlasFamilies = atlas.rows.filter((row) => row.kind === "family");
const atlasFamilyByLink = new Map();
for (const family of atlasFamilies) {
  for (const link of [family.id, ...family.links]) {
    const related = atlasFamilyByLink.get(link) ?? new Set();
    related.add(family.id);
    atlasFamilyByLink.set(link, related);
  }
}

/** @param {PageLink} link @returns {BookReference} */
function bookReference({ chapterId, fromPage, toPage }) {
  const chapter = chapterById.get(chapterId);
  const pdfOffset = chapter.pdfFromPage - chapter.fromPage;
  return {
    chapterId,
    volume: chapter.volume,
    chapterTitle: chapter.title,
    chapterTitleEn: chapter.titleEn,
    fromPage,
    toPage,
    pdfFromPage: fromPage + pdfOffset,
    pdfToPage: toPage + pdfOffset,
  };
}

function atlasBookReferences(row) {
  const pages = specificPages[row.id];
  if (pages) {
    const [chapterId, fromPage, toPage] = pages;
    return [bookReference({ chapterId, fromPage, toPage })];
  }
  return (row.links ?? []).filter((id) => chapterById.has(id)).map((chapterId) => {
    const { fromPage, toPage } = chapterById.get(chapterId);
    return bookReference({ chapterId, fromPage, toPage });
  });
}

function englishAtlasLabel(id) {
  const [group, ordinal] = id.includes("-") ? id.split("-") : [id[0], id.slice(1)];
  return englishByIdGroup[group][Number(ordinal) - 1];
}

/** @returns {LocalCraftEntry} */
function toAtlasCraft(row) {
  const isShape = row.kind === "sleeve" || row.kind === "collar";
  const local3dZone = liveAtlasZones[row.id] ?? null;
  const relatedChapterId = row.links?.find((id) => chapterById.has(id));
  const familyId = row.kind === "sleeve" ? sleeve : row.kind === "collar" ? neck :
    familyByItemId.get(row.id) ?? familyByCraftGroup[row.id.split("-")[0]];
  const atlasRefId = row.rule === "reference" && relatedChapterId ? relatedChapterId : row.id;

  return {
    id: row.id,
    familyId,
    kind: row.kind,
    label: row.label,
    labelEn: englishAtlasLabel(row.id),
    aliases: row.aliases ?? [],
    tier: local3dZone ? "tier_a_3d" : isShape ? "tier_b_2d" : "tier_c_spec",
    bookRefs: atlasBookReferences(row),
    local3dZone,
    atlasRefId: isShape ? atlasRefId : null,
    solverKey: isShape ? chapterById.get(relatedChapterId)?.solverKey ?? null : null,
    links: row.links ?? [],
    hint: row.hint ?? null,
  };
}

/** @type {LocalCraftEntry[]} */
const textbookEntries = bookCrafts.map((row) => {
  const [familyId, slug, label, labelEn, chapterId, fromPage, toPage,
    atlasRefId = null, local3dZone = null, aliases = []] = row;
  const solverKey = atlasRefId ? chapterById.get(atlasRefId)?.solverKey ?? null : null;
  return {
    id: "book:" + slug,
    familyId,
    kind: "book",
    label,
    labelEn,
    aliases,
    local3dZone,
    atlasRefId,
    solverKey,
    tier: local3dZone ? "tier_a_3d" : solverKey ? "tier_b_2d" : "tier_c_spec",
    bookRefs: chapterId ? [bookReference({ chapterId, fromPage, toPage })] : [],
    links: [chapterId, slug, solverKey?.replaceAll("_", "-")].filter(Boolean),
    hint: null,
  };
});
const atlasEntries = atlas.rows.filter((row) => row.kind !== "family").map(toAtlasCraft);

/** @type {readonly LocalCraftEntry[]} */
export const LOCAL_CRAFT_CATALOG = Object.freeze([
  ...atlasEntries.filter((entry) => entry.kind === "sleeve" || entry.kind === "collar"),
  ...textbookEntries,
  ...atlasEntries.filter((entry) => entry.kind === "craft" || entry.kind === "part"),
]);

const byId = new Map(LOCAL_CRAFT_CATALOG.map((entry) => [entry.id, entry]));

/** @param {string} id */
export function getLocalCraft(id) {
  return byId.get(id);
}

/** @param {string} value */
function normalized(value) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, "");
}

const englishSynonyms = {
  S01: ["set in sleeve", "standard sleeve"], S10: ["bell sleeve", "flared sleeve"],
  C04: ["bateau neckline"], C15: ["shirt stand", "shirt collar and stand"],
  "K03-16": ["rolled binding", "piped edge", "piped binding"],
  "K05-07": ["gathered seam"], "K05-12": ["knife pleats"], "K05-13": ["counter pleat"],
  "K05-14": ["box pleats"], "K05-15": ["accordion pleats"],
  "K05-16": ["tuck", "tucks"], "K05-20": ["cowl drape"], "K05-21": ["twist front"],
  "K06-05": ["center back jumping pleat", "back lining ease"],
  "K07-03": ["50d fusible interlining"], "K07-04": ["50d fusible interlining"],
  "K07-05": ["30d fusible interlining"], "K08-02": ["concealed zip", "hidden zipper"],
};

const garmentContexts = {
  "cat:01": ["C01", "S05", "K03-05", "K03-15", "K02-02", "K04-07"],
  "cat:02": ["C15", "S01", "K04-09", "K04-12", "K04-14", "book:shirt-yoke"],
  "cat:03": ["C03", "K05-01", "K05-06", "K03-14", "K06-08", "K10-01"],
  "cat:04": ["S02", "K08-04", "K09-01", "K07-10", "K06-02", "K04-09"],
  "cat:05": ["book:sewn-hood", "K10-17", "K08-04", "K08-14", "K06-02", "K09-01"],
  "cat:06": ["book:coat-lining", "C27", "K06-05", "K07-10", "S02", "K06-07"],
  "cat:07": ["C24", "S02", "book:shoulder-lift", "K06-05", "K09-04", "K07-01"],
  "cat:08": ["K08-13", "K03-05", "K05-03", "P04-15", "K02-14", "book:hem-drape"],
  "cat:09": ["book:a-line-skirt", "P04-15", "K05-03", "K08-02", "K03-01", "book:skirt-slit"],
  "cat:10": ["book:back-crotch", "K02-17", "K08-13", "P04-08", "K03-05", "K02-18"],
  "cat:11": ["book:back-crotch", "book:contoured-waistband", "K08-05", "K02-17", "K09-03", "K03-01"],
  "cat:12": ["book:hem-drape", "K03-05", "C01", "K03-15", "K05-06", "K02-14"],
  "cat:13": ["book:hem-drape", "K05-01", "K08-02", "K06-08", "K03-04", "K06-02"],
  "cat:14": ["book:back-crotch", "K08-02", "K02-18", "K05-03", "K03-01", "K09-02"],
  "cat:15": ["book:corset-structure", "K07-12", "P08-01", "K08-11", "K10-04", "K06-02"],
  "cat:16": ["book:hem-drape", "K08-02", "K06-02", "K05-04", "book:inner-waist-stay", "K03-04"],
  "cat:17": ["book:swim-negative-ease", "K08-13", "K10-04", "P08-12", "K03-15", "K06-02"],
  "cat:18": ["K08-09", "K03-15", "K02-02", "K02-01", "S05", "K03-05"],
  "cat:19": ["book:bias-slip", "K03-04", "K03-14", "K06-08", "P08-09", "K02-05"],
  "cat:20": ["book:sewn-hood", "P03-13", "P09-11", "K03-14", "K06-01", "K03-07"],
  "cat:21": ["K10-01", "K03-14", "K06-01", "K01-17", "K03-07", "K10-11"],
  "cat:22": ["book:bodice-balance", "book:dart-rotation", "K01-11", "K01-17", "K02-01", "K11-09"],
};

function addIndexValue(index, key, value) {
  const values = index.get(key) ?? new Set();
  values.add(value);
  index.set(key, values);
}

const entriesByLink = new Map();
for (const entry of LOCAL_CRAFT_CATALOG) {
  for (const link of [entry.id, ...entry.links]) addIndexValue(entriesByLink, link, entry.id);
}

const extraTagTargets = {
  v1_c10: ["K01-04", "K01-06", "K01-13"],
  "mermaid-skirt": ["book:fishtail-skirt"],
  "tapered-pants": ["book:tapered-trouser-leg"],
  "flare-pants": ["book:flared-trouser-leg"],
  "oversized-tee": ["S06", "K03-05"],
  tunic: ["K03-01", "K11-09"],
};
const taxonomyById = new Map(taxonomy.map((row) => [row.id, row]));
const tagsByEntry = new Map();
for (const row of taxonomy) {
  const links = row.links.flatMap((link) => [link, ...(taxonomyById.get(link)?.links ?? [])]);
  for (const link of links) {
    for (const id of entriesByLink.get(link) ?? []) addIndexValue(tagsByEntry, id, row);
    for (const id of extraTagTargets[link] ?? []) addIndexValue(tagsByEntry, id, row);
    for (const familyId of atlasFamilyByLink.get(link) ?? []) {
      for (const id of garmentContexts[familyId]) addIndexValue(tagsByEntry, id, row);
    }
  }
}

function searchableTerms(values) {
  return values.filter(Boolean).map(normalized);
}

const searchIndex = LOCAL_CRAFT_CATALOG.map((entry) => ({
  entry,
  primary: searchableTerms([entry.label, entry.labelEn]),
  aliases: searchableTerms([entry.id, ...entry.aliases, ...(englishSynonyms[entry.id] ?? [])]),
  related: searchableTerms([entry.hint, ...[...(tagsByEntry.get(entry.id) ?? [])].flatMap((tag) =>
    [tag.id, tag.label, ...tag.aliases])]),
}));

/** @param {string} query @param {{familyId?: FamilyId | null, tier?: Tier | null}} [filters] */
export function searchLocalCrafts(query, { familyId = null, tier = null } = {}) {
  const phrase = normalized(query);
  const words = query.trim().split(/\s+/).map(normalized).filter(Boolean);
  const matching = searchIndex.filter(({ entry }) => (!familyId || familyId === entry.familyId) &&
    (!tier || tier === entry.tier));
  if (!phrase) return matching.map(({ entry }) => entry);
  return matching.flatMap(({ entry, primary, aliases, related }, index) => {
    const groups = [
      { terms: primary, priority: 9 },
      { terms: aliases, priority: 5 },
      { terms: related, priority: 1 },
    ];
    const score = Math.max(0, ...groups.map(({ terms, priority }) => {
      if (terms.includes(phrase)) return priority + 8;
      if (terms.some((term) => term.includes(phrase))) return priority + 1;
      return words.every((word) => terms.some((term) => term.includes(word))) ? priority : 0;
    }));
    return score > 0 ? [{ entry, score, index }] : [];
  }).sort((a, b) => b.score - a.score || a.index - b.index).map(({ entry }) => entry);
}

/** @param {string} query @param {FamilyId | null} [familyId] */
export function searchLocalCraftBook(query, familyId = null) {
  const words = query.trim().split(/\s+/).map(normalized).filter(Boolean);
  const matches = (terms) => words.every((word) => terms.some((term) => term.includes(word)));

  return LOCAL_CRAFT_BOOK_CHAPTERS.flatMap((chapter) => {
    if (familyId && chapter.familyId !== familyId) return [];
    if (words.length === 0) return [chapter];
    const chapterTerms = searchableTerms([chapter.title, chapter.titleEn, chapter.id,
      "p." + chapter.fromPage, "第" + chapter.volume + "册", "volume " + chapter.volume]);
    const isChapterMatch = matches(chapterTerms);
    const sections = chapter.sections.filter((section) =>
      matches([...chapterTerms, normalized(section.title), "p" + section.page]));
    return isChapterMatch || sections.length ? [{ ...chapter, sections }] : [];
  });
}

const sleeveCuts = {
  set_in: "S01", drop_shoulder: "S06", raglan: "S13", kimono: "S14",
  bishop_puff: "S09", bell_flare: "S10", dolman: "S15",
};
const sleeveLengths = {
  cap_sleeve: "S17", short_cap: "S17", three_quarter: "S01", wrist_long: "S01",
};
const necklines = {
  crew: "C01", v_neck: "C02", boat: "C04", square: "C03", sweetheart: "C08", stand_collar: "C11",
  polo_collar: "C26", halter: "book:strap-armhole", criss_cross: "C02", cowl_off: "C29",
};
const specificationSignals = [
  ["closure", {
    invisible_zip: "K08-02", side_zip: "K08-02", front_half_zip: "K08-01", front_full_zip: "K08-04",
    button_placket: "K04-14", lace_up: "book:corset-structure", open_tie: "K08-16",
  }],
  ["lining", { full_lined: "K06-02", half_lined: "K06-03", unlined_sheer: "K03-04" }],
  ["ruchingStyle", {
    side_gather: "K05-06", center_drawstring: "K08-15", elastic_shirred: "K05-08",
    box_pleat: "K05-14", accordion_pleat: "K05-15",
  }],
  ["edgeFinish", {
    clean_faced: "K06-11", rib_binding: "K03-15", lace_trim: "K10-09", lettuce_ruffle: "K05-19",
    ruched: "K05-06", boned_seam: "K07-12", piping_bound: "K03-16", raw_fringe: "K03-07",
  }],
  ["hemFinish", {
    twin_needle: "K03-06", rib_band: "K04-07", drawcord_hem: "K08-15", blind_rolled: "K03-09",
  }],
  ["corsetBoning", { front_twin: "K07-12", full_boned: "book:corset-structure", cup_darts: "P08-01" }],
];
const cuffStyles = {
  straight_hem: "K03-02", rib_cuff: "K04-07", elastic_gather: "book:elastic-cuff",
  button_cuff: "K04-09", slit_thumbhole: "K04-11",
};

const titleProfiles = [
  [/旗袍|汉服|\b(?:qipao|cheongsam)\b/iu, "cat:16", "book:qipao-placket"],
  [/卫衣|\bhood(?:ie|ed sweatshirt)\b/iu, "cat:01", "book:sewn-hood"],
  [/吊带衬裙|睡衣|\b(?:slip dress|sleepwear|nightgown)\b/iu, "cat:19"],
  [/婚纱|礼服|\b(?:evening gown|wedding dress)\b/iu, "cat:16"],
  [/鱼尾裙|\b(?:mermaid|fishtail)\b/iu, "cat:16", "book:fishtail-skirt"],
  [/泳装|泳衣|\b(?:swimsuit|swimwear|bikini)\b/iu, "cat:17"],
  [/胸衣|束身|塑身|\b(?:corset|bustier|bra)\b/iu, "cat:15"],
  [/大衣|风衣|\b(?:overcoat|trench coat|coat)\b/iu, "cat:06"],
  [/羽绒|棉服|\bpuffer\b/iu, "cat:05"],
  [/西装|西服|\b(?:blazer|suit)\b/iu, "cat:07"],
  [/夹克|\b(?:jacket|bomber)\b/iu, "cat:04"],
  [/裙裤|\bculottes\b/iu, "cat:11", "book:culotte-pleat"],
  [/阔腿裤|\bwide[ -]leg (?:pants|trousers)\b/iu, "cat:11", "book:wide-trouser-leg"],
  [/裤装|裤子|西裤|阔腿裤|牛仔裤|短裤|\b(?:trousers|pants|jeans|shorts)\b/iu, "cat:11"],
  [/半裙|半身裙|\bskirt\b/iu, "cat:09"],
  [/连衣裙|长裙|短裙|\bdress\b/iu, "cat:13"],
  [/针织上衣|T恤|\b(?:t[ -]?shirt|tee|polo)\b/iu, "cat:01"],
  [/衬衫|\b(?:blouse|button-up|button-down|shirt)\b/iu, "cat:02"],
];

function titleShape(title, kind) {
  const candidates = searchIndex.filter(({ entry }) => entry.kind === kind).flatMap(({ entry }) => {
    const terms = [entry.label, entry.labelEn, ...entry.aliases].flatMap((term) => {
      // Avoid matching short generic nicknames or structural slugs in titles.
      const clean = normalized(term);
      return clean.length >= 3 || (clean.length === 2 && /[\p{Script=Han}]领$/u.test(clean)) ? [clean] : [];
    });
    const matchLength = Math.max(0, ...terms.filter((term) => title.includes(term)).map((term) => term.length));
    return matchLength ? [{ id: entry.id, matchLength }] : [];
  });
  return candidates.sort((a, b) => b.matchLength - a.matchLength)[0]?.id;
}

const essentials = ["K03-01", "K01-11", "K01-17", "K02-01", "K03-08", "K11-09"];

/**
 * Rank existing decisions before contextual suggestions. This never changes
 * the spec and never suggests sleeve construction for a sleeveless or lower-only piece.
 * @param {Partial<import("../src/lib/types").GarmentPackage> | null} garment
 * @param {Iterable<string>} [selectedIds]
 * @returns {LocalCraftEntry[]}
 */
export function recommendLocalCrafts(garment, selectedIds = []) {
  const g = garment ?? {};
  const topology = g.garmentSpec?.topology;
  const category = g.garmentSpec?.measurements?.category;
  const title = [g.title, g.id].filter(Boolean).join(" ").replace(/_/g, " ");
  const [, familyForTitle, titleFeature] = titleProfiles.find(([rule]) => rule.test(title)) ?? [];
  const isLowerScope = g.scopeTarget === "bottom_only";
  const isUpperScope = g.scopeTarget === "top_only" || g.scopeTarget === "dress_only";
  const isLower = isLowerScope || !isUpperScope && (familyForTitle === "cat:09" || familyForTitle === "cat:11");
  const isSleeveless = g.sleeveStyle === "sleeveless" || topology?.sleeve === "sleeveless_cutout";
  const excluded = new Set(selectedIds);
  const ranks = new Map();

  function offer(id, priority) {
    const entry = byId.get(id);
    if (!entry || excluded.has(id)) return;
    if (isLower && [neck, sleeve, shoulder].includes(entry.familyId)) return;
    if (isSleeveless && entry.familyId === sleeve && entry.id !== "S19" &&
        entry.id !== "book:strap-armhole" && entry.id !== "book:sleeveless-lift") return;
    ranks.set(id, Math.max(ranks.get(id) ?? 0, priority));
  }

  const lowerProfiles = ["cat:08", "cat:09", "cat:10", "cat:11"];
  const scopeProfile = isLowerScope ? "cat:11" : g.scopeTarget === "dress_only" ? "cat:13" : null;
  const measurementProfile = category === "shirt" ? "cat:02" : category === "tshirt" ? "cat:01" : null;
  const titleFitsScope = isLowerScope ? lowerProfiles.includes(familyForTitle) :
    !(isUpperScope && lowerProfiles.includes(familyForTitle));
  const context = garmentContexts[(titleFitsScope ? familyForTitle : null) ?? scopeProfile ?? measurementProfile] ?? [];
  const shapeTitle = normalized(title);
  const collarId = titleShape(shapeTitle, "collar") ??
    (titleFeature === "book:qipao-placket" && g.neckline === "stand_collar" ? "C10" : necklines[g.neckline]);
  const sleeveId = isSleeveless ? "S19" :
    titleShape(shapeTitle, "sleeve") ?? sleeveCuts[g.sleeveCut] ??
    (topology?.sleeve !== "set_in" ? sleeveCuts[topology?.sleeve] : null) ?? sleeveLengths[g.sleeveStyle];

  if (!isLower) {
    offer(collarId, 106);
    offer(sleeveId, 108);
    offer(cuffStyles[g.cuffFinish], 104);
    if (topology?.dart === "princess_seam") offer("K05-04", 107);
    if (topology?.dart === "bust_waist_dart") offer("book:dart-rotation", 103);
  }

  if (titleFitsScope) offer(titleFeature, 109);
  for (const [field, values] of specificationSignals) offer(values[g[field]], 101);

  if (g.garmentLength === "high_slit") offer("book:skirt-slit", 102);
  if (g.silhouette === "draped" || ["maxi", "midi"].includes(g.garmentLength)) offer("book:hem-drape", 97);
  if (g.ruchingStyle === "box_pleat" || g.ruchingStyle === "accordion_pleat") offer("book:local-pleat", 96);

  context.forEach((id, i) => {
    if ((sleeveId && id !== sleeveId && byId.get(id)?.kind === "sleeve") ||
        (collarId && id !== collarId && byId.get(id)?.kind === "collar")) return;
    offer(id, 80 - i);
  });
  essentials.forEach((id, i) => offer(id, 60 - i));
  const limit = [...ranks.values()].filter((score) => score >= 95).length >= 6 ? 6 : 5;
  return [...ranks].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => byId.get(id));
}
