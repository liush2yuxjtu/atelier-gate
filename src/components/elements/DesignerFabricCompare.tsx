import { Check, ChevronDown, ChevronUp, Grid2x2, Layers } from "lucide-react";
import { useState } from "react";
import {
  ERP_AUDIT_EXAMPLES,
  ERP_STRETCH_TIERS,
  LOCKED_COMPARE_CLOTHS,
  LOCKED_COMPARE_VIEWS,
  getCompareWidthSpanCm,
  getDefaultClothForTier,
} from "../../../shared/fabric-stretch-tiers.mjs";
import { useI18n, type MessageKey } from "../../lib/i18n";
import {
  translateFabricCompare,
  type FabricCompareRedesignKey,
} from "../../lib/i18n/slices/fabricCompareRedesign";
import type { FabricElasticityTier } from "../../lib/types";
import "../../styles/design-system-tokens.css";
import "../../styles/fabric-compare-redesign.css";

type CompareView = (typeof LOCKED_COMPARE_VIEWS)[number];
type CompareClothId = (typeof LOCKED_COMPARE_CLOTHS)[number]["id"];
export type CompareSetup = { layout: "locked" | "grid"; view: CompareView; clothId: CompareClothId };

interface DesignerFabricCompareProps {
  activeTier?: FabricElasticityTier | null;
  initialCloth?: CompareClothId;
  setup?: CompareSetup;
  onSetupChange?: (value: CompareSetup) => void;
  onApplyStretchTier?: (tier: FabricElasticityTier, cloth: CompareClothId) => void;
}

const MAX_HEM_WIDTH_CM = 68.9;
const MIN_HEM_WIDTH_CM = 55.4;

