import { formatTemplate, type Locale } from "../core.ts";

export const canvasDagEn = {
  // Predictive + Any-Node Add Menu
  "canvasDag.addMenu.title": "Suggested next",
  "canvasDag.addMenu.allNodes": "All nodes",
  "canvasDag.addMenu.duplicate": "Duplicate current",
  "canvasDag.addMenu.close": "Close add menu",
  "canvasDag.addMenu.dropHint": "Place node here",

  // Step short labels (self-contained fallback)
  "canvasDag.step.photo": "Photo",
  "canvasDag.step.views": "Views",
  "canvasDag.step.fabric": "Fabric",
  "canvasDag.step.volume": "Volume",
  "canvasDag.step.details": "Details",
  "canvasDag.step.tryon": "Try-On",
  "canvasDag.step.send": "Send",

  // Deterministic prediction cues (plain designer language)
  "canvasDag.predict.reason.photo": "Add front reference",
  "canvasDag.predict.reason.views": "Complete back & detail views",
  "canvasDag.predict.reason.fabric": "Confirm drape & stretch",
  "canvasDag.predict.reason.volume": "Tune silhouette & fullness",
  "canvasDag.predict.reason.details": "Lock fit, closure & crafts",
  "canvasDag.predict.reason.tryon": "Assemble full garment try-on",
  "canvasDag.predict.reason.send": "Package verified lookbook",

  // Lineage target image pill
  "canvasDag.lineage.targetImage": "Target: {title}",
  "canvasDag.lineage.backImage": "Back view: {title}",
  "canvasDag.lineage.fromNode": "From {source}",

  // Volume Top-3 + All-to-Pick + Direct-to-Node
  "canvasDag.volume.topPicksLabel": "Suggested silhouettes",
  "canvasDag.volume.branchToNode": "Open {style} as canvas node",
  "canvasDag.volume.branchShort": "To node",
  "canvasDag.volume.allToPick": "All 68",
  "canvasDag.volume.reason.primary_silhouette": "Matches garment cut",
  "canvasDag.volume.reason.hem_flare_balance": "Balances hem sweep",
  "canvasDag.volume.reason.sleeve_volume": "Matches sleeve fullness",
  "canvasDag.volume.reason.ruching_drape": "Controls gather drape",
  "canvasDag.volume.reason.stretch_contour": "Fits stretch contour",
  "canvasDag.volume.reason.tailored_ease": "Tunes tailored ease",

  // Satellite node titles
  "canvasDag.satellite.craftDetailTitle": "Craft Detail",
  "canvasDag.satellite.craftDetailZone": "{zone} Craft Detail",
  "canvasDag.satellite.pattern2dTitle": "2D Pattern Ref",
  "canvasDag.satellite.pattern2dNamed": "2D Pattern · {label}",

  // Multi-Input Real Try-On Card
  "canvasDag.tryon.inputsLabel": "Inputs ({count})",
  "canvasDag.tryon.wireToggle": "Connect nodes",
  "canvasDag.tryon.wirePickerLabel": "Select upstream nodes for Try-On",
  "canvasDag.tryon.addUpstream": "Add {step}",
  "canvasDag.tryon.enginePhoto": "3D + Photo Try-On",
  "canvasDag.tryon.engineFast3d": "Fast 3D Sloper",
  "canvasDag.tryon.runStart": "Run Try-On",
  "canvasDag.tryon.runRerun": "Re-run Try-On",
  "canvasDag.tryon.runOutdated": "Inputs updated · Re-run",
  "canvasDag.tryon.cancel": "Cancel",
  "canvasDag.tryon.elapsed": "{seconds}s",
  "canvasDag.tryon.stage.idle": "Live 3D ready",
  "canvasDag.tryon.stage.queued": "Queued",
  "canvasDag.tryon.stage.assembling_inputs": "Assembling inputs",
  "canvasDag.tryon.stage.solving_3d": "3D cloth solve",
  "canvasDag.tryon.stage.rendering_tryon": "Rendering look",
  "canvasDag.tryon.stage.ready": "Ready",
  "canvasDag.tryon.stage.failed": "Try-on paused · retry",
  "canvasDag.tryon.stage.cancelled": "Cancelled",
  "canvasDag.tryon.viewPhoto": "Photo Try-On",
  "canvasDag.tryon.viewTriView": "3D Views",
  "canvasDag.tryon.viewInteractive3d": "Live 3D",
  "canvasDag.tryon.metricHem": "Hem {cm} cm",
  "canvasDag.tryon.metricDrop": "Drop {cm} cm",
  "canvasDag.tryon.metricFolds": "{count} folds",
  "canvasDag.tryon.metricDrape": "Drape {pct}%",
  "canvasDag.tryon.metricClearance": "Clearance {cm} cm",
  "canvasDag.tryon.dragRotateHint": "Drag to rotate 3D sloper",
  "canvasDag.tryon.liveBadge": "{sloper} · {fabric}",
  "canvasDag.tryon.capsuleAria": "Try-On output views",
  "canvasDag.tryon.stageAria": "Interactive 3D garment preview for {sloper} in {fabric}",

  // Send Card inline lookbook link
  "canvasDag.send.openLookbookInline": "Open Lookbook",
  "canvasDag.send.preparingLookbook": "Preparing Lookbook…",
} as const;

export type CanvasDagKey = keyof typeof canvasDagEn;

