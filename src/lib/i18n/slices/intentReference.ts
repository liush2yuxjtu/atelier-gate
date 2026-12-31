import { formatTemplate, type Locale } from "../core.ts";

export const intentReferenceEn = {
  "intentRef.groupAria": "{measure} reference styles",
  "intentRef.sliderAria": "Adjust {style} {measure}",
  "intentRef.refBaseline": "{style} {cm} cm",
  "intentRef.refAdjusted": "{style} {cm} cm ({delta})",
} as const;

export const intentReferenceZh: Record<keyof typeof intentReferenceEn, string> = {
  "intentRef.groupAria": "{measure}参考款",
  "intentRef.sliderAria": "调节{style}{measure}",
  "intentRef.refBaseline": "{style} {cm} cm",
  "intentRef.refAdjusted": "{style} {cm} cm（{delta}）",
};

export type IntentReferenceMessageKey = keyof typeof intentReferenceEn;

export function translateIntentReference(
  locale: Locale,
  key: IntentReferenceMessageKey,
  params?: Record<string, string | number>,
): string {
  const dict = locale === "zh-CN" ? intentReferenceZh : intentReferenceEn;
  const raw = dict[key] ?? intentReferenceEn[key] ?? key;
  return formatTemplate(raw, params);
}
