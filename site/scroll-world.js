// GitHub Scroll-World video playback engine for Atelier Gate (/)
// Smoothly scrubs the dense-keyframe English workflow video as the user scrolls
// through the 6 lifecycle chapters, with instant click-to-jump and Play/Pause fallback.

const DEFAULT_CHAPTERS = [
  { id: "intake_3path", index: 1, scroll_start_s: 0.0, scroll_end_s: 4.5, full_start_s: 0.0, full_end_s: 7.0 },
  { id: "visual_hints", index: 2, scroll_start_s: 4.5, scroll_end_s: 8.8, full_start_s: 7.0, full_end_s: 13.6 },
  { id: "override_fork", index: 3, scroll_start_s: 8.8, scroll_end_s: 13.8, full_start_s: 13.6, full_end_s: 21.4 },
  { id: "batch_auto", index: 4, scroll_start_s: 13.8, scroll_end_s: 18.2, full_start_s: 21.4, full_end_s: 28.2 },
  { id: "compare_lock", index: 5, scroll_start_s: 18.2, scroll_end_s: 23.0, full_start_s: 28.2, full_end_s: 35.6 },
  { id: "handoff_gallery", index: 6, scroll_start_s: 23.0, scroll_end_s: 28.5, full_start_s: 35.6, full_end_s: 44.0 },
];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

async function loadChapters() {
  try {
    const resp = await fetch("/scroll-chapters.json", { cache: "no-cache" });
    if (!resp.ok) return DEFAULT_CHAPTERS;
    const data = await resp.json();
    if (Array.isArray(data.chapters) && data.chapters.length === 6) {
      return data.chapters;
    }
  } catch {
    // Fallback to built-in default chapter map
  }
  return DEFAULT_CHAPTERS;
}

