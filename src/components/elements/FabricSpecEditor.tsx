import { useEffect, useState, type CSSProperties } from "react";
import {
  CUFF_ELASTIC_TIERS,
  ELASTICITY_TIERS,
  hasCompleteTopology,
  INTERLINING_ZONES,
  TOPOLOGY_OPTIONS,
  VOLUME_TIERS,
} from "../../../shared/garment-spec.mjs";
import { COMPANY_FABRICS, loadStockFabrics, toFabricSelection, type FabricCatalogEntry } from "../../lib/fabricCatalog";
import { buildGarmentFeel, getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n } from "../../lib/i18n";
import { resolveOptionHintVisual } from "../../lib/optionHints";
import { getShirtChestMinimum } from "../../lib/shirtEase";
import type { GarmentPackage, NodeHintProps, TopologyField } from "../../lib/types";
import { Fabric3DPreviewPlaceholder } from "./Fabric3DPreviewPlaceholder";
import { OptionConfirmedCheck, OptionHintBar, OptionHintProb } from "./OptionHintPrimitives";

const TOPOLOGY_FIELDS = Object.keys(TOPOLOGY_OPTIONS) as TopologyField[];
const SECTIONS = ["stock", "topology", "feel"] as const;
const HINT_THRESHOLDS = [75, 80, 85, 90, 95];
const LININGS = ["full_lined", "half_lined", "unlined_sheer"] as const;
const VOLUMES = ["fitted", "soft_a", "balloon", "full_flare"] as const satisfies readonly (keyof typeof VOLUME_TIERS)[];
const CUFFS = ["loose", "soft_gather", "tight_balloon"] as const satisfies readonly (keyof typeof CUFF_ELASTIC_TIERS)[];

const OPTION_DRAWINGS = {
  separate_collar: "M9 29Q24 39 39 29 M16 10h16v10H16z",
  integrated_collar: "M9 31 17 11h14l8 20 M15 21h18",
  bound_collar: "M8 15Q24 36 40 15 M8 20Q24 41 40 20",
  set_in: "M5 21 14 13h20l9 8-7 12-7-5v12H19V28l-7 5z M14 13l5 15 M34 13l-5 15",
  raglan: "M5 21 18 12h12l13 9-7 12-7-5v12H19V28l-7 5z M18 12l-7 17 M30 12l7 17",
  kimono: "M3 19 17 12h14l14 7-5 16-9-3v8H17v-8l-9 3z",
  sleeveless_cutout: "M16 12h5q3 8 6 0h5q-2 10 4 15l-4 13H16l-4-13q6-5 4-15z M16 16l-4 5 M32 16l4 5",
  no_dart: "M12 13h24v26H12z",
  bust_waist_dart: "M12 13h24v26H12z M12 24l11 3-11 3m12 9v-8",
  underbust_seam: "M12 13h24v26H12z M12 26h24",
  princess_seam: "M12 13h24v26H12z M20 13q-5 11-2 26m10-26q5 11 2 26",
  single_fabric: "M9 13h30v26H9z",
  spliced_panels: "M6 13h15v26H6z M27 13h15v26H27z M31 18l7 7m-7 2 7 7",
  single_fold: "M8 21h32v7H8z M13 33h22",
  binding: "M10 20h28q6 0 6 5t-6 5H10q-6 0-6-5t6-5z",
  facing_rib: "M8 18h32v14H8z M14 20v10m7-10v10m7-10v10m6-10v10",
  fitted: "M15 11h18l-2 29H17z",
  soft_a: "M15 11h18l7 29H8z",
  balloon: "M15 11h18q21 19 0 29H15q-21-10 0-29z",
  full_flare: "M15 11h18l13 27q-22 9-44 0z M19 18l-5 20m15-20 5 20",
  loose: "M12 13h24v24H12z",
  soft_gather: "M10 13h28l-7 24H17z M17 30q7 4 14 0",
  tight_balloon: "M9 13h30q7 16-8 24H17Q2 29 9 13z M17 31q7 4 14 0",
} as const;

