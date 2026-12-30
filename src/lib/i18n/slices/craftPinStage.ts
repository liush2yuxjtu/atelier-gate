import type { BookCraftFamilyId } from "../../types";

export type CraftPinZoneId = "collar" | "sleeve" | "closure" | "hem";

export interface CraftPinZoneConfig {
  readonly id: CraftPinZoneId;
  readonly x: number;
  readonly y: number;
  readonly families: readonly BookCraftFamilyId[];
  readonly usesBackView?: boolean;
}

export const CRAFT_PIN_ZONES: readonly CraftPinZoneConfig[] = [
  {
    id: "collar",
    x: 50,
    y: 20,
    families: ["necklines_collars"],
  },
  {
    id: "sleeve",
    x: 28,
    y: 40,
    families: ["sleeves_cuffs", "hoods_shoulders"],
  },
  {
    id: "closure",
    x: 54,
    y: 38,
    families: ["closures_edges_linings"],
    usesBackView: true,
  },
  {
    id: "hem",
    x: 50,
    y: 80,
    families: ["skirts_trousers_hems", "darts_seams_pleats"],
  },
] as const;

const PIN_ZONE_BY_ID: Record<CraftPinZoneId, CraftPinZoneConfig> = {
  collar: CRAFT_PIN_ZONES[0],
  sleeve: CRAFT_PIN_ZONES[1],
  closure: CRAFT_PIN_ZONES[2],
  hem: CRAFT_PIN_ZONES[3],
};

const FAMILY_TO_PIN_ZONE: Record<BookCraftFamilyId, CraftPinZoneId> = {
  necklines_collars: "collar",
  sleeves_cuffs: "sleeve",
  hoods_shoulders: "sleeve",
  closures_edges_linings: "closure",
  skirts_trousers_hems: "hem",
  darts_seams_pleats: "hem",
};

export function getCraftPinZone(zoneId: CraftPinZoneId): CraftPinZoneConfig {
  return PIN_ZONE_BY_ID[zoneId];
}

export function getPinZoneForFamily(familyId: BookCraftFamilyId): CraftPinZoneId {
  return FAMILY_TO_PIN_ZONE[familyId];
}

export const craftPinStageEn = {
  "craftPin.stageLabel": "Garment craft pin stage",
  "craftPin.garmentFrontAlt": "{title} · Front view",
  "craftPin.garmentBackAlt": "{title} · Back view",
  "craftPin.zone.collar": "Collar",
  "craftPin.zone.sleeve": "Sleeve",
  "craftPin.zone.closure": "Closure",
  "craftPin.zone.hem": "Hem",
  "craftPin.pinAria": "{zone} crafts ({count} confirmed)",
  "craftPin.popoverTitle": "{zone} crafts",
  "craftPin.popoverCount": "{count} items",
  "craftPin.popoverClose": "Close craft popover",
  "craftPin.popoverAllLink": "All {total}",
  "craftPin.searchLabel": "Search crafts",
  "craftPin.searchPlaceholder": "Search puff sleeve, piping...",
  "craftPin.spotlightPlaceholder": "Search all {total} textbook crafts...",
  "craftPin.all": "All",
  "craftPin.allFamilies": "All {total}",
  "craftPin.tier_a_3d": "Live 3D",
  "craftPin.tier_b_2d": "2D Check",
  "craftPin.tier_c_spec": "Craft Spec",
  "craftPin.family.darts_seams_pleats": "Darts & pleats",
  "craftPin.family.necklines_collars": "Necks & collars",
  "craftPin.family.sleeves_cuffs": "Sleeves & cuffs",
  "craftPin.family.hoods_shoulders": "Hoods & shoulders",
  "craftPin.family.skirts_trousers_hems": "Skirts & hems",
  "craftPin.family.closures_edges_linings": "Closures & finishes",
  "craftPin.capsuleAria": "Craft quick-pick capsule",
  "craftPin.selectedGroup": "Confirmed crafts",
  "craftPin.suggestedGroup": "Suggested crafts",
  "craftPin.openAll": "+ All {total}",
  "craftPin.openAllAria": "Browse all {total} textbook crafts",
  "craftPin.shortcutHint": "⌘K",
  "craftPin.escHint": "Esc",
  "craftPin.spotlightTitle": "All {total} Crafts",
  "craftPin.spotlightClose": "Close craft palette",
  "craftPin.familiesAria": "Craft families",
  "craftPin.tiersAria": "Check tiers",
  "craftPin.add": "Add {label}",
  "craftPin.remove": "Remove {label}",
  "craftPin.addAndOpen3d": "Add {label} and open live 3D",
  "craftPin.check2d": "2D Check",
  "craftPin.check2dLabel": "Open 2D check for {label}",
  "craftPin.check3d": "Live 3D",
  "craftPin.check3dLabel": "Open live 3D for {label}",
  "craftPin.back": "Back to crafts",
  "craftPin.empty": "No matching crafts.",
  "craftPin.more": "Show {count} more",
  "craftPin.atlas": "Craft atlas",
  "craftPin.book": "Classic Fashion Design and Patternmaking",
  "craftPin.page": "Vol. {volume} · p. {page}",
  "craftPin.source": "{book} · {chapter} · {page}",
  "craftPin.references": "Book chapters & pages",
  "craftPin.receipt": "2D reference · {result}",
  "craftPin.result.PASS": "measured values within range",
  "craftPin.result.FAIL": "measured values outside range",
  "craftPin.result.UNVERIFIED": "reference only",
} as const;

