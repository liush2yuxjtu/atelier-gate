const ENDPOINT = "/api/telemetry/ingest";
const VISITOR_KEY = "ag_visitor_id";
const SESSION_KEY = "ag_session_id";
const DEV_CLAIM_KEY = "ag_dev_claim";
const DEV_COOKIE_NAME = "ag_dev";
const DEV_COOKIE_MAX_AGE = 31_536_000;
const PRODUCTION_HOSTS = new Set(["atelier-gate.vercel.app", "atelier.inkwellnote.com"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const AUTOMATED_UA = /HeadlessChrome|PhantomJS|Playwright|Puppeteer|Selenium|vercel-favicon|Googlebot|Bingbot|DuckDuckBot|RecordedFuture|Slurp|Baiduspider|YandexBot|AhrefsBot|SemrushBot|GPTBot|ClaudeBot|Bytespider/i;
const DEVELOPER_UA = /T3CodeBeta|Electron\//i;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const MARKETING_PAGES = new Set(["/", "/changelog", "/compare", "/blog"]);
const WORKSPACE_PRESETS = new Set([
  "draped-maxi",
  "ivory-corset",
  "clo-fuz0473",
  "clo-sya0942",
  "honey-halter",
  "pink-mermaid",
  "charcoal-knit",
]);
const MILESTONES = [25, 50, 75, 100];
const MAX_BATCH = 30;
const MAX_PENDING = 120;

let identity;
let pending = [];
let inFlight = [];
let timer;

function normalizedHost(hostname = typeof location === "undefined" ? "" : location.hostname) {
  return String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
}

export function isPreviewHost(hostname) {
  const host = normalizedHost(hostname);
  return Boolean(host) && host.endsWith(".vercel.app") && !PRODUCTION_HOSTS.has(host);
}

export function isLocalHost(hostname) {
  const host = normalizedHost(hostname);
  return LOCAL_HOSTS.has(host) || host.endsWith(".local");
}

export function isAutomatedBrowser() {
  if (typeof navigator === "undefined") return false;
  if (navigator.webdriver === true) return true;
  return AUTOMATED_UA.test(navigator.userAgent || "");
}

export function shouldSuppressTelemetry() {
  if (typeof window === "undefined") return true;
  return isPreviewHost() || isAutomatedBrowser();
}

function readCookie(name) {
  if (typeof document === "undefined" || !document.cookie) return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) return trimmed.slice(prefix.length);
  }
  return null;
}

