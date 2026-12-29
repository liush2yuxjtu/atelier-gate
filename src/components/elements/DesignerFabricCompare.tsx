import { Check, Grid2x2, Layers, ShieldAlert } from "lucide-react";
import { useState } from "react";
import {
  ERP_AUDIT_EXAMPLES,
  ERP_STRETCH_TIERS,
  LOCKED_COMPARE_CLOTHS,
  LOCKED_COMPARE_VIEWS,
  getCompareWidthSpanCm,
  getDefaultClothForTier,
  getErpStretchTier,
} from "../../../shared/fabric-stretch-tiers.mjs";
import { useI18n, type MessageKey } from "../../lib/i18n";
import type { FabricElasticityTier } from "../../lib/types";

type CompareView = (typeof LOCKED_COMPARE_VIEWS)[number];
type CompareClothId = (typeof LOCKED_COMPARE_CLOTHS)[number]["id"];

interface DesignerFabricCompareProps {
  activeTier?: FabricElasticityTier | null;
  onApplyStretchTier?: (tier: FabricElasticityTier) => void;
}

export function DesignerFabricCompare({
  activeTier,
  onApplyStretchTier,
}: DesignerFabricCompareProps) {
  const { t } = useI18n();
  const [layout, setLayout] = useState<"locked" | "grid">("locked");
  const [view, setView] = useState<CompareView>("front");
  const [clothId, setClothId] = useState<CompareClothId>(() =>
    activeTier ? (getDefaultClothForTier(activeTier).id as CompareClothId) : "woven",
  );
  const [erpOpen, setErpOpen] = useState(false);
  const [selectedErpId, setSelectedErpId] = useState<string>(ERP_AUDIT_EXAMPLES[1].id);

  const activeCloth =
    LOCKED_COMPARE_CLOTHS.find((c) => c.id === clothId) ?? LOCKED_COMPARE_CLOTHS[1];
  const tierMeta = getErpStretchTier(activeCloth.tier);
  const spanCm = getCompareWidthSpanCm();
  const baseUrl = import.meta.env.BASE_URL;
  const imgSrc = (id: CompareClothId, v: CompareView) =>
    `${baseUrl}data/fabric-compare/${id}/${v}.webp`;
  const activeErpRow =
    ERP_AUDIT_EXAMPLES.find((row) => row.id === selectedErpId) ?? ERP_AUDIT_EXAMPLES[1];
  const widthPct = Math.max(20, Math.min(100, (activeCloth.hemWidthCm / 68.9) * 100));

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
          {/* Exact 679:835 pixel-locked static Mia avatar canvas: instant display swap, 0.00 px jump */}
          <div className="dfc-canvas-wrap">
            <div className="dfc-locked-canvas" data-locked-avatar="true">
              {LOCKED_COMPARE_CLOTHS.map((cloth) =>
                LOCKED_COMPARE_VIEWS.map((v) => (
                  <img
                    key={`${cloth.id}-${v}`}
                    src={imgSrc(cloth.id as CompareClothId, v)}
                    alt={`${t(`dfc.cloth.${cloth.id}.name` as MessageKey)} · ${t(`dfc.view.${v}` as MessageKey)}`}
                    className={`dfc-locked-img${cloth.id === activeCloth.id && v === view ? " is-active" : ""}`}
                    draggable={false}
                  />
                )),
              )}
              <div className="dfc-floor-line" aria-hidden="true" />
              <span className="dfc-lock-pill">{t("dfc.lockedBadge")}</span>
            </div>
          </div>

          {/* Right Designer 4-3-2-1 Stretch Selector Panel */}
          <div className="dfc-panel" data-scrollable="true">
            <div className="dfc-panel-head">
              <div className="dfc-title-wrap">
                <strong className="dfc-cloth-title">
                  {t(`dfc.cloth.${activeCloth.id}.name` as MessageKey)}
                </strong>
                <span className={`dfc-tier-badge tier-${activeCloth.erpCode}`}>
                  {t(`dfc.tier.${activeCloth.erpCode}.short` as MessageKey)} · {tierMeta.weftRange}
                </span>
              </div>
              <span className="dfc-delta-pill">
                {t("dfc.spanBadge", { cm: spanCm.toFixed(1) })}
              </span>
            </div>

            <p className="dfc-cloth-sub">
              {t(`dfc.cloth.${activeCloth.id}.sub` as MessageKey)}
            </p>

            {/* 4 · 3 · 2 · 1 Stretch Tier Strip */}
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
                    onClick={() => setClothId(entry.defaultClothId as CompareClothId)}
                  >
                    <span className="dfc-tier-btn-top">
                      <strong>{t(`dfc.tier.${entry.erpCode}.short` as MessageKey)}</strong>
                      <span>{entry.weftRange}</span>
                    </span>
                    <span className="dfc-tier-btn-hint">
                      {t(`dfc.tier.${entry.erpCode}.hint` as MessageKey)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Real CLO 3D Measured Hem Width & Floor Clearance */}
            <div className="dfc-kpi-grid">
              <div className="dfc-kpi">
                <span className="dfc-kpi-label">{t("dfc.metricWidth")}</span>
                <strong className="dfc-kpi-val">{activeCloth.hemWidthCm.toFixed(1)} cm</strong>
              </div>
              <div className="dfc-kpi">
                <span className="dfc-kpi-label">{t("dfc.metricFloor")}</span>
                <strong className={`dfc-kpi-val${activeCloth.floorClearanceCm < 1 ? " is-danger" : ""}`}>
                  {activeCloth.floorClearanceCm} cm
                </strong>
              </div>
              <div className="dfc-kpi dfc-kpi-wide">
                <span className="dfc-kpi-label">{t("dfc.metricRoute")}</span>
                <strong className="dfc-kpi-route">
                  {t(`dfc.tier.${activeCloth.erpCode}.route` as MessageKey)}
                </strong>
              </div>
            </div>

            {/* Hem Width Span Bar (Max 68.9 cm vs Active vs Min 55.4 cm) */}
            <div className="dfc-span-bar">
              <div className="dfc-span-row">
                <span>{t("dfc.spanMax")}</span>
                <div className="dfc-span-track">
                  <div className="dfc-span-fill is-max" style={{ width: "100%" }} />
                </div>
                <strong>68.9 cm</strong>
              </div>
              <div className="dfc-span-row">
                <span>{t("dfc.spanCurrent")}</span>
                <div className="dfc-span-track">
                  <div className="dfc-span-fill is-cur" style={{ width: `${widthPct.toFixed(1)}%` }} />
                </div>
                <strong>{activeCloth.hemWidthCm.toFixed(1)} cm</strong>
              </div>
              <div className="dfc-span-row">
                <span>{t("dfc.spanMin")}</span>
                <div className="dfc-span-track">
                  <div className="dfc-span-fill is-min" style={{ width: "80.4%" }} />
                </div>
                <strong>55.4 cm</strong>
              </div>
            </div>

            {/* 5-Cloth Quick Swatch Pills */}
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
                    onClick={() => setClothId(cloth.id as CompareClothId)}
                  >
                    <span className={`dfc-tier-dot tier-${cloth.erpCode}`}>{cloth.erpCode}</span>
                    <span>{t(`dfc.cloth.${cloth.id}.name` as MessageKey)}</span>
                  </button>
                );
              })}
            </div>

            {/* Primary Designer CTA + Collapsible ERP 4-3-2-1 Cell Audit */}
            <div className="dfc-actions">
              {onApplyStretchTier ? (
                <button
                  type="button"
                  data-apply-stretch-tier={activeCloth.tier}
                  className="dfc-apply-btn"
                  onClick={() => onApplyStretchTier(activeCloth.tier as FabricElasticityTier)}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>
                    {t("dfc.applyTierCta", {
                      tier: t(`dfc.tier.${activeCloth.erpCode}.short` as MessageKey),
                    })}
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                data-erp-audit-toggle="true"
                aria-expanded={erpOpen}
                className={`dfc-erp-btn${erpOpen ? " is-active" : ""}`}
                onClick={() => setErpOpen((v) => !v)}
              >
                <ShieldAlert size={13} aria-hidden="true" />
                <span>{t("dfc.erpAuditToggle")}</span>
              </button>
            </div>

            {erpOpen ? (
              <div className="dfc-erp-drawer" data-erp-audit-drawer="true">
                <div className="dfc-erp-note">{t("dfc.erpScaleNote")}</div>
                <div className="dfc-erp-list">
                  {ERP_AUDIT_EXAMPLES.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      className={`dfc-erp-row${row.id === activeErpRow.id ? " is-selected" : ""}`}
                      onClick={() => setSelectedErpId(row.id)}
                    >
                      <span className="dfc-erp-mono">#{row.row} · {row.spu}</span>
                      <span className={`dfc-erp-pill${row.isConflict ? " is-bad" : " is-ok"}`}>
                        {t(`dfc.tier.${row.erpCode}.short` as MessageKey)}{row.isConflict ? "!" : ""}
                      </span>
                      <span className="dfc-erp-issue">
                        {t(`dfc.erp.${row.id}.issue` as MessageKey)}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="dfc-erp-cells">
                  {activeErpRow.cells.map((cell) => (
                    <div key={cell.ref} className={`dfc-erp-cell${cell.bad ? " is-bad" : ""}`}>
                      <div className="dfc-erp-cell-top">
                        <span>{t(`dfc.erpCell.${cell.key}` as MessageKey)}</span>
                        <strong>{cell.ref}</strong>
                      </div>
                      <div className="dfc-erp-cell-val">{cell.val}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        /* 5-Cloth Side-by-Side Synchronized Visual Matrix */
        <div className="dfc-grid-layout" data-scrollable="true">
          <div className="dfc-grid-head">
            <span className="dfc-lock-pill">{t("dfc.gridHint")}</span>
            <span className="dfc-delta-pill">
              {t("dfc.spanBadge", { cm: spanCm.toFixed(1) })}
            </span>
          </div>
          <div className="dfc-grid-5">
            {LOCKED_COMPARE_CLOTHS.map((cloth) => (
              <button
                key={cloth.id}
                type="button"
                data-grid-cloth={cloth.id}
                className={`dfc-grid-card${cloth.isMax ? " is-max" : cloth.isMin ? " is-min" : ""}`}
                onClick={() => {
                  setClothId(cloth.id as CompareClothId);
                  setLayout("locked");
                }}
              >
                <div className="dfc-grid-cell">
                  <img
                    src={imgSrc(cloth.id as CompareClothId, view)}
                    alt={t(`dfc.cloth.${cloth.id}.name` as MessageKey)}
                    className="dfc-grid-img"
                    draggable={false}
                  />
                  <span className={`dfc-grid-tier tier-${cloth.erpCode}`}>
                    {t(`dfc.tier.${cloth.erpCode}.short` as MessageKey)}
                  </span>
                  {cloth.isMax ? (
                    <span className="dfc-grid-flag is-max">{t("dfc.flagMax")}</span>
                  ) : cloth.isMin ? (
                    <span className="dfc-grid-flag is-min">{t("dfc.flagMin")}</span>
                  ) : null}
                  <div className="dfc-floor-line" aria-hidden="true" />
                </div>
                <div className="dfc-grid-meta">
                  <strong>{t(`dfc.cloth.${cloth.id}.name` as MessageKey)}</strong>
                  <span className={cloth.isMin ? "is-danger" : ""}>
                    {cloth.hemWidthCm.toFixed(1)} cm · {cloth.floorClearanceCm} cm
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ONE Frosted Bottom Control Capsule (DESIGN.md compliant) */}
      <div className="fabric-preview-caption" onPointerDown={(e) => e.stopPropagation()}>
        <div role="group" aria-label={t("dfc.viewsAria")} className="fabric-preview-capsule">
          {LOCKED_COMPARE_VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              data-compare-view={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {t(`dfc.view.${v}` as MessageKey)}
            </button>
          ))}
          <span className="lv-cap-divider" aria-hidden="true" />
          <button
            type="button"
            data-compare-layout-toggle="true"
            aria-pressed={layout === "grid"}
            onClick={() => setLayout((prev) => (prev === "locked" ? "grid" : "locked"))}
          >
            {layout === "locked" ? (
              <>
                <Grid2x2 size={13} aria-hidden="true" />
                <span>{t("dfc.modeGrid")}</span>
              </>
            ) : (
              <>
                <Layers size={13} aria-hidden="true" />
                <span>{t("dfc.modeLocked")}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
