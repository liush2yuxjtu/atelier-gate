# Changelog

本文件按北京时间（`Asia/Shanghai`）记录 `liush2yuxjtu/atelier-gate` 主分支 `origin/main` 每个有提交的工作日变更。
所有日期分组均按 GitHub Activity API 记录的实际入 `main` 时间核对，无提交的自然日不单列。
每个工作日按 **UX（用户体验）**、**DX（开发者体验）** 与 **AX（Agent 体验，同时覆盖 Agent as Developer 与 Agent as User）** 讲清楚真实变化，并附当日去重提交直链。

## 2026-12-30（周三 · 3 次提交）

基线范围：[提交对比 `797dbbe...55bd05d`](https://github.com/liush2yuxjtu/atelier-gate/compare/797dbbed83...55bd05da21)。

### UX · 用户体验

- 选料与局部 3D 检查支持连续体积控制和趋势提示，审版时无需在离散档位之间反复猜跳。

### DX · 开发者体验

- 补齐局部 3D 浏览器回归校验与命令行交接回执测试，并同步 `t3-home-repo` 最新 `changelog-ship` 技能与日志模板。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：调用 `atelier-gate` 命令行的新增回执契约可直接输出结构化局部 3D 检查结论，方便下游流程接力。
- **Agent as Developer**：借助局部 3D 浏览器回归与标准日志模板，迭代交互和发版复盘更稳。

### 提交清单

- [`55bd05d`](https://github.com/liush2yuxjtu/atelier-gate/commit/55bd05da21bfa6fe73be7ca3606a4d0cc7d37bd9) chore(skills): sync changelog-ship skill and template from t3-home-repo
- [`8715fd3`](https://github.com/liush2yuxjtu/atelier-gate/commit/8715fd3d60b1cd824056f02ed06647d026000e25) feat(local-3d): add browser checks and CLI handoff receipts
- [`2817b2b`](https://github.com/liush2yuxjtu/atelier-gate/commit/2817b2bdd6f9aa307c1ba85405f86105c7bf3da9) feat(fabric): add continuous volume control and prediction hints

## 2026-12-29（周二 · 1 次提交）

基线范围：[提交对比 `936dbf6...797dbbe`](https://github.com/liush2yuxjtu/atelier-gate/compare/936dbf6106...797dbbed83)。

### UX · 用户体验

- 上线 4-3-2-1 工厂弹力分级选择器与像素对齐的五布料对比展台，选面料时一眼看清不同弹力下的垂坠与合体差异。

### DX · 开发者体验

- 新增 `fabric-stretch-tiers.test.mjs` 与五布料静态对比图资产，锁住弹力档位映射与展台视觉一致性。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：选料 Agent 可直接按工厂 4-3-2-1 弹力档位筛选并比对面料方案。

### 提交清单

- [`797dbbe`](https://github.com/liush2yuxjtu/atelier-gate/commit/797dbbed83ee3cbadff40c7d3024d9018ec6b4c8) feat(fabric): add 4-3-2-1 ERP stretch tier selector and pixel-locked 5-cloth compare stage

## 2026-12-28（周一 · 11 次提交）

基线范围：[提交对比 `45ed94d...936dbf6`](https://github.com/liush2yuxjtu/atelier-gate/compare/45ed94d5c4...936dbf6106)。

### UX · 用户体验

- 推出统一三幕工作台（澄清定图 → 选料核价 → 3D 试身与工单封签）：支持返工标钉、背面溯源、10 区工艺菜单、实时 3D 力学修版、同母版 Mia 试穿与角褶指标叠加，并修复多幕遮挡和移动端徽章重叠。
- 补齐离线 8/8 工单封签兜底与 v2/v3/v9 全链路演示视频，无网或演示场景也能完整走通流程。

### DX · 开发者体验

- 新增 `?mock=1` 零等待本地生图模拟与快试沙箱，把三幕界面验证接入 `unified_acts_live.py` Chromium 回归，联调成本大幅下降。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：生图与核价 Agent 打通动态工艺核价、CLO3D 试布 B3 闭环与按品类感知的 3D 试身修复。
- **Agent as Developer**：借助 `?mock=1` 沙箱与 `unified_acts_live.py`，Agent 可在零外部生图等待下快速验收三幕交互与工单 ZIP 导出。

### 提交清单

- [`936dbf6`](https://github.com/liush2yuxjtu/atelier-gate/commit/936dbf6106aba8764cb35de8fafc78a22de31bde) feat(b3): display live L4 corner/fold metrics on 3D cloth and add same-sloper Mia try-on
- [`8c0d096`](https://github.com/liush2yuxjtu/atelier-gate/commit/8c0d096f2c27b590100cf4299fa715642b60b2d5) fix(dx): polish Story B mock crops, top nav clearance, work-order seal & zip export verify
- [`4811f86`](https://github.com/liush2yuxjtu/atelier-gate/commit/4811f86f6c8dc8bd23be28274a27a7ec9f3b50a4) fix(ui): add clean stage backdrop behind Act 2/3 and prevent mobile 3D badge overlap
- [`ce79623`](https://github.com/liush2yuxjtu/atelier-gate/commit/ce7962373a1144f1dd69116ebc079db25cc04591) test(verify): match live data-canvas-node selectors in unified_acts_live.py
- [`b971487`](https://github.com/liush2yuxjtu/atelier-gate/commit/b97148766d8f03cc68a6590d3ba0bc174dc7efe7) feat(atelier-gate): upgrade 3D fit-map repair to live WebGL engine, dynamic craft costing, and zero-wait mock DX
- [`a8d8171`](https://github.com/liush2yuxjtu/atelier-gate/commit/a8d8171b8cf919e0477be379b7511650840c3a44) feat(module01): integrate CLO 3D cloth-testing B3 loop and ship v3 ZoomCut story video
- [`976bf24`](https://github.com/liush2yuxjtu/atelier-gate/commit/976bf24ce7f9dd2e4d1c05f9a4303872775a858b) feat(dx): add zero-wait ?mock=1 image-gen mockups, quick-try sandbox, real 3D drape curtain & garment-aware repairs
- [`856e02e`](https://github.com/liush2yuxjtu/atelier-gate/commit/856e02ebbd1e4151064a9f763f3a9ca8e3a73f57) feat(module01): add offline 8/8 work-order seal fallback and ship v2 causal story showcase video
- [`fefc021`](https://github.com/liush2yuxjtu/atelier-gate/commit/fefc0211ab13d8c1e9c435b48ee129a646a00779) feat(module01,fix): merge clarification engine, fix local-studio/UI bugs, and ship v9 ZoomCut showcase
- [`60e892a`](https://github.com/liush2yuxjtu/atelier-gate/commit/60e892a4e8485a5ba024eab354c0f86f51ba7556) fix(workspace): clear header/dock overlap across 3-act stages and add unified_acts_live Chromium verify
- [`6b82b0f`](https://github.com/liush2yuxjtu/atelier-gate/commit/6b82b0ff06c2486dd07e7be5877fc10046e2b0ed) feat(workspace): add unified 3-act switcher, rework pins, back provenance, stretch gate, 3D fit & 10-zone craft menu

## 2026-12-24（周四 · 5 次提交）

基线范围：[提交对比 `d1650e8...45ed94d`](https://github.com/liush2yuxjtu/atelier-gate/compare/d1650e855a...45ed94d5c4)。

### UX · 用户体验

- 修复 Mac 触控板双指平移与捏合缩放冲突、iOS 输入框误放大和 390px 手机端 3D 胶囊裁切，桌面和手机看图缩放都更跟手。

### DX · 开发者体验

- 3D 舞台改由 `BaseLiteViewerStage` 继承并启用精简插件预设，同步修复 `stock_shirt_live` 缩放后护盾校验竞态。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：接入精简版 `$red-zone-off` 红区结构化报告并中文化松量标签，审版 Agent 可直接读回试身诊断。

### 提交清单

- [`45ed94d`](https://github.com/liush2yuxjtu/atelier-gate/commit/45ed94d5c47bac7d94229d1374e71b6d6865d3c0) fix(mobile): wrap 3D HUD pills without right-edge clipping, guard setPointerCapture, and localize ax ease labels
- [`ef9833f`](https://github.com/liush2yuxjtu/atelier-gate/commit/ef9833f11d62f561d77196a43ab0a5847beef2f6) feat(lite-viewer): inherit BaseLiteViewerStage with partial plugin preset and AX red-zone-off report
- [`df5d16b`](https://github.com/liush2yuxjtu/atelier-gate/commit/df5d16bb568fe3a1e3fa40099ea49f974748e709) fix(verify): synchronize post-pinch shield check with rAF flush in stock_shirt_live
- [`454eb0b`](https://github.com/liush2yuxjtu/atelier-gate/commit/454eb0b22627844e3a3d9a27ac5d2f836ad2c905) fix(mobile): add multi-touch pinch zoom, prevent iOS input auto-zoom, and polish 390px workbench UX
- [`907dc94`](https://github.com/liush2yuxjtu/atelier-gate/commit/907dc945aae7d3d2d764cfd1b99b204b45526d0c) fix(ux): separate Mac trackpad pan vs pinch zoom across 2D canvas and 3D Lite Viewers

## 2026-12-23（周三 · 5 次提交）

基线范围：[提交对比 `9351db0...d1650e8`](https://github.com/liush2yuxjtu/atelier-gate/compare/9351db044d...d1650e855a)。

### UX · 用户体验

- 推出 Atelier Gate v2 现货选料与规格工作台：接入公司现货面料库、衬衫松量规则、车版工艺档位、明线、衬布挺度与核价预估，并把 2D 占位图替换为实时 3D 布料物理与 Mia 试穿预览。

### DX · 开发者体验

- 引入 `company-stock-v2.json` 现货面料真源与离线 3D 布料求解资源，前后端统一规格数据结构。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：选款与核价 Agent 可直接依据公司现货面料库和衬衫松量规则生成可落地的规格单与预核价。

### 提交清单

- [`d1650e8`](https://github.com/liush2yuxjtu/atelier-gate/commit/d1650e855aa21abae621c393c5a964028976470b) feat(lite-viewer): replace 2D SVG placeholders with 3D WASM cloth physics and CLO3D Mia garment Lite Viewers
- [`eae1561`](https://github.com/liush2yuxjtu/atelier-gate/commit/eae156156d8c37b4a9539d0685f33f2e7a4748d8) feat(spec): add sample-maker craft tier, topstitch, interlining firmness and pre-cost screen
- [`d267eb4`](https://github.com/liush2yuxjtu/atelier-gate/commit/d267eb484ab4b944da19bb03a9abf379a9b142ea) Ship Atelier Gate v2 stock and fit workbench
- [`0f8023b`](https://github.com/liush2yuxjtu/atelier-gate/commit/0f8023bb114e4ed65f209f621cf8766d4120cc01) Use company stock fabrics and shirt ease rules
- [`a62b784`](https://github.com/liush2yuxjtu/atelier-gate/commit/a62b7842ec7c6f45bb6de3002d8b61329a6bf724) feat: add stock fabric and garment specification v2

## 2026-12-22（周二 · 3 次提交）

基线范围：[提交对比 `d7d6fd1...9351db0`](https://github.com/liush2yuxjtu/atelier-gate/compare/d7d6fd1cf7...9351db044d)。

### UX · 用户体验

- 保留带斜杠路由变体并加固前后端运行边界，减少页面跳转 404 与偶发异常。

### DX · 开发者体验

- 将测试脚本统一收归 `.agents/skills/verify/scripts/` 并在运行前补齐回归拦截，维护结构更清晰。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as Developer**：验证 Agent 按统一 `$verify` 目录即可在代码合入前先抓出接口与状态机回归。

### 提交清单

- [`9351db0`](https://github.com/liush2yuxjtu/atelier-gate/commit/9351db044d34c4fedde157be1ca93980cbe8962d) fix: preserve Atelier Gate route slash variants
- [`eeabdd3`](https://github.com/liush2yuxjtu/atelier-gate/commit/eeabdd3865cb6ea1a92b0408467416fedbeee445) chore(verify): move test/*.mjs into .agents/skills/verify/scripts
- [`bc6b314`](https://github.com/liush2yuxjtu/atelier-gate/commit/bc6b314f68ed389bc44a088812f3ad013f44ca94) fix: harden Atelier Gate and verify regressions before runtime

## 2026-12-18（周五 · 3 次提交）

基线范围：[提交对比 `7aeb302...d7d6fd1`](https://github.com/liush2yuxjtu/atelier-gate/compare/7aeb30216b...d7d6fd1cf7)。

### UX · 用户体验

- 审版用户和设计师在本机就能通过本地 Studio 启动器一键跑起 Atelier Gate 并用审批闭环宏走完签认，画布同步升级了中文可读性、缩放下限与 1:1 聚焦看图。

### DX · 开发者体验

- 补齐本地 Studio 运行入口、嵌套 `$verify` 验证覆盖与 `.agents/skills/changelog-ship/SKILL.md` 日志发布技能。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：外部 Agent 可直接通过 Stdio MCP 和 Streamable HTTP MCP 驱动设计澄清、图片审定和审批闭环宏。
- **Agent as Developer**：仓内 Agent 可直接沿嵌套 `$verify` 与本地 `changelog-ship` 完成全链路验证和发版日志维护。

### 提交清单

- [`d7d6fd1`](https://github.com/liush2yuxjtu/atelier-gate/commit/d7d6fd1cf7ebdb174562d0391fbc64a698434375) feat(canvas): upgrade CJK readability, zoom floor, 1:1 focus reader, and loopback iframe embed
- [`e75f2e8`](https://github.com/liush2yuxjtu/atelier-gate/commit/e75f2e8b1bf8fb497d207a60f4ca9379dc157e29) feat(skills): add changelog-ship skill
- [`9929f96`](https://github.com/liush2yuxjtu/atelier-gate/commit/9929f96f828a64574b80ea1d8e8f1b2be0d1b462) feat(mcp,local-studio,verify): add Streamable HTTP & Stdio MCP, local studio runner, approval closure macros, and nested verify coverage

## 2026-12-15（周二 · 10 次提交）

基线范围：[提交对比 `18bd1bc...7aeb302`](https://github.com/liush2yuxjtu/atelier-gate/compare/18bd1bc31d...7aeb30216b)。

### UX · 用户体验

- 设计师在画布上终于不用面对一堆版师滑杆和密密麻麻的字了——全新视觉优先画布换成大字号、大图片、少文字和 Mobbin 三路径正背选择，还能并行跑多路线后台出图并随时分叉新方向。
- 两件套露腰结构保真度、英文分叉标题串味、连衣裙范围标签、小地图遮挡、深色按钮白字对比度和 Compare 切换等细节全部修平，离线交付包也持久化进 Postgres 不再丢链。

### DX · 开发者体验

- 工程师解决了 Codex OAuth 令牌轮换并发覆盖的问题（Postgres + 咨询锁持久化），同步了防闪烁 `zoomcut` 录制脚本，并在实验 Scroll-World 落地页后安全回滚恢复了稳定的首页体验。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：生图与澄清 Agent 现在能按严格的两件套分体和品类范围约束出图，不再漏出英文杂字或错把连衣裙当单上衣生成。
- **Agent as Developer**：负责线上演示与回归的 Agent 可以直接依赖持久化交付包和防闪烁 `zoomcut` 稳定录制全生命周期英文实录视频。

### 提交清单

- [`7aeb302`](https://github.com/liush2yuxjtu/atelier-gate/commit/7aeb30216b1cd93e34a3f88d97ab27ed10a66bcb) fix(app,prompt): fix forked EN title leak, two-piece midriff fidelity, Dress scope pill, minimap clearance, and Compare toggle
- [`e221604`](https://github.com/liush2yuxjtu/atelier-gate/commit/e2216041b3fdde0a9122f9f0acbc74e0a573e505) revert(site): restore pre-today landing page (matching 2026-12-08 18bd1bc)
- [`5cfd3d4`](https://github.com/liush2yuxjtu/atelier-gate/commit/5cfd3d412077a769b8fc7dc6d103b32e8debd6e7) feat(site): mount upstream oso95/scroll-world scrub-engine with recorded v9-en 6-scene + 5-connector chain
- [`ab71a51`](https://github.com/liush2yuxjtu/atelier-gate/commit/ab71a5129571be50d791f08b2a81d9f5d0f24736) feat(site): English GitHub Scroll-World landing page and full-lifecycle v9 videos
- [`340261c`](https://github.com/liush2yuxjtu/atelier-gate/commit/340261c0c66c4f914caa30b2c0acb7a84e1c5258) fix(ui): multi-resolution responsive layout and Mobbin 3-path Front & Back chooser
- [`6b4ae2f`](https://github.com/liush2yuxjtu/atelier-gate/commit/6b4ae2fdee0fcea1fd67a96e373783824df9c54a) feat(ui): flow-first frontend multi-thread background renders and optional direction fork
- [`0bd8db4`](https://github.com/liush2yuxjtu/atelier-gate/commit/0bd8db40d735a680ec2f5a211f8f329beeffc8c8) fix(ui): layer typography classes so text-white wins on dark CTAs
- [`f61d683`](https://github.com/liush2yuxjtu/atelier-gate/commit/f61d6830a4d5074b82d358bf820ee9eef1826007) feat(ui): designer-first visual canvas with big type, fewer words, larger photos, and zero patternmaker sliders
- [`945293b`](https://github.com/liush2yuxjtu/atelier-gate/commit/945293b9ea53a76efa691cda598b2c79f4801c92) fix(handoff,zoomcut): persist handoff packs in Postgres with Vercel route rewrite and sync anti-flicker zoomcut
- [`4ed3a1f`](https://github.com/liush2yuxjtu/atelier-gate/commit/4ed3a1f84ab95db1837fe1bd00be06e125aaac53) fix(oauth): persist rotated Codex OAuth credentials in Postgres with advisory lock

## 2026-12-08（周二 · 8 次提交）

基线范围：[提交对比 `fa6e61e...18bd1bc`](https://github.com/liush2yuxjtu/atelier-gate/compare/fa6e61e359...18bd1bc31d)。

### UX · 用户体验

- 中国大陆用户打开 `atelier.inkwellnote.com` 不再因为 Google Fonts 卡死十几秒；全站支持中英实时双语切换，清除了所有开发者术语、延迟毫秒数和内部编号，把大视觉和高概率多选题提示放到首屏。
- 外部访客看不到内部流量漏斗后台，同时可以直观查看 v8 图集规格对比演示与精简图文博客。

### DX · 开发者体验

- 开发者收口了 `/app` 分包体积、把开发/爬虫流量从转化漏斗里干净过滤掉，并落地了项目级 `/verify`、`verify-this` 以及 `api`/`site`/`tla` 嵌套验证技能和 `zoomcut` 录屏技能。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：多图批量定稿引入显式 `DetailBatchMachine` 和 Luna 选项提示后，交互引导 Agent 能更稳地协助设计师批量生成并筛选细节图。
- **Agent as Developer**：迭代站点的 Agent 可以分别跑 API、站点和 TLA+ 三套嵌套 `$verify`，第一时间拦住状态机退化和文案泄露。

### 提交清单

- [`18bd1bc`](https://github.com/liush2yuxjtu/atelier-gate/commit/18bd1bc31d88e290c7d0f3025cb2eae82c2e75ee) feat(app,fsm): add DetailBatchMachine, Luna option hints, and zoomcut skill
- [`41e28dd`](https://github.com/liush2yuxjtu/atelier-gate/commit/41e28dd715b15b013edc9060f7ee0f73f24d8754) feat(verify): add project-level /verify, verify-this, and nested api/site/tla verify skills
- [`761a483`](https://github.com/liush2yuxjtu/atelier-gate/commit/761a4839342eabebc0198718c5281cb8a8718fb7) chore(china): remove Google Fonts and adopt atelier.inkwellnote.com custom domain
- [`f2c8946`](https://github.com/liush2yuxjtu/atelier-gate/commit/f2c8946279d23682b995d4a97105298021b99dc7) chore(sites,video): remove developer artifacts, elevate big visuals, tighten copy, and re-record v8 demo
- [`eca143d`](https://github.com/liush2yuxjtu/atelier-gate/commit/eca143d806aacd2e548712f50685d735583e26a7) feat(v8,video): visual A/B design spec image set, MYZ0571H3BXY preset, and Screen Studio demo
- [`c070d8a`](https://github.com/liush2yuxjtu/atelier-gate/commit/c070d8ac5641306f8b42e033a632d19b216d4b79) feat(funnel,app): optimize /app chunks, immediate S1 telemetry, and hero conversion preview
- [`d5c2ab1`](https://github.com/liush2yuxjtu/atelier-gate/commit/d5c2ab124becff0cdc62b2b6acc9aaf530f6e684) feat(i18n,telemetry): add bilingual EN/zh-CN support and hide public funnel dashboard
- [`86b9031`](https://github.com/liush2yuxjtu/atelier-gate/commit/86b9031f86553a9c4c3f13a7e1ddaf2898c10c57) feat(telemetry,site): add dev/bot filtering, developer identity claims, and brand favicons

## 2026-12-07（周一 · 5 次提交）

基线范围：[初始基线 `fa6e61e`](https://github.com/liush2yuxjtu/atelier-gate/commit/fa6e61e359)。

### UX · 用户体验

- 设计师在首次新建或审定服装图集时，不再遇到未确认默认值误触发多余生图或重复审批卡，移动端 320px 小屏也能正常查看和操作。

### DX · 开发者体验

- 团队把画布里所有隐藏状态机显式化并建起 TLA+ 形式化验证套件，同时上线了 Supabase 匿名埋点采集、隐私白名单与转化漏斗看板。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as Developer**：修改前端交互流程的 Agent 不再靠肉眼猜状态跃迁，改动前先过 TLA+ 状态机套件就能提前抓出死锁和竞态。

### 提交清单

- [`fa6e61e`](https://github.com/liush2yuxjtu/atelier-gate/commit/fa6e61e359408f7dd93e198c008440d65136b2bb) fix(telemetry): tighten funnel stage chaining, privacy allowlists, timer cleanup, and 320px layout
- [`e1c5808`](https://github.com/liush2yuxjtu/atelier-gate/commit/e1c58087fcd90098511497e4e093f9294d4a40cb) fix(telemetry): preserve attribution and responsive controls
- [`2ba1b85`](https://github.com/liush2yuxjtu/atelier-gate/commit/2ba1b85363d7144d66f49050b782524fc50089a9) feat(telemetry): add Supabase telemetry ingestion, funnel dashboard, and schema migration
- [`91391d9`](https://github.com/liush2yuxjtu/atelier-gate/commit/91391d90a92aa459db9183ca566aa87e5d2f44f8) feat(fsm): make all hidden state machines explicit and add TLA+ verification suite
- [`73102fe`](https://github.com/liush2yuxjtu/atelier-gate/commit/73102fef68279873d98259cdb7a8ac8054a20d4b) fix(image-gen): enforce garment scope, skip unconfirmed defaults, and dedupe US-01 handoff approvals

## 验收

- 本文件覆盖 2026-12-07 至 2026-12-30 全部 10 个有提交的工作日（共 54 条去重非合并提交）。
- 每个工作日的起止范围均已对照 GitHub Activity API `refs/heads/main` 与本地真实 `git diff` 核验。
- 相关线上站点与外部服务实时状态未在本轮日志发布中复测（未验证）。
