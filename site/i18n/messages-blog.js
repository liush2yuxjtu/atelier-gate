export const blogMessages = {
  en: {
    "meta.blog.title":
      "Closing the pre-drafting gap between fashion photos and 3D CAD · Atelier Gate Blog",
    "meta.blog.description":
      "An empirical comparison of Atelier Gate against CLO 3D, Style3D, Browzwear, Raspberry AI, Refabric, Make the Dot, Techpacker, and Mercer based on 36 audited CLO 3D garments.",

    "blog.title": "Closing the pre-drafting gap between fashion photos and 3D CAD",
    "blog.sub":
      "How Atelier Gate compares with CLO 3D, Style3D, Browzwear, AI fashion generators, and Techpacker, grounded in an audit of 36 real production garments.",
    "blog.published": "Published Dec 7, 2026",
    "blog.readTime": "5 min read",
    "blog.jumpTable": "Jump to summary table",

    "blog.h2_1": "Why pattern rework starts before CAD even opens",
    "blog.p1_1":
      "Every apparel team recognizes the same handoff bottleneck. A fashion designer sends a front-facing studio photograph or an AI concept render to a pattern maker or 3D garment artist. Within ten minutes, three unresolved questions stall the draft: Is the blouse hem flat or curved underneath those high-waisted trousers? Is that sleeve sheer mesh spliced onto an opaque jersey bodice? Does the back close with an invisible zipper, corset lacing, or stretch pull-on entry?",
    "blog.p1_2":
      "To measure which intake gaps actually break 3D garment modeling, we audited 252 real construction and design-match clauses across 36 verified CLO 3D garments (164 design-spec clauses and 88 post-draft match audit clauses). Two independent decision engines (typesafe-ai/jev and openai/gpt-6-luna-decisions) converged those 252 clauses into 8 fixed verification gates with 93.7% overall agreement and 99.5% agreement on high-confidence clauses.",
    "blog.p1_3":
      "Four ambiguities accounted for 72.2% of every intake clause in that dataset: base color calibration stripped of studio lighting skew (21.8%), neckline and trim construction (20.2%), fabric and sheer splicing zones (16.3%), and torso fit or tucked hem occlusion (13.9%). The remaining 27.8% covered base avatar and DXF alignment (12.3%), sleeve and armhole structure (10.7%), front/back view scope and styling exclusions (2.4%), and closure hardware (2.4%).",
    "blog.figAlt":
      "Atelier Gate v7 zero-text visual workbench verifying a sheer-sleeve criss-cross blouse",
    "blog.figCap":
      "Atelier Gate v7 verifying CLO 3D sample SYA0942L9AB with zero keyboard typing across 8 multimodal gates.",

    "blog.h2_2": "Comparing Atelier Gate against 3D CAD suites",
    "blog.p2_1Html":
      'Teams evaluating Atelier Gate often ask whether it competes with <a href="https://www.clo3d.com/" target="_blank" rel="noopener noreferrer">CLO 3D</a>, <a href="https://www.style3d.com/" target="_blank" rel="noopener noreferrer">Style3D</a>, or <a href="https://browzwear.com/" target="_blank" rel="noopener noreferrer">Browzwear VStitcher</a>. The honest answer is no. Those three platforms are full 2D pattern drafting and real-time 3D cloth physics engines.',
    "blog.li2_1Html":
      '<strong>CLO 3D and CLO-SET</strong> own real-time 2D-to-3D cloth simulation, full DXF-AAMA and DXF-ASTM pattern I/O, multi-size grading, and post-3D Web/Excel tech pack generation through <a href="https://www.clo-set.com/" target="_blank" rel="noopener noreferrer">CLO-SET</a>. Individual plans start around $50/month ($450/year), while teams of two or more require custom Business licensing.',
    "blog.li2_2Html":
      "<strong>Style3D by Linctex</strong> combines GPU-accelerated 3D garment CAD, physical fabric digitization hardware (.u3ma materials), Style3D MixMatch lookbooks, and MCP agent workflows, with a free non-commercial tier, paid Individual plans, and custom Enterprise licensing.",
    "blog.li2_3Html":
      "<strong>Browzwear VStitcher and Lotta</strong> lead enterprise digital product creation with live Adobe Illustrator vector sync, Substance 3D materials, tension pressure maps, and PLM/ERP APIs (published Freelancer plans from $75/month, Teams at $3,950/year, and custom Enterprise tiers).",
    "blog.p2_2":
      "All three CAD suites expect locked construction decisions as input. Atelier Gate operates directly upstream: it verifies those 8 construction gates in minutes on a visual canvas, previews uploaded ASCII DXF segments (LINE, LWPOLYLINE, and POLYLINE up to 3,600 segments) alongside front and back photos, and hands the 3D CAD operator an unambiguous Zero-Context Handoff Pack before the first pattern seam is sewn.",

    "blog.h2_3": "Comparing Atelier Gate against AI fashion generators",
    "blog.p3_1Html":
      'A second wave of apparel tools uses generative AI for speed during early concepting: <a href="https://www.raspberry.ai/" target="_blank" rel="noopener noreferrer">Raspberry AI</a>, <a href="https://www.refabric.com/" target="_blank" rel="noopener noreferrer">Refabric</a>, and <a href="https://www.makethedot.com/" target="_blank" rel="noopener noreferrer">Make the Dot</a>. These tools shine at divergent exploration.',
    "blog.li3_1Html":
      "<strong>Raspberry AI</strong> accelerates sketch-to-render boards, repeating textile print design, colorway exploration, and photorealistic enhancement of 3D avatar renders, serving B2B design and merchandising teams with SOC 2 Type II security and tiered enterprise plans.",
    "blog.li3_2Html":
      "<strong>Refabric</strong> bundles trend analysis, Brand DNA custom models, AI photoshoots, and one-click AI-drafted tech pack PDFs across credit tiers from Free to roughly $45 through $550/month.",
    "blog.li3_3Html":
      "<strong>Make the Dot</strong> brings multiplayer infinite-canvas moodboarding, web clipping, colorway swaps, and buyer line sheets starting at $149/month for Studio (up to 3 users) and $899/month billed annually for Brand teams.",
    "blog.p3_2":
      "Generative ideation and pre-drafting verification solve opposite problems. A single prompt in Refabric or Raspberry AI can invent a striking dress, yet automatically generated tech packs still risk hallucinating hidden back closures, unverified fabric GSM, or shadow-skewed hex colors. Atelier Gate enforces convergent human sign-off: instead of freeform prompting, designers click across 13 fixed pre-saved visual cards (125 typed enum choices, 9 continuous sliders, on-photo landmark pins, and a direct pixel RGB/Hex eyedropper) while multimodal openai/gpt-6-luna-decisions scores all 8 gates against real attached images.",

    "blog.h2_4": "Comparing Atelier Gate against Techpacker and Mercer",
    "blog.p4_1Html":
      'Downstream of pattern drafting sits production collaboration: <a href="https://techpacker.com/" target="_blank" rel="noopener noreferrer">Techpacker</a> and <a href="https://mercer.design/" target="_blank" rel="noopener noreferrer">Mercer</a> (the platform formerly known as CALA).',
    "blog.li4_1Html":
      "<strong>Techpacker</strong> organizes factory specs into reusable cards, Bills of Materials, automated multi-size graded Points of Measurement tables, Time and Action calendars, and vendor comments ($35 to $125/user/month billed annually).",
    "blog.li4_2Html":
      "<strong>Mercer (formerly CALA)</strong> combines AI concept design with managed material sourcing, sampling, production tracking, and global factory logistics on tiered SaaS and enterprise supply chain packages.",
    "blog.p4_2":
      "Atelier Gate does not replace BOM costing, graded POM spreadsheets, or managed factory logistics. Instead, it eliminates the slow manual typing required to turn messy designer photos into a factory- or CAD-ready brief. Because Atelier Gate is completely vendor-agnostic, its exported ZIP archive works with any internal pattern maker, freelance CLO 3D or Style3D artist, or downstream PLM system.",

    "blog.h2_5": "Inside the Zero-Context Handoff Pack",
    "blog.p5_1":
      "When all 8 verification gates pass (each scoring at least 72% with overall readiness at least 65%), Atelier Gate unlocks the Pattern-Ready seal and builds a single self-contained ZIP archive using a zero-dependency RFC-1951 archive writer:",
    "blog.ol5_1Html":
      "<strong>images/</strong>: SHA-256-deduplicated front reference, back reference, rasterized DXF or technical flat, and any human-approved visual sign-off renders.",
    "blog.ol5_2Html":
      "<strong>WORKER_BRIEF.md</strong>: Plain-language bilingual construction rules with zero proprietary UI preset IDs and four explicit worker guardrails covering target scope, styling exclusions, approved silhouette targets, and shadow-free base color matching.",
    "blog.ol5_3Html":
      "<strong>manifest.json</strong>: Structured ZeroContextGarmentHandoff/1.0 JSON carrying exact gate probabilities, multimodal vision signals (hem occlusion and sheer splicing), plain-language specs, and SHA-256 file digests for automated CAD agents or PLM ingestion.",
    "blog.ol5_4Html":
      "<strong>gallery.html</strong>: A single-file offline visual gallery with Base64-inlined images and one-click brief copying that opens cleanly in any browser without internet access or CAD licenses.",

    "blog.h2_6": "Honest boundaries and cloud vs. local setup",
    "blog.p6_1Html":
      'Good engineering tools are explicit about what they do not do. Atelier Gate is not a 3D cloth simulator, not an AAMA/ASTM DXF editor, and not a BOM costing ERP. On the hosted Vercel workspace at <a href="/app">atelier-gate.vercel.app/app</a>, all 8 multimodal Luna Decisions verification gates, all 13 zero-text cards, DXF preview, and Zero-Context Handoff Pack exports run live in the browser. Live AI visual approval image rendering (16 manual ABCE presets via Pi Codex OAuth) stays local-only via node server/index.mjs so personal OAuth credentials never touch cloud infrastructure.',
    "blog.p6_2Html":
      'To inspect every feature milestone from v1 through v7 in motion, watch the recorded sessions on our <a href="/changelog">video changelog</a>, or review the structured matrix on our <a href="/compare">comparison page</a>.',

    "blog.closingTitle": "Try the zero-text screening workbench now.",
    "blog.closingSub":
      "Test all eight verification gates with built-in CLO 3D samples or upload your own garment photos and DXF pattern.",
    "blog.closingCta": "Open live workspace",
  },

  "zh-CN": {
    "meta.blog.title":
      "弥合服装参考图与 3D CAD 之间的制版前鸿沟 · Atelier Gate 博客",
    "meta.blog.description":
      "基于 36 件实测 CLO 3D 成衣审计，深入对比 Atelier Gate 与 CLO 3D、Style3D、Browzwear、Raspberry AI、Refabric、Make the Dot、Techpacker 及 Mercer。",

    "blog.title": "弥合服装参考图与 3D CAD 之间的制版前鸿沟",
    "blog.sub":
      "基于 36 件真实生产样衣的实证审计，系统解析 Atelier Gate 与 CLO 3D、Style3D、Browzwear、AI 时尚生图工具及 Techpacker 的协作边界。",
    "blog.published": "发布于 2026 年 12 月 7 日",
    "blog.readTime": "预计阅读 5 分钟",
    "blog.jumpTable": "直达对比总表",

    "blog.h2_1": "为什么成衣制版返工，在打开 CAD 之前就已埋下隐患",
    "blog.p1_1":
      "几乎每支服装研发团队都经历过同一种交付卡点：设计师把一张正面棚拍图或 AI 概念渲染图发给版师或 3D 服装建模师。开版不到十分钟，三个未决问题就会卡住进度：被高腰裤遮住的上衣下摆究竟是平口还是微弧摆？袖子是透视网纱拼接在不透明针织身片上吗？后背开合究竟是隐形拉链、束身绑带还是高弹套穿？",
    "blog.p1_2":
      "为了量化究竟是哪些输入缺口导致 3D 服装建模频繁返工，我们审计了 36 件已验证 CLO 3D 成衣中的 252 条真实工艺与匹配条款（含 164 条设计规格条款与 88 条制版后匹配审计条款）。两个独立决策引擎（typesafe-ai/jev 与 openai/gpt-6-luna-decisions）将这 252 条条款收敛为 8 道固定核验门禁，双引擎总体一致率达到 93.7%，高置信条款一致率达到 99.5%。",
    "blog.p1_3":
      "在这批数据中，四类歧义就占了全部输入条款的 72.2%：剔除棚拍光影偏色的基准色校准（21.8%）、领型与边饰工艺（20.2%）、面料与透视拼料分区（16.3%），以及身片合体度与塞衣下摆遮挡（13.9%）。其余 27.8% 覆盖基码人台与 DXF 纸样对齐（12.3%）、袖型与袖窿结构（10.7%）、正背视角范围与搭配剥离（2.4%）及开合五金（2.4%）。",
    "blog.figAlt":
      "Atelier Gate v7 零打字视觉工作台正在核验一款透视网纱袖交叉领上衣",
    "blog.figCap":
      "Atelier Gate v7 全程免打字走完 8 道多模态核验门禁，实测 CLO 3D 样衣 SYA0942L9AB。",

    "blog.h2_2": "Atelier Gate 与 3D CAD 套件的关系",
    "blog.p2_1Html":
      '许多团队在评估 Atelier Gate 时会问，它是否与 <a href="https://www.clo3d.com/" target="_blank" rel="noopener noreferrer">CLO 3D</a>、<a href="https://www.style3d.com/" target="_blank" rel="noopener noreferrer">Style3D</a> 或 <a href="https://browzwear.com/" target="_blank" rel="noopener noreferrer">Browzwear VStitcher</a> 存在竞争。直白的答案是：不竞争。这三款平台都是完整的 2D 制版与实时 3D 布料物理仿真引擎。',
    "blog.li2_1Html":
      '<strong>CLO 3D 与 CLO-SET</strong> 覆盖实时 2D 到 3D 布料仿真、完整 DXF-AAMA 与 DXF-ASTM 纸样读写、多码放码，以及借助 <a href="https://www.clo-set.com/" target="_blank" rel="noopener noreferrer">CLO-SET</a> 在 3D 完成后生成的 Web/Excel 工艺单。个人版起价约 $50/月（$450/年），两人及以上团队需定制企业授权。',
    "blog.li2_2Html":
      "<strong>Style3D（凌迪科技 Linctex）</strong>整合 GPU 加速 3D 服装 CAD、实体面料数字化硬件（.u3ma 材质）、Style3D MixMatch 搭配画册与 MCP 智能体工作流，提供非商用免费版、个人付费版与企业定制方案。",
    "blog.li2_3Html":
      "<strong>Browzwear VStitcher 与 Lotta</strong> 深耕企业级数字化产品研发，具备 Adobe Illustrator 实时矢量联动、Substance 3D 材质、压力张力热力图与 PLM/ERP 接口（公开自由职业版 $75/月起，团队版 $3,950/年，另有企业定制版）。",
    "blog.p2_2":
      "三款 CAD 套件都默认输入规格已经敲定。Atelier Gate 恰好工作在它们的正上游：在可视化画布上几分钟内核验完 8 道工艺门禁，将上传的 ASCII DXF 线段（LINE、LWPOLYLINE 与 POLYLINE，最高 3,600 段）与正背参考图并排对照，在缝下第一条 3D 缝线之前向建模师交付一份零歧义的零上下文交付包。",

    "blog.h2_3": "Atelier Gate 与 AI 时尚生图工具的区别",
    "blog.p3_1Html":
      '另一类服装 AI 工具聚焦前期创意提速：<a href="https://www.raspberry.ai/" target="_blank" rel="noopener noreferrer">Raspberry AI</a>、<a href="https://www.refabric.com/" target="_blank" rel="noopener noreferrer">Refabric</a> 与 <a href="https://www.makethedot.com/" target="_blank" rel="noopener noreferrer">Make the Dot</a>。它们在发散式创意阶段非常出色。',
    "blog.li3_1Html":
      "<strong>Raspberry AI</strong> 加速草图转渲染、循环印花设计、配色衍生以及 3D 人台渲染图的写实增强，为 B2B 设计与商品企划团队提供 SOC 2 Type II 安全合规与分级企业方案。",
    "blog.li3_2Html":
      "<strong>Refabric</strong> 将趋势分析、品牌基因（Brand DNA）定制模型、AI 虚拟拍摄与一键 AI 工艺单 PDF 草稿整合在一起，按积分档位从免费版覆盖至约 $45–$550/月。",
    "blog.li3_3Html":
      "<strong>Make the Dot</strong> 主打多人实时无限画布情绪板、网页采集、配色切换与买手订货手册，Studio 版（最多 3 人）$149/月起，Brand 版按年计费 $899/月。",
    "blog.p3_2":
      "发散创意与制版前核验解决的是方向相反的问题。一句提示词可以在 Refabric 或 Raspberry AI 里变出惊艳的连衣裙，但自动生成的工艺单依然可能凭空编造隐藏的后背拉链、未经确认的面料克重，或是受阴影干扰的色值。Atelier Gate 坚持收敛式人工签核：抛弃自由聊天式输入，让设计师在 13 张固定视觉卡片（125 项强类型枚举、9 个连续滑块、图上工艺标注点与像素级 RGB/Hex 吸管）上逐项点击确认，同时由多模态 openai/gpt-6-luna-decisions 对照真实附图实时评估全部 8 道门禁。",

    "blog.h2_4": "Atelier Gate 与 Techpacker、Mercer 的协作方式",
    "blog.p4_1Html":
      '在制版之后的生产协同环节，代表产品是 <a href="https://techpacker.com/" target="_blank" rel="noopener noreferrer">Techpacker</a> 与 <a href="https://mercer.design/" target="_blank" rel="noopener noreferrer">Mercer</a>（原 CALA 平台）。',
    "blog.li4_1Html":
      "<strong>Techpacker</strong> 以可复用卡片管理工厂规格、BOM 物料清单、自动化多码放码 POM 尺寸表、生产排期（T&A）与供应商批注（年付 $35 至 $125/人/月）。",
    "blog.li4_2Html":
      "<strong>Mercer（原 CALA）</strong>将 AI 概念设计与托管面辅料采购、打样、大货追踪及全球工厂物流打包为分级 SaaS 与企业供应链方案。",
    "blog.p4_2":
      "Atelier Gate 不会替代 BOM 核价、放码 POM 表格或托管供应链物流。它解决的是上游更耗时的手工活——把零散的参考图免打字整理成版师与工厂都能直接执行的工艺简报。由于完全不绑定单一厂商，Atelier Gate 导出的 ZIP 交付包可直接对接任何内部版师、自由 CLO 3D / Style3D 建模师或下游 PLM 系统。",

    "blog.h2_5": "拆解零上下文交付包（Zero-Context Handoff Pack）",
    "blog.p5_1":
      "当全部 8 道核验门禁通过（单项置信度不低于 72%，综合就绪度不低于 65%），Atelier Gate 会解锁可制版印章，并通过零依赖 RFC-1951 归档器一键生成单个自包含 ZIP 交付包：",
    "blog.ol5_1Html":
      "<strong>images/</strong>：按 SHA-256 去重归档的正面参考图、背面参考图、光栅化 DXF 或款式线稿，以及全部人工签核通过的视觉效果图。",
    "blog.ol5_2Html":
      "<strong>WORKER_BRIEF.md</strong>：通俗直白的成衣结构施工说明，彻底剔除内部 UI 预设编号，并附上四条执行护栏：锁定目标单品、剥离搭配单品、以签核图为最终轮廓基准、按基准色值匹配且排除光影误差。",
    "blog.ol5_3Html":
      "<strong>manifest.json</strong>：遵循 ZeroContextGarmentHandoff/1.0 结构化规范的 JSON 清单，记录精确的门禁概率、多模态视觉信号（下摆遮挡与透视拼料）、自然语言规格与文件 SHA-256 摘要，便于自动化 CAD 智能体或 PLM 系统直接读取。",
    "blog.ol5_4Html":
      "<strong>gallery.html</strong>：单文件离线视觉图库，全部图片 Base64 内联并支持一键复制 Brief，无需联网或安装任何 CAD 软件，在任意浏览器中双击即可查看。",

    "blog.h2_6": "坦诚的边界说明：云端与本地分工",
    "blog.p6_1Html":
      '好的工程工具会明确划定自己不做什么。Atelier Gate 不是 3D 布料仿真器，不是 AAMA/ASTM DXF 编辑器，也不是 BOM 核价 ERP。在 Vercel 托管工作台 <a href="/app">atelier-gate.vercel.app/app</a> 上，全部 8 道多模态 Luna Decisions 核验门禁、13 张零打字卡片、DXF 纸样预览与零上下文交付包导出均可在浏览器直接运行。实时 AI 视觉签核生图（基于 Pi Codex OAuth 的 16 项 ABCE 手动预设）则保留在本地通过 node server/index.mjs 执行，确保个人 OAuth 凭证绝不触碰云端设施。',
    "blog.p6_2Html":
      '想动态查看从 v1 到 v7 的每一次迭代，可前往 <a href="/changelog">视频更新日志</a> 观看实机录屏，或在 <a href="/compare">产品对比页</a> 查阅完整矩阵。',

    "blog.closingTitle": "立即体验零打字成衣核验工作台。",
    "blog.closingSub":
      "使用内置 CLO 3D 样衣或上传你自己的参考图与 DXF 纸样，实测全部 8 道视觉门禁。",
    "blog.closingCta": "进入在线工作台",
  },
};
