import {
  ArrowRight, ArrowLeft, Check, Columns2, Download, Image as ImageIcon, Layers, Loader2,
  Maximize2, Minus, Plus, Send, SlidersHorizontal, Sparkles, Undo2, Upload, User, Wind, X,
} from "lucide-react";
import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type ChangeEvent,
} from "react";
import { LOCAL_CHECK_ZONES } from "../../../shared/garment-spec.mjs";
import { LOCAL_CRAFT_CATALOG } from "../../../shared/local-craft-families.mjs";
import { mapEvaluateToStepProbs, predictNextNodes } from "../../lib/canvasDecisions";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { translateCanvasDag } from "../../lib/i18n/slices/canvasDag";
import { SAMPLE_PRESETS, type SamplePreset } from "../../lib/samples";
import { getTelemetryHeaders, trackWorkspace } from "../../lib/telemetry";
import type { LocalCraftSelection } from "../../lib/types";
import { CraftDetailNodePanel, Pattern2dNodePanel } from "../elements/CraftPinPopoverStage";
import { PhotoCard, ViewsCard, photoFrom } from "./RoadMedia";
import { OptionPort } from "./OptionPort";
import { DetailsCard, FabricCard } from "./RoadDesign";
import { VolumeCard } from "./RoadVolume";
import { SendCard, TryOnCard, useExport } from "./RoadResults";
import {
  STEPS, addLinkedNode, adopt, choices, compose, duplicate, editCard, fabricTier, forCard,
  isOutput, isSatellite, isStep, mainCard, removeOption, resolveCardTargetImage,
  resolveParentIds, resolveTryOnInputs, sameLook, spawnCraftDetailNode, spawnPattern2dNode,
  spawnVolumeDialNode, toggleTryOnInput, variantLetter,
  type Card, type Choices, type Content, type Details, type NodeKind, type Position, type Road,
  type Step, type TryOnJobResult, type Zone,
} from "./roadState";
import { useBoard } from "./roadStorage";
import { bounds, clamp, hasInspector, place, toolbarPosition, useRoadCanvas, type Placed } from "./useRoadCanvas";
import "../../styles/flora-canvas.css";

const icons = {
  photo: ImageIcon,
  views: Sparkles,
  fabric: Layers,
  volume: Wind,
  details: SlidersHorizontal,
  tryon: User,
  send: Send,
};
const sampleFor = (id: string | null) => SAMPLE_PRESETS.find(s => s.id === id) ?? SAMPLE_PRESETS[0];