function OptionDrawing({ option }: { option: keyof typeof OPTION_DRAWINGS }) {
  return (
    <svg viewBox="0 0 48 48" className="spec-option-drawing" aria-hidden="true">
      <path d={OPTION_DRAWINGS[option]} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface FabricSpecEditorProps extends NodeHintProps {
  garment: GarmentPackage;
  onChange: (patch: Partial<GarmentPackage>, label: string) => void;
}

export function FabricSpecEditor({
  garment,
  optionHints,
  showHints = true,
  onChange,
}: FabricSpecEditorProps) {
  const { t, locale } = useI18n();
  const spec = getGarmentSpec(garment);
  const { fabric, topology, feel } = spec;
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("stock");
  const [threshold, setThreshold] = useState(95);
  const catalogUrl = import.meta.env.VITE_ATELIER_FABRIC_CATALOG_URL as string | undefined;
  const [stock, setStock] = useState<FabricCatalogEntry[]>([]);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [blockedChest, setBlockedChest] = useState<number | null>(null);

  useEffect(() => {
    if (!catalogUrl) return;
    const request = new AbortController();
    void loadStockFabrics(catalogUrl, request.signal).then(setStock).catch(() => {
      if (!request.signal.aborted) setCatalogFailed(true);
    });
    return () => request.abort();
  }, [catalogUrl]);

  const list: readonly FabricCatalogEntry[] = [...COMPANY_FABRICS, ...stock];
  const hasTopologyHints = showHints && TOPOLOGY_FIELDS.some((field) => optionHints?.[`topology_${field}`]);

  function chooseFabric(entry: FabricCatalogEntry) {
    const nextFabric = toFabricSelection(entry);
    const measurements = spec.measurements;
    if (measurements.locked && measurements.shirtFitTier && measurements.baseSize && measurements.pom.chest !== null) {
      const minimum = getShirtChestMinimum(measurements.baseSize, nextFabric);
      if (measurements.pom.chest < minimum) {
        setBlockedChest(minimum);
        return;
      }
    }
    setBlockedChest(null);
    const { warpStretchPct, weftStretchPct, gsm } = entry.physics;
    const stretchLevel = warpStretchPct === null && weftStretchPct === null
      ? undefined
      : Math.max(warpStretchPct ?? 0, weftStretchPct ?? 0);
    onChange({
      garmentSpec: { ...spec, fabric: nextFabric },
      fabric: entry.fabricClass,
      fabricConfirmed: true,
      gsmWeight: gsm,
      stretchLevel,
    }, t("fabric.triggerSelect", { label: entry.name[locale] }));
  }

  function setFeel(next: Partial<Pick<typeof feel, "volumeTier" | "cuffElasticTier" | "interlining">>) {
    const { volumeTier, cuffElasticTier, interlining } = { ...feel, ...next };
    onChange({
      garmentSpec: { ...spec, feel: buildGarmentFeel(volumeTier, cuffElasticTier, interlining) },
    }, t("v2.section.feel"));
  }

  return (
    <>
      <Fabric3DPreviewPlaceholder
        fabricSkuId={fabric?.skuId ?? null}
        interlining={feel.interlining}
        cuffElasticTier={feel.cuffElasticTier}
        volumeTier={feel.volumeTier}
        embedUrl={import.meta.env.VITE_ATELIER_FABRIC_PREVIEW_URL}
      />
      <div className="fabric-spec-controls">
        <div className="spec-section-bar" role="group" aria-label={t("v2.sections")}>
          {SECTIONS.map((id) => (
            <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>
              {t(`v2.section.${id}`)}
              {id === "topology" && !hasCompleteTopology(topology) ? <span className="spec-required-dot" aria-hidden="true" /> : null}
            </button>
          ))}
          {fabric ? <span className="spec-route-chip">{t(`v2.route.${fabric.prototypeRoute}`)}</span> : null}
        </div>

        <div key={section} className="spec-editor-panel" data-scrollable="true">
          {section === "stock" ? (
            <>
              <p className="spec-quiet"><strong>{t("v2.catalog.stock")}</strong> · {t("v2.catalog.inferred")}</p>
              {catalogFailed ? <p className="spec-quiet">{t("v2.catalog.failed")}</p> : null}
              {blockedChest !== null && spec.measurements.locked ? (
                <p className="spec-warning" role="status">{t("v2.catalog.unlockChest", { value: blockedChest })}</p>
              ) : null}
              {ELASTICITY_TIERS.map((tier) => {
                const entries = list.filter((entry) => entry.elasticityTier === tier);
                if (!entries.length) return null;
                return (
                  <fieldset key={tier} className="spec-option-group">
                    <legend>{t(`v2.elasticity.${tier}`)}</legend>
                    <div className="spec-option-grid">
                      {entries.map((entry) => {
                        const selected = fabric?.skuId === entry.skuId && fabric.availability === entry.availability;
                        return (
                          <button key={entry.skuId} type="button" aria-pressed={selected} data-selected={selected}
                            className="luna-opt spec-option spec-swatch-option" onClick={() => chooseFabric(entry)}>
                            <span className="spec-swatch" data-fabric={entry.fabricClass}
                              style={{ "--swatch-color": entry.color } as CSSProperties} aria-hidden="true" />
                            <strong>{entry.name[locale]}</strong>
                            {entry.company ? (
                              <>
                                <span className="spec-quiet">{entry.company.colorCard}</span>
                                <span className="spec-quiet">{t("v2.catalog.dimensions", {
                                  gsm: entry.company.gsm,
                                  width: entry.company.widthCm,
                                })}</span>
                                {entry.company.risk.map((risk) => (
                                  <span className="spec-warning" key={risk.en}>{risk[locale]}</span>
                                ))}
                              </>
                            ) : <span className="spec-quiet">{entry.feel?.[locale]}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </>
          ) : section === "topology" ? (
            <>
              {hasTopologyHints ? (
                <label className="spec-threshold">{t("v2.hint.threshold")}
                  <select value={threshold} onChange={(event) => setThreshold(Number(event.target.value))}>
                    {HINT_THRESHOLDS.map((pct) => <option value={pct} key={pct}>{pct}%</option>)}
                  </select>
                </label>
              ) : null}
              {TOPOLOGY_FIELDS.map((field) => {
                const choice = topology[field];
                const hint = optionHints?.[`topology_${field}`];
                return (
                  <fieldset key={field} className="spec-option-group">
                    <legend>
                      {t(`v2.topologyField.${field}`)}
                      {showHints && !choice && hint?.status === "abstain" ? (
                        <span className="spec-quiet"> · {t(hint.reasonCode === "missing_back" ? "v2.hint.missingBack" : "v2.hint.manual")}</span>
                      ) : null}
                    </legend>
                    <div className="spec-option-grid">
                      {TOPOLOGY_OPTIONS[field].map((option) => {
                        const selected = choice === option;
                        const label = t(`v2.topology.${option}`);
                        const visual = resolveOptionHintVisual(hint, option, choice, showHints && !choice, false, threshold / 100);
                        return (
                          <button key={option} type="button" aria-pressed={selected} data-selected={selected}
                            data-hint={visual.dataHint} className="luna-opt spec-option"
                            onClick={() => onChange({
                              garmentSpec: { ...spec, topology: { ...topology, [field]: option } },
                            }, label)}>
                            {selected ? <OptionConfirmedCheck /> : null}
                            <OptionDrawing option={option} />
                            <span>{label}</span>
                            <OptionHintProb visual={visual} />
                            <OptionHintBar barWidthPct={visual.barWidthPct} />
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </>
          ) : (
            <>
              <fieldset className="spec-option-group">
                <legend>{t("v2.volume")}</legend>
                <div className="spec-option-grid">
                  {VOLUMES.map((tier) => (
                    <button key={tier} type="button" aria-pressed={feel.volumeTier === tier}
                      data-selected={feel.volumeTier === tier} className="luna-opt spec-option"
                      onClick={() => setFeel({ volumeTier: tier })}>
                      <OptionDrawing option={tier} />{t(`v2.volume.${tier}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="spec-option-group">
                <legend>{t("v2.cuff")}</legend>
                <div className="spec-option-grid">
                  {CUFFS.map((tier) => (
                    <button key={tier} type="button" aria-pressed={feel.cuffElasticTier === tier}
                      data-selected={feel.cuffElasticTier === tier} className="luna-opt spec-option"
                      onClick={() => setFeel({ cuffElasticTier: tier })}>
                      <OptionDrawing option={tier} />{t(`v2.cuff.${tier}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="spec-option-group">
                <legend>{t("v2.interlining")}</legend>
                <div className="spec-option-grid">
                  {INTERLINING_ZONES.map((zone) => (
                    <label className="spec-interlining" key={zone}>
                      <input type="checkbox" checked={feel.interlining[zone]}
                        onChange={(event) => setFeel({ interlining: { ...feel.interlining, [zone]: event.target.checked } })} />
                      {t(`v2.interlining.${zone}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="spec-threshold">{t("v2.lining")}
                <select value={garment.lining} onChange={(event) => onChange({
                  lining: event.target.value as GarmentPackage["lining"],
                }, t("fabric.triggerLining"))}>
                  {LININGS.map((lining) => <option value={lining} key={lining}>{t(`fabric.lining.${lining}`)}</option>)}
                </select>
              </label>
            </>
          )}
        </div>
      </div>
    </>
  );
}
