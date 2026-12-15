import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { SamplePreset } from "../samples";
import type { GarmentPackage, LandmarkPin } from "../types";
import {
  LOCALE_CHANGE_EVENT,
  LOCALE_STORAGE_KEY,
  detectInitialLocale,
  formatTemplate,
  normalizeLocale,
  persistLocale,
  type Locale,
} from "./core.ts";
import { enMessages, type MessageDict, type MessageKey } from "./locales/en.ts";
import { zhCNMessages } from "./locales/zh-CN.ts";

export {
  LOCALE_CHANGE_EVENT,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectInitialLocale,
  formatTemplate,
  normalizeLocale,
  persistLocale,
  type Locale,
} from "./core.ts";
export type { MessageDict, MessageKey } from "./locales/en.ts";

export const MESSAGES: Record<Locale, MessageDict> = {
  en: enMessages,
  "zh-CN": zhCNMessages,
};

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const dict = MESSAGES[locale] ?? enMessages;
  const raw = dict[key] ?? enMessages[key] ?? key;
  return formatTemplate(raw, params);
}

const KNOWN_COLOR_NAME_KEYS: Record<string, MessageKey> = {
  暖炭黑: "color.swatch.warmCharcoal",
  "Warm Charcoal": "color.swatch.warmCharcoal",
  暗紫水洗: "color.swatch.washedPlum",
  "Washed Plum": "color.swatch.washedPlum",
  深墨黑: "color.swatch.deepInk",
  "Deep Ink Black": "color.swatch.deepInk",
  奶油浅黄: "color.swatch.butterCream",
  "Butter Cream": "color.swatch.butterCream",
  蜜糖焦糖: "color.swatch.honeyCaramel",
  "Honey Caramel": "color.swatch.honeyCaramel",
  浅粉蕾丝: "color.swatch.blushLace",
  "Blush Lace": "color.swatch.blushLace",
  炭灰针织: "color.swatch.charcoalKnit",
  "Charcoal Knit": "color.swatch.charcoalKnit",
  孔雀暗蓝: "color.swatch.deepPeacock",
  "Deep Peacock": "color.swatch.deepPeacock",
  待采样主色: "project.pendingSampleColor",
  "Pending color sample": "project.pendingSampleColor",
  自动采样主色: "project.autoSampledColor",
  "Auto-sampled color": "project.autoSampledColor",
  图上吸管采样: "project.eyedropperColor",
  "Photo eyedropper sample": "project.eyedropperColor",
  自定义主色: "project.customColor",
  "Custom base color": "project.customColor",
  撞色配边: "project.contrastTrimColor",
  "Contrast trim": "project.contrastTrimColor",
};

const KNOWN_PIN_ROLE_KEYS: Record<string, MessageKey> = {
  重点工艺区: "pinboard.pinLabelCraft",
  "Key Craft Zone": "pinboard.pinLabelCraft",
  异料拼接区: "pinboard.pinLabelSplice",
  "Fabric Splice Zone": "pinboard.pinLabelSplice",
  排除搭配区: "pinboard.pinLabelExclude",
  "Excluded Styling Item": "pinboard.pinLabelExclude",
  基准取色点: "pinboard.pinLabelColor",
  "Base Color Point": "pinboard.pinLabelColor",
};

const BUILTIN_SAMPLE_IDS = new Set([
  "draped-maxi",
  "clo-myz0571",
  "ivory-corset",
  "clo-fuz0473",
  "clo-sya0942",
  "honey-halter",
  "pink-mermaid",
  "charcoal-knit",
]);

export function resolveColorDisplayName(
  rawName: string | null | undefined,
  locale: Locale,
  fallbackKey: MessageKey = "color.swatch.warmCharcoal",
): string {
  if (!rawName) return translate(locale, fallbackKey);
  const matched = KNOWN_COLOR_NAME_KEYS[rawName];
  return matched ? translate(locale, matched) : rawName;
}

