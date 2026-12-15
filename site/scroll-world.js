// Atelier Gate Scroll-World adapter powered by upstream oso95/scroll-world (scrub-engine.js)
// Re-uses our real recorded v9-en production video sliced into 6 dive scenes + 5 frame-locked
// connectors (desktop 1280x800 -g 8 + mobile 768x480 -g 4), plus bilingual copy sync and
// Full Lifecycle video chapter controls below the Scroll-World track.

const SCENE_COPY = {
  en: {
    hint: "scroll to fly through",
    scenes: [
      {
        id: "intake",
        label: "Intake",
        accent: "#d9381e",
        scroll: 1.35,
        linger: 0.35,
        eyebrow: "For Fashion Designers & Pattern Makers",
        title: "Verify every garment detail before drafting.",
        body: "Missing the back photo? Three obvious paths live right on the card — upload a back photo, generate it with AI, or adjust scope settings.",
        tags: ["Upload Back", "AI Generate Back", "Scope Settings"],
      },
      {
        id: "swatches",
        label: "Swatches",
        accent: "#2563eb",
        scroll: 1.25,
        linger: 0.38,
        eyebrow: "02 · Visual Swatches",
        title: "Big tactile swatches with calm AI hints.",
        body: "Zero patternmaker sliders or GSM forms. High-confidence picks glow with a subtle blue outline — AI hints, you decide.",
        tags: ["Visual Fabric Cards", "Blue Hint Halo", "Zero Sliders"],
      },
      {
        id: "flow-fork",
        label: "Flow & Fork",
        accent: "#7c3aed",
        scroll: 1.55,
        linger: 0.35,
        eyebrow: "03 · Flow & Optional Fork",
        title: "Stay in flow — or branch a parallel direction.",
        body: "Override any AI suggestion cleanly with ghost audit, or fork Direction B in the background without breaking single-thread momentum.",
        tags: ["Ghost Override", "Optional Dir B Fork", "Flow-First"],
      },
      {
        id: "batch-auto",
        label: "5-Plate Batch",
        accent: "#ea580c",
        scroll: 1.35,
        linger: 0.38,
        eyebrow: "04 · Auto 5-Plate Batch",
        title: "Lock the 8th gate to render 5 detail plates.",
        body: "Macro close-ups and unoccluded angles stream live onto the canvas — switch projects freely while renders finish in the background.",
        tags: ["8/8 Gates", "Auto 5-Plate Render", "Background Threads"],
      },
      {
        id: "sign-off",
        label: "Sign-Off",
        accent: "#0f7b4f",
        scroll: 1.25,
        linger: 0.42,
        eyebrow: "05 · Original Compare",
        title: "Inspect every render against your original photo.",
        body: "Toggle Original Compare on any fabric weave, neckline, or back closure, then finalize all 5 plates in one click.",
        tags: ["Side-by-Side Compare", "1-Click Finalize", "Human Sign-Off"],
      },
      {
        id: "handoff",
        label: "Handoff",
        accent: "#111214",
        scroll: 1.55,
        linger: 0.35,
        eyebrow: "06 · Zero-JSON Handoff",
        title: "Export one 8-plate ZIP & offline visual gallery.",
        body: "Pattern makers and 3D studios open grouped macros, angles, and original photos in any browser — zero cryptic JSON.",
        tags: ["8-Plate ZIP", "Offline gallery.html", "3D & Pattern Ready"],
        cta: {
          primary: { label: "Open workspace", href: "/app" },
          secondary: { label: "Watch full lifecycle", href: "#full-lifecycle" },
        },
      },
    ],
  },
  "zh-CN": {
    hint: "向下滚动穿梭全流程",
    scenes: [
      {
        id: "intake",
        label: "正背视图",
        accent: "#d9381e",
        scroll: 1.35,
        linger: 0.35,
        eyebrow: "面向服装设计师与版师",
        title: "打版之前，先核准每一处成衣细节。",
        body: "缺少背面参考图时，卡片内直接呈现三条清晰路径：上传背面、AI 生成背面或调整范围设置。",
        tags: ["上传背面", "AI 生成背面", "范围设置"],
      },
      {
        id: "swatches",
        label: "视觉面料",
        accent: "#2563eb",
        scroll: 1.25,
        linger: 0.38,
        eyebrow: "02 · 视觉面料与提示",
        title: "大块触感面料卡，搭配克制的 AI 提示。",
        body: "移除繁杂参数与克重滑块。高置信选项以柔和蓝框轻标，AI 负责提示，设计师掌控决定。",
        tags: ["视觉面料卡", "高置信蓝框", "零参数表"],
      },
      {
        id: "flow-fork",
        label: "心流与分支",
        accent: "#7c3aed",
        scroll: 1.55,
        linger: 0.35,
        eyebrow: "03 · 覆写与并行分支",
        title: "默认单线程心流，随时可开并行方向。",
        body: "改选任意细节保留幽灵对照轨迹，也可一键派生「方向 B」并在后台并行推进，不打断当前思路。",
        tags: ["幽灵覆写对照", "可选方向 B", "心流优先"],
      },
      {
        id: "batch-auto",
        label: "自动 5 图",
        accent: "#ea580c",
        scroll: 1.35,
        linger: 0.38,
        eyebrow: "04 · 自动 5 图批量生成",
        title: "锁完第 8 项基码，自动串联 5 张细节图。",
        body: "微距材质特写与无遮挡视角实时回传画布，生成期间可自由切换其他款并行工作。",
        tags: ["8/8 工艺核验", "自动 5 图", "后台并行渲染"],
      },
      {
        id: "sign-off",
        label: "原图对比",
        accent: "#0f7b4f",
        scroll: 1.25,
        linger: 0.42,
        eyebrow: "05 · 原图对比定稿",
        title: "每张细节图逐张对照原始参考图。",
        body: "随时切换「原图对比」核验肌理、领口与后背开合结构，确认无误后一键全部定稿。",
        tags: ["左右原图对比", "一键全套定稿", "设计师签核"],
      },
      {
        id: "handoff",
        label: "图集交付",
        accent: "#111214",
        scroll: 1.55,
        linger: 0.35,
        eyebrow: "06 · 无 JSON 交付包",
        title: "导出 8 图交付 ZIP 与离线可视化图集。",
        body: "版师与 3D 工作室在任意浏览器直接打开分组微距、多视角与原图，无需阅读晦涩 JSON。",
        tags: ["8 图 ZIP", "离线 gallery.html", "直交版师与 3D"],
        cta: {
          primary: { label: "进入工作台", href: "/app" },
          secondary: { label: "观看完整全生命周期", href: "#full-lifecycle" },
        },
      },
    ],
  },
};

