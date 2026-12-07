const RELEASES = [
  {
    id: "v7",
    group: "latest",
    timestamp: "Dec 7, 2026 · 15:58",
    duration: "74.0s",
    size: "7.8 MB",
    resolution: "1440×900",
    title: "Zero-text visual workbench",
    video: "/videos/atelier-gate-v7-zero-text-workbench.mp4",
    poster: "/posters/v7.jpg",
    filename: "atelier-gate-v7-zero-text-workbench.mp4",
    summary:
      "Completes all eight garment verification gates and exports a verified handoff pack using pure clicks, photo pins, and pixel eyedropper sampling with zero keyboard typing.",
    changes: [
      "Tidy two-capsule top bar with New project, AI image render, and Luna Decisions quick controls.",
      "Direct on-photo pin placement and click-to-sample pixel RGB and Hex color eyedropper.",
      "Expanded visual pickers covering 10 fabric swatches, 10 neckline SVGs, 5 sleeve lengths by 6 cuts by 5 cuffs, 8 garment lengths, and 8 closure icons.",
      "Redesigned 1080px image-first Luna Review modal switching cleanly between Front, Back, and rasterized DXF views.",
      "Zero-typing completion to 8/8 passed gates and live offline gallery and ZIP handoff verification.",
    ],
  },
  {
    id: "v6",
    group: "mid",
    timestamp: "Dec 7, 2026 · 14:50",
    duration: "44.0s",
    size: "5.1 MB",
    resolution: "1440×900",
    title: "Blank projects, DXF vision, and zero-context handoff",
    video: "/videos/atelier-gate-v6-newproject-dxf-handoff.mp4",
    poster: "/posters/v6.jpg",
    filename: "atelier-gate-v6-newproject-dxf-handoff.mp4",
    summary:
      "Introduces custom blank projects where designers drop local photos and CLO3D DXF patterns directly onto the canvas for multimodal review and standalone ZIP delivery.",
    changes: [
      "New blank project flow starting at 0/8 gates with drag-and-drop intake for local images and DXF pattern files.",
      "Uniform-step DXF parser and PNG rasterizer sending Front, Back, and 2D pattern images together to Luna Decisions.",
      "Click-to-expand Luna Decisions multimodal review modal with live natural-language revisions and jump-to-canvas links.",
      "Zero-Context Handoff Pack generator producing a downloadable ZIP archive, plain-language WORKER_BRIEF.md, and single-file offline HTML gallery.",
    ],
  },
  {
    id: "v5",
    group: "mid",
    timestamp: "Dec 7, 2026 · 14:06",
    duration: "52.0s",
    size: "6.0 MB",
    resolution: "1440×900",
    title: "Single-engine multimodal Luna Decisions and eight gates",
    video: "/videos/atelier-gate-v5-luna-8gates.mp4",
    poster: "/posters/v5.jpg",
    filename: "atelier-gate-v5-luna-8gates.mp4",
    summary:
      "Unifies gate evaluation on native multimodal Luna Decisions backed by 36 verified CLO3D production garments and 16 pre-saved interactive cards.",
    changes: [
      "Removed dual-engine toggle in favor of native multimodal Luna Decisions over /v1/decisions with per-call USD cost telemetry.",
      "Added real CLO3D dataset presets (FUZ0473C4MM and SYA0942L9AB) plus live visual detection for tucked hem occlusion and sheer fabric splicing.",
      "Appended three empirical fixed buckets for base color calibration, hem occlusion ownership, and multi-fabric splicing zones.",
      "Promoted sleeve, armhole, and shoulder structure to Gate 8 so all eight converged gates reach 100% independently.",
    ],
  },
  {
    id: "v4",
    group: "mid",
    timestamp: "Dec 7, 2026 · 13:17",
    duration: "79.0s",
    size: "6.9 MB",
    resolution: "1440×900",
    title: "Manual ABCE image presets with strict zero auto-firing",
    video: "/videos/atelier-gate-v4-abce-manual.mp4",
    poster: "/posters/v4.jpg",
    filename: "atelier-gate-v4-abce-manual.mp4",
    summary:
      "Replaces implicit image prompts with 16 structured manual visual sign-off presets grouped across missing views, composite edits, macro details, and final delivery.",
    changes: [
      "Contextual hints appear only when a missing back view blocks progress or when all specs are complete for final sign-off.",
      "16 manual presets across four ABCE groups (US-01 through US-12 and US-17 through US-20) with strictly zero automatic image calls.",
      "One-click approve and backfill replaces a missing back photo directly inside the View Pair card and clears the blocker.",
      "Standalone US-20 external review sheet export and zero-overlap six-card canvas geometry.",
    ],
  },
  {
    id: "v3",
    group: "early",
    timestamp: "Dec 7, 2026 · 12:57",
    duration: "70.5s",
    size: "5.9 MB",
    resolution: "1440×900",
    title: "Visual part sign-off before drafting",
    video: "/videos/atelier-gate-v3-image-approval.mp4",
    poster: "/posters/v3.jpg",
    filename: "atelier-gate-v3-image-approval.mp4",
    summary:
      "Adds an in-canvas visual approval stage powered by Pi Codex OAuth so designers inspect and explicitly sign off generated renders before locking DesignSpec export.",
    changes: [
      "Four-step header progress flow across Reference Input, Detail Screening, Visual Sign-Off, and Handoff Export.",
      "In-canvas 1024×1536 text-free garment approval rendering with qualitative revision notes and side-by-side reference comparison.",
      "Cryptographic SHA-256 sign-off receipt embedded directly inside the exported DesignSpec JSON.",
      "Explicit human approval unlocks the green Pattern-Ready seal and basting-thread canvas connections.",
    ],
  },
  {
    id: "v2",
    group: "early",
    timestamp: "Dec 7, 2026 · 12:36",
    duration: "37.5s",
    size: "3.9 MB",
    resolution: "1440×900",
    title: "Converged twelve-card drawer and adaptive mobile tray",
    video: "/videos/atelier-gate-v2-features.mp4",
    poster: "/posters/v2.jpg",
    filename: "atelier-gate-v2-features.mp4",
    summary:
      "Expands pre-saved garment cards through multi-pass preset convergence and introduces a responsive builder tray for desktop and phone screens.",
    changes: [
      "Desktop default-hidden Builder Tray with on-demand toggle while mobile viewports open directly with tactile swatches.",
      "Four new specialist cards for sleeve armhole ease, strap support, corset boning, and waist ruching pleats.",
      "Five real multi-category garment presets with Front, Back, and Technical Flat stage switching.",
      "Natural-language routing spawning matching specialist cards directly on the infinite canvas with live SVG morphs.",
    ],
  },
  {
    id: "v1",
    group: "early",
    timestamp: "Dec 7, 2026 · 12:25",
    duration: "27.7s",
    size: "3.4 MB",
    resolution: "1440×900",
    title: "Infinite garment canvas and live gate routing",
    video: "/videos/atelier-gate-motion.mp4",
    poster: "/posters/v1.jpg",
    filename: "atelier-gate-motion.mp4",
    summary:
      "Establishes the spatial infinite canvas, animated basting-thread connectors, pre-saved visual screening cards, and live sub-second gate evaluation.",
    changes: [
      "Pannable and zoomable infinite canvas with animated basting-stitch edges linking garment inputs to verification cards.",
      "Real-time visual gate progress across garment views, fabric handfeel, neckline trim, silhouette, back closure, and size base.",
      "Low-text tactile controls using segmented toggles, continuous sliders, and visual swatches instead of long forms.",
      "Pure-code Playwright motion verification harness tracking continuous UI transitions.",
    ],
  },
];

