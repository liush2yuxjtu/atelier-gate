import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, Upload } from "lucide-react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { getTelemetryHeaders } from "../../lib/telemetry";
import type { ApprovalArtifact, GarmentPackage } from "../../lib/types";
import { currentViews, type Choices, type Focus, type Photo, type Step, type Views, type ViewSet } from "./roadState";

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
  const { t } = useI18n();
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
      <img src={data.image} className="fc-img" alt={data.title} draggable={false} />
      {([
        ["views", "road.photo.spotBack", "62%", "24%"],
        ["volume", "road.photo.spotVolume", "46%", "50%"],
        ["fabric", "road.photo.spotFabric", "38%", "76%"],
      ] as const).map(([step, label, left, top]) =>
        <button key={step} type="button" className={`fc-pin${done[step] ? " is-done" : ""}`}
          style={{ left, top }} onClick={() => navigate(step)}>
          <span className="fc-pin-dot" />{t(label)}
        </button>)}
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

export function ViewsCard({ selected, inputs, garment, sampleBack, edit }: {
  selected: boolean; inputs: Choices; garment: GarmentPackage; sampleBack?: string;
  edit: (value: Views) => void;
}) {
  const { t, locale } = useI18n();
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
      const response = await fetch("/api/generate-approval-image", {
        method: "POST", headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
        signal: controller.signal,
        body: JSON.stringify({ garment: { ...garment, specBlindSpots: undefined, approvalGallery: undefined },
          presetId: focus === "back" ? "missing_back" : focus,
          revisionNote: note.trim(), candidateCount: 2, locale }),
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
  return <>
    <input ref={upload} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={uploadBack} />
    {selected && <>
      <div className="fc-context-bar">
        <select className="fc-ctx-btn" value={focus} aria-label={t("road.step.views")}
          onChange={e => { edit({ ...views, focus: e.target.value as Focus }); setError(null); }}>
          {presets.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
        {focus === "back" && <>
          <button className="fc-ctx-btn" onClick={() => upload.current?.click()}>{t("road.views.uploadBack")}</button>
          {sampleBack && !suggested && <button className="fc-ctx-btn" onClick={() => useBack(sampleBack)}>{t("road.views.useSample")}</button>}
        </>}
        <button className="fc-ctx-btn is-cta" disabled={generating} onClick={generate}>
          <Sparkles size={15}/>{t(generating ? "road.views.generating" : generateText)}
        </button>
      </div>
      {createPortal(<div className="fc-inspector fc-note">
        <input type="text" className="fc-input" value={note} aria-label={t("road.views.notePlaceholder")}
          placeholder={t("road.views.notePlaceholder")} onChange={e => update({ note: e.target.value })} />
      </div>, document.body)}
    </>}
    <div className="fc-media">
      {generating ? <div className="fc-empty-media" role="status">
        <Loader2 className="animate-spin" size={26}/>{t("road.views.generating")}
      </div> : options.length ? (
        <div className="fc-ab-grid" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
          {options.map((art, i) => <button type="button" key={art.id} aria-pressed={current.picks[focus] === art.id}
            className={`fc-ab-card${current.picks[focus] === art.id ? " is-picked" : ""}`} onClick={() => choose(art)}>
            <img src={art.imageUrl} className="fc-img" alt={t("road.views.detail")} draggable={false}/>
            <span className="fc-ab-badge">{t(i ? "road.views.optionB" : "road.views.optionA")}</span>
          </button>)}
          {!current.picks[focus] && <span className="fc-await-pick">{t("road.option.viewPick")}</span>}
        </div>
      ) : active ? <img src={active} className="fc-img" alt={t(focus === "back" ? "road.views.back" : "road.views.detail")} draggable={false}/>
        : suggested ? <div className="fc-suggested-back">
          <img className="fc-img" src={sampleBack} alt={t("road.option.sampleBack")} draggable={false}/>
          <button type="button" className="fc-pill-btn" onClick={() => useBack(sampleBack)}>
            {t("road.views.useSample")}
          </button>
        </div> : <div className="fc-empty-media">
          <Sparkles size={28} strokeWidth={1.5}/>
          <span>{t(focus === "back" ? "road.views.missing" : "road.views.detail")}</span>
          {!selected && <button type="button" className="fc-pill-btn is-accent" onClick={generate}>{t(generateText)}</button>}
        </div>}
      {error && <div className="fc-error fc-media-error" role="alert">{t(error)}</div>}
    </div>
  </>;
}
