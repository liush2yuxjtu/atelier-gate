import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useI18n, type Locale } from "../../lib/i18n";
import { translateIntentReference } from "../../lib/i18n/slices/intentReference";
import {
  ALL_WARDROBE_STYLES,
  getMeasureInfo,
  gradeGarmentStyle,
  type GradedGarmentResult,
  type WardrobeGroupId,
  type WardrobeMeasureKey,
  type WardrobeStyleSummary,
} from "../../lib/parametricDialEngine";
import "../../styles/intent-reference.css";

export type IntentCategory =
  | "dress"
  | "shirt"
  | "top"
  | "outerwear"
  | "skirt"
  | "pants"
  | "jumpsuit";

export interface IntentReferenceProps {
  id: string;
  category: string;
  value?: number;
  onPick: (cm: number, reference: string) => void;
}

interface CategoryGroupRule {
  primary: readonly WardrobeGroupId[];
  fallback?: readonly WardrobeGroupId[];
  legHem: boolean;
  skirtLength: boolean;
}

const CATEGORY_RULES: Record<IntentCategory, CategoryGroupRule> = {
  dress: { primary: ["dresses"], legHem: false, skirtLength: false },
  shirt: { primary: ["shirts"], legHem: false, skirtLength: false },
  top: { primary: ["tops", "knits"], fallback: ["shirts"], legHem: false, skirtLength: false },
  outerwear: { primary: ["outerwear"], legHem: false, skirtLength: false },
  skirt: { primary: ["skirts"], legHem: false, skirtLength: true },
  pants: { primary: ["pants"], legHem: true, skirtLength: false },
  jumpsuit: { primary: ["onepiece"], legHem: true, skirtLength: false },
};

const CATEGORY_ALIASES: Record<string, IntentCategory> = {
  dress: "dress",
  dresses: "dress",
  shirt: "shirt",
  shirts: "shirt",
  top: "top",
  tops: "top",
  tshirt: "top",
  knit: "top",
  knits: "top",
  outerwear: "outerwear",
  skirt: "skirt",
  skirts: "skirt",
  pants: "pants",
  trousers: "pants",
  jumpsuit: "jumpsuit",
  onepiece: "jumpsuit",
};

const MAX_REFERENCES = 3;
const BASELINE_CACHE = new Map<string, GradedGarmentResult>();

function getBaselineGraded(styleId: string): GradedGarmentResult {
  const cached = BASELINE_CACHE.get(styleId);
  if (cached) return cached;
  const computed = gradeGarmentStyle(styleId);
  BASELINE_CACHE.set(styleId, computed);
  return computed;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function formatCm(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1);
}

