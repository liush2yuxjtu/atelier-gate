import { TechnicalFlat, isBundledTechnicalFlat } from "../elements/TechnicalFlat";
import { PinnedPhoto } from "../elements/PinnedPhoto";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Check, Loader2, Lock, SlidersHorizontal, Sparkles, Upload } from "lucide-react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { translateCanvasDag, type CanvasDagKey } from "../../lib/i18n/slices/canvasDag";
import { getTelemetryHeaders } from "../../lib/telemetry";
import type { ApprovalArtifact, GarmentPackage } from "../../lib/types";
import {
  VIEW_CONTROL_LOCKS,
  currentViews,
  type Choices,
  type Focus,
  type Photo,
  type Step,
  type ViewControlLock,
  type Views,
  type ViewSet,
} from "./roadState";
import "../../styles/parametric-dial.css";

type Props = { selected: boolean; navigate: (kind: Step) => void };

export async function readUpload(file: File) {
  // A few catalog photos are WebP with a .jpg name. Follow the bytes,
  // as the handoff endpoint checks both the MIME and the raster.
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = String.fromCharCode(...bytes);
  const mime = tag.startsWith("RIFF") && tag.endsWith("WEBP") ? "image/webp"
    : tag.startsWith("\x89PNG") ? "image/png" : tag.startsWith("\xff\xd8\xff") ? "image/jpeg" : null;
  if (!mime) throw new Error("Unsupported photo");
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file.slice(0, file.size, mime));
  });
}

export async function photoFrom(file: File): Promise<Photo> {
  return { kind: "photo", source: "custom-" + crypto.randomUUID(),
    title: file.name.replace(/\.[^.]+$/, ""), image: await readUpload(file) };
}

export function PhotoCard({ selected, data, edit, navigate, done }: Props & {
  data: Photo; edit: (value: Photo) => void; done: Record<Step, boolean>;
}) {
  const { t, locale } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const request = ++seq.current;
    try {
      const photo = await photoFrom(file);
      if (request !== seq.current) return;
      edit(photo);
      setError(false);
    } catch { if (request === seq.current) setError(true); }
  }
  return <>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} />
    {selected && <div className="fc-context-bar">
      <button type="button" className="fc-ctx-btn" onClick={() => input.current?.click()}>
        <Upload size={15} />{t("road.photo.replace")}
      </button>
      <button type="button" className="fc-ctx-btn is-cta" onClick={() => navigate("views")}>{t("road.next")}</button>
    </div>}
    <div className="fc-media">
      <PinnedPhoto key={data.image} src={data.image} alt={data.title}>
        {([
          ["views", "canvasDag.step.views", "62%", "24%"],
          ["volume", "canvasDag.step.volume", "46%", "50%"],
          ["fabric", "canvasDag.step.fabric", "38%", "76%"],
        ] as const).map(([step, key, left, top]) =>
          <button key={step} type="button" className={`fc-pin${done[step] ? " is-done" : ""}`}
            style={{ left, top }} onClick={() => navigate(step)}>
            <span className="fc-pin-dot" />{translateCanvasDag(t, locale, key)}
          </button>)}
      </PinnedPhoto>
      {error && <div role="alert" className="fc-error fc-media-error">{t("road.option.uploadFailed")}</div>}
    </div>
  </>;
}

const presets = [
  ["back", "road.views.back"],
  ["collar_shoulder_zoom", "road.views.presetCollar"],
  ["ruching_knot_macro", "road.views.presetRuching"],
  ["back_closure_macro", "road.views.presetClosure"],
  ["untucked_hem_angle", "road.views.presetHem"],
] as const;

const AVOID_CHIP_SPECS = [
  { id: "no_props", key: "canvasDag.views.avoidChipNoProps" },
  { id: "keep_color", key: "canvasDag.views.avoidChipKeepColor" },
  { id: "keep_hem", key: "canvasDag.views.avoidChipKeepHem" },
] as const;

function splitAvoidPhrases(raw: string): string[] {
  return raw
    .split(/[,;\u3001\uff0c\uff1b]/)
    .map(part => part.trim())
    .filter(Boolean);
}

function hasAvoidPhrase(raw: string, phrase: string): boolean {
  const needle = phrase.trim().toLowerCase();
  return splitAvoidPhrases(raw).some(part => part.toLowerCase() === needle);
}