function NodeBody({
  node,
  road,
  inputs,
  preset,
  selected,
  main,
  done,
  navigate,
  edit,
  editById,
  launch,
  delivery,
  review,
  onBranchVolume,
  onOpenCraftNode,
  onOpen2dNode,
  onToggleTryOnInput,
  onUpdateTryOnJob,
  onAddAnyNode,
}: {
  node: Card;
  road: Road;
  inputs: Choices;
  preset: SamplePreset;
  selected: boolean;
  main: boolean;
  done: Record<Step, boolean>;
  navigate: (kind: Step) => void;
  edit: (next: Content) => void;
  editById: (id: string, next: Content) => void;
  launch: (zone: string) => void;
  delivery: ReturnType<typeof useExport>;
  review: () => void;
  onBranchVolume: (styleId: string) => void;
  onOpenCraftNode: (zone: Details["dot"] | "all") => void;
  onOpen2dNode: (parentDetailsId: string, entry: { id: string; atlasRefId: string; label: string; labelEn: string }) => void;
  onToggleTryOnInput: (inputCardId: string) => void;
  onUpdateTryOnJob: (job: TryOnJobResult | null) => void;
  onAddAnyNode: (kind: Step) => void;
}) {
  const { data } = node;
  const local = useMemo(() => {
    if (data.kind === "tryon") return resolveTryOnInputs(road, node).choices;
    return forCard(inputs, data);
  }, [inputs, data, road, node]);
  const garment = useMemo(() => compose(preset.garment, local), [preset, local]);
  const result = { inputs: local, selected, main, garment, navigate, delivery };

  switch (data.kind) {
    case "photo":
      return <PhotoCard {...{ data, edit, selected, navigate, done }} />;
    case "views":
      return (
        <ViewsCard
          key={local.photo.source}
          inputs={local}
          {...{ garment, selected, edit }}
          sampleBack={local.photo.source === preset.id ? preset.backAsset : undefined}
        />
      );
    case "fabric":
      return <FabricCard {...{ data, selected, edit, garment }} />;
    case "volume":
      return (
        <VolumeCard
          {...{ data, selected, edit, garment }}
          tier={fabricTier(local.fabric)}
          onBranchStyle={onBranchVolume}
        />
      );
    case "details":
      return (
        <DetailsCard
          {...{ data, selected, edit, garment, launch }}
          onOpenCraftNode={onOpenCraftNode}
        />
      );
    case "craft_detail": {
      const parentCard =
        road.cards.find(c => c.id === data.parentDetailsId && c.data.kind === "details") ??
        mainCard(road, "details");
      const parentData = parentCard.data as Details;
      return (
        <div className="fc-media fc-media-panel">
          <CraftDetailNodePanel
            garment={garment}
            zone={data.zone}
            selections={parentData.crafts}
            onChange={next => editById(parentCard.id, { ...parentData, crafts: next })}
            onChangeZone={zone => edit({ ...data, zone })}
            onOpen2dNode={entry => onOpen2dNode(parentCard.id, entry)}
            onLaunchLocal3D={launch}
          />
        </div>
      );
    }
    case "pattern_2d": {
      const parentCard =
        road.cards.find(c => c.id === data.parentDetailsId && c.data.kind === "details") ??
        mainCard(road, "details");
      const parentData = parentCard.data as Details;
      return (
        <div className="fc-media fc-media-panel">
          <Pattern2dNodePanel
            entryId={data.entryId}
            atlasRefId={data.atlasRefId}
            label={data.label}
            labelEn={data.labelEn}
            onReceipt={status => {
              const catalogEntry = LOCAL_CRAFT_CATALOG.find(item => item.id === data.entryId);
              const existing = parentData.crafts.find(item => item.id === data.entryId);
              const nextItem: LocalCraftSelection = existing
                ? { ...existing, status: "confirmed", notes: [existing.notes, status].filter(Boolean).join("\n") }
                : {
                    id: data.entryId,
                    familyId: catalogEntry?.familyId ?? "necklines_collars",
                    tier: catalogEntry?.tier ?? "tier_b_2d",
                    label: data.label,
                    status: "confirmed",
                    notes: status,
                    selectedAt: new Date().toISOString(),
                  };
              const nextCrafts = existing
                ? parentData.crafts.map(item => (item.id === data.entryId ? nextItem : item))
                : [...parentData.crafts, nextItem];
              editById(parentCard.id, { ...parentData, crafts: nextCrafts });
            }}
          />
        </div>
      );
    }
    case "tryon":
      return (
        <TryOnCard
          {...result}
          review={review}
          node={node}
          road={road}
          onToggleInput={onToggleTryOnInput}
          onUpdateJob={onUpdateTryOnJob}
          onAddInputNode={onAddAnyNode}
        />
      );
    case "send":
      return <SendCard {...result} />;
  }
}

function OptionLabel({ data, main }: { data: Content; main: Choices }) {
  const { t, locale } = useI18n();
  function fabricName(f: Choices["fabric"]) {
    return f.reference ? t(`dfc.cloth.${f.cloth}.name`)
      : f.sloperPresetId ? t(`sf3d.fabric.${f.sloperPresetId}.name` as MessageKey)
      : f.drape ? t(`drapeCompare.fabric.${f.drape.selectedPresetId}` as MessageKey) : f.swatch?.name[locale] ?? "";
  }
  let label = "";
  switch (data.kind) {
    case "fabric":
      label = fabricName(data);
      break;
    case "volume":
      label = data.mode === "local3d" ? t(`road.volume.zone.${data.zone}`) : data.dials[0]?.label ?? "";
      break;
    case "views":
      label = t(data.focus === "back" ? "road.views.back" : "road.views.detail");
      break;
    case "details":
      if (data.sized) label = t(`road.details.fit.${data.fit}`) + " · " + data.size;
      else if (data.closure) label = t(`closure.${data.closure}`);
      break;
    case "craft_detail":
      label = data.zone === "all"
        ? translateCanvasDag(t, locale, "canvasDag.satellite.craftDetailTitle")
        : t(`road.details.zone.${data.zone}` as MessageKey);
      break;
    case "pattern_2d":
      label = locale === "zh-CN" ? data.label : data.labelEn;
      break;
    case "tryon":
    case "send": {
      const { details: d, fabric } = data.saved ?? main;
      label = [
        data.kind === "tryon" && t("road.option.preview"),
        d.sized && t(`road.details.fit.${d.fit}`),
        d.sized && d.size,
        fabricName(fabric),
      ].filter(Boolean).join(" · ");
      break;
    }
  }
  return label && !label.startsWith("road.") ? <span className="fc-option-label" title={label}>{label}</span> : null;
}