const MEDIA_SECTIONS = [
  { still: "/scroll-world/scene1.jpg", clip: "/scroll-world/scene1.mp4", clipMobile: "/scroll-world/scene1-m.mp4" },
  { still: "/scroll-world/scene2.jpg", clip: "/scroll-world/scene2.mp4", clipMobile: "/scroll-world/scene2-m.mp4" },
  { still: "/scroll-world/scene3.jpg", clip: "/scroll-world/scene3.mp4", clipMobile: "/scroll-world/scene3-m.mp4" },
  { still: "/scroll-world/scene4.jpg", clip: "/scroll-world/scene4.mp4", clipMobile: "/scroll-world/scene4-m.mp4" },
  { still: "/scroll-world/scene5.jpg", clip: "/scroll-world/scene5.mp4", clipMobile: "/scroll-world/scene5-m.mp4" },
  { still: "/scroll-world/scene6.jpg", clip: "/scroll-world/scene6.mp4", clipMobile: "/scroll-world/scene6-m.mp4" },
];

const CONNECTORS_DESKTOP = [
  "/scroll-world/conn1.mp4",
  "/scroll-world/conn2.mp4",
  "/scroll-world/conn3.mp4",
  "/scroll-world/conn4.mp4",
  "/scroll-world/conn5.mp4",
];

const CONNECTORS_MOBILE = [
  "/scroll-world/conn1-m.mp4",
  "/scroll-world/conn2-m.mp4",
  "/scroll-world/conn3-m.mp4",
  "/scroll-world/conn4-m.mp4",
  "/scroll-world/conn5-m.mp4",
];

const DEFAULT_FULL_CHAPTERS = [
  { full_start_s: 0.0 },
  { full_start_s: 5.8 },
  { full_start_s: 9.975 },
  { full_start_s: 19.309 },
  { full_start_s: 24.605 },
  { full_start_s: 27.822 },
];

function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

async function loadFullChapters() {
  try {
    const resp = await fetch("/scroll-chapters.json", { cache: "no-cache" });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data.chapters) && data.chapters.length === 6) {
        return data.chapters;
      }
    }
  } catch {
    // Fall back to embedded exact chapter timestamps
  }
  return DEFAULT_FULL_CHAPTERS;
}

