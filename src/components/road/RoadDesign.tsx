import { PinnedPhoto } from "../elements/PinnedPhoto";
import { ERP_STRETCH_TIERS, getDefaultClothForTier } from "../../../shared/fabric-stretch-tiers.mjs";
import { findCompanyFabric, toFabricSelection } from "../../lib/fabricCatalog";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { PRESET_CLASSES, type DrapePresetId } from "../../lib/multiFabricDrapeEngine";
import type { SloperId } from "../../lib/sloper3dFabricEngine";
import type { FabricDrapeCompareReceipt, FabricElasticityTier, GarmentPackage } from "../../lib/types";
import { CraftPinPopoverStage } from "../elements/CraftPinPopoverStage";
import { DesignerFabricCompare } from "../elements/DesignerFabricCompare";
import { MultiFabricDrapeStage } from "../elements/MultiFabricDrapeStage";
import { SloperFabric3DNode, type SloperFabricApplyPayload } from "../elements/SloperFabric3DNode";
import { applyReference, fabricTier, type Cloth, type Details, type Fabric } from "./roadState";
import "../../styles/parametric-dial.css";

type Editor<T> = { selected: boolean; data: T; garment: GarmentPackage; edit: (value: T) => void };

const swatches = [
  "acetate-135", "poplin-130", "chiffon-95", "modal-210", "roma-280", "mesh-110",
].map(id => findCompanyFabric(id)!);

export function fabricUrl(data: Fabric) {
  return `${import.meta.env.BASE_URL}data/fabric-compare/${data.cloth}/${data.view}.webp`;
}

function applySloper3dToFabric(data: Fabric, payload: SloperFabricApplyPayload): Fabric {
  const cloth: Cloth = payload.fabricClass === "jersey" || payload.fabricClass === "rib_knit" ? "knit"
    : payload.fabricClass === "lace_mesh" || payload.fabricClass === "chiffon" ? "sheer"
    : payload.fabricClass === "denim" || payload.fabricClass === "twill" ? "heavy"
    : payload.fabricClass === "heavy_knit" || payload.fabricClass === "french_terry" ? "puffer"
    : "woven";
  return {
    ...data,
    fabric: payload.fabricClass,
    drape: payload.receipt,
    cloth,
    swatch: null,
    reference: false,
    runwaySetup: undefined,
    sloperId: payload.sloperId,
    sloperPresetId: payload.presetId,
    sloperTier: payload.tier,
  };
}

