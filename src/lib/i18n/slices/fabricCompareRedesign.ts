import { formatTemplate, type Locale } from "../core.ts";

export const fabricCompareRedesignEn = {
  "dfcRedesign.stretchHeading": "Stretch feel",
  "dfcRedesign.swatchesHeading": "Reference textiles",
  "dfcRedesign.tier.4.label": "Rigid",
  "dfcRedesign.tier.3.label": "Slight",
  "dfcRedesign.tier.2.label": "Medium",
  "dfcRedesign.tier.1.label": "High",
  "dfcRedesign.tier.4.feel": "Structured hold",
  "dfcRedesign.tier.3.feel": "Light soft drape",
  "dfcRedesign.tier.2.feel": "Balanced contour",
  "dfcRedesign.tier.1.feel": "Fluid stretch",
  "dfcRedesign.hemSweep": "Hem sweep",
  "dfcRedesign.hemDrop": "Floor clearance",
  "dfcRedesign.nearFloorNote": "Near floor",
  "dfcRedesign.spanRange": "{cm} cm sweep difference",
  "dfcRedesign.spanStructured": "Structured",
  "dfcRedesign.spanSelected": "Selected",
  "dfcRedesign.spanFluid": "Fluid",
  "dfcRedesign.gridCaption": "{width} cm · {drop} cm clearance",
  "dfcRedesign.applyCta": "Apply {tier} stretch",
  "dfcRedesign.auditLink": "Catalog check",
  "dfcRedesign.auditSummary": "Verified swatch reference (4,392 stock textiles audited)",
  "dfcRedesign.auditRowFlag": "Check label",
  "dfcRedesign.auditRowClean": "Verified",
  "dfcRedesign.modeSideBySide": "Side-by-side",
  "dfcRedesign.modeSingle": "Single",
  "dfcRedesign.view.front": "Front",
  "dfcRedesign.view.back": "Back",
  "dfcRedesign.view.side": "45° Side",
  "dfcRedesign.view.fit": "Fit",
  "dfcRedesign.view.pressure": "Pressure",
} as const;

export type FabricCompareRedesignKey = keyof typeof fabricCompareRedesignEn;

export const fabricCompareRedesignZh: Record<FabricCompareRedesignKey, string> = {
  "dfcRedesign.stretchHeading": "弹力手感",
  "dfcRedesign.swatchesHeading": "对照面料",
  "dfcRedesign.tier.4.label": "无弹",
  "dfcRedesign.tier.3.label": "微弹",
  "dfcRedesign.tier.2.label": "中弹",
  "dfcRedesign.tier.1.label": "高弹",
  "dfcRedesign.tier.4.feel": "挺括撑开",
  "dfcRedesign.tier.3.feel": "轻盈微垂",
  "dfcRedesign.tier.2.feel": "适度修身",
  "dfcRedesign.tier.1.feel": "贴身强垂",
  "dfcRedesign.hemSweep": "下摆廓宽",
  "dfcRedesign.hemDrop": "下摆离地",
  "dfcRedesign.nearFloorNote": "近地垂摆",
  "dfcRedesign.spanRange": "同版下摆宽差 {cm} cm",
  "dfcRedesign.spanStructured": "最挺括",
  "dfcRedesign.spanSelected": "当前",
  "dfcRedesign.spanFluid": "最垂坠",
  "dfcRedesign.gridCaption": "{width} cm · 离地 {drop} cm",
  "dfcRedesign.applyCta": "套用{tier}弹力",
  "dfcRedesign.auditLink": "色卡弹力核查",
  "dfcRedesign.auditSummary": "现货色卡实测抽检（共核查 4,392 块面料）",
  "dfcRedesign.auditRowFlag": "需复核",
  "dfcRedesign.auditRowClean": "一致",
  "dfcRedesign.modeSideBySide": "五布并排",
  "dfcRedesign.modeSingle": "单人台",
  "dfcRedesign.view.front": "正面",
  "dfcRedesign.view.back": "背面",
  "dfcRedesign.view.side": "45° 侧",
  "dfcRedesign.view.fit": "试身",
  "dfcRedesign.view.pressure": "压力",
};

export function translateFabricCompare(
  locale: Locale,
  key: FabricCompareRedesignKey,
  params?: Record<string, string | number>,
): string {
  const dict = locale === "zh-CN" ? fabricCompareRedesignZh : fabricCompareRedesignEn;
  const raw = dict[key] ?? fabricCompareRedesignEn[key] ?? key;
  return formatTemplate(raw, params);
}