function formatDelta(deltaCm: number): string {
  const rounded = Math.round(deltaCm * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${formatCm(rounded)} cm`;
}

export function normalizeIntentCategory(rawCategory: string): IntentCategory | null {
  const key = rawCategory.trim().toLowerCase();
  return CATEGORY_ALIASES[key] ?? null;
}

export function resolveSemanticMeasure(
  category: IntentCategory,
  rawId: string,
): WardrobeMeasureKey | null {
  const rule = CATEGORY_RULES[category];
  switch (rawId.trim()) {
    case "chest":
      return "chest";
    case "waist":
      return "waist";
    case "cuff":
      return "cuff";
    case "inseam":
      return "inseam";
    case "sleeveLength":
    case "sleeveLen":
    case "sleeve":
      return "sleeve";
    case "hem":
      return rule.legHem ? "leg" : "hem";
    case "leg":
    case "legOpening":
      return rule.legHem ? "leg" : null;
    case "length":
      if (rule.legHem) return null;
      return rule.skirtLength ? "skirt" : "length";
    case "skirt":
    case "skirtLength":
      return rule.skirtLength ? "skirt" : null;
    default:
      return null;
  }
}

function selectRepresentativeSpread(styles: readonly WardrobeStyleSummary[]): WardrobeStyleSummary[] {
  const sorted = styles
    .slice()
    .sort((a, b) => a.defaultCm - b.defaultCm || a.id.localeCompare(b.id));
  if (sorted.length <= MAX_REFERENCES) return sorted;

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const midTarget = (first.defaultCm + last.defaultCm) / 2;

  let mid = sorted[1];
  let bestGap = Infinity;
  let bestDist = Infinity;

  for (let i = 1; i < sorted.length - 1; i += 1) {
    const candidate = sorted[i];
    const gap =
      Math.max(0, candidate.minCm - first.maxCm) +
      Math.max(0, last.minCm - candidate.maxCm);
    const dist = Math.abs(candidate.defaultCm - midTarget);
    if (gap < bestGap || (gap === bestGap && dist < bestDist)) {
      bestGap = gap;
      bestDist = dist;
      mid = candidate;
    }
  }

  return [first, mid, last];
}

export function matchIntentReferences(
  rawCategory: string,
  rawId: string,
): WardrobeStyleSummary[] {
  const category = normalizeIntentCategory(rawCategory);
  if (!category) return [];
  const measure = resolveSemanticMeasure(category, rawId);
  if (!measure) return [];

  const rule = CATEGORY_RULES[category];
  const primaryMatches = ALL_WARDROBE_STYLES.filter(
    (style) => rule.primary.includes(style.group) && style.measure === measure,
  );
  if (primaryMatches.length > 0) {
    return selectRepresentativeSpread(primaryMatches);
  }

  if (rule.fallback && rule.fallback.length > 0) {
    const fallbackMatches = ALL_WARDROBE_STYLES.filter(
      (style) => rule.fallback!.includes(style.group) && style.measure === measure,
    );
    if (fallbackMatches.length > 0) {
      return selectRepresentativeSpread(fallbackMatches);
    }
  }

  return [];
}

export function pickInitialReference(
  references: readonly WardrobeStyleSummary[],
  value?: number,
): { style: WardrobeStyleSummary; cm: number } | null {
  if (references.length === 0) return null;

  if (typeof value === "number" && Number.isFinite(value)) {
    const containing = references.filter(
      (style) => value >= style.minCm && value <= style.maxCm,
    );
    const pool = containing.length > 0 ? containing : references;
    let best = pool[0];
    let bestDist = Math.abs(pool[0].defaultCm - value);
    for (let i = 1; i < pool.length; i += 1) {
      const dist = Math.abs(pool[i].defaultCm - value);
      if (dist < bestDist) {
        bestDist = dist;
        best = pool[i];
      }
    }
    return {
      style: best,
      cm: Math.round(clamp(value, best.minCm, best.maxCm) * 10) / 10,
    };
  }

  const midStyle = references[Math.floor((references.length - 1) / 2)];
  return { style: midStyle, cm: midStyle.defaultCm };
}

export function formatIntentReferenceText(
  style: WardrobeStyleSummary,
  cm: number,
  locale: Locale,
): string {
  const styleLabel = locale === "zh-CN" ? style.label : style.en;
  const cmText = formatCm(cm);
  const deltaCm = Math.round((cm - style.defaultCm) * 10) / 10;
  if (Math.abs(deltaCm) < 0.05) {
    return translateIntentReference(locale, "intentRef.refBaseline", {
      style: styleLabel,
      cm: cmText,
    });
  }
  return translateIntentReference(locale, "intentRef.refAdjusted", {
    style: styleLabel,
    cm: cmText,
    delta: formatDelta(deltaCm),
  });
}

function ReferenceSilhouetteSvg({
  graded,
  isActive,
  uid,
}: {
  graded: GradedGarmentResult;
  isActive: boolean;
  uid: string;
}) {
  const showGhost = isActive && Math.abs(graded.deltaCm) >= 0.05;
  const strokeWidth = isActive ? 1.45 : 1.15;

  return (
    <svg
      viewBox={graded.silhouette.visualViewBox}
      preserveAspectRatio="xMidYMid meet"
      className="ir-thumb-svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-fab`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
          <stop offset="56%" stopColor="#F5F2EC" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#EAE5DC" stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id={`${uid}-trough`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#171614" stopOpacity="0.02" />
          <stop offset="55%" stopColor="#171614" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#171614" stopOpacity="0.15" />
        </linearGradient>
        <linearGradient id={`${uid}-hem`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#171614" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#171614" stopOpacity="0.06" />
        </linearGradient>
        {graded.silhouette.parts.map((part) => (
          <clipPath key={`clip-${part.id}`} id={`${uid}-clip-${part.id}`}>
            <path d={part.outlinePath} />
          </clipPath>
        ))}
      </defs>

      {showGhost ? (
        <g data-ir-ghost="true" opacity="0.88">
          {graded.silhouette.ghostOutlines.map((ghost) => (
            <path
              key={ghost.id}
              d={ghost.path}
              fill="var(--ds-accent, #d9381e)"
              fillOpacity="0.06"
              stroke="var(--ds-accent, #d9381e)"
              strokeWidth="1.15"
              strokeDasharray="3.2 2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      ) : null}

      {graded.silhouette.parts.map((part) => (
        <g key={part.id}>
          {part.backHemShadowPath ? (
            <path
              d={part.backHemShadowPath}
              fill={`url(#${uid}-hem)`}
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="0.7"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {part.backNeckPath ? (
            <path
              d={part.backNeckPath}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.32"
              strokeWidth="0.8"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          <path d={part.outlinePath} fill={`url(#${uid}-fab)`} />

          <g clipPath={`url(#${uid}-clip-${part.id})`}>
            {part.folds.map((fold) => (
              <g key={fold.id} opacity={fold.intensity}>
                <path d={fold.troughPath} fill={`url(#${uid}-trough)`} />
                <path
                  d={fold.creasePath}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="0.72"
                  strokeOpacity="0.36"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
            {part.trims.map((trim) => (
              <path
                key={trim.id}
                d={trim.path}
                fill="none"
                stroke="currentColor"
                strokeWidth="0.72"
                strokeDasharray={trim.dashed ? "2.2 2.2" : undefined}
                strokeOpacity={trim.opacity ?? 0.34}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          <path
            d={part.outlinePath}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}

      {showGhost && graded.deltaCm > 0 ? (
        <g data-ir-ghost-overlay="true" opacity="0.55">
          {graded.silhouette.ghostOutlines.map((ghost) => (
            <path
              key={`over-${ghost.id}`}
              d={ghost.path}
              fill="none"
              stroke="var(--ds-accent, #d9381e)"
              strokeWidth="1"
              strokeDasharray="3 2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      ) : null}
    </svg>
  );
}

export function IntentReference({
  id,
  category,
  value,
  onPick,
}: IntentReferenceProps) {
  const { locale } = useI18n();
  const baseUid = useId().replace(/:/g, "");

  const normalizedCategory = useMemo(
    () => normalizeIntentCategory(category),
    [category],
  );
  const references = useMemo(
    () => matchIntentReferences(category, id),
    [category, id],
  );

  const initialPick = useMemo(
    () => pickInitialReference(references, value),
    [references, value],
  );

  const [selectedStyleId, setSelectedStyleId] = useState<string>(
    () => initialPick?.style.id ?? "",
  );
  const [draftCm, setDraftCm] = useState<number>(
    () => initialPick?.cm ?? 0,
  );

  const scopeKey = `${normalizedCategory ?? ""}::${id.trim()}`;
  const lastScopeKeyRef = useRef<string>(scopeKey);
  const lastSyncedValueRef = useRef<number | undefined>(value);
  const lastEmittedCmRef = useRef<number | null>(null);

  useEffect(() => {
    if (lastScopeKeyRef.current === scopeKey) return;
    lastScopeKeyRef.current = scopeKey;
    lastSyncedValueRef.current = value;
    lastEmittedCmRef.current = null;
    const next = pickInitialReference(references, value);
    if (!next) return;
    setSelectedStyleId(next.style.id);
    setDraftCm(next.cm);
  }, [scopeKey, references, value]);

  useEffect(() => {
    if (value === lastSyncedValueRef.current) return;
    lastSyncedValueRef.current = value;
    if (references.length === 0) return;
    if (typeof value !== "number" || !Number.isFinite(value)) return;
    if (
      lastEmittedCmRef.current !== null &&
      Math.abs(value - lastEmittedCmRef.current) < 0.05
    ) {
      return;
    }

    const current = references.find((s) => s.id === selectedStyleId);
    if (current && value >= current.minCm && value <= current.maxCm) {
      const clamped = Math.round(clamp(value, current.minCm, current.maxCm) * 10) / 10;
      setDraftCm((prev) => (Math.abs(prev - clamped) < 0.05 ? prev : clamped));
      return;
    }

    const matched = pickInitialReference(references, value);
    if (!matched) return;
    setSelectedStyleId(matched.style.id);
    setDraftCm(matched.cm);
  }, [value, references, selectedStyleId]);

  const activeStyle = useMemo(
    () =>
      references.find((style) => style.id === selectedStyleId) ??
      initialPick?.style ??
      null,
    [references, selectedStyleId, initialPick],
  );

  const activeCm = useMemo(() => {
    if (!activeStyle) return 0;
    const raw = Number.isFinite(draftCm) ? draftCm : activeStyle.defaultCm;
    return Math.round(clamp(raw, activeStyle.minCm, activeStyle.maxCm) * 10) / 10;
  }, [activeStyle, draftCm]);

  const activeGraded = useMemo(
    () => (activeStyle ? gradeGarmentStyle(activeStyle.id, activeCm) : null),
    [activeStyle, activeCm],
  );

  if (references.length === 0 || !activeStyle || !activeGraded) {
    return null;
  }

  const measureInfo = getMeasureInfo(activeStyle.measure);
  const measureLabel = locale === "zh-CN" ? measureInfo.zh : measureInfo.en;
  const activeStyleLabel = locale === "zh-CN" ? activeStyle.label : activeStyle.en;
  const isAdjusted = Math.abs(activeGraded.deltaCm) >= 0.05;

  const span = activeStyle.maxCm - activeStyle.minCm;
  const baselinePct =
    span > 1e-6
      ? clamp(((activeStyle.defaultCm - activeStyle.minCm) / span) * 100, 0, 100)
      : 50;

  const handleSelectStyle = (style: WardrobeStyleSummary) => {
    const nextCm = style.defaultCm;
    lastEmittedCmRef.current = nextCm;
    setSelectedStyleId(style.id);
    setDraftCm(nextCm);
    onPick(nextCm, formatIntentReferenceText(style, nextCm, locale));
  };

  const handleSlide = (rawVal: number) => {
    if (!Number.isFinite(rawVal)) return;
    const nextCm = clamp(roundToHalf(rawVal), activeStyle.minCm, activeStyle.maxCm);
    lastEmittedCmRef.current = nextCm;
    setDraftCm(nextCm);
    onPick(nextCm, formatIntentReferenceText(activeStyle, nextCm, locale));
  };

  return (
    <div
      className="ir-root"
      data-intent-reference="true"
      data-category={normalizedCategory ?? category}
      data-measure-id={id}
      data-style-id={activeStyle.id}
      data-value-cm={activeGraded.valueCm}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className="ir-grid"
        data-count={references.length}
        role="radiogroup"
        aria-label={translateIntentReference(locale, "intentRef.groupAria", {
          measure: measureLabel,
        })}
      >
        {references.map((style, idx) => {
          const isActive = style.id === activeStyle.id;
          const cardGraded = isActive ? activeGraded : getBaselineGraded(style.id);
          const styleLabel = locale === "zh-CN" ? style.label : style.en;
          const displayCm = isActive ? activeGraded.valueCm : style.defaultCm;

          return (
            <button
              key={style.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              className={`ir-card${isActive ? " is-active" : ""}`}
              data-ir-style={style.id}
              data-ir-cm={displayCm}
              onClick={() => handleSelectStyle(style)}
            >
              <span className="ir-thumb-stage">
                <ReferenceSilhouetteSvg
                  graded={cardGraded}
                  isActive={isActive}
                  uid={`${baseUid}-${idx}`}
                />
              </span>
              <span className="ir-card-name">{styleLabel}</span>
              <span className="ir-card-cm">{`${formatCm(displayCm)} cm`}</span>
            </button>
          );
        })}
      </div>

      <div className="ir-slider-bar">
        <div className="ir-slider-meta">
          <span className="ir-measure-label">{measureLabel}</span>
          <span className="ir-value-readout">
            <strong>{`${formatCm(activeGraded.valueCm)} cm`}</strong>
            {isAdjusted ? (
              <em className="ir-delta">{formatDelta(activeGraded.deltaCm)}</em>
            ) : null}
          </span>
        </div>

        <div className="ir-slider-row">
          <span className="ir-bound">{formatCm(activeStyle.minCm)}</span>
          <div className="ir-range-wrap">
            <span
              className="ir-baseline-tick"
              aria-hidden="true"
              style={{ left: `${baselinePct}%` }}
            />
            <input
              type="range"
              className="ir-range"
              data-ir-slider="true"
              min={activeStyle.minCm}
              max={activeStyle.maxCm}
              step={0.5}
              value={activeGraded.valueCm}
              aria-label={translateIntentReference(locale, "intentRef.sliderAria", {
                style: activeStyleLabel,
                measure: measureLabel,
              })}
              onChange={(event) => handleSlide(Number(event.target.value))}
            />
          </div>
          <span className="ir-bound ir-bound-max">{formatCm(activeStyle.maxCm)}</span>
        </div>
      </div>
    </div>
  );
}