const header = document.getElementById("site-header");
const heroVideo = document.getElementById("hero-video");
const heroVer = document.getElementById("hero-ver");
const heroTitle = document.getElementById("hero-title");
const heroSpecs = document.getElementById("hero-specs");
const heroTabs = document.getElementById("hero-version-tabs");
const releaseList = document.getElementById("release-list");
const filterRail = document.getElementById("changelog-filter");

if (header && !header.classList.contains("is-solid")) {
  const updateHeaderScroll = () => {
    header.classList.toggle("is-scrolled", window.scrollY > 18);
  };
  window.addEventListener("scroll", updateHeaderScroll, { passive: true });
  updateHeaderScroll();
}

function pauseOtherVideos(activeEl) {
  document.querySelectorAll("video").forEach((vid) => {
    if (vid !== activeEl && !vid.paused) {
      vid.pause();
    }
  });
}

if (heroVideo) {
  heroVideo.addEventListener("play", () => pauseOtherVideos(heroVideo));
}

function selectHeroRelease(releaseId) {
  const item = RELEASES.find((r) => r.id === releaseId) || RELEASES[0];
  if (!item || !heroVideo) return;

  heroVideo.pause();
  heroVideo.poster = item.poster;
  heroVideo.src = item.video;
  heroVideo.load();

  if (heroVer) heroVer.textContent = item.id;
  if (heroTitle) heroTitle.textContent = item.title;
  if (heroSpecs) {
    heroSpecs.textContent = `${item.resolution} · ${item.duration}`;
  }

  heroTabs?.querySelectorAll(".seg-item").forEach((btn) => {
    const selected = btn.getAttribute("data-release") === item.id;
    btn.setAttribute("aria-selected", selected ? "true" : "false");
  });
}

