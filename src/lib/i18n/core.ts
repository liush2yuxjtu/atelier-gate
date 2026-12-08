export type Locale = "en" | "zh-CN";

export const SUPPORTED_LOCALES: readonly Locale[] = ["en", "zh-CN"] as const;
export const LOCALE_STORAGE_KEY = "atelier_gate_locale";
export const LOCALE_CHANGE_EVENT = "atelier:locale-change";

export function normalizeLocale(input: string | null | undefined): Locale | null {
  if (!input) return null;
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === "zh" || cleaned.startsWith("zh-") || cleaned === "cn") {
    return "zh-CN";
  }
  if (cleaned === "en" || cleaned.startsWith("en-")) {
    return "en";
  }
  return null;
}

export function detectInitialLocale(fallback: Locale = "en"): Locale {
  if (typeof window === "undefined") return fallback;

  try {
    const queryLang = new URLSearchParams(window.location.search).get("lang");
    const fromQuery = normalizeLocale(queryLang);
    if (fromQuery) {
      persistLocale(fromQuery, { broadcast: false });
      return fromQuery;
    }
  } catch {
    // Ignore URL parsing errors in non-standard environments.
  }

  try {
    const stored = normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // Storage can be disabled in private contexts.
  }

  try {
    const candidates =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language];
    for (const lang of candidates) {
      const matched = normalizeLocale(lang);
      if (matched) return matched;
    }
  } catch {
    // Navigator may be unavailable.
  }

  return fallback;
}

export function persistLocale(
  locale: Locale,
  options: { broadcast?: boolean; syncUrl?: boolean } = {},
): void {
  const { broadcast = true, syncUrl = false } = options;
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota or private mode failures.
  }

  if (syncUrl) {
    try {
      const next = new URL(window.location.href);
      if (next.searchParams.has("lang")) {
        next.searchParams.set("lang", locale === "zh-CN" ? "zh-CN" : "en");
        window.history.replaceState(window.history.state, "", next);
      }
    } catch {
      // Ignore history restrictions.
    }
  }

  if (broadcast) {
    try {
      window.dispatchEvent(
        new CustomEvent<Locale>(LOCALE_CHANGE_EVENT, { detail: locale }),
      );
    } catch {
      // Ignore custom event issues.
    }
  }
}

export function formatTemplate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
  );
}
