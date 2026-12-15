import { initSiteI18n, onLocaleChange, t } from "/i18n/core.js";

const RELEASES = [
  {
    id: "v9",
    group: "latest",
    duration: "40.9s",
    size: "12.1 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v9-en-full-lifecycle.mp4",
    poster: "/posters/v9-en-full.jpg",
    filename: "atelier-gate-v9-en-full-lifecycle.mp4",
    changeCount: 3,
  },
  {
    id: "v8",
    group: "mid",
    duration: "28.5s",
    size: "7.4 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v8-image-spec-set.mp4",
    poster: "/posters/v8.jpg",
    filename: "atelier-gate-v8-image-spec-set.mp4",
    changeCount: 3,
  },
  {
    id: "v7",
    group: "mid",
    duration: "74.0s",
    size: "7.8 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v7-zero-text-workbench.mp4",
    poster: "/posters/v7.jpg",
    filename: "atelier-gate-v7-zero-text-workbench.mp4",
    changeCount: 3,
  },
  {
    id: "v6",
    group: "mid",
    duration: "44.0s",
    size: "5.1 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v6-newproject-dxf-handoff.mp4",
    poster: "/posters/v6.jpg",
    filename: "atelier-gate-v6-newproject-dxf-handoff.mp4",
    changeCount: 3,
  },
  {
    id: "v5",
    group: "mid",
    duration: "52.0s",
    size: "6.0 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v5-luna-8gates.mp4",
    poster: "/posters/v5.jpg",
    filename: "atelier-gate-v5-luna-8gates.mp4",
    changeCount: 3,
  },
  {
    id: "v4",
    group: "mid",
    duration: "79.0s",
    size: "6.9 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v4-abce-manual.mp4",
    poster: "/posters/v4.jpg",
    filename: "atelier-gate-v4-abce-manual.mp4",
    changeCount: 3,
  },
  {
    id: "v3",
    group: "early",
    duration: "70.5s",
    size: "5.9 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v3-image-approval.mp4",
    poster: "/posters/v3.jpg",
    filename: "atelier-gate-v3-image-approval.mp4",
    changeCount: 3,
  },
  {
    id: "v2",
    group: "early",
    duration: "37.5s",
    size: "3.9 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-v2-features.mp4",
    poster: "/posters/v2.jpg",
    filename: "atelier-gate-v2-features.mp4",
    changeCount: 3,
  },
  {
    id: "v1",
    group: "early",
    duration: "27.7s",
    size: "3.4 MB",
    resolution: "1440×900",
    video: "/videos/atelier-gate-motion.mp4",
    poster: "/posters/v1.jpg",
    filename: "atelier-gate-motion.mp4",
    changeCount: 3,
  },
];

initSiteI18n("changelog");

const header = document.getElementById("site-header");
const heroVideo = document.getElementById("hero-video");
const heroVer = document.getElementById("hero-ver");
const heroTitle = document.getElementById("hero-title");
const heroSpecs = document.getElementById("hero-specs");
const heroTabs = document.getElementById("hero-version-tabs");
const releaseList = document.getElementById("release-list");
const filterRail = document.getElementById("changelog-filter");

let activeFilter = "all";
let activeHeroId = RELEASES[0].id;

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

function localizedRelease(item) {
  const changes = [];
  for (let i = 1; i <= item.changeCount; i++) {
    changes.push(t(`changelog.${item.id}.c${i}`));
  }
  return {
    ...item,
    timestamp: t(`changelog.${item.id}.timestamp`),
    title: t(`changelog.${item.id}.title`),
    summary: t(`changelog.${item.id}.summary`),
    changes,
  };
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function selectHeroRelease(releaseId) {
  activeHeroId = releaseId;
  const raw = RELEASES.find((r) => r.id === releaseId) || RELEASES[0];
  if (!raw || !heroVideo) return;
  const item = localizedRelease(raw);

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
  activeFilter = filterKey;
  if (!releaseList) return;
  releaseList.innerHTML = "";

  const filtered =
    filterKey === "all"
      ? RELEASES
      : RELEASES.filter((item) => item.group === filterKey);

  const downloadLabel = escapeHtml(t("changelog.downloadMp4"));

  filtered.forEach((raw) => {
    const item = localizedRelease(raw);
    const article = document.createElement("article");
    article.className = "release-entry";
    article.id = `release-${item.id}`;

    const bulletsHtml = item.changes
      .map((line) => `<li>${escapeHtml(line)}</li>`)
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
          <span class="tabular-nums">${item.duration}</span>
          <a class="text-link" href="${item.video}" download="${item.filename}">${downloadLabel}</a>
        </div>
      </div>
      <div class="release-copy-col">
        <div class="release-meta-line tabular-nums">
          <span class="version-accent">${item.id}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${escapeHtml(item.timestamp)}</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <p class="release-summary">${escapeHtml(item.summary)}</p>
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

onLocaleChange(() => {
  if (heroTitle && activeHeroId) {
    const raw = RELEASES.find((r) => r.id === activeHeroId);
    if (raw) heroTitle.textContent = t(`changelog.${raw.id}.title`);
  }
  renderChangelog(activeFilter);
});

renderHeroTabs();
renderChangelog("all");
