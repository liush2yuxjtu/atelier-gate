export const compareMessages = {
  en: {
    "meta.compare.title":
      "Compare Atelier Gate vs. CLO 3D, Style3D, Browzwear, Refabric, Raspberry AI, and Techpacker",
    "meta.compare.description":
      "Ground-truth comparison of Atelier Gate against 3D garment CAD (CLO 3D, Style3D, Browzwear), AI fashion tools (Raspberry AI, Refabric, Make the Dot), and PLM platforms (Techpacker, Mercer).",

    "compare.title": "How Atelier Gate compares across the garment pipeline",
    "compare.sub":
      "A factual, primary-source comparison against 3D garment CAD suites, generative AI fashion studios, and tech-pack PLM tools. Updated Dec 7, 2026.",
    "compare.answerHtml":
      "<strong>Atelier Gate</strong> is a visual pre-drafting garment verification and zero-context handoff platform. Unlike 3D cloth simulators (CLO 3D, Style3D, Browzwear), early-stage AI ideation generators (Raspberry AI, Refabric, Make the Dot), or factory PLM suites (Techpacker, Mercer), Atelier Gate sits directly between raw designer reference photos and 2D or 3D pattern drafting. Grounded in an empirical audit of 36 CLO 3D garments (252 construction clauses), it uses 8 multimodal verification gates, 13 zero-text interactive cards, and an open ZIP handoff bundle to eliminate pattern-maker guesswork before drafting begins.",

    "compare.pipelineTitle": "Where each platform fits in apparel development",
    "compare.pipelineSub":
      "Modern garment creation spans four distinct stages. Most rework happens when teams jump straight from Stage 1 renders to Stage 3 CAD without passing Stage 2 verification.",
    "compare.stage1Title": "Stage 1: Creative ideation and moodboards",
    "compare.stage1Desc":
      "Owned by Raspberry AI, Refabric, and Make the Dot. Ideal for divergent visual exploration, sketch-to-render concepts, textile prints, trend boards, and campaign imagery.",
    "compare.stage2Title": "Stage 2: Pre-drafting verification gate (Atelier Gate)",
    "compare.stage2Desc":
      "Owned by Atelier Gate. Resolves missing back views, true base color sampling, tucked hem boundaries, sheer splicing zones, closures, and DXF intake before drafting starts.",
    "compare.stage3Title": "Stage 3: 2D pattern drafting and 3D cloth physics",
    "compare.stage3Desc":
      "Owned by CLO 3D, Style3D Studio, and Browzwear VStitcher. Built for pattern curve truing, multi-size grading, physical fabric drape simulation, and AAMA or ASTM DXF production cutting.",
    "compare.stage4Title": "Stage 4: Factory PLM, BOM costing, and supply chain",
    "compare.stage4Desc":
      "Owned by Techpacker, CLO-SET, and Mercer (formerly CALA). Manages graded Points of Measurement, Bill of Materials costing, vendor threads, sampling, and factory logistics.",

    "compare.matrixTitle": "Side-by-side capability matrix",
    "compare.matrixSub":
      "Every cell below reflects verified official product documentation or direct inspection of Atelier Gate source code.",
    "compare.th.platform": "Platform",
    "compare.th.stage": "Primary stage",
    "compare.th.gate": "Pre-drafting gate",
    "compare.th.cards": "Zero-text intake cards",
    "compare.th.cad": "2D grading & 3D physics",
    "compare.th.dxf": "DXF support",
    "compare.th.plm": "PLM / BOM / POM",
    "compare.th.pricing": "Published pricing",

    "compare.r1.stage": "Pre-drafting verification",
    "compare.r1.gate": "Yes (8 gates, 99.5% high-conf)",
    "compare.r1.cards": "Yes (13 cards, 125 enum choices)",
    "compare.r1.cad": "No (upstream handoff only)",
    "compare.r1.dxf": "Client preview & PNG capture",
    "compare.r1.plm": "No (open ZIP brief & JSON)",
    "compare.r1.pricing": "Hosted web app (live now)",

    "compare.r2.stage": "2D CAD & 3D simulation",
    "compare.r2.gate": "No (assumes locked specs)",
    "compare.r2.cards": "No (CAD workspace)",
    "compare.r2.cad": "Yes (native 2D/3D engine)",
    "compare.r2.dxf": "Full DXF-AAMA / ASTM I/O",
    "compare.r2.plm": "Yes (via CLO-SET tech packs)",
    "compare.r2.pricing": "$50/mo individual; Business custom",

    "compare.r3.stage": "3D CAD, fabric & MCP",
    "compare.r3.gate": "No (downstream 3D studio)",
    "compare.r3.cards": "No (3D studio UI)",
    "compare.r3.cad": "Yes (GPU drape & .u3ma)",
    "compare.r3.dxf": "Full production CAD I/O",
    "compare.r3.plm": "Cloud & MixMatch specs",
    "compare.r3.pricing": "Free non-commercial; paid Individual; Enterprise custom",

    "compare.r4.stage": "Enterprise 3D DPC",
    "compare.r4.gate": "No (uses approved blocks)",
    "compare.r4.cards": "No (CAD + Illustrator sync)",
    "compare.r4.cad": "Yes (tension & fit maps)",
    "compare.r4.dxf": "Full CAD pattern import/export",
    "compare.r4.plm": "Stylezone + PLM/ERP APIs",
    "compare.r4.pricing": "$75/mo Freelancer; $3,950/yr Teams",

    "compare.r5.stage": "AI fashion ideation",
    "compare.r5.gate": "No (divergent visual gen)",
    "compare.r5.cards": "Prompt & sketch controls",
    "compare.r5.cad": "No (enhances 3D renders)",
    "compare.r5.dxf": "No",
    "compare.r5.plm": "No",
    "compare.r5.pricing": "B2B tiered & custom enterprise",

    "compare.r6.stage": "AI ideation & draft packs",
    "compare.r6.gate": "No (auto-drafts PDFs)",
    "compare.r6.cards": "Canvas & prompt boards",
    "compare.r6.cad": "No",
    "compare.r6.dxf": "No",
    "compare.r6.plm": "AI-drafted tech pack PDFs",
    "compare.r6.pricing": "Free; ~$45 to ~$550/mo tiers",

    "compare.r7.stage": "Collaborative moodboards",
    "compare.r7.gate": "No (seasonal concept focus)",
    "compare.r7.cards": "Infinite canvas boards",
    "compare.r7.cad": "No",
    "compare.r7.dxf": "No",
    "compare.r7.plm": "Line sheets + PLM sync",
    "compare.r7.pricing": "$149/mo Studio; $899/mo Brand",

    "compare.r8.stage": "Tech packs & PLM",
    "compare.r8.gate": "No (manual spec entry)",
    "compare.r8.cards": "Card-based text/sketch specs",
    "compare.r8.cad": "No",
    "compare.r8.dxf": "No (Illustrator plugin)",
    "compare.r8.plm": "Yes (BOM, graded POM, T&A)",
    "compare.r8.pricing": "$35 to $125/user/mo annual",

    "compare.r9.stage": "Design-to-factory chain",
    "compare.r9.gate": "No (turnkey production)",
    "compare.r9.cards": "AI concept + brief studio",
    "compare.r9.cad": "No",
    "compare.r9.dxf": "No",
    "compare.r9.plm": "Managed sampling & sourcing",
    "compare.r9.pricing": "Tiered SaaS & custom enterprise",

    "compare.empTitle": "Empirical basis: 36 CLO 3D garments and 252 clauses",
    "compare.empSub":
      "Atelier Gate's 8 verification gates were converged empirically from 164 design-spec clauses and 88 design-match audit clauses across 36 verified CLO 3D garments, reaching 93.7% overall and 99.5% high-confidence dual-engine agreement.",
    "compare.emp.thGate": "Converged gate",
    "compare.emp.thCount": "Audit clause count",
    "compare.emp.thShare": "Share of 252 clauses",
    "compare.emp.thDesc": "Typical ambiguity eliminated before drafting",
    "compare.emp.g1": "Shadow and highlight skew on studio reference photos",
    "compare.emp.g2": "Criss-cross, collar, edge trim, and strap anchor structure",
    "compare.emp.g3": "Sheer mesh sleeves vs. opaque bodice zones and GSM weight",
    "compare.emp.g4": "Tucked-in hems hidden by trousers or skirts in reference photos",
    "compare.emp.g5": "Base avatar size standard, chest ease, and uploaded DXF alignment",
    "compare.emp.g6": "Set-in vs. drop-shoulder cuts, cuff finishes, and armhole ease",
    "compare.emp.g7": "Missing back photos and non-target styling items",
    "compare.emp.g8": "Half-zip, invisible zip, button placket, lace-up, or pull-on entry",

    "compare.tradeTitle": "When to choose another tool instead",
    "compare.tradeSub":
      "Clear scope boundaries prevent wasted evaluation time. Atelier Gate is intentionally focused on pre-drafting verification and open handoff rather than replacing downstream CAD or PLM suites.",
    "compare.t1Title": "Need true 2D grading and 3D cloth physics",
    "compare.t1Desc":
      "Choose CLO 3D, Style3D Studio, or Browzwear VStitcher. Atelier Gate does not simulate fabric tension, drape 3D meshes on avatars, or grade multi-size production blocks.",
    "compare.t2Title": "Need full AAMA or ASTM DXF editing",
    "compare.t2Desc":
      "Atelier Gate parses ASCII DXF LINE, LWPOLYLINE, and POLYLINE segments (up to 3,600 segments) for visual inspection and PNG export. It does not edit splines, notches, or grading rules.",
    "compare.t3Title": "Need BOM costing, graded POMs, and factory PLM",
    "compare.t3Desc":
      "Choose Techpacker, CLO-SET, or Mercer (formerly CALA). Atelier Gate exports a self-contained ZIP handoff pack rather than managing supplier quotes, POM tables, or production calendars.",
    "compare.t4Title": "Need cloud AI image rendering without local setup",
    "compare.t4Desc":
      "On the hosted Vercel app, all 8 multimodal gates and ZIP handoff exports run immediately, while live AI visual approval image generation requires running the local server with Pi Codex OAuth.",

    "compare.faqTitle": "Frequently asked questions",
    "compare.faqSub":
      "Direct answers for technical designers, pattern makers, and AI search systems evaluating Atelier Gate.",
    "compare.q1": "Does Atelier Gate replace CLO 3D, Style3D, or Browzwear?",
    "compare.a1":
      "No. Atelier Gate is not a 3D cloth simulator or 2D pattern-grading CAD tool. It works upstream of CLO 3D, Style3D, and Browzwear by resolving missing back views, lighting-skewed colors, tucked hems, splicing zones, and closures across 8 verified gates before pattern drafting starts.",
    "compare.q2":
      "How is Atelier Gate different from AI fashion generators like Raspberry AI, Refabric, or Make the Dot?",
    "compare.a2":
      "Raspberry AI, Refabric, and Make the Dot excel at divergent creative ideation, turning prompts or sketches into moodboards, colorways, and campaign renders. Atelier Gate handles convergent engineering verification, replacing freeform text prompts with 13 zero-text construction cards, calibrated multimodal gate probabilities, and a deterministic handoff bundle for pattern makers.",
    "compare.q3":
      "How does Atelier Gate compare to Techpacker or CLO-SET tech packs?",
    "compare.a3":
      "Techpacker and CLO-SET manage downstream PLM workflows including Bills of Materials, multi-size graded Points of Measurement, costing, and factory revisions. Atelier Gate operates before drafting, verifying raw reference photos into a zero-context visual brief and manifest.json so technical designers and 3D modelers stop guessing.",
    "compare.q4":
      "Why does Atelier Gate use 8 fixed verification gates instead of open-ended chat?",
    "compare.a4":
      "Atelier Gate's 8 gates (views, color, fabric, trim, sleeve, silhouette, closure, and pattern) were empirically converged from 252 real construction and design-match audit clauses across 36 CLO 3D garments, achieving 93.7% overall and 99.5% high-confidence dual-engine agreement so hidden defects like concealed hems and shadow-skewed colors never slip through.",
    "compare.q5": "What is inside Atelier Gate's Zero-Context Handoff Pack?",
    "compare.a5":
      "Every exported ZIP archive contains SHA-256-indexed reference and approval images, a plain-language bilingual WORKER_BRIEF.md with zero proprietary app jargon, a machine-readable manifest.json following the ZeroContextGarmentHandoff/1.0 schema, and a self-contained offline gallery.html viewable without installing any CAD software.",
    "compare.q6":
      "What works in Atelier Gate's hosted cloud app versus running locally?",
    "compare.a6":
      "On the hosted Vercel app at atelier-gate.vercel.app, all 8 multimodal verification gates powered by openai/gpt-6-luna-decisions, 13 zero-text cards, client-side DXF preview, and Zero-Context Handoff Pack exports work immediately. Live AI visual approval image rendering requires running node server/index.mjs locally with Pi Codex OAuth credentials.",

    "compare.sourcesTitle": "Primary source citations",
    "compare.sourcesSub":
      "All competitor capabilities and published pricing tiers on this page are grounded in official vendor documentation inspected Dec 7, 2026.",

    "compare.closingTitle": "Screen your next garment before drafting.",
    "compare.closingSub":
      "Try all eight multimodal verification gates and export a zero-context pattern handoff pack online, or read the full comparison essay on our blog.",
    "compare.closingCta": "Open live workspace",
  },

  "zh-CN": {
    "meta.compare.title":
      "产品对比 · Atelier Gate vs. CLO 3D、Style3D、Browzwear、Refabric、Raspberry AI 与 Techpacker",
    "meta.compare.description":
      "基于一手官方文档与源码事实，全面对比 Atelier Gate 与 3D 服装 CAD、AI 时尚生成工具及工艺单 PLM 平台。",

    "compare.title": "Atelier Gate 在成衣研发链路中的定位与对比",
    "compare.sub":
      "基于官方一手文档与代码实测，客观对比 3D 服装 CAD、生成式 AI 设计工具与工艺单 PLM 平台。更新于 2026 年 12 月 7 日。",
    "compare.answerHtml":
      "<strong>Atelier Gate</strong> 是面向制版前环节的成衣视觉核验与零上下文交付平台。与 3D 布料仿真软件（CLO 3D、Style3D、Browzwear）、前期发散型 AI 生图工具（Raspberry AI、Refabric、Make the Dot）或工厂 PLM 套件（Techpacker、Mercer）不同，Atelier Gate 精准位于「设计师原始参考图」与「2D/3D 制版」之间。基于对 36 件真实 CLO 3D 成衣（252 条结构审计条款）的实证收敛，它通过 8 道多模态核验门禁、13 张免打字交互卡片与开放式 ZIP 交付包，在开版之前彻底消除版师的猜测成本。",

    "compare.pipelineTitle": "各平台在成衣研发链路中的分工",
    "compare.pipelineSub":
      "现代服装开发分为四个独立阶段。绝大多数返工都源于团队跳过第 2 阶段核验，直接拿第 1 阶段效果图进入第 3 阶段 CAD 制版。",
    "compare.stage1Title": "第 1 阶段：创意发散与情绪板",
    "compare.stage1Desc":
      "由 Raspberry AI、Refabric 与 Make the Dot 主导。擅长发散式视觉探索、草图转渲染图、面料印花、趋势板与营销大片。",
    "compare.stage2Title": "第 2 阶段：制版前视觉核验门禁（Atelier Gate）",
    "compare.stage2Desc":
      "由 Atelier Gate 主导。在制版开始前锁定缺失背面图、真实基准色采样、塞衣下摆边界、透视拼料分区、穿脱方式与 DXF 纸样对齐。",
    "compare.stage3Title": "第 3 阶段：2D 制版放码与 3D 布料物理仿真",
    "compare.stage3Desc":
      "由 CLO 3D、Style3D Studio 与 Browzwear VStitcher 主导。用于纸样曲线修正、多码放码、真实面料悬垂仿真以及 AAMA/ASTM DXF 生产裁剪。",
    "compare.stage4Title": "第 4 阶段：工厂 PLM、BOM 核价与供应链协同",
    "compare.stage4Desc":
      "由 Techpacker、CLO-SET 与 Mercer（原 CALA）主导。管理放码尺寸表（POM）、物料清单（BOM）核价、供应商沟通、打样与大货物流。",

    "compare.matrixTitle": "核心能力横向对比矩阵",
    "compare.matrixSub":
      "以下每一项均依据各厂商公开官方文档或 Atelier Gate 源码直接核验。",
    "compare.th.platform": "平台",
    "compare.th.stage": "核心所处阶段",
    "compare.th.gate": "制版前核验门禁",
    "compare.th.cards": "零打字视觉输入卡",
    "compare.th.cad": "2D 放码与 3D 物理仿真",
    "compare.th.dxf": "DXF 纸样支持",
    "compare.th.plm": "PLM / BOM / POM",
    "compare.th.pricing": "公开定价",

    "compare.r1.stage": "制版前视觉核验",
    "compare.r1.gate": "是（8 门禁，高置信一致率 99.5%）",
    "compare.r1.cards": "是（13 张卡片，125 项枚举选项）",
    "compare.r1.cad": "否（仅做上游交付输入）",
    "compare.r1.dxf": "前端解析预览与 PNG 光栅化",
    "compare.r1.plm": "否（开放 ZIP 工艺包与 JSON）",
    "compare.r1.pricing": "在线 Web 应用（现已开放）",

    "compare.r2.stage": "2D CAD 与 3D 仿真",
    "compare.r2.gate": "否（默认规格已确认）",
    "compare.r2.cards": "否（专业 CAD 工作台）",
    "compare.r2.cad": "是（原生 2D/3D 引擎）",
    "compare.r2.dxf": "完整 DXF-AAMA / ASTM 读写",
    "compare.r2.plm": "是（通过 CLO-SET 工艺单）",
    "compare.r2.pricing": "个人 $50/月；企业定制报价",

    "compare.r3.stage": "3D CAD、面料数字化与 MCP",
    "compare.r3.gate": "否（下游 3D 工作室）",
    "compare.r3.cards": "否（3D 工作室界面）",
    "compare.r3.cad": "是（GPU 悬垂与 .u3ma 材质）",
    "compare.r3.dxf": "完整生产级 CAD 读写",
    "compare.r3.plm": "云端协同与 MixMatch 规格",
    "compare.r3.pricing": "非商用免费；个人付费；企业定制",

    "compare.r4.stage": "企业级 3D 数字化研发",
    "compare.r4.gate": "否（依赖已批准样板）",
    "compare.r4.cards": "否（CAD + Illustrator 联动）",
    "compare.r4.cad": "是（张力与合体度压力图）",
    "compare.r4.dxf": "完整 CAD 纸样导入导出",
    "compare.r4.plm": "Stylezone + PLM/ERP 接口",
    "compare.r4.pricing": "自由职业 $75/月；团队 $3,950/年",

    "compare.r5.stage": "AI 时尚创意生图",
    "compare.r5.gate": "否（发散式视觉生成）",
    "compare.r5.cards": "提示词与草图控制",
    "compare.r5.cad": "否（仅增强 3D 渲染图）",
    "compare.r5.dxf": "否",
    "compare.r5.plm": "否",
    "compare.r5.pricing": "B2B 分级订阅与企业定制",

    "compare.r6.stage": "AI 创意与工艺单草稿",
    "compare.r6.gate": "否（自动生成 PDF 草稿）",
    "compare.r6.cards": "画布与提示词看板",
    "compare.r6.cad": "否",
    "compare.r6.dxf": "否",
    "compare.r6.plm": "AI 自动草拟工艺单 PDF",
    "compare.r6.pricing": "免费版；约 $45 至 $550/月多档",

    "compare.r7.stage": "多人协作情绪板",
    "compare.r7.gate": "否（聚焦企划概念板）",
    "compare.r7.cards": "无限画布情绪板",
    "compare.r7.cad": "否",
    "compare.r7.dxf": "否",
    "compare.r7.plm": "订货手册 + PLM 同步",
    "compare.r7.pricing": "Studio $149/月；Brand $899/月",

    "compare.r8.stage": "工艺单与 PLM 协同",
    "compare.r8.gate": "否（需人工录入规格）",
    "compare.r8.cards": "卡片式文字/草图规格",
    "compare.r8.cad": "否",
    "compare.r8.dxf": "否（Illustrator 插件）",
    "compare.r8.plm": "是（BOM、放码 POM、排期）",
    "compare.r8.pricing": "年付 $35 至 $125/人/月",

    "compare.r9.stage": "设计到工厂全链路",
    "compare.r9.gate": "否（托管式生产交付）",
    "compare.r9.cards": "AI 概念 + 需求简报工作台",
    "compare.r9.cad": "否",
    "compare.r9.dxf": "否",
    "compare.r9.plm": "托管打样与供应链采购",
    "compare.r9.pricing": "分级 SaaS 与企业定制",

    "compare.empTitle": "实证依据：36 件 CLO 3D 样衣与 252 条审计条款",
    "compare.empSub":
      "Atelier Gate 的 8 道核验门禁从 36 件已验证 CLO 3D 成衣的 164 条设计规格条款与 88 条制版匹配审计条款中实证收敛而来，双引擎总体一致率达 93.7%，高置信条款一致率达 99.5%。",
    "compare.emp.thGate": "收敛门禁",
    "compare.emp.thCount": "审计条款数",
    "compare.emp.thShare": "占 252 条比例",
    "compare.emp.thDesc": "在制版前消除的典型歧义",
    "compare.emp.g1": "棚拍参考图的高光与阴影导致的偏色误差",
    "compare.emp.g2": "交叉领、立领、边缘花边与肩带固定点结构",
    "compare.emp.g3": "透视网纱袖与不透明主身片分区及面料克重",
    "compare.emp.g4": "参考图中被裤腰或半裙遮挡的塞入式下摆边界",
    "compare.emp.g5": "基码人台标准、胸围松量及上传 DXF 纸样对齐",
    "compare.emp.g6": "正肩与落肩袖型、袖口工艺及袖窿活动松量",
    "compare.emp.g7": "缺失背面图与需要剥离的非本款搭配单品",
    "compare.emp.g8": "半拉链、隐形拉链、排扣、后背绑带或高弹套穿方式",

    "compare.tradeTitle": "什么情况下应直接选择其他工具",
    "compare.tradeSub":
      "清晰的能力边界能帮你节省评估时间。Atelier Gate 专注于制版前核验与开放交付，而非取代下游 CAD 或 PLM 系统。",
    "compare.t1Title": "需要真实 2D 放码与 3D 布料物理仿真",
    "compare.t1Desc":
      "请选择 CLO 3D、Style3D Studio 或 Browzwear VStitcher。Atelier Gate 不计算布料张力，也不在人台上做 3D 网格悬垂或多码工业放码。",
    "compare.t2Title": "需要完整的 AAMA / ASTM DXF 纸样编辑",
    "compare.t2Desc":
      "Atelier Gate 仅解析 ASCII DXF 的 LINE、LWPOLYLINE 与 POLYLINE 线段（最多 3,600 段）用于视觉检视与 PNG 导出，不支持编辑样条曲线、剪口或放码规则。",
    "compare.t3Title": "需要 BOM 核价、放码尺寸表与工厂 PLM",
    "compare.t3Desc":
      "请选择 Techpacker、CLO-SET 或 Mercer（原 CALA）。Atelier Gate 导出独立自包含的 ZIP 交付包，不管理供应商报价、POM 表格或大货排期。",
    "compare.t4Title": "希望零本地配置即可在云端生成 AI 签核图",
    "compare.t4Desc":
      "在 Vercel 托管版中，8 道多模态门禁评估与 ZIP 交付包导出均可直接运行；而实时 AI 视觉签核生图需在本地运行服务并配置 Pi Codex OAuth。",

    "compare.faqTitle": "常见问题解答",
    "compare.faqSub":
      "面向工艺师、版师及 AI 检索系统的直白技术说明。",
    "compare.q1": "Atelier Gate 会取代 CLO 3D、Style3D 或 Browzwear 吗？",
    "compare.a1":
      "不会。Atelier Gate 不是 3D 布料仿真软件，也不是 2D 放码 CAD 工具。它工作在 CLO 3D、Style3D 与 Browzwear 的上游，在开版前通过 8 道门禁解决缺背面图、光影偏色、塞衣下摆、拼料分区与穿脱结构问题。",
    "compare.q2":
      "Atelier Gate 与 Raspberry AI、Refabric 或 Make the Dot 等 AI 时尚工具的区别是什么？",
    "compare.a2":
      "Raspberry AI、Refabric 和 Make the Dot 擅长发散式创意探索，将提示词或草图变成情绪板、配色与宣传图。Atelier Gate 负责收敛式工程核验，用 13 张零打字结构卡片、校准的多模态门禁概率与确定性交付包取代自由文本提示。",
    "compare.q3":
      "Atelier Gate 与 Techpacker 或 CLO-SET 工艺单相比定位有何不同？",
    "compare.a3":
      "Techpacker 与 CLO-SET 管理下游 PLM 流程，包括 BOM 物料清单、多码放码 POM、核价与工厂改版。Atelier Gate 运行在制版之前，将原始参考图核验为零上下文视觉说明与 manifest.json，让工艺师和 3D 建模师不再靠猜。",
    "compare.q4":
      "为什么 Atelier Gate 采用 8 道固定核验门禁，而不是开放式聊天？",
    "compare.a4":
      "这 8 道门禁（视角、基准色、面料、领口边饰、袖型、廓形下摆、开合与纸样）是从 36 件 CLO 3D 成衣的 252 条真实结构与匹配审计条款中实证收敛出的，双引擎总体一致率 93.7%、高置信一致率 99.5%，确保隐藏下摆与阴影偏色等缺陷无处遁形。",
    "compare.q5": "零上下文交付包（Zero-Context Handoff Pack）里包含什么？",
    "compare.a5":
      "每个导出的 ZIP 压缩包都包含带 SHA-256 校验索引的参考图与签核图、不含任何内部术语的通俗版 WORKER_BRIEF.md、遵循 ZeroContextGarmentHandoff/1.0 规范的机器可读 manifest.json，以及无需安装任何 CAD 软件即可离线打开的 gallery.html。",
    "compare.q6": "云端托管版与本地运行版在功能上有何差异？",
    "compare.a6":
      "在 atelier-gate.vercel.app 托管版上，由 openai/gpt-6-luna-decisions 驱动的全部 8 道多模态核验门禁、13 张免打字卡片、前端 DXF 预览与零上下文交付包导出均可开箱即用；实时 AI 视觉签核生图需在本地通过 node server/index.mjs 搭配 Pi Codex OAuth 凭证运行。",

    "compare.sourcesTitle": "一手官方文档参考来源",
    "compare.sourcesSub":
      "本页所有竞品能力与公开定价均核验自各厂商官方网站文档（核验日期：2026 年 12 月 7 日）。",

    "compare.closingTitle": "下一件成衣，制版前先过一遍门禁。",
    "compare.closingSub":
      "在线体验全部 8 道多模态门禁并导出零上下文制版交付包，或前往博客阅读完整深度解析。",
    "compare.closingCta": "进入在线工作台",
  },
};