export const canvasDagZh: Record<CanvasDagKey, string> = {
  // Predictive + Any-Node Add Menu
  "canvasDag.addMenu.title": "推荐添加",
  "canvasDag.addMenu.allNodes": "全部节点",
  "canvasDag.addMenu.duplicate": "复制当前方案",
  "canvasDag.addMenu.close": "关闭添加菜单",
  "canvasDag.addMenu.dropHint": "选择放在此处的节点",

  // Step short labels (self-contained fallback)
  "canvasDag.step.photo": "进图",
  "canvasDag.step.views": "视角",
  "canvasDag.step.fabric": "面料",
  "canvasDag.step.volume": "量感",
  "canvasDag.step.details": "细节",
  "canvasDag.step.tryon": "试穿",
  "canvasDag.step.send": "交付",

  // Deterministic prediction cues (plain designer language)
  "canvasDag.predict.reason.photo": "补充正面参考图",
  "canvasDag.predict.reason.views": "补全背面与局部视角",
  "canvasDag.predict.reason.fabric": "确认悬垂与弹力面料",
  "canvasDag.predict.reason.volume": "精调廓形与松量",
  "canvasDag.predict.reason.details": "锁定版型、开合与工艺",
  "canvasDag.predict.reason.tryon": "汇总上游开启上身试穿",
  "canvasDag.predict.reason.send": "打包核验后的交付稿",

  // Lineage target image pill
  "canvasDag.lineage.targetImage": "关联主图：{title}",
  "canvasDag.lineage.backImage": "关联背面：{title}",
  "canvasDag.lineage.fromNode": "来自 {source}",

  // Volume Top-3 + All-to-Pick + Direct-to-Node
  "canvasDag.volume.topPicksLabel": "推荐廓形",
  "canvasDag.volume.branchToNode": "将{style}生成独立节点",
  "canvasDag.volume.branchShort": "独立节点",
  "canvasDag.volume.allToPick": "全部 68 款",
  "canvasDag.volume.reason.primary_silhouette": "贴合当前版型",
  "canvasDag.volume.reason.hem_flare_balance": "平衡下摆量感",
  "canvasDag.volume.reason.sleeve_volume": "匹配袖型蓬量",
  "canvasDag.volume.reason.ruching_drape": "控制抽褶垂感",
  "canvasDag.volume.reason.stretch_contour": "贴合弹力收腰",
  "canvasDag.volume.reason.tailored_ease": "校准精裁松量",

  // Satellite node titles
  "canvasDag.satellite.craftDetailTitle": "工艺详情",
  "canvasDag.satellite.craftDetailZone": "{zone}工艺详情",
  "canvasDag.satellite.pattern2dTitle": "2D 样板参考",
  "canvasDag.satellite.pattern2dNamed": "2D 样板 · {label}",

  // Multi-Input Real Try-On Card
  "canvasDag.tryon.inputsLabel": "上游接入（{count}）",
  "canvasDag.tryon.wireToggle": "接入节点",
  "canvasDag.tryon.wirePickerLabel": "选择接入试穿的上游节点",
  "canvasDag.tryon.addUpstream": "新增{step}",
  "canvasDag.tryon.enginePhoto": "3D + 实拍试穿",
  "canvasDag.tryon.engineFast3d": "极速 3D 原型",
  "canvasDag.tryon.runStart": "启动试穿",
  "canvasDag.tryon.runRerun": "重新试穿",
  "canvasDag.tryon.runOutdated": "上游已变 · 重新试穿",
  "canvasDag.tryon.cancel": "取消",
  "canvasDag.tryon.elapsed": "{seconds} 秒",
  "canvasDag.tryon.stage.idle": "实时 3D 已就绪",
  "canvasDag.tryon.stage.queued": "已接收",
  "canvasDag.tryon.stage.assembling_inputs": "组装上游",
  "canvasDag.tryon.stage.solving_3d": "3D 物理求解",
  "canvasDag.tryon.stage.rendering_tryon": "生成上身效果",
  "canvasDag.tryon.stage.ready": "就绪",
  "canvasDag.tryon.stage.failed": "试穿中断，请重试",
  "canvasDag.tryon.stage.cancelled": "已取消",
  "canvasDag.tryon.viewPhoto": "实拍试穿",
  "canvasDag.tryon.viewTriView": "3D 三视图",
  "canvasDag.tryon.viewInteractive3d": "交互 3D",
  "canvasDag.tryon.metricHem": "摆宽 {cm} cm",
  "canvasDag.tryon.metricDrop": "垂长 {cm} cm",
  "canvasDag.tryon.metricFolds": "{count} 褶",
  "canvasDag.tryon.metricDrape": "悬垂比 {pct}%",
  "canvasDag.tryon.metricClearance": "间隙 {cm} cm",
  "canvasDag.tryon.dragRotateHint": "拖动旋转查看 3D 原型",
  "canvasDag.tryon.liveBadge": "{sloper} · {fabric}",
  "canvasDag.tryon.capsuleAria": "试穿结果视角切换",
  "canvasDag.tryon.stageAria": "{sloper} · {fabric} 交互式 3D 原型预览",

  // Send Card inline lookbook link
  "canvasDag.send.openLookbookInline": "打开画册",
  "canvasDag.send.preparingLookbook": "正在生成画册…",
};

export function translateCanvasDag(
  t: ((key: any, params?: Record<string, string | number>) => string) | null | undefined,
  locale: Locale,
  key: CanvasDagKey,
  params?: Record<string, string | number>,
): string {
  if (typeof t === "function") {
    const fromApp = t(key, params);
    if (fromApp && fromApp !== key) return fromApp;
  }
  const dict = locale === "zh-CN" ? canvasDagZh : canvasDagEn;
  const raw = dict[key] ?? canvasDagEn[key] ?? key;
  return formatTemplate(raw, params);
}
