import { commonMessages } from "./messages-common.js";

export const LOCALE_STORAGE_KEY = "atelier_gate_locale";
export const LOCALE_CHANGE_EVENT = "atelier:locale-change";
export const SUPPORTED_LOCALES = ["en", "zh-CN"];

const registry = {
  en: { ...commonMessages.en },
  "zh-CN": { ...commonMessages["zh-CN"] },
};

let currentLocale = "en";
let activePageKey = null;
let listenersBound = false;

export function normalizeLocale(input) {
  if (!input || typeof input !== "string") return null;
  const clean = input.trim().toLowerCase().replace(/_/g, "-");
  if (!clean) return null;
  if (clean === "zh" || clean.startsWith("zh-")) return "zh-CN";
  if (clean === "en" || clean.startsWith("en-")) return "en";
  return null;
}

export function detectInitialLocale() {
  if (typeof window !== "undefined") {
    try {
      const fromUrl = normalizeLocale(
        new URLSearchParams(window.location.search).get("lang"),
      );
      if (fromUrl) return fromUrl;
    } catch {
      // Ignore malformed URL search strings.
    }
    try {
      const stored = normalizeLocale(
        window.localStorage.getItem(LOCALE_STORAGE_KEY),
      );
      if (stored) return stored;
    } catch {
      // Ignore private-mode storage blocks.
    }
    if (typeof navigator !== "undefined") {
      const candidates = Array.isArray(navigator.languages)
        ? [...navigator.languages, navigator.language]
        : [navigator.language];
      for (const candidate of candidates) {
        const matched = normalizeLocale(candidate);
        if (matched) return matched;
      }
    }
  }
  return "en";
}

export function registerSiteMessages(dict) {
  if (!dict) return;
  if (dict.en) Object.assign(registry.en, dict.en);
  if (dict["zh-CN"]) Object.assign(registry["zh-CN"], dict["zh-CN"]);
}

export function getLocale() {
  return currentLocale;
}

export function formatTemplate(template, params) {
  if (!params) return template;
  return String(template).replace(/\{(\w+)\}/g, (full, key) => {
    const value = params[key];
    return value === undefined || value === null ? full : String(value);
  });
}

export function t(key, params) {
  const dict = registry[currentLocale] || registry.en;
  const raw =
    Object.prototype.hasOwnProperty.call(dict, key)
      ? dict[key]
      : Object.prototype.hasOwnProperty.call(registry.en, key)
        ? registry.en[key]
        : key;
  return formatTemplate(raw, params);
}

export function hasMessage(key) {
  const dict = registry[currentLocale] || registry.en;
  return (
    Object.prototype.hasOwnProperty.call(dict, key) ||
    Object.prototype.hasOwnProperty.call(registry.en, key)
  );
}

function updateToggleButtons() {
  if (typeof document === "undefined") return;
  const aria =
    currentLocale === "en"
      ? t("locale.switchToZhAria")
      : t("locale.switchToEnAria");
  document.querySelectorAll("[data-lang-toggle]").forEach((btn) => {
    btn.setAttribute("data-locale", currentLocale);
    btn.setAttribute("aria-label", aria);
    btn.setAttribute("title", aria);
    btn.querySelectorAll("[data-lang-opt]").forEach((opt) => {
      const active = opt.getAttribute("data-lang-opt") === currentLocale;
      opt.classList.toggle("is-active", active);
      opt.setAttribute("aria-current", active ? "true" : "false");
    });
  });
}

export function applySiteTranslations(pageKey = activePageKey) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = currentLocale;

  if (pageKey) {
    const titleKey = `meta.${pageKey}.title`;
    if (hasMessage(titleKey)) {
      document.title = t(titleKey);
    }
    const descKey = `meta.${pageKey}.description`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && hasMessage(descKey)) {
      metaDesc.setAttribute("content", t(descKey));
    }
  }

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key && hasMessage(key)) {
      el.textContent = t(key);
    }
  });

  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key && hasMessage(key)) {
      el.innerHTML = t(key);
    }
  });

  document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
    const raw = el.getAttribute("data-i18n-attr");
    if (!raw) return;
    for (const pair of raw.split(";")) {
      const trimmed = pair.trim();
      if (!trimmed) continue;
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx <= 0) continue;
      const attrName = trimmed.slice(0, colonIdx).trim();
      const msgKey = trimmed.slice(colonIdx + 1).trim();
      if (attrName && msgKey && hasMessage(msgKey)) {
        el.setAttribute(attrName, t(msgKey));
      }
    }
  });

  updateToggleButtons();
}

export function setLocale(nextLocale, { persist = true } = {}) {
  const normalized = normalizeLocale(nextLocale);
  if (!normalized) return currentLocale;
  const changed = normalized !== currentLocale;
  currentLocale = normalized;

  if (persist && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota / privacy blocks.
    }
  }

  applySiteTranslations(activePageKey);

  if (changed && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(LOCALE_CHANGE_EVENT, { detail: { locale: normalized } }),
    );
  }
  return currentLocale;
}

export function toggleLocale() {
  return setLocale(currentLocale === "en" ? "zh-CN" : "en");
}

export function onLocaleChange(callback) {
  if (typeof window === "undefined") return () => {};
  const handler = (event) => {
    const next = event?.detail?.locale || currentLocale;
    callback(next);
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, handler);
  return () => window.removeEventListener(LOCALE_CHANGE_EVENT, handler);
}

function bindGlobalListeners() {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;

  document.addEventListener("click", (event) => {
    const target = event.target?.closest?.("[data-lang-toggle]");
    if (!target) return;
    event.preventDefault();
    toggleLocale();
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== LOCALE_STORAGE_KEY || !event.newValue) return;
    const synced = normalizeLocale(event.newValue);
    if (synced && synced !== currentLocale) {
      setLocale(synced, { persist: false });
    }
  });
}

export function initSiteI18n(pageKey, extraMessages) {
  if (extraMessages) {
    registerSiteMessages(extraMessages);
  }
  activePageKey = pageKey || activePageKey;
  const initial = detectInitialLocale();
  currentLocale = initial;

  if (typeof window !== "undefined") {
    try {
      const fromUrl = normalizeLocale(
        new URLSearchParams(window.location.search).get("lang"),
      );
      if (fromUrl) {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, fromUrl);
      }
    } catch {
      // Ignore storage/URL errors.
    }
  }

  const run = () => {
    bindGlobalListeners();
    applySiteTranslations(activePageKey);
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", run, { once: true });
    } else {
      run();
    }
  }

  return currentLocale;
}
