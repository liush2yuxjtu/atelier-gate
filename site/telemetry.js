const ENDPOINT = "/api/telemetry/ingest";
const VISITOR_KEY = "ag_visitor_id";
const SESSION_KEY = "ag_session_id";
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const MARKETING_PAGES = new Set(["/", "/changelog", "/compare", "/blog"]);
const MILESTONES = [25, 50, 75, 100];
const MAX_BATCH = 30;
const MAX_PENDING = 120;

let identity;
let pending = [];
let inFlight = [];
let timer;

function savedId(storageName, key) {
  const fresh = crypto.randomUUID();
  try {
    const storage = window[storageName];
    const existing = storage.getItem(key);
    if (existing && UUID.test(existing)) return existing;
    storage.setItem(key, fresh);
  } catch {
    // Storage can be unavailable in private or embedded contexts.
  }
  return fresh;
}

function getIdentity() {
  if (typeof window === "undefined" || !window.crypto?.randomUUID) return null;
  identity ??= {
    visitorId: savedId("localStorage", VISITOR_KEY),
    sessionId: savedId("sessionStorage", SESSION_KEY),
  };
  return identity;
}

/** @returns {Record<string, string>} */
export function getTelemetryHeaders() {
  const ids = getIdentity();
  return ids ? { "X-Atelier-Session-Id": ids.sessionId, "X-Atelier-Visitor-Id": ids.visitorId } : {};
}

const currentPage = () => location.pathname.replace(/\/+$/, "") || "/";

function entryMetadata() {
  const params = new URLSearchParams(location.search);
  const campaign = (key) => {
    const value = params.get(key);
    return value && /^[\w-]{1,64}$/.test(value) ? value : null;
  };
  const origin = /^https?:\/\//.test(document.referrer) ? new URL(document.referrer).origin : null;
  return {
    referrer: origin === location.origin ? null : origin,
    utmSource: campaign("utm_source"),
    utmMedium: campaign("utm_medium"),
    utmCampaign: campaign("utm_campaign"),
    deviceType: innerWidth < 760 ? "mobile" : innerWidth < 1024 ? "tablet" : "desktop",
    viewportW: innerWidth,
    viewportH: innerHeight,
    userAgent: navigator.userAgent,
  };
}

function schedule(delay) {
  if (timer || inFlight.length) return;
  timer = setTimeout(() => {
    timer = undefined;
    void flush();
  }, delay);
}

async function flush() {
  if (inFlight.length || !pending.length) return;
  inFlight = pending.splice(0, MAX_BATCH);
  let retry = false;
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events: inFlight }),
      keepalive: true,
      signal: AbortSignal.timeout(12_000),
    });
    retry = response.status === 429 || response.status >= 500;
  } catch {
    retry = true;
  } finally {
    if (retry) pending = [...inFlight, ...pending].slice(-MAX_PENDING);
    inFlight = [];
    if (pending.length) schedule(retry ? 10_000 : 500);
  }
}

function flushOnExit() {
  if (!inFlight.length && !pending.length) return;
  const events = [...inFlight, ...pending].slice(0, 50);
  const body = new Blob([JSON.stringify({ events })], { type: "text/plain;charset=UTF-8" });
  if (navigator.sendBeacon?.(ENDPOINT, body)) {
    pending.splice(0, events.length - inFlight.length);
  } else {
    void flush();
  }
}

/**
 * @param {string} eventName
 * @param {{ presetId?: string, projectId?: string, cardKind?: string, gateKey?: string }} [context]
 * @param {Record<string, string | number | boolean | undefined>} [properties]
 */
export function trackTelemetry(eventName, context = {}, properties = {}) {
  try {
    const ids = getIdentity();
    if (!ids) return;
    const isEntry = eventName === "site_page_view" || eventName === "app_session_start";
    pending.push({
      ...context,
      ...ids,
      eventName,
      eventUid: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      pagePath: currentPage(),
      properties,
      ...(isEntry ? entryMetadata() : {}),
    });
    if (pending.length > MAX_PENDING) pending.shift();
    schedule(500);
  } catch {
    // Telemetry must remain independent of workspace and marketing interactions.
  }
}

function startMarketingTelemetry() {
  trackTelemetry("site_page_view");

  const seenDepth = new Set();
  const recordScroll = () => {
    const scrollable = document.documentElement.scrollHeight - innerHeight;
    if (scrollable <= 0) return;
    const depth = (scrollY + 1) / scrollable * 100;
    for (const percent of MILESTONES) {
      if (depth >= percent && !seenDepth.has(percent)) {
        seenDepth.add(percent);
        trackTelemetry("site_scroll_depth", {}, { percent });
      }
    }
  };
  window.addEventListener("scroll", recordScroll, { passive: true });
  recordScroll();

  const playback = new WeakMap();
  const videoState = (video) => {
    const src = video.currentSrc || video.getAttribute("src") || "";
    if (!src) return null;
    const id = src.match(/\/atelier-gate-(v[2-7])-/)?.[1] ?? "v1";
    if (playback.get(video)?.src !== src) playback.set(video, { src, id, seen: new Set() });
    return playback.get(video);
  };
  document.addEventListener("play", (event) => {
    if (!(event.target instanceof HTMLVideoElement)) return;
    const state = videoState(event.target);
    if (state) trackTelemetry("site_video_play", {}, { video: state.id });
  }, true);
  const recordVideoProgress = (event) => {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || !Number.isFinite(video.duration) || !video.duration) return;
    const state = videoState(video);
    if (!state) return;
    const progress = event.type === "ended" ? 100 : video.currentTime / video.duration * 100;
    for (const percent of MILESTONES) {
      if (progress >= percent && !state.seen.has(percent)) {
        state.seen.add(percent);
        trackTelemetry("site_video_progress", {}, { video: state.id, percent });
      }
    }
  };
  document.addEventListener("timeupdate", recordVideoProgress, true);
  document.addEventListener("ended", recordVideoProgress, true);

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const filter = event.target.closest("button[data-filter]");
    if (filter && currentPage() === "/changelog") {
      trackTelemetry("site_changelog_filter", {}, { filter: filter.dataset.filter });
    }
    const link = event.target.closest("a[href='/app'], a.btn-primary[href]");
    if (link?.origin === location.origin) {
      trackTelemetry("site_cta_click", {}, { target: link.pathname });
    }
  }, true);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushOnExit);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushOnExit();
  });
  if (MARKETING_PAGES.has(currentPage())) startMarketingTelemetry();
}
