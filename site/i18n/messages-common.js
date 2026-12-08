export const commonMessages = {
  en: {
    // Brand & navigation
    "brand.homeAria": "Atelier Gate home",
    "nav.primaryAria": "Primary navigation",
    "nav.changelog": "Changelog",
    "nav.compare": "Compare",
    "nav.blog": "Blog",
    "nav.openApp": "Open app",
    "locale.switchToZhAria": "Switch language to Simplified Chinese",
    "locale.switchToEnAria": "Switch language to English",

    // Footer
    "footer.home": "Home",
    "footer.workspace": "Workspace",
    "footer.changelog": "Changelog",
    "footer.compare": "Compare",
    "footer.blog": "Blog",

    // Landing page (/)
    "meta.home.title": "Atelier Gate · Verify Garments Before Drafting",
    "meta.home.description":
      "Verify eight garment construction gates on an infinite visual canvas and export zero-context pattern handoff packs without typing.",
    "home.heroAudience": "For CLO 3D · Style3D · Apparel Pattern Makers",
    "home.heroTitle": "Verify garments before drafting.",
    "home.heroSub": "Eight visual gates. Zero typing. Ready to draft.",
    "home.openWorkspace": "Open live workspace",
    "home.trySample": "Try MYZ0571 visual spec set",
    "home.previewBadge": "Auto-playing muted v8 Screen Studio demo",
    "home.previewOpenSample": "Open MYZ0571 in canvas →",
    "home.fromPhotoTitle": "From photo to pattern.",
    "home.frontAlt": "Garment front reference photo",
    "home.frontCaption": "Front photo",
    "home.backAlt": "Garment back reference photo",
    "home.backCaption": "Back photo",
    "home.patternAlt": "2D DXF garment pattern pieces",
    "home.patternCaption": "2D DXF pattern",
    "home.clickDetailTitle": "Click every detail on canvas.",
    "home.canvasAlt":
      "Atelier Gate infinite canvas with visual swatch, neckline, sleeve, closure, and DXF cards",
    "home.exportTitle": "Export one zero-context pack.",
    "home.handoffAlt":
      "Self-contained offline visual handoff gallery with ZIP export",
    "home.closingTitle": "Open the canvas.",
    "home.closingCta": "Launch Atelier Gate",

    // Changelog page (/changelog)
    "meta.changelog.title": "Changelog · Atelier Gate Releases v1 through v8",
    "meta.changelog.description":
      "Complete version-by-version video changelog for Atelier Gate from v1 infinite canvas routing to v8 visual design spec image sets.",
    "changelog.title": "Release changelog",
    "changelog.sub":
      "Every milestone from v1 to v8 recorded in live Playwright sessions with verified end-to-end f(t) telemetry and downloadable MP4 demos.",
    "changelog.historyTitle": "Recorded version history",
    "changelog.historySub":
      "Filter by release era or play each 1440×900 demo directly in the browser.",
    "changelog.filterAria": "Filter changelog releases",
    "changelog.filterAll": "All versions",
    "changelog.filterLatest": "v8 latest",
    "changelog.filterMid": "v4 to v7",
    "changelog.filterEarly": "v1 to v3",
    "changelog.downloadMp4": "Download MP4",
    "changelog.closingTitle": "Test the latest v8 build live.",
    "changelog.closingSub":
      "Launch the hosted workspace to choose generated zoom-in and different-angle images and export a zero-JSON Design Spec Image Set.",
    "changelog.closingCta": "Open live workspace",

    // Changelog release entries v1..v8
    "changelog.v8.timestamp": "Dec 8, 2026 · 12:30",
    "changelog.v8.title": "Visual Design Spec Image Set (No JSON)",
    "changelog.v8.summary":
      "Replaces JSON spec locking with side-by-side generated A/B visual choices, handing off customer-verified photos plus chosen zoom-in details and different-angle views.",
    "changelog.v8.c1":
      "Added MYZ0571H3BXY sample preset with three real blind spots and six studio-grade generated A/B candidate images.",
    "changelog.v8.c2":
      "Upgraded VisualApprovalMachine and VisualApprovalMachine.tla (495 distinct states verified by TLC) for dual-candidate visual selection.",
    "changelog.v8.c3":
      "Added parallel A/B candidate generation to /api/generate-approval-image tagged explicitly as zoom_in or different_angle.",
    "changelog.v8.c4":
      "Removed manifest.json from exported ZIP archives and ReadySeal receipts so handoffs deliver a pure Design Spec Image Set.",
    "changelog.v8.c5":
      "Grouped offline gallery.html plates into Chosen Zoom-In Details, Chosen Different Angles, and Customer-Verified Reference Views.",

    "changelog.v7.timestamp": "Dec 7, 2026 · 15:58",
    "changelog.v7.title": "Zero-text visual workbench",
    "changelog.v7.summary":
      "Completes all eight garment verification gates and exports a verified handoff pack using pure clicks, photo pins, and pixel eyedropper sampling with zero keyboard typing.",
    "changelog.v7.c1":
      "Tidy two-capsule top bar with New project, AI image render, and Luna Decisions quick controls.",
    "changelog.v7.c2":
      "Direct on-photo pin placement and click-to-sample pixel RGB and Hex color eyedropper.",
    "changelog.v7.c3":
      "Expanded visual pickers covering 10 fabric swatches, 10 neckline SVGs, 5 sleeve lengths by 6 cuts by 5 cuffs, 8 garment lengths, and 8 closure icons.",
    "changelog.v7.c4":
      "Redesigned 1080px image-first Luna Review modal switching cleanly between Front, Back, and rasterized DXF views.",
    "changelog.v7.c5":
      "Zero-typing completion to 8/8 passed gates and live offline gallery and ZIP handoff verification.",

    "changelog.v6.timestamp": "Dec 7, 2026 · 14:50",
    "changelog.v6.title": "Blank projects, DXF vision, and zero-context handoff",
    "changelog.v6.summary":
      "Introduces custom blank projects where designers drop local photos and CLO3D DXF patterns directly onto the canvas for multimodal review and standalone ZIP delivery.",
    "changelog.v6.c1":
      "New blank project flow starting at 0/8 gates with drag-and-drop intake for local images and DXF pattern files.",
    "changelog.v6.c2":
      "Uniform-step DXF parser and PNG rasterizer sending Front, Back, and 2D pattern images together to Luna Decisions.",
    "changelog.v6.c3":
      "Click-to-expand Luna Decisions multimodal review modal with live natural-language revisions and jump-to-canvas links.",
    "changelog.v6.c4":
      "Zero-Context Handoff Pack generator producing a downloadable ZIP archive, plain-language WORKER_BRIEF.md, and single-file offline HTML gallery.",

    "changelog.v5.timestamp": "Dec 7, 2026 · 14:06",
    "changelog.v5.title": "Single-engine multimodal Luna Decisions and eight gates",
    "changelog.v5.summary":
      "Unifies gate evaluation on native multimodal Luna Decisions backed by 36 verified CLO3D production garments and 16 pre-saved interactive cards.",
    "changelog.v5.c1":
      "Removed dual-engine toggle in favor of native multimodal Luna Decisions over /v1/decisions with per-call USD cost telemetry.",
    "changelog.v5.c2":
      "Added real CLO3D dataset presets (FUZ0473C4MM and SYA0942L9AB) plus live visual detection for tucked hem occlusion and sheer fabric splicing.",
    "changelog.v5.c3":
      "Appended three empirical fixed buckets for base color calibration, hem occlusion ownership, and multi-fabric splicing zones.",
    "changelog.v5.c4":
      "Promoted sleeve, armhole, and shoulder structure to Gate 8 so all eight converged gates reach 100% independently.",

    "changelog.v4.timestamp": "Dec 7, 2026 · 13:17",
    "changelog.v4.title": "Manual ABCE image presets with strict zero auto-firing",
    "changelog.v4.summary":
      "Replaces implicit image prompts with 16 structured manual visual sign-off presets grouped across missing views, composite edits, macro details, and final delivery.",
    "changelog.v4.c1":
      "Contextual hints appear only when a missing back view blocks progress or when all specs are complete for final sign-off.",
    "changelog.v4.c2":
      "16 manual presets across four ABCE groups (US-01 through US-12 and US-17 through US-20) with strictly zero automatic image calls.",
    "changelog.v4.c3":
      "One-click approve and backfill replaces a missing back photo directly inside the View Pair card and clears the blocker.",
    "changelog.v4.c4":
      "Standalone US-20 external review sheet export and zero-overlap six-card canvas geometry.",

    "changelog.v3.timestamp": "Dec 7, 2026 · 12:57",
    "changelog.v3.title": "Visual part sign-off before drafting",
    "changelog.v3.summary":
      "Adds an in-canvas visual approval stage powered by Pi Codex OAuth so designers inspect and explicitly sign off generated renders before locking DesignSpec export.",
    "changelog.v3.c1":
      "Four-step header progress flow across Reference Input, Detail Screening, Visual Sign-Off, and Handoff Export.",
    "changelog.v3.c2":
      "In-canvas 1024×1536 text-free garment approval rendering with qualitative revision notes and side-by-side reference comparison.",
    "changelog.v3.c3":
      "Cryptographic SHA-256 sign-off receipt embedded directly inside the exported DesignSpec JSON.",
    "changelog.v3.c4":
      "Explicit human approval unlocks the green Pattern-Ready seal and basting-thread canvas connections.",

    "changelog.v2.timestamp": "Dec 7, 2026 · 12:36",
    "changelog.v2.title": "Converged twelve-card drawer and adaptive mobile tray",
    "changelog.v2.summary":
      "Expands pre-saved garment cards through multi-pass preset convergence and introduces a responsive builder tray for desktop and phone screens.",
    "changelog.v2.c1":
      "Desktop default-hidden Builder Tray with on-demand toggle while mobile viewports open directly with tactile swatches.",
    "changelog.v2.c2":
      "Four new specialist cards for sleeve armhole ease, strap support, corset boning, and waist ruching pleats.",
    "changelog.v2.c3":
      "Five real multi-category garment presets with Front, Back, and Technical Flat stage switching.",
    "changelog.v2.c4":
      "Natural-language routing spawning matching specialist cards directly on the infinite canvas with live SVG morphs.",

    "changelog.v1.timestamp": "Dec 7, 2026 · 12:25",
    "changelog.v1.title": "Infinite garment canvas and live gate routing",
    "changelog.v1.summary":
      "Establishes the spatial infinite canvas, animated basting-thread connectors, pre-saved visual screening cards, and live sub-second gate evaluation.",
    "changelog.v1.c1":
      "Pannable and zoomable infinite canvas with animated basting-stitch edges linking garment inputs to verification cards.",
    "changelog.v1.c2":
      "Real-time visual gate progress across garment views, fabric handfeel, neckline trim, silhouette, back closure, and size base.",
    "changelog.v1.c3":
      "Low-text tactile controls using segmented toggles, continuous sliders, and visual swatches instead of long forms.",
    "changelog.v1.c4":
      "Pure-code Playwright motion verification harness tracking continuous UI transitions.",

  },

  "zh-CN": {
    // Brand & navigation
    "brand.homeAria": "Atelier Gate 首页",
    "nav.primaryAria": "主导航",
    "nav.changelog": "更新日志",
    "nav.compare": "产品对比",
    "nav.blog": "博客",
    "nav.openApp": "打开工作台",
    "locale.switchToZhAria": "切换为简体中文",
    "locale.switchToEnAria": "切换为英文",

    // Footer
    "footer.home": "首页",
    "footer.workspace": "工作台",
    "footer.changelog": "更新日志",
    "footer.compare": "产品对比",
    "footer.blog": "博客",

    // Landing page (/)
    "meta.home.title": "Atelier Gate · 打版前成衣视觉核验画布",
    "meta.home.description":
      "在无限视觉画布上逐项核验 8 道成衣工艺门禁，无需打字即可导出零上下文制版交付包。",
    "home.heroAudience": "面向 CLO 3D · Style3D 与服装打版师",
    "home.heroTitle": "制版之前，先过视觉门禁。",
    "home.heroSub": "八道视觉门禁 · 全程免打字 · 即刻可制版。",
    "home.openWorkspace": "进入在线工作台",
    "home.trySample": "体验 MYZ0571 视觉定稿图集",
    "home.previewBadge": "v8 视觉定稿图集实机演示 · 自动静音预览",
    "home.previewOpenSample": "在画布中打开 MYZ0571 样例 →",
    "home.fromPhotoTitle": "从参考图到 2D 纸样。",
    "home.frontAlt": "成衣正面参考照片",
    "home.frontCaption": "正面参考图",
    "home.backAlt": "成衣背面参考照片",
    "home.backCaption": "背面参考图",
    "home.patternAlt": "2D DXF 成衣裁片纸样",
    "home.patternCaption": "2D DXF 纸样",
    "home.clickDetailTitle": "画布点选，锁死每一处工艺细节。",
    "home.canvasAlt":
      "Atelier Gate 无限画布界面，展示取色卡、领型卡、袖型卡、开合卡与 DXF 纸样卡",
    "home.exportTitle": "一键导出零上下文交付包。",
    "home.handoffAlt": "可离线打开的成衣视觉交付图库与 ZIP 打包导出界面",
    "home.closingTitle": "打开画布，立即核验。",
    "home.closingCta": "启动 Atelier Gate",

    // Changelog page (/changelog)
    "meta.changelog.title": "更新日志 · Atelier Gate v1 至 v8 版本演进",
    "meta.changelog.description":
      "Atelier Gate 从 v1 无限画布路由到 v8 视觉生图定稿与纯图集交付的完整视频更新日志。",
    "changelog.title": "版本更新日志",
    "changelog.sub":
      "从 v1 到 v8 的每个里程碑均由 Playwright 实机录制，附端到端 f(t) 验证记录与可下载 MP4 演示。",
    "changelog.historyTitle": "录屏版本演进史",
    "changelog.historySub":
      "按版本阶段筛选，或直接在浏览器中播放 1440×900 实机录屏。",
    "changelog.filterAria": "筛选更新日志版本",
    "changelog.filterAll": "全部版本",
    "changelog.filterLatest": "v8 最新",
    "changelog.filterMid": "v4 至 v7",
    "changelog.filterEarly": "v1 至 v3",
    "changelog.downloadMp4": "下载 MP4",
    "changelog.closingTitle": "在线体验最新 v8 版本。",
    "changelog.closingSub":
      "打开在线工作台，直接从局部特写与不同视角生成图中点选定稿，导出无 JSON 的打版规格图集。",
    "changelog.closingCta": "进入在线工作台",

    // Changelog release entries v1..v8
    "changelog.v8.timestamp": "2026 年 12 月 8 日 · 12:30",
    "changelog.v8.title": "视觉生图定稿与纯图集交付（无 JSON）",
    "changelog.v8.summary":
      "以 A/B 候选生成图并排点选取代 JSON 参数定稿，交付由客户验证原图、局部放大特写与不同视角图组成的打版规格图集。",
    "changelog.v8.c1":
      "新增 MYZ0571H3BXY 内置样例，配备 3 个真实打版盲区与 6 张真实生成的 A/B 对比候选图。",
    "changelog.v8.c2":
      "升级 VisualApprovalMachine 与 VisualApprovalMachine.tla（TLC 验证 495 个不同状态），原生支持多候选图切换与锁定。",
    "changelog.v8.c3":
      "/api/generate-approval-image 支持双方案并行生成，显式标注局部放大特写（zoom_in）与不同视角（different_angle）。",
    "changelog.v8.c4":
      "移除交付压缩包与回执中的 manifest.json，实现纯视觉打版规格图集交付。",
    "changelog.v8.c5":
      "离线画廊 gallery.html 改为按局部放大特写、不同视角图与原始参考图三组结构化呈现。",

    "changelog.v7.timestamp": "2026 年 12 月 7 日 · 15:58",
    "changelog.v7.title": "全程免打字视觉工作台",
    "changelog.v7.summary":
      "仅通过画布点击、图上打点与像素吸管取色即可走完 8 道成衣核验门禁并导出交付包，全程零键盘输入。",
    "changelog.v7.c1":
      "顶部精简为双胶囊控制栏，一键直达新建项目、AI 签核图渲染与 Luna 评审面板。",
    "changelog.v7.c2":
      "支持在参考图上直接放置工艺标注点，并点击像素实时采样 RGB 与 Hex 基准色。",
    "changelog.v7.c3":
      "视觉选择器全面扩容，覆盖 10 种面料色板、10 种领型 SVG、5×6×5 袖型组合、8 种衣长与 8 种开合图标。",
    "changelog.v7.c4":
      "重构 1080px 大图优先 Luna 评审弹窗，支持正视图、背视图与光栅化 DXF 裁片流畅切换。",
    "changelog.v7.c5":
      "零打字跑通 8/8 门禁达标，并完成离线图库与 ZIP 交付包实测验收。",

    "changelog.v6.timestamp": "2026 年 12 月 7 日 · 14:50",
    "changelog.v6.title": "自定义空白项目、DXF 视觉解析与零上下文交付",
    "changelog.v6.summary":
      "新增自定义空白项目流程，支持将本地成衣照片与 CLO3D DXF 纸样直接拖入画布，交由多模态评审并打包离线 ZIP 交付。",
    "changelog.v6.c1":
      "新增 0/8 起步的自定义项目流，支持拖拽导入本地图片与 DXF 纸样文件。",
    "changelog.v6.c2":
      "内置等步长 DXF 解析与 PNG 光栅化器，将正面、背面与 2D 裁片图像一并送入 Luna Decisions。",
    "changelog.v6.c3":
      "新增可展开的 Luna 多模态评审弹窗，支持自然语言修订并一键跳转回对应画布卡片。",
    "changelog.v6.c4":
      "上线零上下文交付包生成器，一次导出 ZIP 压缩包、通俗工艺说明 WORKER_BRIEF.md 与单文件离线图库。",

    "changelog.v5.timestamp": "2026 年 12 月 7 日 · 14:06",
    "changelog.v5.title": "单引擎多模态 Luna Decisions 与八道门禁收敛",
    "changelog.v5.summary":
      "将门禁核验统一至原生多模态 Luna Decisions，以 36 件实测 CLO3D 成衣与 16 张预存交互卡片为经验基准。",
    "changelog.v5.c1":
      "移除双引擎切换开关，统一经由 /v1/decisions 调用原生多模态 Luna Decisions 并记录单次 USD 成本。",
    "changelog.v5.c2":
      "引入真实 CLO3D 数据集样衣（FUZ0473C4MM 与 SYA0942L9AB），并上线塞衣下摆遮挡与透视拼料实时视觉识别。",
    "changelog.v5.c3":
      "追加基准色校准、下摆遮挡归属与多料拼接分区三张经验固定卡片。",
    "changelog.v5.c4":
      "将袖型、袖窿与肩线结构独立为第 8 道门禁，让全部 8 道收敛门禁各自独立冲刺 100%。",

    "changelog.v4.timestamp": "2026 年 12 月 7 日 · 13:17",
    "changelog.v4.title": "ABCE 手动生图预设与严格零自动触发",
    "changelog.v4.summary":
      "以 16 项结构化手动视觉签核预设取代隐式生图提示，按缺图补齐、局部合图、工艺特写与最终交付四组清晰编排。",
    "changelog.v4.c1":
      "仅在缺少背面图阻塞进度或全部规格锁定待签核时弹出情境引导提示。",
    "changelog.v4.c2":
      "覆盖 ABCE 四大分组共 16 项手动预设（US-01 至 US-12 及 US-17 至 US-20），严格做到零自动触发调用。",
    "changelog.v4.c3":
      "支持一键签核并回填背面图，直接补入正背视图卡并瞬间解除门禁阻塞。",
    "changelog.v4.c4":
      "支持导出独立 US-20 外部审稿单，并保证六卡画布零重叠几何排布。",

    "changelog.v3.timestamp": "2026 年 12 月 7 日 · 12:57",
    "changelog.v3.title": "制版前关键部位视觉签核",
    "changelog.v3.summary":
      "基于 Pi Codex OAuth 在画布内新增视觉签核阶段，设计师检视并人工签核成衣效果图后方可锁定 DesignSpec 导出。",
    "changelog.v3.c1":
      "顶部新增四步流程引导：参考图输入、细节核验、视觉签核与交付导出。",
    "changelog.v3.c2":
      "画布内直接生成 1024×1536 无文字成衣签核图，支持定性修改意见与参考图并排对照。",
    "changelog.v3.c3":
      "将 SHA-256 签核回执直接写入导出的 DesignSpec JSON。",
    "changelog.v3.c4":
      "显式人工签核后解锁绿色可制版印章与画布缝线动态连线。",

    "changelog.v2.timestamp": "2026 年 12 月 7 日 · 12:36",
    "changelog.v2.title": "十二卡收敛抽屉与移动端自适应托盘",
    "changelog.v2.summary":
      "通过多轮预设收敛扩充预存成衣卡片，并为桌面端与移动端引入自适应构建托盘。",
    "changelog.v2.c1":
      "桌面端默认收起构建托盘按需呼出，移动端直接展开触控色板与交互卡片。",
    "changelog.v2.c2":
      "新增袖窿松量、肩带承托、鱼骨塑形与腰侧抽褶四张专项工艺卡。",
    "changelog.v2.c3":
      "内置五款多品类真实样衣预设，支持正面、背面与款式线稿三视角切换。",
    "changelog.v2.c4":
      "自然语言路由可在无限画布上直接唤出对应专项卡片，并联动 SVG 实时形变。",

    "changelog.v1.timestamp": "2026 年 12 月 7 日 · 12:25",
    "changelog.v1.title": "无限成衣核验画布与实时门禁路由",
    "changelog.v1.summary":
      "确立空间无限画布、动态疏缝连线、预存视觉核验卡片与亚秒级实时门禁评估底座。",
    "changelog.v1.c1":
      "可平移缩放的无限画布，以动态疏缝线连接源图板与各张工艺核验卡。",
    "changelog.v1.c2":
      "实时追踪视图、面料手感、领口边饰、廓形、后背开合与基码等门禁进度。",
    "changelog.v1.c3":
      "以分段切换、连续滑块与视觉色卡替代冗长文本表单。",
    "changelog.v1.c4":
      "建立纯代码 Playwright 动效验证框架，持续核查界面过渡连贯性。",

  },
};