function Connections({ cards, road, selected, done }: {
  cards: Placed[]; road: Road; selected: string | null; done: Record<Step, boolean>;
}) {
  const byId = new Map(cards.map(c => [c.id, c]));
  const mainIds = new Set(Object.values(road.main));
  const seen = new Set<string>();
  const edges: Array<{
    key: string;
    from: Placed;
    to: Placed;
    isMainRoad: boolean;
    isTryOnFanIn: boolean;
    isSatelliteEdge: boolean;
  }> = [];

  for (let i = 0; i < STEPS.length - 1; i++) {
    const a = byId.get(road.main[STEPS[i]]);
    const b = byId.get(road.main[STEPS[i + 1]]);
    if (!a || !b) continue;
    const key = `${a.id}->${b.id}`;
    seen.add(key);
    edges.push({ key, from: a, to: b, isMainRoad: true, isTryOnFanIn: false, isSatelliteEdge: false });
  }

  for (const card of cards) {
    const parentIds = resolveParentIds(road, card);
    const isSat = isSatellite(card.data);
    const isTryOn = card.data.kind === "tryon";
    for (const pid of parentIds) {
      const parent = byId.get(pid);
      if (!parent || parent.id === card.id) continue;
      const key = `${parent.id}->${card.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        key,
        from: parent,
        to: card,
        isMainRoad: false,
        isTryOnFanIn: isTryOn,
        isSatelliteEdge: isSat,
      });
    }
  }

  return (
    <svg className="fc-wires" width="1" height="1" aria-hidden="true">
      {edges.map(({ key, from, to, isMainRoad, isTryOnFanIn, isSatelliteEdge }) => {
        const active = selected === from.id || selected === to.id;
        const fromReady = isStep(from.data.kind) ? done[from.data.kind] : true;
        const sameColumn = Math.abs(from.x - to.x) < 40 && !isMainRoad && !isSatelliteEdge && !isTryOnFanIn;

        let pathD: string;
        if (sameColumn) {
          const x = from.x;
          const y = from.y + from.h * 0.5;
          const u = to.x;
          const v = to.y + to.h * 0.5;
          const elbow = Math.min(x, u) - 58;
          pathD = `M ${x} ${y} C ${elbow} ${y}, ${elbow} ${v}, ${u} ${v}`;
        } else {
          const x = from.x + from.w;
          const y = from.y + from.h / 2;
          const u = to.x - 4;
          const v = to.y + to.h / 2;
          const delta = Math.max(54, Math.abs(u - x) * 0.48);
          pathD = `M ${x} ${y} C ${x + delta} ${y}, ${u - delta} ${v}, ${u} ${v}`;
        }

        const isOptionLink = !isMainRoad && !mainIds.has(to.id);
        return (
          <path
            key={key}
            data-road-link={isMainRoad && isStep(from.data.kind) ? from.data.kind : undefined}
            data-option-link={isOptionLink ? to.id : undefined}
            data-dag-link={key}
            data-from={from.id}
            data-to={to.id}
            d={pathD}
            fill="none"
            stroke={
              active
                ? "var(--flora-wire-active)"
                : isMainRoad || isTryOnFanIn || isSatelliteEdge
                  ? (fromReady ? "var(--flora-wire-done)" : "var(--flora-wire)")
                  : "var(--flora-wire)"
            }
            strokeWidth={active ? 2.25 : isMainRoad || isSatelliteEdge || isTryOnFanIn ? 1.75 : 1.4}
            strokeDasharray={
              isSatelliteEdge || (isMainRoad && fromReady && !active)
                ? undefined
                : sameColumn
                  ? "2 5"
                  : "6 5"
            }
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}

export function FloraCanvasApp() {
  const [preset, setPreset] = useState(() => sampleFor(new URLSearchParams(window.location.search).get("preset")));
  function switchSample(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("preset", id);
    window.history.replaceState(window.history.state, "", url);
    setPreset(sampleFor(id));
  }
  return <Workspace key={preset.id} preset={preset} switchSample={switchSample} />;
}

function Workspace({ preset, switchSample }: { preset: SamplePreset; switchSample: (id: string) => void }) {
  const { t, locale, setLocale } = useI18n();
  const [dragging, setDragging] = useState<string | null>(null);
  const { road, setRoad, ready, saveFailed } = useBoard(preset.garment, dragging !== null);
  const [selected, select] = useState<string | null>("views");
  const [comparing, compare] = useState<Step | null>(null);
  const [removed, remember] = useState<{ card: Card; index: number } | null>(null);
  const [uploadError, setUploadError] = useState(false);
  const [remoteStepProbs, setRemoteStepProbs] = useState<Partial<Record<Step, number>>>({});
  const upload = useRef<HTMLInputElement>(null);
  const main = useMemo(() => choices(road), [road]);
  const garment = useMemo(() => compose(preset.garment, main), [preset, main]);
  const delivery = useExport(garment, main);
  const { viewport, vpSize, camera, animated, panning, begin, events, frame, zoom } = useRoadCanvas(
    setDragging,
    (id, x, y) => setRoad(old => ({ ...old, cards: old.cards.map(c => c.id === id ? { ...c, x, y } : c) })),
    () => select(null),
  );
  const spatial = useMemo(() => place(road.cards, main.photo.source, null, vpSize.width), [road.cards, main.photo.source, vpSize.width]);
  const phone = vpSize.width <= 540;
  const shown = useMemo(
    () => (comparing ? place(road.cards, main.photo.source, comparing, vpSize.width) : spatial),
    [spatial, road.cards, comparing, main.photo.source, vpSize.width],
  );
  const active = shown.find(c => c.id === selected);
  const done: Record<Step, boolean> = useMemo(() => {
    const tryonMainData = mainCard(road, "tryon").data;
    return {
      photo: !!garment.frontImage,
      views: !!garment.backImage,
      fabric: !!garment.fabricConfirmed,
      volume: !!(Object.keys(main.volume.ratios).length || main.volume.dials.length),
      details: !!(main.details.crafts.length || garment.closureConfirmed || garment.patternConfirmed),
      tryon: sameLook(road.reviewed, main) || (tryonMainData.kind === "tryon" && tryonMainData.job?.stage === "ready"),
      send: delivery.done,
    };
  }, [garment, main, road, delivery.done]);

  // Background debounced /api/evaluate call for live decision probabilities (0ms local-first fallback)
  const evalSig = `${garment.id}:${Boolean(garment.backImage)}:${Boolean(garment.fabricConfirmed)}:${main.volume.dials.length}:${main.details.crafts.length}`;
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
        signal: controller.signal,
        body: JSON.stringify({
          garment: { ...garment, specBlindSpots: undefined, approvalGallery: undefined, dxfPreview: undefined },
          includeOptionHints: false,
          locale,
        }),
      })
        .then(res => (res.ok ? res.json() : null))
        .then(json => {
          if (controller.signal.aborted || !json?.nextElementProbs) return;
          setRemoteStepProbs(mapEvaluateToStepProbs(json.nextElementProbs));
        })
        .catch(() => {
          // Local-first probabilities remain active silently
        });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [evalSig, locale]);

  const focus = useCallback((id: string) => {
    const target = spatial.find(c => c.id === id);
    if (!target) return;
    compare(null);
    select(id);
    frame([target], 1.06, true, hasInspector(target, null, vpSize.width));
  }, [frame, spatial, vpSize.width]);
  function navigate(kind: Step) { focus(road.main[kind]); }
  function review() {
    setRoad(old => ({ ...old, reviewed: choices(old) }));
    navigate("send");
  }
  function overview() {
    compare(null);
    select(null);
    frame(spatial, 1);
  }
  function compareOptions(card: Card) {
    if (!isStep(card.data.kind)) return;
    const group = card.data.kind;
    compare(group);
    const list = place(road.cards, main.photo.source, group);
    frame(list, 1.03, true, hasInspector(card, group));
  }
  function exitCompare() {
    if (!comparing) return;
    focus(active?.id ?? road.main[comparing]);
  }

  useEffect(() => { trackWorkspace("app_session_start", preset.id); }, [preset.id]);
  const firstFrame = useRef(false);
  useLayoutEffect(() => {
    if (!ready || firstFrame.current) return;
    firstFrame.current = true;
    const view = spatial.find(c => c.id === road.main.views)!;
    const photo = spatial.find(c => c.id === road.main.photo)!;
    const first = [photo, { ...view, w: view.w + Math.max(0, vpSize.width - 980) }];
    select(road.main.views);
    if (vpSize.width < 960 || vpSize.height > vpSize.width * 1.18 || Math.abs(photo.y - view.y) > 400) {
      frame([view], 1, false, true);
    } else {
      frame(first, 0.92, false, false, view);
    }
  }, [ready, frame, spatial, road.main, vpSize.width, vpSize.height]);

  const shape = active ? [active.id, active.w, active.h, hasInspector(active, null, vpSize.width)].join(":") : "";
  const previous = useRef({ id: selected, shape });
  useLayoutEffect(() => {
    if (active && previous.current.id === active.id && previous.current.shape !== shape && !dragging) {
      frame(comparing ? shown : [active], 1.05, true, hasInspector(active, comparing, vpSize.width));
    }
    previous.current = { id: selected, shape };
  }, [shape, selected, active, frame, dragging, comparing, shown, vpSize.width]);

  const lastVp = useRef(vpSize);
  useLayoutEffect(() => {
    if (!ready || dragging) return;
    if (lastVp.current.width === vpSize.width && lastVp.current.height === vpSize.height) return;
    lastVp.current = vpSize;
    const resized = comparing ? place(road.cards, main.photo.source, comparing, vpSize.width) : active ? [active] : spatial;
    frame(resized, 1.04, false, hasInspector(active, comparing, vpSize.width));
  }, [ready, dragging, vpSize, frame, active, comparing, spatial, road.cards, main.photo.source]);

  function revealPair(next: Road, from: Card, newId?: string) {
    const option = newId ? next.cards.find(c => c.id === newId) ?? next.cards.at(-1)! : next.cards.at(-1)!;
    const list = place(next.cards, choices(next).photo.source, comparing);
    select(option.id);
    frame(
      comparing ? list : list.filter(c => c.id === from.id || c.id === option.id),
      1,
      true,
      hasInspector(option, comparing),
      comparing ? undefined : list.find(c => c.id === option.id),
    );
  }
  function add(from: Card, position?: Position) {
    if (isSatellite(from.data)) return;
    const next = duplicate(road, from, position);
    setRoad(next);
    if (position) select(next.cards.at(-1)!.id);
    else revealPair(next, from);
  }
  function addAnyNode(from: Card, targetKind: Step, position?: Position) {
    const { road: next, nodeId } = addLinkedNode(road, from, targetKind, { position });
    setRoad(next);
    compare(null);
    if (position) select(nodeId);
    else revealPair(next, from, nodeId);
  }
  function openCraftNode(detailsCard: Card, zone: Details["dot"] | "all") {
    const { road: next, nodeId } = spawnCraftDetailNode(road, detailsCard, zone);
    setRoad(next);
    compare(null);
    const list = place(next.cards, choices(next).photo.source, null);
    const spawned = list.find(c => c.id === nodeId);
    const parent = list.find(c => c.id === detailsCard.id);
    select(nodeId);
    if (spawned) {
      const pair = parent && innerWidth > 860 ? [parent, spawned] : [spawned];
      frame(pair, 1.02, true, false, spawned);
    }
  }
  function open2dNode(
    sourceCard: Card,
    parentDetailsId: string,
    entry: { id: string; atlasRefId: string; label: string; labelEn: string },
  ) {
    const { road: next, nodeId } = spawnPattern2dNode(road, sourceCard, parentDetailsId, entry);
    setRoad(next);
    compare(null);
    const list = place(next.cards, choices(next).photo.source, null);
    const spawned = list.find(c => c.id === nodeId);
    select(nodeId);
    if (spawned) frame([spawned], 1.02, true, false, spawned);
  }
  function branchVolumeStyle(fromCard: Card, styleId: string) {
    const { road: next, nodeId } = spawnVolumeDialNode(road, fromCard, styleId);
    setRoad(next);
    compare(null);
    const list = place(next.cards, choices(next).photo.source, null);
    const spawned = list.find(c => c.id === nodeId);
    select(nodeId);
    if (spawned) frame([spawned], 1.02, true, false, spawned);
  }
  function useOption(card: Card) {
    if (isSatellite(card.data)) return;
    setRoad(old => adopt(old, card.id));
    select(card.id);
  }
  function discard(card: Card) {
    if (isStep(card.data.kind) && road.main[card.data.kind] === card.id) return;
    const next = removeOption(road, card.id);
    const index = road.cards.findIndex(c => c.id === card.id);
    remember({ card: road.cards[index], index });
    setRoad(next);
    if (comparing && shown.length > 2) {
      select(next.main[comparing]);
      frame(place(next.cards, main.photo.source, comparing), 1, true, hasInspector(mainCard(next, comparing), comparing));
    } else if (isSatellite(card.data)) {
      focus(card.data.parentDetailsId);
    } else {
      navigate(card.data.kind);
    }
  }
  function undo() {
    if (!removed) return;
    const cards = [...road.cards];
    cards.splice(removed.index, 0, removed.card);
    setRoad({ ...road, cards });
    remember(null);
    compare(null);
    select(removed.card.id);
    frame(place([removed.card], main.photo.source, null), 1, true, hasInspector(removed.card));
  }

  async function importPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const photo = await photoFrom(file);
      const current = latest.current;
      const created = duplicate(current, mainCard(current, "photo"));
      const id = created.cards[created.cards.length - 1].id;
      const next = editCard(created, id, photo);
      setRoad(next);
      compare(null);
      select(id);
      const pair = place(next.cards.filter(c => c.id === id || c.id === current.main.photo), main.photo.source, null);
      frame(pair, 1, true, false, pair.at(-1));
      setUploadError(false);
    } catch { setUploadError(true); }
  }
  const latest = useRef(road);
  latest.current = road;

  function launchVolume(zone: string, fromMain: boolean) {
    if (!(LOCAL_CHECK_ZONES as readonly string[]).includes(zone)) return;
    const source = mainCard(road, "volume");
    const target = fromMain ? source : duplicate(road, source).cards.at(-1)!;
    const data = { ...main.volume, mode: "local3d" as const, zone: zone as Zone };
    setRoad(r => {
      const next = fromMain ? r : duplicate(r, mainCard(r, "volume"));
      return editCard(next, target.id, data);
    });
    select(target.id);
    compare(null);
    frame(place([{ ...target, data }], main.photo.source, null), 1.04, true, true);
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!ready || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement;
      if (target.closest("input,textarea,select,[contenteditable=true]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d" && active && !isSatellite(active.data)) {
        e.preventDefault();
        add(active);
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "Escape") { if (comparing) exitCompare(); else select(null); return; }
      if (/^[1-7]$/.test(e.key)) { navigate(STEPS[Number(e.key) - 1]); return; }
      if (!active) return;
      const kind = active.data.kind;
      if (e.key.toLowerCase() === "f") { focus(active.id); return; }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (isSatellite(active.data) || active.id !== road.main[kind as Step]) {
          e.preventDefault();
          discard(active);
        }
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && isStep(kind)) {
        const to = STEPS[STEPS.indexOf(kind) + (e.key === "ArrowLeft" ? -1 : 1)];
        if (to) navigate(to);
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const siblings = shown.filter(c => c.data.kind === kind);
        const to = siblings[siblings.indexOf(active) + (e.key === "ArrowUp" ? -1 : 1)];
        if (to) { e.preventDefault(); if (comparing) select(to.id); else focus(to.id); }
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const map = bounds(shown);
  const scale = camera.scale;
  const counter = clamp(1 / scale, 0.94, 1.85);
  const counts = Object.fromEntries(
    STEPS.map(k => [k, road.cards.filter(c => c.data.kind === k).length]),
  ) as Record<Step, number>;
  const visibleMap = new Map(shown.map(c => [c.id, c]));

  function nodeStepTitle(kind: NodeKind): string {
    if (isStep(kind)) return t(`road.step.${kind}` as MessageKey);
    if (kind === "craft_detail") return translateCanvasDag(t, locale, "canvasDag.satellite.craftDetailTitle");
    return translateCanvasDag(t, locale, "canvasDag.satellite.pattern2dTitle");
  }

  return (
    <div
      className="fc-shell"
      data-flora-canvas="true"
      data-compare={comparing ?? undefined}
      data-zoom-lod={scale < 0.65 ? "macro" : "normal"}
      inert={!ready}
    >
      <input ref={upload} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={importPhoto} />
      <div className="fc-top-left">
        <span className="fc-brand-dot" aria-hidden="true" />
        <span className="fc-brand-name">{t("road.brand")}</span>
        <span className="fc-sep" aria-hidden="true" />
        <select
          className="fc-sample-select"
          aria-label={t("road.option.sample")}
          value={preset.id}
          onChange={e => switchSample(e.target.value)}
        >
          {SAMPLE_PRESETS.map(p => (
            <option key={p.id} value={p.id}>
              {t(`sample.${p.id}.shortLabel` as MessageKey)}
            </option>
          ))}
        </select>
      </div>
      <div className="fc-top-right">
        {comparing && (
          <button className="fc-pill-btn fc-return" onClick={exitCompare} aria-label={t("road.option.canvas")}>
            <ArrowLeft size={16} /><span>{t("road.option.canvas")}</span>
          </button>
        )}
        <button
          type="button"
          className="fc-pill-btn is-primary"
          disabled={delivery.exporting}
          aria-label={t("road.option.draft")}
          onClick={() => void delivery.pack(false)}
        >
          {delivery.exporting ? <Loader2 className="animate-spin" size={15} /> : <Download size={15} />}
          <span>{t(delivery.exporting ? "road.send.exporting" : "road.option.draft")}</span>
        </button>
        <button
          type="button"
          data-lang-toggle="true"
          className="fc-pill-btn"
          onClick={() => setLocale(locale === "zh-CN" ? "en" : "zh-CN")}
        >
          {locale === "zh-CN" ? "EN" : "ZH"}
        </button>
      </div>
      <aside className="fc-left-rail" aria-label={t("road.brand")}>
        <button type="button" className="fc-rail-btn is-add" aria-label={t("road.newPhoto")} onClick={() => upload.current?.click()}>
          <Upload size={16} /><span className="fc-rail-tooltip">{t("road.newPhoto")}</span>
        </button>
        <span className="fc-rail-divider" aria-hidden="true" />
        {STEPS.map(kind => {
          const Icon = icons[kind];
          const label = t(`road.step.${kind}`);
          return (
            <button
              type="button"
              key={kind}
              data-road-step={kind}
              aria-label={label}
              className={`fc-rail-btn${active?.data.kind === kind ? " is-active" : ""}${done[kind] ? " is-done" : ""}`}
              onClick={() => navigate(kind)}
            >
              <Icon size={16} /><span className="fc-rail-tooltip">{label}</span>
            </button>
          );
        })}
        <span className="fc-rail-divider" aria-hidden="true" />
        <button type="button" className="fc-rail-btn" aria-label={t("road.overview")} onClick={overview}>
          <Maximize2 size={16} /><span className="fc-rail-tooltip">{t("road.overview")}</span>
        </button>
      </aside>
      {(removed || uploadError || saveFailed || delivery.failed) && (
        <div className="fc-notices" role="status">
          {removed && (
            <button type="button" className="fc-pill-btn" onClick={undo}>
              <Undo2 size={15} />{t("road.option.undo")}
            </button>
          )}
          {saveFailed && <span className="fc-error">{t("road.option.saveFailed")}</span>}
          {uploadError && <span className="fc-error">{t("road.option.uploadFailed")}</span>}
          {delivery.failed && <span className="fc-error">{t("road.option.exportFailed")}</span>}
        </div>
      )}
      {delivery.gallery && (
        <a className="fc-pill-btn fc-open-gallery" href={delivery.gallery} target="_blank" rel="noreferrer">
          {t("road.option.galleryBlocked")}
        </a>
      )}

      <div
        ref={viewport}
        className={`fc-viewport${panning ? " is-panning" : ""}`}
        data-infinite-canvas="true"
        data-canvas-scale={scale.toFixed(3)}
        style={{
          backgroundSize: `${Math.max(14, 24 * scale)}px ${Math.max(14, 24 * scale)}px`,
          backgroundPosition: `${camera.x}px ${camera.y}px`,
        }}
        {...events}
        onPointerDown={e => {
          if (!(e.target as Element).closest("[data-flora-node]")) begin(e);
        }}
        onDoubleClick={e => {
          if (!(e.target as Element).closest("[data-flora-node]")) overview();
        }}
      >
        <div
          className={`fc-world${animated ? " is-animating" : ""}`}
          style={{ transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${scale})` }}
        >
          {!comparing && <Connections cards={shown} road={road} selected={selected} done={done} />}
          {spatial.map(original => {
            const node = visibleMap.get(original.id) ?? original;
            const { id, data } = node;
            const kind = data.kind;
            const sat = isSatellite(data);
            const visible = visibleMap.has(id);
            const picked = visible && selected === id;
            const onRoad = !sat && road.main[kind as Step] === id;
            const output = isOutput(data);
            const step = isStep(kind) ? STEPS.indexOf(kind) : -1;
            const next = step >= 0 ? STEPS[step + 1] : undefined;
            const label = nodeStepTitle(kind);
            const multi = !sat && counts[kind as Step] > 1;
            const letter = variantLetter(node.index);
            const addLabel = t(output ? "road.option.capture" : "road.option.add", { step: label });
            const screenCenter = camera.x + scale * (node.x + node.w / 2);
            const bar = toolbarPosition(screenCenter, scale * counter, hasInspector(node, null, vpSize.width), vpSize.width);
            const headerWidth = node.w / counter;
            const targetImage = kind !== "photo" ? resolveCardTargetImage(road, node) : null;
            const predictions = predictNextNodes(road, original, done, remoteStepProbs).top3;
            const style = {
              left: node.x,
              top: node.y,
              width: node.w,
              height: node.h,
              "--counter": counter,
              "--bar-shift": (bar.center - screenCenter) / scale + "px",
              "--bar-max": bar.width + "px",
            } as CSSProperties;

            return (
              <div
                key={id}
                data-flora-node="true"
                data-canvas-node={`node-${id}`}
                data-node-id={id}
                data-step={kind}
                data-on-road={onRoad}
                data-letter={letter}
                data-compact={multi && headerWidth < 305 ? "true" : undefined}
                hidden={!visible}
                className={`fc-node${picked ? " is-selected" : ""}${dragging === id ? " is-dragging" : ""}`}
                style={style}
                onPointerDownCapture={e => {
                  if (!(e.target as Element).closest("[data-option-action]")) select(id);
                }}
                onPointerDown={e => {
                  if (comparing || (e.target as Element).closest(".fc-media-panel, .fc-media-3d, .fc-details-crafts-bar, .fc-add-menu")) return;
                  begin(e, node);
                }}
                onDoubleClick={e => {
                  if (!(e.target as Element).closest("button,input,select,canvas,dialog,.fc-add-menu")) focus(id);
                }}
              >
                <div className="fc-node-head">
                  <button
                    type="button"
                    className="fc-node-label"
                    aria-label={t("road.option.focus", { step: label, letter })}
                    onClick={() => focus(id)}
                  >
                    <span className={`fc-status-dot${onRoad && isStep(kind) && done[kind] ? " is-done" : ""}`} />
                    <span>{multi && headerWidth < (locale === "en" ? 230 : 180) ? letter : label + (multi ? " " + letter : "")}</span>
                  </button>
                  {targetImage && (
                    <button
                      type="button"
                      className="fc-lineage-pill"
                      data-option-action=""
                      data-lineage-target={targetImage.photoCardId}
                      title={translateCanvasDag(
                        t,
                        locale,
                        targetImage.isBack ? "canvasDag.lineage.backImage" : "canvasDag.lineage.targetImage",
                        { title: targetImage.title },
                      )}
                      onClick={() => focus(targetImage.photoCardId)}
                    >
                      <img src={targetImage.image} alt="" className="fc-lineage-thumb" draggable={false} />
                      <span>{targetImage.isBack ? t("road.views.back") : t("road.views.front")}</span>
                    </button>
                  )}
                  <OptionLabel data={data} main={main} />
                  <div className="fc-node-tools" data-option-action="">
                    {multi && !comparing && (picked || onRoad) && (
                      <button
                        type="button"
                        data-compare-options=""
                        aria-label={t("road.option.compareStep", { step: label })}
                        title={t("road.option.compare")}
                        onClick={() => { select(id); compareOptions(node); }}
                      >
                        <Columns2 size={15} /><span>{t("road.option.compare")}</span>
                      </button>
                    )}
                    {multi && (onRoad ? (
                      <span className="fc-main-mark"><Check size={14} />{t("road.option.main")}</span>
                    ) : (
                      <button
                        type="button"
                        data-use-option=""
                        className="fc-use"
                        onClick={() => useOption(node)}
                        title={output ? t("road.option.restoreHint") : t("road.option.use")}
                      >
                        {t(output ? "road.option.restore" : "road.option.use")}
                      </button>
                    ))}
                    {!onRoad && (
                      <button
                        type="button"
                        data-remove-option=""
                        onClick={() => discard(node)}
                        aria-label={t("road.option.remove", { letter })}
                        title={t("road.option.remove", { letter })}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                </div>
                {(step > 0 || sat) && !comparing && <span className="fc-port-in" aria-hidden="true" />}
                <OptionPort
                  source={original}
                  cards={spatial}
                  label={addLabel}
                  comparing={!!comparing}
                  predictions={predictions}
                  add={position => add(original, position)}
                  onAddNode={(targetKind, position) => addAnyNode(original, targetKind, position)}
                  onDuplicate={sat ? undefined : position => add(original, position)}
                />
                {next && onRoad && !comparing && (
                  <button
                    className="fc-next"
                    type="button"
                    data-option-action=""
                    aria-label={t("road.option.next", { step: t(`road.step.${next}`) })}
                    onClick={() => navigate(next)}
                  >
                    <ArrowRight size={16} />
                  </button>
                )}
                <NodeBody
                  node={node}
                  road={road}
                  selected={picked && !(phone && comparing)}
                  main={onRoad}
                  inputs={main}
                  preset={preset}
                  done={done}
                  navigate={navigate}
                  edit={nextData => setRoad(old => editCard(old, id, nextData))}
                  editById={(targetId, nextData) => setRoad(old => editCard(old, targetId, nextData))}
                  delivery={delivery}
                  launch={zone => launchVolume(zone, onRoad)}
                  review={review}
                  onBranchVolume={styleId => branchVolumeStyle(node, styleId)}
                  onOpenCraftNode={zone => openCraftNode(node, zone)}
                  onOpen2dNode={(parentDetailsId, entry) => open2dNode(node, parentDetailsId, entry)}
                  onToggleTryOnInput={inputCardId => setRoad(old => toggleTryOnInput(old, id, inputCardId))}
                  onUpdateTryOnJob={job =>
                    setRoad(old => {
                      const currentCard = old.cards.find(c => c.id === id);
                      if (!currentCard || currentCard.data.kind !== "tryon") return old;
                      return editCard(old, id, { ...currentCard.data, job });
                    })
                  }
                  onAddAnyNode={targetKind => addAnyNode(node, targetKind)}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="fc-bottom-right">
        <div className="fc-minimap">
          <svg
            width="148"
            height="54"
            viewBox={`${map.x - 80} ${map.y - 80} ${map.w + 160} ${map.h + 160}`}
            aria-label={t("road.overview")}
          >
            {shown.map(c => (
              <rect
                key={c.id}
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                rx={26}
                data-map-id={c.id}
                fill={
                  selected === c.id
                    ? "var(--accent)"
                    : !isSatellite(c.data) && road.main[c.data.kind] === c.id
                      ? "var(--ink-muted)"
                      : "var(--border-strong)"
                }
                onClick={() => focus(c.id)}
              />
            ))}
          </svg>
        </div>
        <div className="fc-zoom-pill">
          <button type="button" className="fc-zoom-btn" onClick={() => zoom(scale * 0.85)} aria-label={t("road.option.zoomOut")}>
            <Minus size={15} />
          </button>
          <button type="button" className="fc-zoom-btn" onClick={() => zoom(1)}>{Math.round(scale * 100)}%</button>
          <button type="button" className="fc-zoom-btn" onClick={() => zoom(scale * 1.18)} aria-label={t("road.option.zoomIn")}>
            <Plus size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
