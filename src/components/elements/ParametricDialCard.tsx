import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Grid2x2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { formatTemplate, useI18n } from "../../lib/i18n";
import {
  translateCanvasDag,
  type CanvasDagKey,
} from "../../lib/i18n/slices/canvasDag";
import {
  parametricDialEn,
  parametricDialZh,
  type ParametricDialMessageKey,
} from "../../lib/i18n/slices/parametricDial";
import {
  buildParametricDialReceipt,
  DIAL_SVG_VIEW_H,
  DIAL_SVG_VIEW_W,
  evaluateStretchCompatibility,
  getMeasureInfo,
  getWardrobeStyle,
  gradeGarmentStyle,
  rankSilhouettesForFeedback,
  searchWardrobeStyles,
  WARDROBE_GROUPS,
  type GradedGarmentResult,
  type WardrobeGroupId,
  type WardrobeStyleSummary,
} from "../../lib/parametricDialEngine";
import type {
  FabricElasticityTier,
  GarmentPackage,
  ParametricDialReceipt,
} from "../../lib/types";
import "../../styles/parametric-dial.css";

export interface ParametricDialCardProps {
  garment: GarmentPackage;
  fabricTier?: FabricElasticityTier;
  savedDials?: ParametricDialReceipt[];
  focusStyleId?: string;
  variant?: "full" | "visual" | "controls";
  onOpenControls?: () => void;
  onSaveDial: (receipt: ParametricDialReceipt) => void;
  onRemoveDial?: (styleId: string) => void;
  onBranchStyle?: (styleId: string) => void;
}

type StageViewMode = "silhouette" | "pattern";

const WIDTH_PRESET_KEYS: readonly ParametricDialMessageKey[] = [
  "parametricDial.presetSlim",
  "parametricDial.presetRegular",
  "parametricDial.presetFull",
  "parametricDial.presetDramatic",
];

const LENGTH_PRESET_KEYS: readonly ParametricDialMessageKey[] = [
  "parametricDial.presetShort",
  "parametricDial.presetMid",
  "parametricDial.presetStandard",
  "parametricDial.presetLong",
];

function formatCmValue(value: number): string {
  return value % 1 === 0 ? value.toFixed(0) : value.toFixed(1);
}

function getPieceLabelKey(pieceName: string): ParametricDialMessageKey | null {
  const candidate = `parametricDial.piece.${pieceName}` as ParametricDialMessageKey;
  return Object.prototype.hasOwnProperty.call(parametricDialEn, candidate)
    ? candidate
    : null;
}

const THUMBNAIL_CACHE = new Map<string, GradedGarmentResult>();

function getStyleThumbnail(styleId: string): GradedGarmentResult {
  const cached = THUMBNAIL_CACHE.get(styleId);
  if (cached) return cached;
  const computed = gradeGarmentStyle(styleId);
  THUMBNAIL_CACHE.set(styleId, computed);
  return computed;
}