export const craftPinStageZh = {
  "craftPin.stageLabel": "成衣针点工艺画布",
  "craftPin.garmentFrontAlt": "{title} · 正面视图",
  "craftPin.garmentBackAlt": "{title} · 背面视图",
  "craftPin.zone.collar": "领口",
  "craftPin.zone.sleeve": "袖部",
  "craftPin.zone.closure": "闭合",
  "craftPin.zone.hem": "下摆",
  "craftPin.pinAria": "{zone}工艺（已确认 {count} 项）",
  "craftPin.popoverTitle": "{zone}工艺",
  "craftPin.popoverCount": "{count} 项",
  "craftPin.popoverClose": "收起工艺浮层",
  "craftPin.popoverAllLink": "全库 {total}",
  "craftPin.searchLabel": "搜索工艺",
  "craftPin.searchPlaceholder": "搜船领、泡泡袖、滚边…",
  "craftPin.spotlightPlaceholder": "搜索全部 {total} 项原书工艺…",
  "craftPin.all": "全部",
  "craftPin.allFamilies": "全部 {total}",
  "craftPin.tier_a_3d": "实时 3D",
  "craftPin.tier_b_2d": "2D 校核",
  "craftPin.tier_c_spec": "工艺卡",
  "craftPin.family.darts_seams_pleats": "省道与褶裥",
  "craftPin.family.necklines_collars": "领口与领型",
  "craftPin.family.sleeves_cuffs": "袖型与袖口",
  "craftPin.family.hoods_shoulders": "连衣帽与肩部",
  "craftPin.family.skirts_trousers_hems": "裙裤与腰摆",
  "craftPin.family.closures_edges_linings": "开合与边里",
  "craftPin.capsuleAria": "底部工艺快捷胶囊",
  "craftPin.selectedGroup": "已确认工艺",
  "craftPin.suggestedGroup": "本款推荐工艺",
  "craftPin.openAll": "+ 全库 {total}",
  "craftPin.openAllAria": "浏览全部 {total} 项原书工艺",
  "craftPin.shortcutHint": "⌘K",
  "craftPin.escHint": "Esc",
  "craftPin.spotlightTitle": "全库 {total} 项工艺",
  "craftPin.spotlightClose": "关闭工艺面板",
  "craftPin.familiesAria": "工艺分类",
  "craftPin.tiersAria": "检查方式",
  "craftPin.add": "添加{label}",
  "craftPin.remove": "移除{label}",
  "craftPin.addAndOpen3d": "添加{label}并打开实时 3D",
  "craftPin.check2d": "查看 2D",
  "craftPin.check2dLabel": "查看{label}的 2D 校核",
  "craftPin.check3d": "打开 3D",
  "craftPin.check3dLabel": "打开{label}的实时 3D",
  "craftPin.back": "返回工艺列表",
  "craftPin.empty": "没有匹配的工艺。",
  "craftPin.more": "再看 {count} 项",
  "craftPin.atlas": "工艺图册",
  "craftPin.book": "《世界经典服装设计与纸样》",
  "craftPin.page": "第 {volume} 册 · p. {page}",
  "craftPin.source": "{book} · {chapter} · {page}",
  "craftPin.references": "原书章节页码",
  "craftPin.receipt": "2D 参考 · {result}",
  "craftPin.result.PASS": "实测量项符合范围",
  "craftPin.result.FAIL": "实测量项超限",
  "craftPin.result.UNVERIFIED": "仅供参考",
} satisfies Record<keyof typeof craftPinStageEn, string>;

export type CraftPinStageKey = keyof typeof craftPinStageEn;