export function FabricControlsNodePanel({
  data,
  garment,
  edit,
}: {
  data: Fabric;
  garment: GarmentPackage;
  edit: (next: Fabric) => void;
}) {
  const { t } = useI18n();
  const tier = fabricTier(data);
  const dualActive = (data.drape?.entries?.length ?? 0) > 1;
  const comparePresetId = data.drape?.entries?.[1]?.presetId;
  return (
    <div className="sf3d-controls-shell" data-fabric-controls-panel="true">
      <SloperFabric3DNode
        variant="controls"
        garment={garment}
        activeTier={tier}
        activeFabric={data.swatch}
        initialSloperId={data.sloperId as SloperId | undefined}
        initialPresetId={data.sloperPresetId}
        initialComparePresetId={comparePresetId}
        initialGrainDeg={data.drape?.grainDeg === 45 ? 45 : 0}
        dualMode={dualActive}
        onApplyFabric={payload => edit(applySloper3dToFabric(data, payload))}
      />
      <div className="sf3d-ctrl-lining" role="group" aria-label={t("road.fabric.lining")}>
        <span className="sf3d-ctrl-lining-label">{t("road.fabric.lining")}</span>
        <div className="sf3d-ctrl-lining-pills">
          {([
            ["full_lined", "road.fabric.fullLined"],
            ["half_lined", "road.fabric.halfLined"],
            ["unlined_sheer", "road.fabric.unlined"],
          ] as const).map(([val, key]) => (
            <button
              key={val}
              type="button"
              className="sf3d-tier-pill"
              data-lining-option={val}
              aria-pressed={data.lining === val}
              onClick={() => edit({ ...data, lining: val })}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FabricCard({
  data,
  edit,
  selected,
  garment,
  onOpenControls,
}: Editor<Fabric> & { onOpenControls?: () => void }) {
  const { t, locale } = useI18n();
  const tier = fabricTier(data);
  function apply(entry: typeof swatches[number]) {
    edit({ ...data, fabric: entry.fabricClass, swatch: toFabricSelection(entry), drape: null,
      reference: false, runwaySetup: undefined, sloperId: undefined, sloperPresetId: undefined, sloperTier: undefined,
      cloth: entry.fabricClass === "chiffon" ? "sheer" : getDefaultClothForTier(entry.elasticityTier).id });
  }
  function stretch(value: FabricElasticityTier, cloth?: Cloth) {
    edit(applyReference(data, value, cloth));
  }
  function drape(id: string, receipt: FabricDrapeCompareReceipt) {
    if (!Object.hasOwn(PRESET_CLASSES, id)) return;
    const fabric = PRESET_CLASSES[id as DrapePresetId];
    const cloth = fabric === "jersey" ? "knit" : fabric === "lace_mesh" || fabric === "chiffon" ? "sheer"
      : fabric === "denim" || fabric === "twill" ? "heavy" : "woven";
    // Drape presets are material families. Do not fabricate a stock match.
    edit({ ...data, drape: receipt, cloth, fabric, swatch: null, reference: false, runwaySetup: undefined,
      sloperId: undefined, sloperPresetId: undefined, sloperTier: undefined });
  }
  function applySloper3d(payload: SloperFabricApplyPayload) {
    edit(applySloper3dToFabric(data, payload));
  }

  return <>
    {selected && <div className="fc-context-bar">
      {(["sloper3d", "multi", "runway", "single"] as const).map((mode, i) =>
        <button key={mode} type="button" data-fabric-mode={mode} aria-pressed={mode === data.mode}
          className="fc-ctx-btn" onClick={() => edit({ ...data, mode })}>
          {t((["road.fabric.modeSloper3d", "road.fabric.modeMulti", "road.fabric.modeRunway", "road.fabric.modeSingle"] as const)[i])}
        </button>)}
      {data.mode === "single" && <>
        <span className="fc-ctx-sep"/>
        <select className="fc-ctx-btn" aria-label={t("road.fabric.stretch")} value={tier}
          onChange={e => stretch(e.target.value as FabricElasticityTier)}>
          {ERP_STRETCH_TIERS.map(({ tier }) =>
            <option key={tier} value={tier}>{t(`road.fabric.${tier}` as MessageKey)}</option>)}
        </select>
        {(["front", "side", "back"] as const).map(view =>
          <button className="fc-ctx-btn" key={view} data-fabric-view={view} aria-pressed={data.view === view}
            onClick={() => edit({ ...data, view })}>{t(`road.fabric.view.${view}`)}</button>)}
      </>}
      <span className="fc-ctx-sep"/>
      <select className="fc-ctx-btn" aria-label={t("road.fabric.lining")} value={data.lining}
        onChange={e => edit({ ...data, lining: e.target.value as Fabric["lining"] })}>
        <option value="full_lined">{t("road.fabric.fullLined")}</option>
        <option value="half_lined">{t("road.fabric.halfLined")}</option>
        <option value="unlined_sheer">{t("road.fabric.unlined")}</option>
      </select>
    </div>}
    {data.mode === "single" ? (
      <div className="fc-media">
        <img src={fabricUrl(data)} alt={t("road.step.fabric")} className="fc-img-contain" draggable={false} />
      </div>
    ) : data.mode === "sloper3d" ? (
      <div className="fc-media fc-media-pure">
        <SloperFabric3DNode
          variant="visual"
          garment={garment}
          activeTier={tier}
          activeFabric={data.swatch}
          initialSloperId={data.sloperId as SloperId | undefined}
          initialPresetId={data.sloperPresetId}
          initialComparePresetId={data.drape?.entries?.[1]?.presetId}
          initialGrainDeg={data.drape?.grainDeg === 45 ? 45 : 0}
          dualMode={(data.drape?.entries?.length ?? 0) > 1}
          onOpenControls={onOpenControls}
          onApplyFabric={applySloper3d}
        />
      </div>
    ) : (
      <div className="fc-media fc-media-panel">
        {data.mode === "multi"
          ? <MultiFabricDrapeStage activeFabric={data.swatch} garment={garment}
              setup={data.drapeSetup} onSetupChange={drapeSetup => edit({ ...data, drapeSetup })}
              initialForm={data.drape?.form} onSelectFabricPreset={drape}/>
          : <DesignerFabricCompare activeTier={tier} initialCloth={data.cloth}
              setup={data.runwaySetup} onSetupChange={runwaySetup => edit({ ...data, runwaySetup })}
              onApplyStretchTier={stretch}/>}
      </div>
    )}
    {selected && data.mode === "single" && (
      <div
        className="fc-dock-panel fc-dock-swatches"
        data-fabric-swatch-dock="true"
        onPointerDown={e => e.stopPropagation()}
        onWheel={e => e.stopPropagation()}
      >
        <div className="fc-swatch-grid fc-dock-swatch-grid">
          {swatches.map(sw =>
            <button type="button" className="fc-swatch-btn" key={sw.skuId} data-swatch={sw.skuId}
              aria-pressed={data.swatch?.skuId === sw.skuId} onClick={() => apply(sw)}>
              <span className="fc-swatch-dot" style={{ backgroundColor: sw.color }}/>
              <span>{sw.name[locale]}</span>
            </button>)}
        </div>
      </div>
    )}
  </>;
}

export function DetailsCard({ selected, data, edit, garment, launch, onOpenCraftNode }: Editor<Details> & {
  launch: (zone: string) => void;
  onOpenCraftNode?: (zone: Details["dot"] | "all") => void;
}) {
  const { t } = useI18n();
  const crafts = data.mode === "crafts";
  const quickPhoto = data.dot === "closure" && garment.backImage ? garment.backImage : garment.frontImage;
  return <>
    {selected && <div className="fc-context-bar">
      {(["crafts", "quick"] as const).map(mode =>
        <button key={mode} type="button" className="fc-ctx-btn" aria-pressed={mode === data.mode}
          data-details-mode={mode} onClick={() => edit({ ...data, mode })}>
          {t(mode === "crafts" ? "road.details.modeCrafts" : "road.details.modeQuick")}
        </button>)}
      <span className="fc-ctx-sep"/>
      <select aria-label={t("road.details.fit")} className="fc-ctx-btn" value={data.sized ? data.fit : ""}
        onChange={e => edit({ ...data, fit: e.target.value as Details["fit"], sized: true })}>
        <option value="" disabled>{t("road.details.fit")}</option>
        {(["fitted", "regular", "relaxed"] as const).map(fit =>
          <option key={fit} value={fit}>{t(`road.details.fit.${fit}`)}</option>)}
      </select>
      <select aria-label={t("road.details.size")} className="fc-ctx-btn" value={data.sized ? data.size : ""}
        onChange={e => edit({ ...data, size: e.target.value as Details["size"], sized: true })}>
        <option value="" disabled>{t("road.details.size")}</option>
        {["S","M","L"].map(size => <option key={size}>{size}</option>)}
      </select>
      <select aria-label={t("road.details.finish")} className="fc-ctx-btn" value={data.quality}
        onChange={e => edit({ ...data, quality: e.target.value as Details["quality"] })}>
        {(["basic", "standard", "premium"] as const).map(q =>
          <option key={q} value={q}>{t(`road.details.finish.${q}`)}</option>)}
      </select>
      <select aria-label={t("road.details.closure")} className="fc-ctx-btn" value={data.closure ?? ""}
        onChange={e => edit({ ...data, closure: e.target.value as Details["closure"] })}>
        <option value="" disabled>{t("road.details.closure")}</option>
        {(["invisible_zip", "pull_on", "button_placket", "open_tie", "side_zip", "lace_up", "front_half_zip", "front_full_zip"] as const).map(c =>
          <option key={c} value={c}>{t(`closure.${c}`)}</option>)}
      </select>
    </div>}
    <div className="fc-media">
      {crafts ? (
        <CraftPinPopoverStage
          garment={garment}
          activeDot={data.dot}
          onSelectDot={dot => edit({ ...data, dot })}
          selections={data.crafts}
          onChange={next => edit({ ...data, crafts: next })}
          onOpenCraftNode={onOpenCraftNode}
          onLaunchLocal3D={launch}
        />
      ) : (
        <div className="fc-details-visual-stage">
          <PinnedPhoto key={quickPhoto} src={quickPhoto} alt={t("road.step.details")}>
            {([["collar", 50, 20], ["sleeve", 28, 40], ["closure", 54, 38], ["hem", 50, 80]] as const).map(([dot, x, y]) =>
              <button key={dot} type="button" className={`fc-pin${data.dot === dot ? "" : " is-done"}`}
                style={{ left: x+"%", top: y+"%" }} onClick={() => edit({ ...data, dot })}>
                <span className="fc-pin-dot" />{t(`road.details.zone.${dot}`)}
              </button>)}
          </PinnedPhoto>
        </div>
      )}
    </div>
  </>;
}