export function DesignerFabricCompare({
  activeTier,
  initialCloth,
  setup,
  onSetupChange,
  onApplyStretchTier,
}: DesignerFabricCompareProps) {
  const { locale, t } = useI18n();
  const [local, setLocal] = useState<CompareSetup>(() => ({
    layout: "locked", view: "front",
    clothId: initialCloth ?? (activeTier ? getDefaultClothForTier(activeTier).id : "woven"),
  }));
  const { layout, view, clothId } = setup ?? local;
  function configure(changes: Partial<CompareSetup>) {
    const next = { ...(setup ?? local), ...changes };
    if (onSetupChange) onSetupChange(next);
    else setLocal(next);
  }
  const [auditOpen, setAuditOpen] = useState(false);
  const [selectedAuditId, setSelectedAuditId] = useState<string>(ERP_AUDIT_EXAMPLES[1].id);

  const tf = (key: FabricCompareRedesignKey, params?: Record<string, string | number>) =>
    translateFabricCompare(locale, key, params);

  const activeCloth =
    LOCKED_COMPARE_CLOTHS.find((c) => c.id === clothId) ?? LOCKED_COMPARE_CLOTHS[1];
  const spanCm = getCompareWidthSpanCm();
  const baseUrl = import.meta.env.BASE_URL;
  const imgSrc = (id: CompareClothId, v: CompareView) =>
    `${baseUrl}data/fabric-compare/${id}/${v}.webp`;

  const widthPct = Math.max(
    18,
    Math.min(100, ((activeCloth.hemWidthCm - 46) / (MAX_HEM_WIDTH_CM - 46)) * 100),
  );
  const activeTierLabel = tf(
    `dfcRedesign.tier.${activeCloth.erpCode}.label` as FabricCompareRedesignKey,
  );

  return (
    <div
      className="dfc-stage"
      data-designer-compare="true"
      data-compare-layout={layout}
      data-compare-cloth={activeCloth.id}
      data-compare-tier={activeCloth.erpCode}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {layout === "locked" ? (
        <div className="dfc-locked-layout">
          {/* Left Hero Studio (>= 72% width): Seamless alabaster full-height Mia */}
          <div className="dfc-canvas-wrap">
            <div className="dfc-locked-canvas" data-locked-avatar="true">
              {LOCKED_COMPARE_CLOTHS.map((cloth) =>
                LOCKED_COMPARE_VIEWS.map((v) => (
                  <img
                    key={`${cloth.id}-${v}`}
                    src={imgSrc(cloth.id as CompareClothId, v)}
                    alt={`${t(`dfc.cloth.${cloth.id}.name` as MessageKey)} · ${tf(`dfcRedesign.view.${v}` as FabricCompareRedesignKey)}`}
                    className={`dfc-locked-img${cloth.id === activeCloth.id && v === view ? " is-active" : ""}`}
                    draggable={false}
                  />
                )),
              )}
            </div>
          </div>

          {/* Right Calm Editorial Rail */}
          <div className="dfc-panel" data-scrollable="true">
            <header className="dfc-panel-head">
              <h3 className="dfc-cloth-title">
                {t(`dfc.cloth.${activeCloth.id}.name` as MessageKey)}
              </h3>
              <p className="dfc-cloth-sub">
                {t(`dfc.cloth.${activeCloth.id}.sub` as MessageKey)}
              </p>
            </header>

            {/* 4 Clean Stretch Feel Pills */}
            <section>
              <div className="dfc-section-label">{tf("dfcRedesign.stretchHeading")}</div>
              <div className="dfc-tier-strip" role="group" aria-label={t("dfc.tierStripAria")}>
                {ERP_STRETCH_TIERS.map((entry) => {
                  const isActive = activeCloth.erpCode === entry.erpCode;
                  return (
                    <button
                      key={entry.erpCode}
                      type="button"
                      data-stretch-tier-btn={entry.erpCode}
                      aria-pressed={isActive}
                      className={`dfc-tier-btn${isActive ? " is-active" : ""}`}
                      onClick={() => configure({ clothId: entry.defaultClothId })}
                    >
                      <span className="dfc-tier-btn-top">
                        <strong>
                          {tf(`dfcRedesign.tier.${entry.erpCode}.label` as FabricCompareRedesignKey)}
                        </strong>
                        <span>{entry.weftRange}</span>
                      </span>
                      <span className="dfc-tier-btn-hint">
                        {tf(`dfcRedesign.tier.${entry.erpCode}.feel` as FabricCompareRedesignKey)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Quiet 5-Fabric Tactile Swatch Strip */}
            <section>
              <div className="dfc-section-label">{tf("dfcRedesign.swatchesHeading")}</div>
              <div className="dfc-swatch-pills" role="group" aria-label={t("dfc.swatchLabel")}>
                {LOCKED_COMPARE_CLOTHS.map((cloth) => {
                  const isSelected = cloth.id === activeCloth.id;
                  return (
                    <button
                      key={cloth.id}
                      type="button"
                      data-compare-swatch={cloth.id}
                      aria-pressed={isSelected}
                      className={`dfc-swatch-pill${isSelected ? " is-active" : ""}`}
                      onClick={() => configure({ clothId: cloth.id })}
                    >
                      <span
                        className="dfc-swatch-dot"
                        data-cloth={cloth.id}
                        aria-hidden="true"
                      />
                      <span>{t(`dfc.cloth.${cloth.id}.name` as MessageKey)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Subtle Hem-Width Visual Bar + Quiet Pattern Note */}
            <section className="dfc-span-bar" aria-label={tf("dfcRedesign.hemSweep")}>
              <div className="dfc-metric-pair">
                <span className="dfc-metric-label">{tf("dfcRedesign.hemSweep")}</span>
                <strong className="dfc-metric-value">
                  {activeCloth.hemWidthCm.toFixed(1)} cm
                </strong>
              </div>
              <div className="dfc-span-track" aria-hidden="true">
                <div className="dfc-span-fill" style={{ width: `${widthPct.toFixed(1)}%` }} />
              </div>
              <div className="dfc-span-axis">
                <span>
                  {tf("dfcRedesign.spanFluid")} {MIN_HEM_WIDTH_CM} cm
                </span>
                <span>
                  {tf("dfcRedesign.spanStructured")} {MAX_HEM_WIDTH_CM} cm
                </span>
              </div>
              <div className="dfc-metric-pair">
                <span className="dfc-metric-label">{tf("dfcRedesign.hemDrop")}</span>
                <span className="dfc-metric-note">
                  {activeCloth.floorClearanceCm} cm
                  {activeCloth.floorClearanceCm < 1
                    ? ` · ${tf("dfcRedesign.nearFloorNote")}`
                    : ""}
                </span>
              </div>
              <p className="dfc-route-note">
                {t(`dfc.tier.${activeCloth.erpCode}.route` as MessageKey)}
              </p>
            </section>

            {/* ONE Primary CTA + Quiet Collapsed Catalog Check Disclosure */}
            <div className="dfc-actions">
              {onApplyStretchTier ? (
                <button
                  type="button"
                  data-apply-stretch-tier={activeCloth.tier}
                  className="dfc-apply-btn"
                  onClick={() => onApplyStretchTier(activeCloth.tier as FabricElasticityTier, activeCloth.id)}
                >
                  <Check size={15} aria-hidden="true" />
                  <span>{tf("dfcRedesign.applyCta", { tier: activeTierLabel })}</span>
                </button>
              ) : null}

              <button
                type="button"
                data-erp-audit-toggle="true"
                aria-expanded={auditOpen}
                className={`dfc-erp-btn${auditOpen ? " is-active" : ""}`}
                onClick={() => setAuditOpen((prev) => !prev)}
              >
                <span>
                  {tf("dfcRedesign.auditLink")} · {tf("dfcRedesign.spanRange", { cm: spanCm.toFixed(1) })}
                </span>
                {auditOpen ? (
                  <ChevronUp size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
              </button>
            </div>

            {auditOpen ? (
              <div className="dfc-erp-drawer" data-erp-audit-drawer="true">
                <div className="dfc-erp-note">{tf("dfcRedesign.auditSummary")}</div>
                <div className="dfc-erp-list">
                  {ERP_AUDIT_EXAMPLES.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      className={`dfc-erp-row${row.id === selectedAuditId ? " is-selected" : ""}`}
                      onClick={() => setSelectedAuditId(row.id)}
                    >
                      <span className="dfc-erp-row-top">
                        <span className="dfc-erp-mono">{row.colorCard}</span>
                        <span className="dfc-erp-status">
                          {row.isConflict
                            ? tf("dfcRedesign.auditRowFlag")
                            : tf("dfcRedesign.auditRowClean")}
                        </span>
                      </span>
                      <span className="dfc-erp-issue">
                        {t(`dfc.erp.${row.id}.issue` as MessageKey)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        /* 5-Cloth Editorial Runway Strip (Hairline Dividers, Full-Height Mia) */
        <div className="dfc-grid-layout">
          <div className="dfc-grid-5">
            {LOCKED_COMPARE_CLOTHS.map((cloth) => {
              const isSelected = cloth.id === activeCloth.id;
              return (
                <button
                  key={cloth.id}
                  type="button"
                  data-grid-cloth={cloth.id}
                  aria-pressed={isSelected}
                  className={`dfc-grid-card${isSelected ? " is-selected" : ""}`}
                  onClick={() => configure({ clothId: cloth.id, layout: "locked" })}
                >
                  <div className="dfc-grid-cell">
                    <img
                      src={imgSrc(cloth.id as CompareClothId, view)}
                      alt={t(`dfc.cloth.${cloth.id}.name` as MessageKey)}
                      className="dfc-grid-img"
                      draggable={false}
                    />
                  </div>
                  <div className="dfc-grid-meta">
                    <strong className="dfc-grid-name">
                      <span
                        className="dfc-swatch-dot"
                        data-cloth={cloth.id}
                        aria-hidden="true"
                      />
                      <span>{t(`dfc.cloth.${cloth.id}.name` as MessageKey)}</span>
                    </strong>
                    <span className="dfc-grid-metric">
                      {tf("dfcRedesign.gridCaption", {
                        width: cloth.hemWidthCm.toFixed(1),
                        drop: cloth.floorClearanceCm,
                      })}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ONE Frosted Floating Bottom Capsule */}
      <div className="fabric-preview-caption" onPointerDown={(e) => e.stopPropagation()}>
        <div role="group" aria-label={t("dfc.viewsAria")} className="fabric-preview-capsule">
          {LOCKED_COMPARE_VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              data-compare-view={v}
              aria-pressed={view === v}
              onClick={() => configure({ view: v })}
            >
              {tf(`dfcRedesign.view.${v}` as FabricCompareRedesignKey)}
            </button>
          ))}
          <span className="lv-cap-divider" aria-hidden="true" />
          <button
            type="button"
            data-compare-layout-toggle="true"
            aria-pressed={layout === "grid"}
            onClick={() => configure({ layout: layout === "locked" ? "grid" : "locked" })}
          >
            {layout === "locked" ? (
              <>
                <Grid2x2 size={14} aria-hidden="true" />
                <span>{tf("dfcRedesign.modeSideBySide")}</span>
              </>
            ) : (
              <>
                <Layers size={14} aria-hidden="true" />
                <span>{tf("dfcRedesign.modeSingle")}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