function writeDevCookie(enabled) {
  if (typeof document === "undefined") return;
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  document.cookie = enabled
    ? `${DEV_COOKIE_NAME}=1; Path=/; Max-Age=${DEV_COOKIE_MAX_AGE}; SameSite=Lax${secure}`
    : `${DEV_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

/** @returns {{ claimed: boolean, manual: boolean, auto: boolean, mode: "manual" | "auto" | "none", reason: string | null }} */
export function getDeveloperClaim() {
  let manual = false;
  let manualReason = null;
  if (typeof window !== "undefined") {
    try {
      if (window.localStorage.getItem(DEV_CLAIM_KEY) === "1") {
        manual = true;
        manualReason = "storage";
      }
    } catch {
      // Storage can be unavailable in private or embedded contexts.
    }
    if (!manual && readCookie(DEV_COOKIE_NAME) === "1") {
      manual = true;
      manualReason = "cookie";
    }
  }
  const autoReason = isLocalHost() ? "localhost"
    : typeof navigator !== "undefined" && DEVELOPER_UA.test(navigator.userAgent || "") ? "t3code" : null;
  const auto = Boolean(autoReason);
  if (manual) return { claimed: true, manual: true, auto, mode: "manual", reason: manualReason };
  if (auto) return { claimed: true, manual: false, auto: true, mode: "auto", reason: autoReason };
  return { claimed: false, manual: false, auto: false, mode: "none", reason: null };
}

/** @param {boolean} enabled */
export function setDeveloperClaim(enabled) {
  const next = Boolean(enabled);
  if (typeof window !== "undefined") {
    try {
      if (next) window.localStorage.setItem(DEV_CLAIM_KEY, "1");
      else window.localStorage.removeItem(DEV_CLAIM_KEY);
    } catch {
      // Storage can be unavailable in private or embedded contexts.
    }
    writeDevCookie(next);
  }
  return getDeveloperClaim();
}

export function syncDeveloperClaimFromUrl() {
  if (typeof window === "undefined" || typeof location === "undefined") return getDeveloperClaim();
  try {
    const url = new URL(location.href);
    const raw = url.searchParams.get("dev") ?? url.searchParams.get("ag_dev");
    if (raw === "1" || raw === "true" || raw === "0" || raw === "false") {
      setDeveloperClaim(raw === "1" || raw === "true");
      url.searchParams.delete("dev");
      url.searchParams.delete("ag_dev");
      if (typeof history !== "undefined" && history.replaceState) {
        history.replaceState(history.state, "", url);
      }
    } else if (getDeveloperClaim().manual && readCookie(DEV_COOKIE_NAME) !== "1") {
      writeDevCookie(true);
    }
  } catch {
    // Ignore malformed URLs in embedded contexts.
  }
  return getDeveloperClaim();
}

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
  const claim = getDeveloperClaim();
  /** @type {Record<string, string>} */
  const headers = ids ? { "X-Atelier-Session-Id": ids.sessionId, "X-Atelier-Visitor-Id": ids.visitorId } : {};
  if (claim.claimed) headers["X-Atelier-Dev"] = "1";
  return headers;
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
    const headers = { "Content-Type": "application/json", ...getTelemetryHeaders() };
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers,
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
    if (shouldSuppressTelemetry()) return;
    const ids = getIdentity();
    if (!ids) return;
    const claim = getDeveloperClaim();
    const isEntry = eventName === "site_page_view" || eventName === "app_session_start";
    pending.push({
      ...context,
      ...ids,
      eventName,
      eventUid: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      pagePath: currentPage(),
      properties,
      ...(claim.claimed ? { developerClaim: true, trafficClass: "developer" } : {}),
      ...(isEntry ? entryMetadata() : {}),
    });
    if (pending.length > MAX_PENDING) pending.shift();
    if (isEntry) {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      void flush();
    } else {
      schedule(500);
    }
  } catch {
    // Telemetry must remain independent of workspace and marketing interactions.
  }
}

function startMarketingTelemetry() {
  if (shouldSuppressTelemetry()) return;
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
  const isPassiveAutoplay = (video) =>
    video.dataset.autoplayPreview === "true" && video.dataset.userInteracted !== "true";
  const markVideoInteracted = (event) => {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || video.dataset.autoplayPreview !== "true") return;
    if (event.type === "volumechange" && video.muted) return;
    if (video.dataset.userInteracted === "true") return;
    video.dataset.userInteracted = "true";
    const state = videoState(video);
    if (state && !video.paused) trackTelemetry("site_video_play", {}, { video: state.id });
  };
  document.addEventListener("pointerdown", markVideoInteracted, true);
  document.addEventListener("seeking", markVideoInteracted, true);
  document.addEventListener("volumechange", markVideoInteracted, true);
  document.addEventListener("play", (event) => {
    if (!(event.target instanceof HTMLVideoElement)) return;
    if (isPassiveAutoplay(event.target)) return;
    const state = videoState(event.target);
    if (state) trackTelemetry("site_video_play", {}, { video: state.id });
  }, true);
  const recordVideoProgress = (event) => {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || !Number.isFinite(video.duration) || !video.duration) return;
    if (isPassiveAutoplay(video)) return;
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
    const link = event.target.closest(
      "a[href='/app'], a[href^='/app?'], a.btn-primary[href], a.btn-secondary[href], a.cinema-caption-link[href]",
    );
    if (link?.origin === location.origin) {
      trackTelemetry("site_cta_click", {}, { target: link.pathname });
    }
  }, true);
}

export function startWorkspaceEarlyTelemetry() {
  if (typeof window === "undefined" || shouldSuppressTelemetry()) return false;
  if (window.__agAppSessionStarted) return false;
  window.__agAppSessionStarted = true;
  const requested = new URLSearchParams(location.search).get("preset");
  const presetId = requested && WORKSPACE_PRESETS.has(requested) ? requested : "draped-maxi";
  trackTelemetry("app_session_start", { presetId, projectId: presetId });
  return true;
}

if (typeof window !== "undefined") {
  syncDeveloperClaimFromUrl();
  window.addEventListener("pagehide", flushOnExit);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushOnExit();
  });
  if (MARKETING_PAGES.has(currentPage())) startMarketingTelemetry();
  else if (currentPage() === "/app") startWorkspaceEarlyTelemetry();
}
