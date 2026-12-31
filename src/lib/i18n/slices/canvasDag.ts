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
  "canvasDag.satellite.viewsControlsTitle": "View Controls",
  "canvasDag.satellite.fabricControlsTitle": "Fabric Controls",
  "canvasDag.satellite.volumeControlsTitle": "Volume Controls",
  "canvasDag.satellite.tryonControlsTitle": "Try-On Controls",

  // Scheme C pure-visual node triggers & free add-node toolbar
  "canvasDag.visual.tuneViews": "Controls",
  "canvasDag.visual.tuneFabric": "Fabric",
  "canvasDag.visual.tuneVolume": "Tune",
  "canvasDag.visual.tuneTryOn": "Controls",
  "canvasDag.toolbar.addNode": "Add node",
  "canvasDag.toolbar.addPaletteTitle": "Add to canvas",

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

  // Canvas & Graph Controllability
  "canvasDag.ctrl.undo": "Undo",
  "canvasDag.ctrl.redo": "Redo",
  "canvasDag.ctrl.tidy": "Tidy canvas",
  "canvasDag.ctrl.lock": "Lock node",
  "canvasDag.ctrl.unlock": "Unlock node",
  "canvasDag.ctrl.lockedBadge": "Locked",
  "canvasDag.ctrl.connectTo": "Drop to connect to {target}",
  "canvasDag.ctrl.disconnectEdge": "Disconnect wire",
  "canvasDag.ctrl.retargetImage": "Switch target photo",
  "canvasDag.ctrl.jumpToImage": "Focus photo",
  "canvasDag.ctrl.threshold": "Threshold",
  "canvasDag.ctrl.belowThreshold": "No suggestions above {pct}% · lower threshold or pick below",

  // Generative Views Control Locks
  "canvasDag.views.locksLabel": "Locks",
  "canvasDag.views.lock.silhouette": "Keep cut",
  "canvasDag.views.lock.color": "Keep color",
  "canvasDag.views.lock.neckline_sleeve": "Keep neck & sleeve",
  "canvasDag.views.lock.fabric": "Keep drape",
  "canvasDag.views.lock.length": "Keep length",
  "canvasDag.views.candidates": "{count} picks",
  "canvasDag.views.refFront": "Front ref",
  "canvasDag.views.refBoth": "Front + back ref",
  "canvasDag.views.avoidPlaceholder": "Avoid (e.g. no jewelry, no color shift)",
  "canvasDag.views.avoidChipNoProps": "No accessories",
  "canvasDag.views.avoidChipKeepColor": "No color shift",
  "canvasDag.views.avoidChipKeepHem": "Keep hem level",

  // Try-On Control Locks, Manifest, Version History & Split Compare
  "canvasDag.tryon.controlsToggle": "Controls",
  "canvasDag.tryon.manifestToggle": "Manifest",
  "canvasDag.tryon.lock.silhouette": "Lock cut",
  "canvasDag.tryon.lock.fabric_drape": "Lock drape",
  "canvasDag.tryon.lock.craft_details": "Lock crafts",
  "canvasDag.tryon.lock.color": "Lock color",
  "canvasDag.tryon.lock.fit_ease": "Lock ease",
  "canvasDag.tryon.notePlaceholder": "Try-on note (e.g. studio light, keep waist gathers)",
  "canvasDag.tryon.avoidPlaceholder": "Avoid (e.g. no jacket, no neckline change)",
  "canvasDag.tryon.historyLabel": "Runs",
  "canvasDag.tryon.runVersion": "Run #{n}",
  "canvasDag.tryon.compareSplit": "Split compare",
  "canvasDag.tryon.compareExit": "Exit split",
  "canvasDag.tryon.compareRef": "Reference",
  "canvasDag.tryon.comparePrev": "Previous",
  "canvasDag.tryon.compareCurrent": "Current",
  "canvasDag.tryon.jumpEdit": "Edit",
  "canvasDag.tryon.manifestSloper": "Sloper & fabric",
  "canvasDag.tryon.manifestVolume": "Volume & cut",
  "canvasDag.tryon.manifestDetails": "Fit & crafts",
  "canvasDag.tryon.manifestLocks": "Active locks",

  // Precision Dial & 3D Sloper Fine-Tune
  "canvasDag.dial.directInputAria": "Direct centimetre value",
  "canvasDag.dial.stepDown": "Decrease 0.5 cm",
  "canvasDag.dial.stepUp": "Increase 0.5 cm",
  "canvasDag.sloper.fineTune": "Fine-tune feel",
  "canvasDag.sloper.stiffness": "Stiffness",
  "canvasDag.sloper.gravity": "Drape weight",
  "canvasDag.sloper.windLevel": "Wind",
  "canvasDag.sloper.windOff": "Calm",
  "canvasDag.sloper.windSoft": "Breeze",
  "canvasDag.sloper.windStrong": "Gust",
  "canvasDag.sloper.resetFeel": "Reset preset",

  // Branch Lineage Enforcement (Input Image -> Image Set)
  "canvasDag.lineage.notCounted": "Not counted",
  "canvasDag.lineage.reason.no_input_source": "No input photo",
  "canvasDag.lineage.reason.no_image_set_target": "Not linked to image set",
  "canvasDag.lineage.reason.both_unwired": "Unwired draft",
  "canvasDag.lineage.reason.other_image_set": "Other image set",
  "canvasDag.lineage.connectInput": "Link input photo",
  "canvasDag.lineage.connectImageSet": "Link to image set",
  "canvasDag.lineage.excludedCount": "{count} unwired excluded",
  "canvasDag.lineage.conflictTitle": "Branch conflict · {step}",
  "canvasDag.lineage.conflictActive": "Active",
  "canvasDag.lineage.conflictSwitch": "Use {label}",
  "canvasDag.lineage.ungroundedPill": "No input photo",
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
  "canvasDag.satellite.viewsControlsTitle": "视角控制",
  "canvasDag.satellite.fabricControlsTitle": "面料控制",
  "canvasDag.satellite.volumeControlsTitle": "量感控制",
  "canvasDag.satellite.tryonControlsTitle": "试穿控制",

  // Scheme C pure-visual node triggers & free add-node toolbar
  "canvasDag.visual.tuneViews": "调控制",
  "canvasDag.visual.tuneFabric": "调面料",
  "canvasDag.visual.tuneVolume": "调廓形",
  "canvasDag.visual.tuneTryOn": "调参数",
  "canvasDag.toolbar.addNode": "添加节点",
  "canvasDag.toolbar.addPaletteTitle": "自由添加节点",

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

  // Canvas & Graph Controllability
  "canvasDag.ctrl.undo": "撤销",
  "canvasDag.ctrl.redo": "重做",
  "canvasDag.ctrl.tidy": "整理画布",
  "canvasDag.ctrl.lock": "锁定节点",
  "canvasDag.ctrl.unlock": "解锁节点",
  "canvasDag.ctrl.lockedBadge": "已锁定",
  "canvasDag.ctrl.connectTo": "松开连线至 {target}",
  "canvasDag.ctrl.disconnectEdge": "断开连线",
  "canvasDag.ctrl.retargetImage": "切换关联主图",
  "canvasDag.ctrl.jumpToImage": "定位主图",
  "canvasDag.ctrl.threshold": "推荐阈值",
  "canvasDag.ctrl.belowThreshold": "高于 {pct}% 的强推荐为空，可调低阈值或直接从下方选择",

  // Generative Views Control Locks
  "canvasDag.views.locksLabel": "控制锁",
  "canvasDag.views.lock.silhouette": "锁廓形",
  "canvasDag.views.lock.color": "锁颜色",
  "canvasDag.views.lock.neckline_sleeve": "锁领袖",
  "canvasDag.views.lock.fabric": "锁垂感",
  "canvasDag.views.lock.length": "锁衣长",
  "canvasDag.views.candidates": "{count} 张候选",
  "canvasDag.views.refFront": "仅参考正面",
  "canvasDag.views.refBoth": "正背双图参考",
  "canvasDag.views.avoidPlaceholder": "排除项（如：不加配饰、不改色）",
  "canvasDag.views.avoidChipNoProps": "不加配饰",
  "canvasDag.views.avoidChipKeepColor": "不改色",
  "canvasDag.views.avoidChipKeepHem": "不改衣长",

  // Try-On Control Locks, Manifest, Version History & Split Compare
  "canvasDag.tryon.controlsToggle": "控制锁",
  "canvasDag.tryon.manifestToggle": "输入清单",
  "canvasDag.tryon.lock.silhouette": "锁廓形",
  "canvasDag.tryon.lock.fabric_drape": "锁垂感",
  "canvasDag.tryon.lock.craft_details": "锁工艺",
  "canvasDag.tryon.lock.color": "锁原色",
  "canvasDag.tryon.lock.fit_ease": "锁松量",
  "canvasDag.tryon.notePlaceholder": "试穿要求（如：柔和影棚光、保留腰部抽褶）",
  "canvasDag.tryon.avoidPlaceholder": "排除项（如：不加外套、不改领口）",
  "canvasDag.tryon.historyLabel": "版本",
  "canvasDag.tryon.runVersion": "第 {n} 版",
  "canvasDag.tryon.compareSplit": "分屏对比",
  "canvasDag.tryon.compareExit": "退出对比",
  "canvasDag.tryon.compareRef": "原图",
  "canvasDag.tryon.comparePrev": "上一版",
  "canvasDag.tryon.compareCurrent": "当前版",
  "canvasDag.tryon.jumpEdit": "去改",
  "canvasDag.tryon.manifestSloper": "原型与面料",
  "canvasDag.tryon.manifestVolume": "廓形与量感",
  "canvasDag.tryon.manifestDetails": "尺码与工艺",
  "canvasDag.tryon.manifestLocks": "生效控制锁",

  // Precision Dial & 3D Sloper Fine-Tune
  "canvasDag.dial.directInputAria": "直接输入厘米数值",
  "canvasDag.dial.stepDown": "减少 0.5 cm",
  "canvasDag.dial.stepUp": "增加 0.5 cm",
  "canvasDag.sloper.fineTune": "手感微调",
  "canvasDag.sloper.stiffness": "挺括度",
  "canvasDag.sloper.gravity": "垂坠重感",
  "canvasDag.sloper.windLevel": "风力",
  "canvasDag.sloper.windOff": "静风",
  "canvasDag.sloper.windSoft": "微风",
  "canvasDag.sloper.windStrong": "强风",
  "canvasDag.sloper.resetFeel": "还原预设",

  // Branch Lineage Enforcement (Input Image -> Image Set)
  "canvasDag.lineage.notCounted": "未计入",
  "canvasDag.lineage.reason.no_input_source": "未连输入图",
  "canvasDag.lineage.reason.no_image_set_target": "未连至图集",
  "canvasDag.lineage.reason.both_unwired": "未接入路径",
  "canvasDag.lineage.reason.other_image_set": "仅接入其他图集",
  "canvasDag.lineage.connectInput": "接入输入图",
  "canvasDag.lineage.connectImageSet": "接入图集",
  "canvasDag.lineage.excludedCount": "已排除 {count} 个未接入节点",
  "canvasDag.lineage.conflictTitle": "同阶分支冲突 · {step}",
  "canvasDag.lineage.conflictActive": "当前生效",
  "canvasDag.lineage.conflictSwitch": "切用 {label}",
  "canvasDag.lineage.ungroundedPill": "未连输入图",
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