function renderHeroTabs() {
  if (!heroTabs) return;
  heroTabs.innerHTML = "";
  RELEASES.forEach((rel, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.role = "tab";
    btn.className = "seg-item tabular-nums";
    btn.setAttribute("data-release", rel.id);
    btn.setAttribute("aria-selected", idx === 0 ? "true" : "false");
    btn.textContent = rel.id;
    btn.addEventListener("click", () => selectHeroRelease(rel.id));
    heroTabs.appendChild(btn);
  });
}

function renderChangelog(filterKey) {
  if (!releaseList) return;
  releaseList.innerHTML = "";

  const filtered =
    filterKey === "all"
      ? RELEASES
      : RELEASES.filter((item) => item.group === filterKey);

  filtered.forEach((item) => {
    const article = document.createElement("article");
    article.className = "release-entry";
    article.id = `release-${item.id}`;

    const bulletsHtml = item.changes
      .map((line) => `<li>${line}</li>`)
      .join("");

    article.innerHTML = `
      <div class="release-video-col">
        <div class="release-video-wrap">
          <video
            controls
            playsinline
            preload="none"
            poster="${item.poster}"
            src="${item.video}"
          ></video>
        </div>
        <div class="release-video-foot">
          <span class="tabular-nums">${item.resolution} · ${item.duration} · ${item.size}</span>
          <a class="text-link" href="${item.video}" download="${item.filename}">Download MP4</a>
        </div>
      </div>
      <div class="release-copy-col">
        <div class="release-meta-line tabular-nums">
          <span class="version-accent">${item.id}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${item.timestamp}</span>
        </div>
        <h3>${item.title}</h3>
        <p class="release-summary">${item.summary}</p>
        <ul class="release-bullets">
          ${bulletsHtml}
        </ul>
      </div>
    `;

    const videoEl = article.querySelector("video");
    if (videoEl) {
      videoEl.addEventListener("play", () => pauseOtherVideos(videoEl));
    }

    releaseList.appendChild(article);
  });
}

filterRail?.querySelectorAll(".seg-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.getAttribute("data-filter") || "all";
    filterRail.querySelectorAll(".seg-item").forEach((other) => {
      other.setAttribute("aria-selected", other === btn ? "true" : "false");
    });
    renderChangelog(key);
  });
});

renderHeroTabs();
renderChangelog("all");
