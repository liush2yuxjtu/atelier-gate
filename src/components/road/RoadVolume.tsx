import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LOCAL_CHECK_ZONE_PRESETS, LOCAL_CHECK_ZONES } from "../../../shared/garment-spec.mjs";
import { useI18n } from "../../lib/i18n";
import { translateCanvasDag } from "../../lib/i18n/slices/canvasDag";
import { initLocal3dEngine, renderLocal3dThumbnailDataUrl, renderLocal3dToCanvas, type Local3dRenderParams } from "../../lib/local3dEngine";
import type { FabricElasticityTier, GarmentPackage, LocalCheckReceipt } from "../../lib/types";
import { ParametricDialCard } from "../elements/ParametricDialCard";
import { adjustZone, ratioFor, type Volume, type Zone } from "./roadState";
import "../../styles/parametric-dial.css";

const camera: Record<Zone, [number, number]> = {
  "flare-sleeve": [0.3, 0.24], "pleated-collar": [0.34, 0.42], "local-pleat": [0.35, 0.2],
  "hem-drape": [0.28, 0.22], "elastic-cuff": [0.28, 0.24],
};

function parameters(zone: Zone, ratio: number, fabricTier: FabricElasticityTier): Local3dRenderParams {
  const [yaw, pitch] = camera[zone];
  return { zone, ratio, fabricTier, mode: LOCAL_CHECK_ZONE_PRESETS[zone].requires5mm ? "gpu-5mm" : "quick",
    yaw, pitch, showStrain: false };
}

// Always render the chosen ratio and current fabric. A nearby preview swatch
// does not constitute evidence for a different ratio, material or garment.
export async function receiptsFor(volume: Volume, tier: FabricElasticityTier): Promise<LocalCheckReceipt[]> {
  const checks: LocalCheckReceipt[] = [];
  for (const zone of LOCAL_CHECK_ZONES) {
    const ratio = volume.ratios[zone];
    if (ratio === undefined) continue;
    const params = parameters(zone, ratio, tier);
    const { dataUrl, result } = await renderLocal3dThumbnailDataUrl({ ...params, width: 460, height: 460 });
    checks.push({
      id: "local-" + zone, zone, ratio, mode: params.mode, fabricTier: tier,
      backend: result.backend, precisionMm: result.precisionMm, receiptImageDataUrl: dataUrl,
      status: result.verdict === "PASS" ? "confirmed" : "guessed", verifiedAt: new Date().toISOString(),
    });
  }
  return checks;
}

function LocalPreview({
  zone,
  ratio,
  tier,
  onOpenControls,
}: {
  zone: Zone;
  ratio: number;
  tier: FabricElasticityTier;
  onOpenControls?: () => void;
}) {
  const { t, locale } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [[yaw, pitch], rotate] = useState(camera[zone]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    const draw = async () => {
      if (document.hidden || disposed) return;
      await initLocal3dEngine();
      if (disposed) return;
      // Draw offscreen so a late solve cannot replace a newer pose.
      // Keep PNG encoding for the receipts, out of the drag path.
      const frame = document.createElement("canvas");
      frame.width = frame.height = 512;
      await renderLocal3dToCanvas(frame, { ...parameters(zone, ratio, tier), yaw, pitch });
      if (disposed || !canvas.current) return;
      const ctx = canvas.current.getContext("2d")!;
      ctx.clearRect(0, 0, 512, 512);
      ctx.drawImage(frame, 0, 0);
      canvas.current.dataset.rendered = String(ratio);
      setFailed(false);
    };
    const refresh = () => void draw().catch(() => { if (!disposed) setFailed(true); });
    const pending = requestAnimationFrame(refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      cancelAnimationFrame(pending);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [zone, ratio, tier, yaw, pitch]);
  return <div className="fc-media fc-media-pure fc-media-3d lv-stage">
    <canvas width="512" height="512" className="fc-volume-preview" ref={canvas} tabIndex={0}
      aria-label={t(`road.volume.zone.${zone}`)} data-zone={zone} data-ratio={ratio}
      onKeyDown={e => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        rotate(([a, b]) => [a + (e.key === "ArrowLeft" ? -0.14 : e.key === "ArrowRight" ? 0.14 : 0),
          Math.max(-0.45, Math.min(0.95, b + (e.key === "ArrowUp" ? -0.1 : e.key === "ArrowDown" ? 0.1 : 0)))]);
      }}
      onPointerDown={e => {
        drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (drag.current?.pointer !== e.pointerId) return;
        const dx = e.clientX - drag.current.x;
        const dy = e.clientY - drag.current.y;
        drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
        rotate(([a,b]) => [a + dx * 0.01, Math.max(-0.45, Math.min(0.95, b + dy * 0.008))]);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
    />
    {failed && <div role="alert" className="fc-error fc-media-error">{t("road.option.previewFailed")}</div>}
    <div className="pd-visual-capsule-wrap" onPointerDown={e => e.stopPropagation()}>
      <div className="pd-visual-capsule" data-volume-capsule="true">
        <span className="pd-visual-capsule-cm" title={t(`road.volume.zone.${zone}`)}>
          {ratio.toFixed(1)}×
        </span>
        <span className="pd-visual-capsule-div" aria-hidden="true" />
        <button
          type="button"
          className="pd-visual-capsule-btn"
          data-spawn-controls="volume"
          aria-label={translateCanvasDag(t, locale, "canvasDag.visual.tuneVolume")}
          title={t(`road.volume.zone.${zone}`)}
          onClick={() => onOpenControls?.()}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>{translateCanvasDag(t, locale, "canvasDag.visual.tuneVolume")}</span>
        </button>
      </div>
    </div>
  </div>;
}

type Props = {
  selected: boolean;
  data: Volume;
  garment: GarmentPackage;
  tier: FabricElasticityTier;
  edit: (next: Volume) => void;
  onBranchStyle?: (styleId: string) => void;
  onOpenControls?: () => void;
};

function VolumeControls({ data, tier, edit }: Pick<Props, "data" | "tier" | "edit">) {
  const { t } = useI18n();
  const { zone } = data;
  const ratio = ratioFor(data);
  const settings = LOCAL_CHECK_ZONE_PRESETS[zone];
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    let disposed = false;
    void Promise.all(settings.sweeps.map(value => renderLocal3dThumbnailDataUrl({
      ...parameters(zone, value, tier), mode: "quick",
    }))).then(images => {
      if (!disposed) setThumbs(images.map(item => item.dataUrl));
    }).catch(() => { if (!disposed) setThumbs([]); });
    return () => { disposed = true; };
  }, [settings, tier, zone]);
  return (
    <div
      className="pd-local3d-controls"
      data-volume-ratio-dock="true"
      onPointerDown={e => e.stopPropagation()}
      onWheel={e => e.stopPropagation()}
    >
      <div className="pd-local3d-head">
        <span className="pd-local3d-title">{t(`road.volume.zone.${zone}`)}</span>
        <span className="pd-local3d-val">{ratio.toFixed(1)}×</span>
      </div>
      <div className="pd-local3d-zones" role="group" aria-label={t("road.volume.zone")}>
        {LOCAL_CHECK_ZONES.map(z => (
          <button
            key={z}
            type="button"
            className={`pd-style-chip${z === zone ? " is-active" : ""}`}
            aria-pressed={z === zone}
            onClick={() => edit(adjustZone(data, z, ratioFor(data, z)))}
          >
            {t(`road.volume.zone.${z}`)}
          </button>
        ))}
      </div>
      <div className="fc-thumb-row fc-dock-thumb-row">
        {settings.sweeps.map((value, i) => <button key={value} type="button" className="fc-thumb"
          aria-pressed={Math.abs(value - ratio) < 0.05} onClick={() => edit(adjustZone(data, zone, value))}>
          {thumbs[i] && <img src={thumbs[i]} alt="" />}
          <span className="fc-thumb-tag">{t((["road.volume.subtle","road.volume.natural","road.volume.full","road.volume.dramatic"] as const)[i])}</span>
        </button>)}
      </div>
      <input type="range" className="fc-slider" aria-label={t("road.volume.feel")} min={settings.min} max={settings.max}
        step={settings.step} value={ratio} onChange={e => edit(adjustZone(data, zone, Number(e.target.value)))}/>
      <div className="fc-slider-labels"><span>{t("road.volume.less")}</span><span>{t("road.volume.more")}</span></div>
    </div>
  );
}