export function resolveGarmentTitle(
  garment: Pick<GarmentPackage, "id" | "title">,
  locale: Locale,
): string {
  const baseSampleId = garment.id.split("__dir-")[0];
  if (BUILTIN_SAMPLE_IDS.has(baseSampleId)) {
    const zhDefault = zhCNMessages[`sample.${baseSampleId}.title` as MessageKey];
    const enDefault = enMessages[`sample.${baseSampleId}.title` as MessageKey];
    if (garment.title === zhDefault || garment.title === enDefault) {
      return translate(locale, `sample.${baseSampleId}.title` as MessageKey);
    }
  }
  const customZhMatch = garment.title.match(/^新建自定义项目 (\d+)$/);
  if (customZhMatch) {
    return translate(locale, "project.newTitle", { seq: customZhMatch[1] });
  }
  const customEnMatch = garment.title.match(/^Custom Project (\d+)$/);
  if (customEnMatch) {
    return translate(locale, "project.newTitle", { seq: customEnMatch[1] });
  }
  return garment.title;
}

export function resolvePresetShortLabel(
  preset: SamplePreset,
  locale: Locale,
): string {
  if (BUILTIN_SAMPLE_IDS.has(preset.id)) {
    return translate(locale, `sample.${preset.id}.shortLabel` as MessageKey);
  }
  const localizedTitle = resolveGarmentTitle(preset.garment, locale);
  return translate(locale, "project.customShortLabel", {
    title: localizedTitle,
  });
}

export function resolvePinDisplayLabel(
  garmentId: string,
  pin: LandmarkPin,
  locale: Locale,
): string {
  const baseSampleId = garmentId.split("__dir-")[0];
  if (BUILTIN_SAMPLE_IDS.has(baseSampleId)) {
    const sampleKey = `sample.${baseSampleId}.pin.${pin.id}` as MessageKey;
    if (Object.prototype.hasOwnProperty.call(enMessages, sampleKey)) {
      return translate(locale, sampleKey);
    }
  }
  const roleKey = KNOWN_PIN_ROLE_KEYS[pin.label];
  if (roleKey) return translate(locale, roleKey);
  return pin.label;
}

export interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  displayGarmentTitle: (garment: Pick<GarmentPackage, "id" | "title">) => string;
  displayPresetShortLabel: (preset: SamplePreset) => string;
  displayColorName: (
    rawName: string | null | undefined,
    fallbackKey?: MessageKey,
  ) => string;
  displayPinLabel: (garmentId: string, pin: LandmarkPin) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    detectInitialLocale("en"),
  );

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    persistLocale(next, { broadcast: true, syncUrl: true });
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === "en" ? "zh-CN" : "en";
      persistLocale(next, { broadcast: true, syncUrl: true });
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
      document.title = translate(locale, "meta.appTitle");
      let desc = document.querySelector<HTMLMetaElement>(
        'meta[name="description"]',
      );
      if (!desc) {
        desc = document.createElement("meta");
        desc.name = "description";
        document.head.appendChild(desc);
      }
      desc.content = translate(locale, "meta.appDescription");
    }
  }, [locale]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LOCALE_STORAGE_KEY) return;
      const synced = normalizeLocale(event.newValue);
      if (synced) setLocaleState(synced);
    };
    const onLocaleEvent = (event: Event) => {
      const custom = event as CustomEvent<string>;
      const synced = normalizeLocale(custom.detail);
      if (synced) setLocaleState(synced);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
    };
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const t = (key: MessageKey, params?: Record<string, string | number>) =>
      translate(locale, key, params);
    const formatNumber = (
      num: number,
      options?: Intl.NumberFormatOptions,
    ) => new Intl.NumberFormat(locale, options).format(num);
    return {
      locale,
      setLocale,
      toggleLocale,
      t,
      formatNumber,
      displayGarmentTitle: (garment) => resolveGarmentTitle(garment, locale),
      displayPresetShortLabel: (preset) =>
        resolvePresetShortLabel(preset, locale),
      displayColorName: (rawName, fallbackKey) =>
        resolveColorDisplayName(rawName, locale, fallbackKey),
      displayPinLabel: (garmentId, pin) =>
        resolvePinDisplayLabel(garmentId, pin, locale),
    };
  }, [locale, setLocale, toggleLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}