export function updateScrollWorldLocale(locale) {
  const pack = SCENE_COPY[locale === "zh-CN" ? "zh-CN" : "en"];
  const world = document.getElementById("world");
  if (!world) return;

  const hintSpan = world.querySelector(".sw-hint span");
  if (hintSpan) hintSpan.textContent = pack.hint;

  const navBtns = world.querySelectorAll(".sw-nav__item");
  const routeLabels = world.querySelectorAll(".sw-route__label");
  const copyCards = world.querySelectorAll(".sw-copy");

  pack.scenes.forEach((s, i) => {
    if (navBtns[i]) navBtns[i].textContent = s.label;
    if (routeLabels[i]) routeLabels[i].textContent = s.label;
    const card = copyCards[i];
    if (!card) return;
    const eyebrow = card.querySelector(".sw-copy__eyebrow");
    const title = card.querySelector(".sw-copy__title");
    const body = card.querySelector(".sw-copy__body");
    const tagsUl = card.querySelector(".sw-copy__tags");
    if (eyebrow) eyebrow.textContent = s.eyebrow;
    if (title) title.textContent = s.title;
    if (body) body.textContent = s.body;
    if (tagsUl && Array.isArray(s.tags)) {
      const items = tagsUl.querySelectorAll("li");
      s.tags.forEach((t, j) => {
        if (items[j]) items[j].textContent = t;
      });
    }
    if (s.cta) {
      const primary = card.querySelector(".sw-btn--primary");
      const secondary = card.querySelector(".sw-btn--ghost");
      if (primary) primary.textContent = s.cta.primary.label;
      if (secondary) secondary.textContent = s.cta.secondary.label;
    }
  });
}

export async function initScrollWorld(initialLocale = "en") {
  const world = document.getElementById("world");
  const afterWorld = document.getElementById("sw-after-world");
  const fullVideo = document.getElementById("full-lifecycle-video");
  const fullJumpBtns = Array.from(document.querySelectorAll("[data-full-chapter]"));

  const pack = SCENE_COPY[initialLocale === "zh-CN" ? "zh-CN" : "en"];

  if (world && typeof window.mountScrollWorld === "function") {
    const sections = pack.scenes.map((s, i) => ({
      ...s,
      ...MEDIA_SECTIONS[i],
    }));

    window.mountScrollWorld(world, {
      brand: null,
      cta: null,
      nav: true,
      atmosphere: true,
      hint: pack.hint,
      diveScroll: 1.35,
      connScroll: 0.65,
      crossfade: 0.12,
      sections,
      connectors: CONNECTORS_DESKTOP,
      connectorsMobile: CONNECTORS_MOBILE,
    });

    // Fade fixed Scroll-World chrome cleanly once the user scrolls into #full-lifecycle below
    const syncCurtainState = () => {
      if (!afterWorld) return;
      const rect = afterWorld.getBoundingClientRect();
      const past = rect.top <= window.innerHeight * 0.35;
      world.classList.toggle("is-past-world", past);
    };
    window.addEventListener("scroll", syncCurtainState, { passive: true });
    window.addEventListener("resize", syncCurtainState, { passive: true });
    syncCurtainState();
  }

  // Wire Detailed FULL Lifecycle chapter jump timestamps
  const fullChapters = await loadFullChapters();
  fullJumpBtns.forEach((btn, idx) => {
    const ch = fullChapters[idx];
    if (!ch) return;
    const timeEl = btn.querySelector("[data-full-time]");
    if (timeEl) timeEl.textContent = formatClock(ch.full_start_s);
    btn.addEventListener("click", () => {
      if (!fullVideo) return;
      fullVideo.currentTime = ch.full_start_s;
      fullVideo.play().catch(() => {});
      fullJumpBtns.forEach((b, i) => b.classList.toggle("is-active", i === idx));
    });
  });

  if (fullVideo) {
    fullVideo.addEventListener("timeupdate", () => {
      const t = fullVideo.currentTime || 0;
      let activeIdx = 0;
      for (let i = 0; i < fullChapters.length; i++) {
        if (t >= fullChapters[i].full_start_s - 0.15) activeIdx = i;
      }
      fullJumpBtns.forEach((b, i) => b.classList.toggle("is-active", i === activeIdx));
    });
  }

  // Deterministic runtime inspection hook for automated verification
  window.__ATELIER_SCROLL_WORLD__ = {
    getState: () => {
      const navItems = Array.from(document.querySelectorAll("#world .sw-nav__item"));
      const activeIndex = Math.max(
        0,
        navItems.findIndex((el) => el.classList.contains("is-active")),
      );
      const scenes = Array.from(document.querySelectorAll("#world .sw-scene"));
      const videos = Array.from(document.querySelectorAll("#world .sw-scene__video"));
      const visibleScene = scenes.find((s) => Number(s.style.opacity || 0) > 0.5) || scenes[0];
      const activeVideo = visibleScene ? visibleScene.querySelector("video") : null;
      return {
        engine: "oso95/scroll-world",
        activeIndex,
        activeStep: activeIndex + 1,
        chapterCount: 6,
        segmentCount: scenes.length,
        loadedBlobClips: videos.length,
        activeVideoReady: Boolean(activeVideo && activeVideo.readyState >= 2),
        activeVideoTime: Number((activeVideo?.currentTime || 0).toFixed(3)),
        inAfterWorld: Boolean(world?.classList.contains("is-past-world")),
        scrollY: Math.round(window.scrollY || 0),
      };
    },
  };
}