function toggleAvoidPhraseText(raw: string, phrase: string): string {
  const needle = phrase.trim().toLowerCase();
  const parts = splitAvoidPhrases(raw);
  const exists = parts.some(part => part.toLowerCase() === needle);
  const next = exists
    ? parts.filter(part => part.toLowerCase() !== needle)
    : [...parts, phrase.trim()];
  return next.join(", ");
}

export function ViewsCard({ selected, inputs, garment, sampleBack, edit, onOpenControls }: {
  selected: boolean; inputs: Choices; garment: GarmentPackage; sampleBack?: string;
  edit: (value: Views) => void;
  onOpenControls?: () => void;
}) {
  const { t, locale } = useI18n();
  const tx = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );
  const { views, photo } = inputs;
  const { focus } = views;
  const current = currentViews(inputs);
  const note = current.note ?? (sampleBack ? views.note : "");
  const options = current.options[focus] ?? [];
  const active = focus === "back" ? current.back : current.plates.find(p => p.presetId === focus)?.imageUrl;
  const suggested = focus === "back" && sampleBack && !active && !options.length;
  const [error, setError] = useState<MessageKey | null>(null);
  const [generating, setGenerating] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const latest = useRef({ views, current });
  latest.current = { views, current };
  useEffect(() => () => request.current?.abort(), []);
  function update(patch: Partial<ViewSet>) {
    const prev = latest.current;
    edit({ ...prev.views, byPhoto: {
      ...prev.views.byPhoto, [photo.source]: { ...prev.current, ...patch },
    } });
  }
  function useBack(back: string) {
    request.current?.abort();
    setGenerating(false);
    setError(null);
    const { options, picks } = latest.current.current;
    update({ back, origin: "real_photo", options: { ...options, back: [] }, picks: { ...picks, back: undefined } });
  }
  async function uploadBack(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    request.current?.abort();
    const controller = request.current = new AbortController();
    setGenerating(false);
    try {
      const image = await readUpload(file);
      if (!controller.signal.aborted) useBack(image);
    } catch { if (!controller.signal.aborted) setError("road.option.uploadFailed"); }
  }
  function choose(art: ApprovalArtifact) {
    const picks = { ...current.picks, [focus]: art.id };
    if (focus === "back") update({ back: art.imageUrl, origin: "ai_generated", picks });
    else update({ plates: [
      ...current.plates.filter(p => p.presetId !== focus),
      { ...art, presetId: focus, status: "approved", approvedAt: Date.now() },
    ], picks });
  }
  async function generate() {
    if (generating) return;
    request.current?.abort();
    const controller = request.current = new AbortController();
    setGenerating(true);
    setError(null);
    try {
      const curViews = latest.current.views;
      const curSet = latest.current.current;
      const reqLocks = curViews.controlLocks ?? [...VIEW_CONTROL_LOCKS];
      const reqAvoid = (curViews.avoidNote ?? "").trim();
      const reqCount = curViews.candidateCount ?? 2;
      const reqAnchor = focus !== "back" && curSet.back ? (curViews.refAnchor ?? "front_back") : "front";
      const response = await fetch("/api/generate-approval-image", {
        method: "POST", headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
        signal: controller.signal,
        body: JSON.stringify({
          garment: { ...garment, specBlindSpots: undefined, approvalGallery: undefined },
          presetId: focus === "back" ? "missing_back" : focus,
          revisionNote: note.trim(),
          candidateCount: reqCount,
          controlLocks: reqLocks,
          avoidNote: reqAvoid,
          refAnchor: reqAnchor,
          locale,
        }),
      });
      if (!response.ok) throw new Error("Generation unavailable");
      const json = await response.json();
      const list: ApprovalArtifact[] = (Array.isArray(json.candidates) ? json.candidates : [json])
        .filter((item: ApprovalArtifact) => item?.id && item?.imageUrl);
      if (!list.length) throw new Error("Empty candidates");
      if (controller.signal.aborted) return;
      // Results belong to the initiating node, photo and view. A response
      // never approves an option or replaces the previous selected image.
      const last = latest.current.current;
      update({ options: { ...last.options, [focus]: list }, picks: { ...last.picks, [focus]: undefined } });
    } catch {
      if (!controller.signal.aborted) setError("road.option.generateFailed");
    } finally {
      if (!controller.signal.aborted) setGenerating(false);
    }
  }
  const generateText = focus === "back" ? "road.views.generateBack" : "road.views.generateDetail";
  const gridCols = options.length > 2 ? 2 : Math.max(1, options.length);
  return <>
    <input ref={upload} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={uploadBack} />
    {selected && (
      <div className="fc-context-bar">
        <select className="fc-ctx-btn" value={focus} aria-label={t("road.step.views")}
          onChange={e => { edit({ ...views, focus: e.target.value as Focus }); setError(null); }}>
          {presets.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
        {focus === "back" && <>
          <button type="button" className="fc-ctx-btn" onClick={() => upload.current?.click()}>{t("road.views.uploadBack")}</button>
          {sampleBack && !suggested && <button type="button" className="fc-ctx-btn" onClick={() => useBack(sampleBack)}>{t("road.views.useSample")}</button>}
        </>}
        <button type="button" className="fc-ctx-btn is-cta" disabled={generating} onClick={generate}>
          <Sparkles size={15}/>{t(generating ? "road.views.generating" : generateText)}
        </button>
      </div>
    )}
    <div className={`fc-media fc-media-pure${!generating && !options.length && active && isBundledTechnicalFlat(active) ? " fc-flat-visual" : ""}`}>
      {generating ? <div className="fc-empty-media" role="status">
        <Loader2 className="animate-spin" size={26}/>{t("road.views.generating")}
      </div> : options.length ? (
        <div className="fc-ab-grid" style={{ gridTemplateColumns: `repeat(${gridCols}, 1fr)` }}>
          {options.map((art, i) => <button type="button" key={art.id} aria-pressed={current.picks[focus] === art.id}
            className={`fc-ab-card${current.picks[focus] === art.id ? " is-picked" : ""}`} onClick={() => choose(art)}>
            <TechnicalFlat src={art.imageUrl} className="fc-img" alt={t("road.views.detail")}/>
            <span className="fc-ab-badge">
              {i === 0 ? t("road.views.optionA") : i === 1 ? t("road.views.optionB") : String.fromCharCode(65 + i)}
            </span>
          </button>)}
          {!current.picks[focus] && <span className="fc-await-pick">{t("road.option.viewPick")}</span>}
        </div>
      ) : active ? <TechnicalFlat src={active} className="fc-img" alt={t(focus === "back" ? "road.views.back" : "road.views.detail")}/>
        : suggested ? <div className="fc-suggested-back">
          <img className="fc-img" src={sampleBack} alt={t("road.option.sampleBack")} draggable={false}/>
        </div> : <div className="fc-empty-media">
          <Sparkles size={28} strokeWidth={1.5}/>
          <span>{t(focus === "back" ? "road.views.missing" : "road.views.detail")}</span>
        </div>}
      {error && <div className="fc-error fc-media-error" role="alert">{t(error)}</div>}
      <div
        className="fc-pure-capsule"
        data-views-capsule="true"
        onPointerDown={e => e.stopPropagation()}
      >
        {suggested && sampleBack ? (
          <button
            type="button"
            className="fc-pure-cap-btn is-primary"
            title={t("road.views.useSample")}
            aria-label={t("road.views.useSample")}
            onClick={() => useBack(sampleBack)}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{tx("canvasDag.visual.sampleShort")}</span>
          </button>
        ) : (
          <button
            type="button"
            className="fc-pure-cap-btn is-primary"
            disabled={generating}
            title={t(generateText)}
            aria-label={t(generateText)}
            onClick={generate}
          >
            {generating ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
            <span>{generating ? `${tx("canvasDag.visual.genShort")}…` : tx("canvasDag.visual.genShort")}</span>
          </button>
        )}
        <span className="fc-pure-cap-div" aria-hidden="true" />
        <button
          type="button"
          className="fc-pure-cap-btn is-icon-only"
          data-spawn-controls="views"
          aria-label={tx("canvasDag.visual.tuneViews")}
          title={tx("canvasDag.visual.tuneViews")}
          onClick={() => onOpenControls?.()}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  </>;
}

export function ViewsControlsNodePanel({ inputs, garment: _garment, edit }: {
  inputs: Choices;
  garment: GarmentPackage;
  edit: (value: Views) => void;
}) {
  const { t, locale } = useI18n();
  const tx = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );
  const { views, photo } = inputs;
  const { focus } = views;
  const current = currentViews(inputs);
  const note = current.note ?? views.note ?? "";
  const activeLocks: readonly ViewControlLock[] = views.controlLocks ?? VIEW_CONTROL_LOCKS;
  const avoidNote = views.avoidNote ?? "";
  const candidateCount: 2 | 4 = views.candidateCount === 4 ? 4 : 2;
  const canToggleRefAnchor = Boolean(current.back && focus !== "back");
  const refAnchor: "front" | "front_back" = views.refAnchor ?? "front_back";

  function updateViewSet(patch: Partial<ViewSet>) {
    edit({
      ...views,
      byPhoto: {
        ...views.byPhoto,
        [photo.source]: { ...current, ...patch },
      },
    });
  }

  function toggleLock(lock: ViewControlLock) {
    const isLocked = activeLocks.includes(lock);
    const nextLocks = VIEW_CONTROL_LOCKS.filter(item =>
      item === lock ? !isLocked : activeLocks.includes(item),
    );
    edit({ ...views, controlLocks: nextLocks });
  }

  return (
    <div
      className="fc-ctrl-panel fc-ctrl-views"
      data-views-control-dock="true"
      onPointerDown={e => e.stopPropagation()}
    >
      <div className="fc-ctrl-section" role="group" aria-label={tx("canvasDag.views.locksLabel")}>
        <span className="fc-dock-label">
          <Lock size={13} aria-hidden="true" />
          <span>{tx("canvasDag.views.locksLabel")}</span>
        </span>
        <div className="fc-dock-chips">
          {VIEW_CONTROL_LOCKS.map(lock => {
            const locked = activeLocks.includes(lock);
            return (
              <button
                key={lock}
                type="button"
                className={`fc-lock-chip${locked ? " is-active" : ""}`}
                data-view-lock={lock}
                aria-pressed={locked}
                onClick={() => toggleLock(lock)}
              >
                {locked ? <Check size={12} aria-hidden="true" /> : null}
                <span>{tx(`canvasDag.views.lock.${lock}` as CanvasDagKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="fc-ctrl-section fc-dock-meta-row">
        <div className="fc-dock-seg" role="group" aria-label={tx("canvasDag.views.candidates", { count: candidateCount })}>
          {([2, 4] as const).map(count => (
            <button
              key={count}
              type="button"
              className={`fc-dock-seg-btn${candidateCount === count ? " is-active" : ""}`}
              data-view-candidates={String(count)}
              aria-pressed={candidateCount === count}
              onClick={() => edit({ ...views, candidateCount: count })}
            >
              {tx("canvasDag.views.candidates", { count })}
            </button>
          ))}
        </div>

        {canToggleRefAnchor ? (
          <div className="fc-dock-seg" role="group" aria-label={tx("canvasDag.views.refBoth")}>
            <button
              type="button"
              className={`fc-dock-seg-btn${refAnchor === "front" ? " is-active" : ""}`}
              data-view-ref-anchor="front"
              aria-pressed={refAnchor === "front"}
              onClick={() => edit({ ...views, refAnchor: "front" })}
            >
              {tx("canvasDag.views.refFront")}
            </button>
            <button
              type="button"
              className={`fc-dock-seg-btn${refAnchor === "front_back" ? " is-active" : ""}`}
              data-view-ref-anchor="front_back"
              aria-pressed={refAnchor === "front_back"}
              onClick={() => edit({ ...views, refAnchor: "front_back" })}
            >
              {tx("canvasDag.views.refBoth")}
            </button>
          </div>
        ) : null}
      </div>

      <div className="fc-ctrl-section">
        <input
          type="text"
          className="fc-input fc-dock-input"
          value={note}
          aria-label={tx("canvasDag.views.notePlaceholder")}
          placeholder={tx("canvasDag.views.notePlaceholder")}
          onChange={e => updateViewSet({ note: e.target.value })}
        />
      </div>

      <div className="fc-ctrl-section fc-dock-avoid-block">
        <input
          type="text"
          className="fc-input fc-dock-input"
          value={avoidNote}
          data-view-avoid-input="true"
          aria-label={tx("canvasDag.views.avoidPlaceholder")}
          placeholder={tx("canvasDag.views.avoidPlaceholder")}
          onChange={e => edit({ ...views, avoidNote: e.target.value })}
        />
        <div className="fc-dock-avoid-chips">
          {AVOID_CHIP_SPECS.map(spec => {
            const phrase = tx(spec.key);
            const activeChip = hasAvoidPhrase(avoidNote, phrase);
            return (
              <button
                key={spec.id}
                type="button"
                className={`fc-avoid-chip${activeChip ? " is-active" : ""}`}
                data-view-avoid-chip={spec.id}
                aria-pressed={activeChip}
                onClick={() => edit({ ...views, avoidNote: toggleAvoidPhraseText(avoidNote, phrase) })}
              >
                {phrase}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