export function VolumeControlsNodePanel({
  data,
  garment,
  tier,
  edit,
  onBranchStyle,
}: {
  data: Volume;
  garment: GarmentPackage;
  tier: FabricElasticityTier;
  edit: (next: Volume) => void;
  onBranchStyle?: (styleId: string) => void;
}) {
  if (data.mode === "local3d") {
    return <VolumeControls key={data.zone + tier} data={data} tier={tier} edit={edit} />;
  }
  return (
    <ParametricDialCard
      variant="controls"
      garment={garment}
      fabricTier={tier}
      savedDials={data.dials}
      focusStyleId={data.focusStyleId}
      onBranchStyle={onBranchStyle}
      onSaveDial={dial => edit({ ...data, dials: [dial, ...data.dials.filter(d => d.styleId !== dial.styleId)] })}
      onRemoveDial={id => edit({ ...data, dials: data.dials.filter(d => d.styleId !== id) })}
    />
  );
}

export function VolumeCard({ selected, garment, data, edit, tier, onBranchStyle, onOpenControls }: Props) {
  const { t } = useI18n();
  const local = data.mode === "local3d";
  return <>
    {selected && <div className="fc-context-bar">
      <button data-volume-mode="silhouettes" className="fc-ctx-btn" aria-pressed={!local}
        onClick={() => edit({ ...data, mode: "silhouettes" })}>{t("road.volume.modeSilhouettes")}</button>
      <button data-volume-mode="local3d" className="fc-ctx-btn" aria-pressed={local}
        onClick={() => edit({ ...data, mode: "local3d" })}>{t("road.volume.modeLocal3d")}</button>
      {local && <>
        <span className="fc-ctx-sep"/>
        <select aria-label={t("road.volume.zone")} className="fc-ctx-btn" value={data.zone}
          onChange={e => {
            const zone = e.target.value as Zone;
            edit(adjustZone(data, zone, ratioFor(data, zone)));
          }}>
          {LOCAL_CHECK_ZONES.map(zone => <option key={zone} value={zone}>{t(`road.volume.zone.${zone}`)}</option>)}
        </select>
      </>}
    </div>}
    {local ? (
      <LocalPreview key={data.zone} zone={data.zone} ratio={ratioFor(data)} tier={tier} onOpenControls={onOpenControls}/>
    ) : (
      <div className="fc-media fc-media-pure fc-silhouette">
        <ParametricDialCard
          variant="visual"
          garment={garment}
          fabricTier={tier}
          savedDials={data.dials}
          focusStyleId={data.focusStyleId}
          onOpenControls={onOpenControls}
          onBranchStyle={onBranchStyle}
          onSaveDial={dial => edit({ ...data, dials: [dial, ...data.dials.filter(d => d.styleId !== dial.styleId)] })}
          onRemoveDial={id => edit({ ...data, dials: data.dials.filter(d => d.styleId !== id) })}
        />
      </div>
    )}
  </>;
}