function MiniSilhouetteGlyph({ styleId }: { styleId: string }) {
  const graded = useMemo(() => getStyleThumbnail(styleId), [styleId]);
  return (
    <svg
      viewBox={graded.silhouette.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className="pd-mini-svg"
      aria-hidden="true"
    >
      {graded.silhouette.parts.map((part) => (
        <path
          key={part.id}
          d={part.outlinePath}
          fill="#F5F2EC"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function ParametricDialCard({
  garment,
  fabricTier,
  savedDials = [],
  focusStyleId,
  variant = "full",
  onOpenControls,
  onSaveDial,
  onRemoveDial,
  onBranchStyle,
}: ParametricDialCardProps) {
  const isVisual = variant === "visual";
  const isControls = variant === "controls";
  const { locale, t } = useI18n();
  const svgUid = useId().replace(/:/g, "");

  const tx = useCallback(
    (key: ParametricDialMessageKey, params?: Record<string, string | number>): string => {
      const fromApp = (t as (k: string, p?: Record<string, string | number>) => string)(
        key,
        params,
      );
      if (fromApp && fromApp !== key) return fromApp;
      const fallbackDict = locale === "zh-CN" ? parametricDialZh : parametricDialEn;
      return formatTemplate(fallbackDict[key] ?? key, params);
    },
    [locale, t],
  );

  const txDag = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>): string =>
      translateCanvasDag(t, locale, key, params),
    [locale, t],
  );

  const effectiveFabricTier =
    fabricTier ?? garment.garmentSpec?.fabric?.elasticityTier ?? undefined;

  const rankedTop3 = useMemo(
    () => rankSilhouettesForFeedback(garment, effectiveFabricTier, 3),
    [garment, effectiveFabricTier],
  );

  const savedByStyleId = useMemo(() => {
    const map = new Map<string, ParametricDialReceipt>();
    for (const dial of savedDials) {
      map.set(dial.styleId, dial);
    }
    return map;
  }, [savedDials]);

  const [selectedStyleId, setSelectedStyleId] = useState<string>(() => {
    if (focusStyleId && getWardrobeStyle(focusStyleId)) return focusStyleId;
    const firstSaved = savedDials[0]?.styleId;
    if (firstSaved && getWardrobeStyle(firstSaved)) return firstSaved;
    return rankedTop3[0]?.style.id ?? "puff-blouse";
  });

  const activeStyle: WardrobeStyleSummary = useMemo(
    () => getWardrobeStyle(selectedStyleId) ?? rankedTop3[0]?.style ?? getWardrobeStyle("puff-blouse")!,
    [selectedStyleId, rankedTop3],
  );

  const [draftValues, setDraftValues] = useState<Record<string, number>>({});
  const [directText, setDirectText] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<StageViewMode>("silhouette");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryGroup, setGalleryGroup] = useState<WardrobeGroupId | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Sync explicit branched focusStyleId without auto-locking
  useEffect(() => {
    if (focusStyleId && getWardrobeStyle(focusStyleId)) {
      setSelectedStyleId(focusStyleId);
    }
  }, [focusStyleId]);

  // Live sync in pure visual mode when volume_controls updates savedDials[0]
  const latestSavedStyleId = savedDials[0]?.styleId;
  useEffect(() => {
    if (isVisual && !focusStyleId && latestSavedStyleId && getWardrobeStyle(latestSavedStyleId)) {
      setSelectedStyleId(latestSavedStyleId);
    }
  }, [isVisual, focusStyleId, latestSavedStyleId]);

  // When garment changes, jump to explicit focusStyleId, saved dial, or top ranked pick
  useEffect(() => {
    if (focusStyleId && getWardrobeStyle(focusStyleId)) {
      setSelectedStyleId(focusStyleId);
      return;
    }
    const firstSaved = savedDials[0]?.styleId;
    const nextId =
      firstSaved && getWardrobeStyle(firstSaved)
        ? firstSaved
        : rankedTop3[0]?.style.id ?? "puff-blouse";
    setSelectedStyleId(nextId);
  }, [garment.id]);

  const savedForActive = savedByStyleId.get(activeStyle.id) ?? null;

  const currentValueCm = useMemo(() => {
    if (isVisual) {
      return savedForActive ? savedForActive.valueCm : activeStyle.defaultCm;
    }
    if (Object.prototype.hasOwnProperty.call(draftValues, activeStyle.id)) {
      return draftValues[activeStyle.id];
    }
    if (savedForActive) return savedForActive.valueCm;
    return activeStyle.defaultCm;
  }, [isVisual, draftValues, activeStyle, savedForActive]);

  const graded = useMemo(
    () => gradeGarmentStyle(activeStyle.id, currentValueCm),
    [activeStyle.id, currentValueCm],
  );

  const stretchCheck = useMemo(
    () => evaluateStretchCompatibility(activeStyle.id, effectiveFabricTier),
    [activeStyle.id, effectiveFabricTier],
  );

  const activeIsInTop3 = useMemo(
    () => rankedTop3.some((item) => item.style.id === activeStyle.id),
    [rankedTop3, activeStyle.id],
  );

  const filteredGalleryStyles = useMemo(
    () => searchWardrobeStyles(searchQuery, galleryGroup),
    [searchQuery, galleryGroup],
  );

  const setActiveValue = useCallback(
    (nextVal: number) => {
      const clamped = Math.max(
        activeStyle.minCm,
        Math.min(activeStyle.maxCm, Math.round(nextVal * 2) / 2),
      );
      setDraftValues((prev) => ({ ...prev, [activeStyle.id]: clamped }));
      if (isControls) {
        const nextGraded = gradeGarmentStyle(activeStyle.id, clamped);
        onSaveDial(buildParametricDialReceipt(nextGraded, locale, "confirmed"));
      }
    },
    [activeStyle, isControls, locale, onSaveDial],
  );

  const handleSelectStyle = useCallback(
    (styleId: string) => {
      setSelectedStyleId(styleId);
      setDirectText(null);
      setGalleryOpen(false);
      if (isControls) {
        const target = getWardrobeStyle(styleId);
        if (target) {
          const existingVal = Object.prototype.hasOwnProperty.call(draftValues, styleId)
            ? draftValues[styleId]
            : (savedByStyleId.get(styleId)?.valueCm ?? target.defaultCm);
          const nextGraded = gradeGarmentStyle(styleId, existingVal);
          onSaveDial(buildParametricDialReceipt(nextGraded, locale, "confirmed"));
        }
      }
    },
    [draftValues, isControls, locale, onSaveDial, savedByStyleId],
  );

  const commitDirectInput = useCallback(
    (raw: string | null) => {
      if (raw !== null && raw.trim() !== "") {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          setActiveValue(parsed);
        }
      }
      setDirectText(null);
    },
    [setActiveValue],
  );

  const handleConfirmLock = useCallback(() => {
    const receipt = buildParametricDialReceipt(graded, locale, "confirmed");
    onSaveDial(receipt);
  }, [graded, locale, onSaveDial]);

  const handleResetBaseline = useCallback(() => {
    setDraftValues((prev) => ({ ...prev, [activeStyle.id]: activeStyle.defaultCm }));
    if (isControls) {
      const nextGraded = gradeGarmentStyle(activeStyle.id, activeStyle.defaultCm);
      onSaveDial(buildParametricDialReceipt(nextGraded, locale, "confirmed"));
    }
  }, [activeStyle, isControls, locale, onSaveDial]);

  const isAlignedWithBaseline = Math.abs(graded.deltaCm) < 0.05;
  const isAlreadyLockedAtCurrent =
    savedForActive !== null && Math.abs(savedForActive.valueCm - graded.valueCm) < 0.05;

  const activeStyleTitle =
    locale === "zh-CN" ? activeStyle.label : activeStyle.en;
  const activeMeasureLabel =
    locale === "zh-CN" ? graded.measure.zh : graded.measure.en;
  const presetKeys = graded.measure.isLength ? LENGTH_PRESET_KEYS : WIDTH_PRESET_KEYS;

  const baselinePct = useMemo(() => {
    const span = activeStyle.maxCm - activeStyle.minCm;
    if (span <= 0) return 50;
    return ((activeStyle.defaultCm - activeStyle.minCm) / span) * 100;
  }, [activeStyle]);

  const dimPillLabel = isAlignedWithBaseline
    ? graded.silhouette.dimension.valueText
    : `${graded.silhouette.dimension.valueText} (${graded.silhouette.dimension.deltaText})`;
  const dimPillW = Math.max(58, dimPillLabel.length * 5.7 + 14);

  const secondaryMeasures = useMemo(() => {
    const entries = Object.entries(graded.measurementsCm);
    const ordered = [
      ...entries.filter(([k]) => k === activeStyle.measure),
      ...entries.filter(([k]) => k !== activeStyle.measure),
    ];
    return ordered.slice(0, 4).map(([key, val]) => {
      const info = getMeasureInfo(key);
      const baseVal = graded.baselineMeasurementsCm[key] ?? val;
      const diff = Math.round((val - baseVal) * 10) / 10;
      return {
        key,
        label: locale === "zh-CN" ? info.zh : info.en,
        valueCm: val,
        diff,
        isPrimary: key === activeStyle.measure,
      };
    });
  }, [graded, activeStyle.measure, locale]);

  const rootClassName = isVisual
    ? "pd-visual-stage"
    : isControls
      ? "pd-controls-node"
      : "pd-card";

  return (
    <section
      className={rootClassName}
      data-parametric-dial-card="true"
      data-variant={variant}
      data-style-id={activeStyle.id}
      data-view-mode={viewMode}
      onPointerDown={isControls ? (e) => e.stopPropagation() : undefined}
    >
      {/* Top Bar: Decision-Ranked Top-3 Feedback Picks + Direct-to-Node + All 68 Styles toggle */}
      {!isVisual ? (
      <div className={isControls ? "pd-ctrl-section pd-header pd-header-ranked" : "pd-header pd-header-ranked"}>
        <div
          className="pd-chip-strip pd-ranked-strip"
          role="tablist"
          data-ranked-picks="true"
          aria-label={txDag("canvasDag.volume.topPicksLabel")}
        >
          {rankedTop3.map((item) => {
            const { style } = item;
            const isSelected = style.id === activeStyle.id;
            const isLocked = savedByStyleId.has(style.id);
            const chipName = locale === "zh-CN" ? style.label : style.en;
            const measureInfo = getMeasureInfo(style.measure);
            const dimLabel = locale === "zh-CN" ? measureInfo.zh : measureInfo.en;
            const pctWidth = Math.max(0, Math.min(100, Math.round(item.probability * 100)));
            return (
              <div
                key={style.id}
                className={`pd-ranked-pill${isSelected ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
                data-ranked-style={style.id}
              >
                <span
                  className="pd-rank-fill"
                  aria-hidden="true"
                  style={{ width: `${pctWidth}%` }}
                />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`pd-style-chip pd-ranked-select${isSelected ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
                    title={`${chipName} · ${dimLabel}`}
                    onClick={() => handleSelectStyle(style.id)}
                  >
                    <span className="pd-ranked-name">{chipName}</span>
                    <span className="pd-ranked-pct">{item.percentText}</span>
                    {isLocked ? <span className="pd-locked-dot" aria-hidden="true" /> : null}
                  </button>
                  {onBranchStyle ? (
                    <button
                      type="button"
                      className="pd-branch-btn"
                      data-branch-style={style.id}
                      title={txDag("canvasDag.volume.branchToNode", { style: chipName })}
                      aria-label={txDag("canvasDag.volume.branchToNode", { style: chipName })}
                      onClick={(event) => {
                        event.stopPropagation();
                        onBranchStyle(style.id);
                      }}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  ) : null}
              </div>
            );
          })}

          {!activeIsInTop3 ? (
            <div className="pd-ranked-pill is-active pd-ranked-custom" data-custom-style={activeStyle.id}>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className={`pd-style-chip pd-ranked-select is-active${savedForActive ? " is-locked" : ""}`}
                title={`${activeStyleTitle} · ${activeMeasureLabel}`}
                onClick={() => handleSelectStyle(activeStyle.id)}
              >
                <span className="pd-ranked-name">{activeStyleTitle}</span>
                {savedForActive ? <span className="pd-locked-dot" aria-hidden="true" /> : null}
              </button>
              {onBranchStyle ? (
                <button
                  type="button"
                  className="pd-branch-btn"
                  data-branch-style={activeStyle.id}
                  title={txDag("canvasDag.volume.branchToNode", { style: activeStyleTitle })}
                  aria-label={txDag("canvasDag.volume.branchToNode", { style: activeStyleTitle })}
                  onClick={(event) => {
                    event.stopPropagation();
                    onBranchStyle(activeStyle.id);
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className={`pd-gallery-toggle${galleryOpen ? " is-open" : ""}`}
          data-all-styles-toggle="true"
          onClick={() => setGalleryOpen((prev) => !prev)}
          aria-expanded={galleryOpen}
          aria-label={galleryOpen ? tx("parametricDial.closeGallery") : tx("parametricDial.allStyles")}
          title={galleryOpen ? tx("parametricDial.closeGallery") : tx("parametricDial.allStyles")}
        >
          {galleryOpen ? <X size={14} aria-hidden="true" /> : <Grid2x2 size={14} aria-hidden="true" />}
          {!galleryOpen ? <span>68</span> : null}
        </button>
      </div>
      ) : null}

      {/* Expandable All-68 8-Group Visual Gallery Drawer (in-card, zero popup windows) */}
      {!isVisual && galleryOpen ? (
        <div
          className={isControls ? "pd-ctrl-section pd-ctrl-gallery" : "pd-gallery-drawer"}
          data-parametric-gallery="true"
        >
          <div className="pd-gallery-toolbar">
            <div className="pd-search-wrap">
              <Search size={14} className="pd-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                aria-label={tx("parametricDial.searchPlaceholder")}
                placeholder={tx("parametricDial.title")}
                className="pd-search-input"
              />
            </div>
            <div className="pd-group-tabs" role="tablist">
              <button
                type="button"
                className={`pd-group-tab${galleryGroup === "all" ? " is-active" : ""}`}
                onClick={() => setGalleryGroup("all")}
              >
                {tx("parametricDial.groupAll")}
              </button>
              {WARDROBE_GROUPS.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  className={`pd-group-tab${galleryGroup === grp.id ? " is-active" : ""}`}
                  onClick={() => setGalleryGroup(grp.id)}
                >
                  {locale === "zh-CN" ? grp.zh : grp.en}
                </button>
              ))}
            </div>
          </div>

          {filteredGalleryStyles.length === 0 ? (
            <div className="pd-gallery-empty">{tx("parametricDial.emptySearch")}</div>
          ) : (
            <div className="pd-gallery-grid" data-scroll-list="true">
              {filteredGalleryStyles.map((style) => {
                const isSelected = style.id === activeStyle.id;
                const isLocked = savedByStyleId.has(style.id);
                const title = locale === "zh-CN" ? style.label : style.en;
                return (
                  <div
                    key={style.id}
                    className={`pd-gallery-tile${isSelected ? " is-active" : ""}`}
                    data-gallery-style={style.id}
                  >
                    <button
                      type="button"
                      className="pd-gallery-tile-pick"
                      onClick={() => handleSelectStyle(style.id)}
                    >
                      <MiniSilhouetteGlyph styleId={style.id} />
                      <span className="pd-gallery-tile-label">
                        {title}
                        {isLocked ? <span className="pd-locked-dot" aria-hidden="true" /> : null}
                      </span>
                    </button>
                    {onBranchStyle ? (
                      <button
                        type="button"
                        className="pd-gallery-branch-btn"
                        data-gallery-branch={style.id}
                        title={txDag("canvasDag.volume.branchToNode", { style: title })}
                        aria-label={txDag("canvasDag.volume.branchToNode", { style: title })}
                        onClick={(event) => {
                          event.stopPropagation();
                          onBranchStyle(style.id);
                        }}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Controls-Only Flat Direct cm Stepper + View Toggle Row */}
      {isControls ? (
        <div className="pd-ctrl-section pd-ctrl-stepper-row">
          <div className="pd-ctrl-title-bar">
            <span className="pd-stage-style-name">{activeStyleTitle}</span>
            <div className="pd-ctrl-view-seg" role="group">
              <button
                type="button"
                className={`pd-view-btn${viewMode === "silhouette" ? " is-active" : ""}`}
                onClick={() => setViewMode("silhouette")}
              >
                {tx("parametricDial.viewSilhouette")}
              </button>
              <button
                type="button"
                className={`pd-view-btn${viewMode === "pattern" ? " is-active" : ""}`}
                onClick={() => setViewMode("pattern")}
              >
                {tx("parametricDial.viewPattern")}
              </button>
            </div>
          </div>

          <div
            className="pd-stage-metric-row"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <span className="pd-stage-metric-label">{activeMeasureLabel}</span>
            <div className="pd-direct-stepper" role="group" aria-label={txDag("canvasDag.dial.directInputAria")}>
              <button
                type="button"
                className="pd-step-btn"
                data-dial-step-down="true"
                aria-label={txDag("canvasDag.dial.stepDown")}
                disabled={graded.valueCm <= activeStyle.minCm}
                onClick={() => {
                  setDirectText(null);
                  setActiveValue(graded.valueCm - 0.5);
                }}
              >
                -0.5
              </button>
              <input
                type="number"
                className="pd-direct-input"
                data-dial-direct-input="true"
                aria-label={txDag("canvasDag.dial.directInputAria")}
                min={activeStyle.minCm}
                max={activeStyle.maxCm}
                step={0.5}
                inputMode="decimal"
                value={directText ?? formatCmValue(graded.valueCm)}
                onChange={(event) => {
                  const raw = event.target.value;
                  setDirectText(raw);
                  if (raw.trim() === "") return;
                  const num = Number(raw);
                  if (!Number.isFinite(num)) return;
                  if (num >= activeStyle.minCm && num <= activeStyle.maxCm) {
                    setActiveValue(num);
                  } else if (num > activeStyle.maxCm) {
                    setActiveValue(activeStyle.maxCm);
                    setDirectText(formatCmValue(activeStyle.maxCm));
                  }
                }}
                onBlur={() => commitDirectInput(directText)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitDirectInput(directText);
                    event.currentTarget.blur();
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    setDirectText(null);
                    event.currentTarget.blur();
                  }
                }}
              />
              <span className="pd-direct-unit">cm</span>
              <button
                type="button"
                className="pd-step-btn"
                data-dial-step-up="true"
                aria-label={txDag("canvasDag.dial.stepUp")}
                disabled={graded.valueCm >= activeStyle.maxCm}
                onClick={() => {
                  setDirectText(null);
                  setActiveValue(graded.valueCm + 0.5);
                }}
              >
                +0.5
              </button>
            </div>
            {!isAlignedWithBaseline ? (
              <em className="pd-stage-delta">{graded.silhouette.dimension.deltaText}</em>
            ) : null}
          </div>

          {stretchCheck.isWarning ? (
            <span className="pd-stretch-warn" role="status">
              <AlertTriangle size={13} aria-hidden="true" />
              {tx("parametricDial.stretchWarn")}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Hero Editorial Drafting Stage (Full & Visual) */}
      {!isControls ? (
      <div className={isVisual ? "pd-stage-pure" : "pd-stage"}>
        {/* Subtle top-left live identity & direct cm numeric stepper (Full Only) */}
        {!isVisual ? (
        <div className="pd-stage-readout">
          <span className="pd-stage-style-name">{activeStyleTitle}</span>
          <div
            className="pd-stage-metric-row"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <span className="pd-stage-metric-label">{activeMeasureLabel}</span>
            <div className="pd-direct-stepper" role="group" aria-label={txDag("canvasDag.dial.directInputAria")}>
              <button
                type="button"
                className="pd-step-btn"
                data-dial-step-down="true"
                aria-label={txDag("canvasDag.dial.stepDown")}
                disabled={graded.valueCm <= activeStyle.minCm}
                onClick={() => {
                  setDirectText(null);
                  setActiveValue(graded.valueCm - 0.5);
                }}
              >
                -0.5
              </button>
              <input
                type="number"
                className="pd-direct-input"
                data-dial-direct-input="true"
                aria-label={txDag("canvasDag.dial.directInputAria")}
                min={activeStyle.minCm}
                max={activeStyle.maxCm}
                step={0.5}
                inputMode="decimal"
                value={directText ?? formatCmValue(graded.valueCm)}
                onChange={(event) => {
                  const raw = event.target.value;
                  setDirectText(raw);
                  if (raw.trim() === "") return;
                  const num = Number(raw);
                  if (!Number.isFinite(num)) return;
                  if (num >= activeStyle.minCm && num <= activeStyle.maxCm) {
                    setActiveValue(num);
                  } else if (num > activeStyle.maxCm) {
                    setActiveValue(activeStyle.maxCm);
                    setDirectText(formatCmValue(activeStyle.maxCm));
                  }
                }}
                onBlur={() => commitDirectInput(directText)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitDirectInput(directText);
                    event.currentTarget.blur();
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    setDirectText(null);
                    event.currentTarget.blur();
                  }
                }}
              />
              <span className="pd-direct-unit">cm</span>
              <button
                type="button"
                className="pd-step-btn"
                data-dial-step-up="true"
                aria-label={txDag("canvasDag.dial.stepUp")}
                disabled={graded.valueCm >= activeStyle.maxCm}
                onClick={() => {
                  setDirectText(null);
                  setActiveValue(graded.valueCm + 0.5);
                }}
              >
                +0.5
              </button>
            </div>
            {!isAlignedWithBaseline ? (
              <em className="pd-stage-delta">{graded.silhouette.dimension.deltaText}</em>
            ) : null}
          </div>
          {stretchCheck.isWarning ? (
            <span className="pd-stretch-warn" role="status">
              <AlertTriangle size={13} aria-hidden="true" />
              {tx("parametricDial.stretchWarn")}
            </span>
          ) : null}
        </div>
        ) : null}

        {/* Single floating frosted glass capsule: Silhouette / Flat Pattern (Full Only) */}
        {!isVisual ? (
        <div className="pd-view-capsule" role="group">
          <button
            type="button"
            className={`pd-view-btn${viewMode === "silhouette" ? " is-active" : ""}`}
            onClick={() => setViewMode("silhouette")}
          >
            {tx("parametricDial.viewSilhouette")}
          </button>
          <button
            type="button"
            className={`pd-view-btn${viewMode === "pattern" ? " is-active" : ""}`}
            onClick={() => setViewMode("pattern")}
          >
            {tx("parametricDial.viewPattern")}
          </button>
        </div>
        ) : null}

        {/* Crisp Editorial Drawing: real garment technical flat by default in visual mode, live graded SVG once tuned */}
        {isVisual && garment.technicalSvg && !focusStyleId && savedDials.length === 0 && isAlignedWithBaseline ? (
          <img
            src={garment.technicalSvg}
            alt={activeStyleTitle}
            className="pd-stage-real-flat"
            draggable={false}
          />
        ) : (
        <svg
          viewBox={`0 0 ${DIAL_SVG_VIEW_W} ${DIAL_SVG_VIEW_H}`}
          preserveAspectRatio="xMidYMid meet"
          className={isVisual ? "pd-stage-svg pd-stage-svg-visual" : "pd-stage-svg"}
          data-dial-svg="true"
          data-style-id={activeStyle.id}
          data-value-cm={graded.valueCm}
          aria-label={`${activeStyleTitle} ${activeMeasureLabel} ${formatCmValue(graded.valueCm)} cm`}
        >
          <defs>
            <linearGradient id={`${svgUid}-fabric`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.97" />
              <stop offset="52%" stopColor="#F5F2EC" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#EAE5DC" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id={`${svgUid}-paper`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#EFECE4" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id={`${svgUid}-trough`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#171614" stopOpacity="0.02" />
              <stop offset="45%" stopColor="#171614" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#171614" stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id={`${svgUid}-backhem`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#171614" stopOpacity="0.19" />
              <stop offset="100%" stopColor="#171614" stopOpacity="0.07" />
            </linearGradient>
            {graded.silhouette.parts.map((part) => (
              <clipPath key={`clip-${part.id}`} id={`${svgUid}-clip-${part.id}`}>
                <path d={part.outlinePath} />
              </clipPath>
            ))}
          </defs>

          {viewMode === "silhouette" ? (
            <>
              {/* Studio drafting datum hairlines */}
              <g className="pd-guides" opacity="0.5">
                <line
                  x1={graded.silhouette.centerX}
                  y1={12}
                  x2={graded.silhouette.centerX}
                  y2={DIAL_SVG_VIEW_H - 28}
                  stroke="currentColor"
                  strokeWidth="0.7"
                  strokeDasharray="2.5 3.5"
                  opacity="0.28"
                />
                <line
                  x1={22}
                  y1={graded.silhouette.topGuideY}
                  x2={DIAL_SVG_VIEW_W - 22}
                  y2={graded.silhouette.topGuideY}
                  stroke="currentColor"
                  strokeWidth="0.55"
                  opacity="0.1"
                />
                <line
                  x1={22}
                  y1={graded.silhouette.bottomGuideY}
                  x2={DIAL_SVG_VIEW_W - 22}
                  y2={graded.silhouette.bottomGuideY}
                  stroke="currentColor"
                  strokeWidth="0.55"
                  opacity="0.11"
                />
              </g>

              {/* Dashed vermilion baseline ghost (underlay) */}
              <g
                data-dial-ghost="true"
                opacity={isAlignedWithBaseline ? 0.24 : 0.9}
              >
                {graded.silhouette.ghostOutlines.map((ghost) => (
                  <path
                    key={ghost.id}
                    d={ghost.path}
                    fill="var(--accent, #C45A2D)"
                    fillOpacity={isAlignedWithBaseline ? 0.025 : 0.06}
                    stroke="var(--accent, #C45A2D)"
                    strokeWidth="1.2"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </g>

              {/* Active layered garment parts */}
              {graded.silhouette.parts.map((part) => (
                <g key={part.id} data-part-kind={part.kind}>
                  {part.backHemShadowPath ? (
                    <path
                      d={part.backHemShadowPath}
                      fill={`url(#${svgUid}-backhem)`}
                      stroke="currentColor"
                      strokeOpacity="0.24"
                      strokeWidth="0.8"
                      strokeLinejoin="round"
                    />
                  ) : null}

                  {part.backNeckPath ? (
                    <path
                      d={part.backNeckPath}
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.34"
                      strokeWidth="0.9"
                      strokeLinecap="round"
                    />
                  ) : null}

                  <path d={part.outlinePath} fill={`url(#${svgUid}-fabric)`} />

                  {/* Clipped interior folds & construction hairlines */}
                  <g clipPath={`url(#${svgUid}-clip-${part.id})`}>
                    {part.folds.map((fold) => (
                      <g key={fold.id} opacity={fold.intensity}>
                        <path d={fold.troughPath} fill={`url(#${svgUid}-trough)`} />
                        <path
                          d={fold.creasePath}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="0.82"
                          strokeOpacity="0.42"
                          strokeLinecap="round"
                        />
                      </g>
                    ))}
                    {part.trims.map((trim) => (
                      <path
                        key={trim.id}
                        d={trim.path}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="0.8"
                        strokeDasharray={trim.dashed ? "2.4 2.4" : undefined}
                        strokeOpacity={trim.opacity ?? 0.36}
                        strokeLinecap="round"
                      />
                    ))}
                  </g>

                  {/* Primary ink garment contour */}
                  <path
                    d={part.outlinePath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.45"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              ))}

              {/* Subtle vermilion ghost overlay when expanded beyond baseline */}
              {!isAlignedWithBaseline && graded.deltaCm > 0 ? (
                <g data-dial-ghost-overlay="true" opacity="0.58">
                  {graded.silhouette.ghostOutlines.map((ghost) => (
                    <path
                      key={`over-${ghost.id}`}
                      d={ghost.path}
                      fill="none"
                      stroke="var(--accent, #C45A2D)"
                      strokeWidth="1.05"
                      strokeDasharray="3.8 3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))}
                </g>
              ) : null}

              {/* Editorial dimension span bracket & rounded pill */}
              <g className="pd-dim-group">
                {graded.silhouette.dimension.orientation === "horizontal" ? (
                  <>
                    <line
                      x1={graded.silhouette.dimension.x1}
                      y1={graded.silhouette.dimension.y1}
                      x2={graded.silhouette.dimension.x2}
                      y2={graded.silhouette.dimension.y2}
                      stroke="currentColor"
                      strokeWidth="0.85"
                      strokeOpacity="0.36"
                    />
                    <line
                      x1={graded.silhouette.dimension.x1}
                      y1={graded.silhouette.dimension.y1 - 3}
                      x2={graded.silhouette.dimension.x1}
                      y2={graded.silhouette.dimension.y1 + 3}
                      stroke="currentColor"
                      strokeWidth="0.9"
                      strokeOpacity="0.48"
                    />
                    <line
                      x1={graded.silhouette.dimension.x2}
                      y1={graded.silhouette.dimension.y2 - 3}
                      x2={graded.silhouette.dimension.x2}
                      y2={graded.silhouette.dimension.y2 + 3}
                      stroke="currentColor"
                      strokeWidth="0.9"
                      strokeOpacity="0.48"
                    />
                  </>
                ) : (
                  <>
                    <line
                      x1={graded.silhouette.dimension.x1}
                      y1={graded.silhouette.dimension.y1}
                      x2={graded.silhouette.dimension.x2}
                      y2={graded.silhouette.dimension.y2}
                      stroke="currentColor"
                      strokeWidth="0.85"
                      strokeOpacity="0.36"
                    />
                    <line
                      x1={graded.silhouette.dimension.x1 - 3}
                      y1={graded.silhouette.dimension.y1}
                      x2={graded.silhouette.dimension.x1 + 3}
                      y2={graded.silhouette.dimension.y1}
                      stroke="currentColor"
                      strokeWidth="0.9"
                      strokeOpacity="0.48"
                    />
                    <line
                      x1={graded.silhouette.dimension.x2 - 3}
                      y1={graded.silhouette.dimension.y2}
                      x2={graded.silhouette.dimension.x2 + 3}
                      y2={graded.silhouette.dimension.y2}
                      stroke="currentColor"
                      strokeWidth="0.9"
                      strokeOpacity="0.48"
                    />
                  </>
                )}

                <rect
                  x={graded.silhouette.dimension.labelX - dimPillW / 2}
                  y={graded.silhouette.dimension.labelY - 8}
                  width={dimPillW}
                  height={16}
                  rx={8}
                  fill="#F7F5F0"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeWidth="0.8"
                />
                <text
                  x={graded.silhouette.dimension.labelX}
                  y={graded.silhouette.dimension.labelY + 3.2}
                  textAnchor="middle"
                  fontSize="8.8"
                  fontWeight="600"
                  fill="currentColor"
                  opacity="0.82"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {dimPillLabel}
                </text>
              </g>
            </>
          ) : (
            /* Flat Pattern Mode: Live Graded 2D Pattern Pieces + Dashed Vermilion Baseline */
            <g data-flat-pattern="true">
              {graded.flatPattern.pieces.map((piece) => {
                const labelKey = getPieceLabelKey(piece.name);
                const pieceLabel = labelKey ? tx(labelKey) : piece.name;
                const cutSuffix =
                  piece.cutCount > 1
                    ? ` ${tx("parametricDial.pieceCut", { count: piece.cutCount })}`
                    : "";
                return (
                  <g key={piece.id} data-piece-name={piece.name}>
                    {!isAlignedWithBaseline ? (
                      <path
                        d={piece.ghostOutlinePath}
                        fill="var(--accent, #C45A2D)"
                        fillOpacity="0.05"
                        stroke="var(--accent, #C45A2D)"
                        strokeWidth="1.05"
                        strokeDasharray="3.5 2.5"
                        strokeLinejoin="round"
                      />
                    ) : null}
                    <path
                      d={piece.outlinePath}
                      fill={`url(#${svgUid}-paper)`}
                      stroke="currentColor"
                      strokeWidth="1.35"
                      strokeLinejoin="round"
                    />
                    <line
                      x1={piece.grainline.x}
                      y1={piece.grainline.y1}
                      x2={piece.grainline.x}
                      y2={piece.grainline.y2}
                      stroke="currentColor"
                      strokeWidth="0.7"
                      strokeDasharray="2 2"
                      strokeOpacity="0.34"
                    />
                    <text
                      x={piece.labelX}
                      y={Math.min(DIAL_SVG_VIEW_H - 8, piece.labelY)}
                      textAnchor="middle"
                      fontSize="8.4"
                      fontWeight="500"
                      fill="currentColor"
                      opacity="0.72"
                    >
                      {pieceLabel}
                      {cutSuffix}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </svg>
        )}

        {/* Single compact frosted bottom glass capsule (Visual Only) */}
        {isVisual ? (
          <div className="pd-visual-capsule-wrap" onPointerDown={(e) => e.stopPropagation()}>
            <div className="pd-visual-capsule" data-volume-capsule="true">
              <button
                type="button"
                className="pd-visual-capsule-btn"
                data-spawn-controls="volume"
                aria-label={txDag("canvasDag.visual.tuneVolume")}
                title={`${activeStyleTitle} · ${formatCmValue(graded.valueCm)} cm`}
                onClick={() => onOpenControls?.()}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>{txDag("canvasDag.visual.tuneVolume")}</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
      ) : null}

      {/* Continuous Tactile Slider + Fine 0.5 cm Nudge Buttons */}
      {!isVisual ? (
      <div className={isControls ? "pd-ctrl-deck" : "pd-controls"}>
        <div className="pd-slider-row">
          <button
            type="button"
            className="pd-nudge-btn"
            onClick={() => setActiveValue(graded.valueCm - 0.5)}
            disabled={graded.valueCm <= activeStyle.minCm}
            aria-label={tx("parametricDial.nudgeMinus")}
          >
            <Minus size={14} />
          </button>

          <div className="pd-slider-track-wrap">
            <span
              className="pd-baseline-tick"
              style={{ left: `${baselinePct}%` }}
              aria-hidden="true"
            />
            <input
              type="range"
              className="pd-range-slider"
              min={activeStyle.minCm}
              max={activeStyle.maxCm}
              step={0.5}
              value={graded.valueCm}
              onChange={(event) => setActiveValue(Number(event.target.value))}
              aria-label={`${activeStyleTitle} ${activeMeasureLabel}`}
            />
          </div>

          <button
            type="button"
            className="pd-nudge-btn"
            onClick={() => setActiveValue(graded.valueCm + 0.5)}
            disabled={graded.valueCm >= activeStyle.maxCm}
            aria-label={tx("parametricDial.nudgePlus")}
          >
            <Plus size={14} />
          </button>
        </div>

        {/* 4 Bare Numeric Sweep Preset Anchor Pills */}
        <div className="pd-presets-row">
          {activeStyle.sweep.map((anchorCm, idx) => {
            const isNear = Math.abs(graded.valueCm - anchorCm) < 0.35;
            const isBase = Math.abs(activeStyle.defaultCm - anchorCm) < 0.35;
            const presetLabel = tx(presetKeys[idx]);
            const anchorText = formatCmValue(anchorCm);
            return (
              <button
                key={`${activeStyle.id}-anchor-${idx}`}
                type="button"
                className={`pd-preset-pill${isNear ? " is-active" : ""}${isBase ? " is-baseline" : ""}`}
                title={`${presetLabel} · ${anchorText} cm`}
                aria-label={`${presetLabel} ${anchorText} cm`}
                onClick={() => setActiveValue(anchorCm)}
              >
                <span className="pd-preset-val">{anchorText}</span>
              </button>
            );
          })}
        </div>

        {/* Compact 4-Number Graded Spec Row */}
        <div className="pd-measures-strip">
          {secondaryMeasures.map((entry) => (
            <div
              key={entry.key}
              className={`pd-measure-cell${entry.isPrimary ? " is-primary" : ""}`}
              title={`${entry.label} · ${formatCmValue(entry.valueCm)} cm`}
            >
              <span className="pd-measure-label">{entry.label}</span>
              <span className="pd-measure-value">
                {formatCmValue(entry.valueCm)}
                {Math.abs(entry.diff) >= 0.1 ? (
                  <small className="pd-measure-diff">
                    {entry.diff > 0 ? `+${formatCmValue(entry.diff)}` : formatCmValue(entry.diff)}
                  </small>
                ) : null}
              </span>
            </div>
          ))}
        </div>

        {/* Footer: Compact Dashed Baseline Swatch + Icon Reset + Lock CTA */}
        <div className="pd-footer">
          <div className="pd-footer-meta">
            <span
              className="pd-ghost-legend"
              title={tx("parametricDial.baselineHint", {
                cm: formatCmValue(activeStyle.defaultCm),
              })}
            >
              <span className="pd-ghost-swatch" aria-hidden="true" />
              <span>{formatCmValue(activeStyle.defaultCm)}</span>
            </span>
            {!isAlignedWithBaseline ? (
              <button
                type="button"
                className="pd-quiet-action"
                aria-label={tx("parametricDial.resetBaseline")}
                title={tx("parametricDial.resetBaseline")}
                onClick={handleResetBaseline}
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="pd-footer-actions">
            {savedForActive && onRemoveDial ? (
              <button
                type="button"
                className="pd-remove-btn"
                onClick={() => onRemoveDial(activeStyle.id)}
                aria-label={tx("parametricDial.removeLock")}
                title={tx("parametricDial.removeLock")}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            ) : null}

            <button
              type="button"
              className={`pd-lock-btn${isAlreadyLockedAtCurrent ? " is-locked" : ""}`}
              onClick={handleConfirmLock}
            >
              <Check size={14} aria-hidden="true" />
              <span>
                {isAlreadyLockedAtCurrent
                  ? tx("parametricDial.lockedBadge")
                  : savedForActive
                    ? tx("parametricDial.updateLock")
                    : tx("parametricDial.confirmLock")}
              </span>
            </button>
          </div>
        </div>
      </div>
      ) : null}
    </section>
  );
}