export async function initScrollWorld() {
  const section = document.getElementById("scroll-world");
  const video = document.getElementById("scroll-world-video");
  const spineFill = document.getElementById("sw-spine-fill");
  const stepCounter = document.getElementById("sw-step-counter");
  const modeBtn = document.getElementById("sw-mode-toggle");
  const modeLabel = document.getElementById("sw-mode-label");
  const stepEls = Array.from(document.querySelectorAll("[data-sw-step]"));
  const scrubSegs = Array.from(document.querySelectorAll("[data-sw-seg]"));

  const fullVideo = document.getElementById("full-lifecycle-video");
  const fullJumpBtns = Array.from(document.querySelectorAll("[data-full-chapter]"));

  const chapters = await loadChapters();
  const reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  );

  // Wire Full-Lifecycle chapter jump buttons with real timestamps
  fullJumpBtns.forEach((btn, idx) => {
    const ch = chapters[idx];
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
      for (let i = 0; i < chapters.length; i++) {
        if (t >= chapters[i].full_start_s - 0.15) activeIdx = i;
      }
      fullJumpBtns.forEach((b, i) => b.classList.toggle("is-active", i === activeIdx));
    });
  }

  if (!section || !video || stepEls.length === 0) return;

  let isAutoPlaying = false;
  let targetTime = 0;
  let renderedTime = 0;
  let videoReady = false;
  let rafId = 0;
  let activeIndex = 0;

  function getDuration() {
    if (Number.isFinite(video.duration) && video.duration > 0.5) {
      return video.duration;
    }
    return chapters[chapters.length - 1]?.scroll_end_s || 28.0;
  }

  function updateChapterUI(idx, chapterLocalProgress, globalProgress) {
    activeIndex = idx;
    stepEls.forEach((el, i) => {
      el.classList.toggle("is-active", i === idx);
      el.classList.toggle("is-passed", i < idx);
    });
    scrubSegs.forEach((seg, i) => {
      const fill = seg.querySelector(".sw-seg-fill");
      seg.classList.toggle("is-active", i === idx);
      if (fill) {
        const pct = i < idx ? 100 : i === idx ? Math.round(chapterLocalProgress * 100) : 0;
        fill.style.width = `${clamp(pct, 0, 100)}%`;
      }
    });
    if (spineFill) {
      spineFill.style.height = `${Math.round(clamp(globalProgress, 0, 1) * 100)}%`;
    }
    if (stepCounter) {
      stepCounter.textContent = `0${idx + 1} / 0${chapters.length}`;
    }
    section.setAttribute("data-sw-active-step", String(idx + 1));
    section.setAttribute("data-sw-progress", globalProgress.toFixed(3));
  }

  function computeScrollState() {
    const rect = section.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const scrollable = Math.max(1, rect.height - vh * 0.72);
    const scrolled = clamp(-rect.top + vh * 0.12, 0, scrollable);
    const globalProgress = clamp(scrolled / scrollable, 0, 1);

    // Map scroll position piecewise across the 6 chapters so each card aligns
    // cleanly with its exact video segment timestamps.
    const scaled = globalProgress * chapters.length;
    const idx = clamp(Math.floor(scaled), 0, chapters.length - 1);
    const localProgress = clamp(scaled - idx, 0, 1);
    const ch = chapters[idx];
    const dur = getDuration();
    const cStart = clamp(ch.scroll_start_s, 0, dur);
    const cEnd = clamp(ch.scroll_end_s, cStart, dur);
    const desiredTime = cStart + (cEnd - cStart) * localProgress;
    return { idx, localProgress, globalProgress, desiredTime };
  }

  function syncModeButton() {
    if (!modeBtn) return;
    modeBtn.setAttribute("aria-pressed", isAutoPlaying ? "true" : "false");
    modeBtn.classList.toggle("is-playing", isAutoPlaying);
    if (modeLabel) {
      const playingText = modeBtn.getAttribute("data-label-playing") || "Playing";
      const scrubText = modeBtn.getAttribute("data-label-scrub") || "Scroll-synced";
      modeLabel.textContent = isAutoPlaying ? playingText : scrubText;
    }
  }

  function tick() {
    rafId = 0;
    if (isAutoPlaying) {
      const t = video.currentTime || 0;
      const dur = getDuration();
      let idx = 0;
      for (let i = 0; i < chapters.length; i++) {
        if (t >= chapters[i].scroll_start_s - 0.1) idx = i;
      }
      const ch = chapters[idx];
      const span = Math.max(0.1, ch.scroll_end_s - ch.scroll_start_s);
      const localP = clamp((t - ch.scroll_start_s) / span, 0, 1);
      updateChapterUI(idx, localP, clamp(t / dur, 0, 1));
      if (!video.paused) {
        rafId = window.requestAnimationFrame(tick);
      }
      return;
    }

    if (videoReady && !reducedMotion) {
      const diff = targetTime - renderedTime;
      if (Math.abs(diff) > 0.015) {
        renderedTime += diff * 0.24;
        if (Math.abs(video.currentTime - renderedTime) > 0.02 && !video.seeking) {
          try {
            video.currentTime = clamp(renderedTime, 0, Math.max(0, getDuration() - 0.03));
          } catch {
            // Ignore seek before metadata decode
          }
        }
        rafId = window.requestAnimationFrame(tick);
      } else if (Math.abs(video.currentTime - targetTime) > 0.04 && !video.seeking) {
        renderedTime = targetTime;
        try {
          video.currentTime = clamp(targetTime, 0, Math.max(0, getDuration() - 0.03));
        } catch {
          // Ignore seek errors
        }
      }
    }
  }

  function handleScroll() {
    if (isAutoPlaying) return;
    const state = computeScrollState();
    targetTime = state.desiredTime;
    updateChapterUI(state.idx, state.localProgress, state.globalProgress);
    if (!rafId && videoReady && !reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  // Click any step card or chapter segment bar to jump smoothly
  function jumpToChapter(idx) {
    const ch = chapters[idx];
    if (!ch) return;
    if (isAutoPlaying) {
      video.currentTime = ch.scroll_start_s;
      video.play().catch(() => {});
      updateChapterUI(idx, 0, idx / chapters.length);
      return;
    }
    const targetCard = stepEls[idx];
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    }
    targetTime = ch.scroll_start_s + 0.15;
    renderedTime = targetTime;
    if (videoReady) {
      try {
        video.currentTime = targetTime;
      } catch {}
    }
    updateChapterUI(idx, 0.05, idx / chapters.length);
  }

  stepEls.forEach((el, idx) => {
    el.addEventListener("click", () => jumpToChapter(idx));
  });
  scrubSegs.forEach((seg, idx) => {
    seg.addEventListener("click", () => jumpToChapter(idx));
  });

  if (modeBtn) {
    modeBtn.addEventListener("click", () => {
      if (isAutoPlaying) {
        isAutoPlaying = false;
        video.pause();
        syncModeButton();
        handleScroll();
      } else {
        isAutoPlaying = true;
        video.loop = true;
        video.play().catch(() => {
          isAutoPlaying = false;
          syncModeButton();
        });
        syncModeButton();
        if (!rafId) rafId = window.requestAnimationFrame(tick);
      }
    });
  }

  const markVideoReady = () => {
    videoReady = true;
    video.pause();
    const state = computeScrollState();
    targetTime = state.desiredTime;
    renderedTime = state.desiredTime;
    try {
      video.currentTime = clamp(state.desiredTime, 0, Math.max(0, getDuration() - 0.03));
    } catch {}
    updateChapterUI(state.idx, state.localProgress, state.globalProgress);
  };

  video.addEventListener("seeked", () => {
    if (isAutoPlaying || reducedMotion || !videoReady) return;
    const clampedTarget = clamp(targetTime, 0, Math.max(0, getDuration() - 0.03));
    if (Math.abs((video.currentTime || 0) - clampedTarget) > 0.06) {
      try {
        video.currentTime = clampedTarget;
      } catch {}
    }
  });

  if (video.readyState >= 2) {
    markVideoReady();
  } else {
    video.addEventListener("loadeddata", markVideoReady, { once: true });
    video.addEventListener("loadedmetadata", markVideoReady, { once: true });
    video.addEventListener("canplay", markVideoReady, { once: true });
  }

  window.addEventListener("scroll", handleScroll, { passive: true });
  window.addEventListener("resize", handleScroll, { passive: true });
  syncModeButton();
  handleScroll();

  // Expose deterministic inspection hook for automated verification
  window.__ATELIER_SCROLL_WORLD__ = {
    getState: () => ({
      activeIndex,
      activeStep: activeIndex + 1,
      chapterCount: chapters.length,
      isAutoPlaying,
      videoReady,
      currentTime: Number((video.currentTime || 0).toFixed(3)),
      targetTime: Number(targetTime.toFixed(3)),
      duration: Number(getDuration().toFixed(3)),
    }),
    jumpToChapter,
  };
}
