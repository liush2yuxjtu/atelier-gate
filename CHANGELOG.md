# Changelog

本文件按北京时间（`Asia/Shanghai`）记录 `liush2yuxjtu/atelier-gate` 主分支 `origin/main` 每个有提交的工作日变更。
所有日期分组均按 GitHub Activity API 记录的实际入 `main` 时间核对，无提交的自然日不单列。
每个工作日按 **UX（用户体验）**、**DX（开发者体验）** 与 **AX（Agent 体验，同时覆盖 Agent as Developer 与 Agent as User）** 讲清楚真实变化，并附当日去重提交直链。

## 2026-12-18（周五 · 1 次提交）

基线范围：[提交对比 `7aeb302...9929f96`](https://github.com/liush2yuxjtu/atelier-gate/compare/7aeb30216b...9929f96f82)。

### UX · 用户体验

- 审版用户和设计师在本机就能通过本地 Studio 启动器一键跑起 Atelier Gate，并通过审批闭环宏快速走完多步签认，不用反复手工点选。

### DX · 开发者体验

- 开发者补齐了本地 Studio 运行入口与嵌套 `$verify` 验证覆盖，改完接口、画布或 MCP 都能一键端到端实测。

### AX · Agent 体验（Agent as Developer / Agent as User）

- **Agent as User**：外部 Agent 以前只能通过网页点按操作 Atelier Gate，现在可以直接通过 Stdio MCP 和 Streamable HTTP MCP 驱动设计澄清、图片审定和审批闭环宏。
- **Agent as Developer**：在子仓迭代的 Agent 能直接沿嵌套 `$verify` 验证本地服务、MCP 端点和状态闭环。

### 提交清单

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

- 本文件覆盖 2026-12-07 至 2026-12-18 全部 4 个有提交的工作日（共 24 条去重非合并提交）。
- 每个工作日的起止范围均已对照 GitHub Activity API `refs/heads/main` 与本地真实 `git diff` 核验。
- 相关线上站点与外部服务实时状态未在本轮日志发布中复测（未验证）。
