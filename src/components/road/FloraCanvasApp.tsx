import {
  ArrowRight, ArrowLeft, Check, Columns2, Download, Image as ImageIcon, Layers, LayoutGrid, Link2, Loader2,
  Lock, Maximize2, Minus, Plus, Redo2, Send, SlidersHorizontal, Sparkles, Undo2, Unlock, Upload, User, Wind, X,
} from "lucide-react";
import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type ChangeEvent,
} from "react";
import { LOCAL_CHECK_ZONES } from "../../../shared/garment-spec.mjs";
import { mapEvaluateToStepProbs, predictNextNodes } from "../../lib/canvasDecisions";
import { useLiveFabricSnapshot } from "../../lib/liveFabricSnapshot";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { translateCanvasDag, type CanvasDagKey } from "../../lib/i18n/slices/canvasDag";
import { SAMPLE_PRESETS, type SamplePreset } from "../../lib/samples";
import { getTelemetryHeaders, trackWorkspace } from "../../lib/telemetry";
import { CraftDetailNodePanel } from "../elements/CraftPinPopoverStage";
import { PhotoCard, ViewsCard, ViewsControlsNodePanel, photoFrom } from "./RoadMedia";
import { OptionPort } from "./OptionPort";
import { DetailsCard, FabricCard, FabricControlsNodePanel, fabricUrl } from "./RoadDesign";
import { VolumeCard, VolumeControlsNodePanel } from "./RoadVolume";
import { SendCard, TryOnCard, TryOnControlsNodePanel, useExport } from "./RoadResults";
import {
  SEND_SLOT_ORDER, STEPS, addLinkedNode, adopt, buildGraphLineageSnapshot, choices, compose, connectNodes,
  createHistory, disconnectNodes, duplicate, editCard, evaluateLiveGraph, fabricTier, forCard, isOutput,
  isSatellite, isStep, mainCard, pushHistory, recordTryOnJob, redoHistory, removeOption, resetHistory,
  resolveCardTargetImage, resolveLineageSet, resolveParentIds, resolveSendInputs, resolveSendSlotLedger,
  resolveTryOnInputs, retargetCardImage, sameLook, satelliteParentId, selectConflictWinner, sendSlotForStep,
  spawnControlNode, spawnCraftDetailNode, spawnVolumeDialNode, tidyRoadLayout,
  toggleCardLock, toggleTryOnInput, undoHistory, variantLetter, wireNodeToImageSet, wireNodeToInputSource,
  type Card, type Choices, type Content, type Details, type Fabric, type Input, type NodeKind, type Photo,
  type Position, type Road, type RoadHistory, type SendSlotId, type Step, type TryOnControlLock,
  type TryOnJobResult, type Volume, type Zone,
} from "./roadState";
import { useBoard } from "./roadStorage";
import { bounds, clamp, hasInspector, isPortraitLayout, place, toolbarPosition, useRoadCanvas, type Placed } from "./useRoadCanvas";
import "../../styles/flora-canvas.css";
import { applyDesignIntent, buildDesignIntent, type IntentPatch } from "../../../shared/design-intent.mjs";
import { IntentReview } from "./IntentReview";
import { intentCopy } from "../../lib/i18n/slices/designIntent";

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
  onOpenControls,
  onBranchVolume,
  onOpenCraftNode,
  onToggleTryOnInput,
  onUpdateTryOnJob,
  onUpdateTryOnConfig,
  onSelectConflictWinner,
  onAddAnyNode,
  hoveredSendSlot,
  onHoverSendSlot,
  onFocusNode,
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
  onOpenControls: (parentCard: Card) => void;
  onBranchVolume: (fromCard: Card, styleId: string) => void;
  onOpenCraftNode: (zone: Details["dot"] | "all") => void;
  onToggleTryOnInput: (tryonId: string, inputCardId: string) => void;
  onUpdateTryOnJob: (tryonId: string, job: TryOnJobResult | null) => void;
  onUpdateTryOnConfig: (
    tryonId: string,
    patch: { controlLocks?: TryOnControlLock[]; controlNote?: string; avoidNote?: string },
  ) => void;
  onSelectConflictWinner: (sinkId: string, step: Input["kind"], winnerId: string) => void;
  onAddAnyNode: (fromCard: Card, kind: Step) => void;
  hoveredSendSlot: SendSlotId | null;
  onHoverSendSlot: (slot: SendSlotId | null) => void;
  onFocusNode: (nodeId: string) => void;
}) {
  const { data } = node;
  const local = useMemo(() => {
    if (data.kind === "tryon") return resolveTryOnInputs(road, node).choices;
    if (data.kind === "send") return resolveSendInputs(road, node).choices;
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
          onOpenControls={() => onOpenControls(node)}
        />
      );
    case "fabric":
      return (
        <FabricCard
          {...{ data, selected, edit, garment }}
          onOpenControls={() => onOpenControls(node)}
        />
      );
    case "volume":
      return (
        <VolumeCard
          {...{ data, selected, edit, garment }}
          tier={fabricTier(local.fabric)}
          onBranchStyle={styleId => onBranchVolume(node, styleId)}
          onOpenControls={() => onOpenControls(node)}
        />
      );
    case "details":
      return (
        <DetailsCard
          {...{ data, selected, edit, garment, launch }}
          onOpenCraftNode={onOpenCraftNode}
        />
      );
    case "views_controls": {
      const parentCard =
        road.cards.find(c => c.id === data.parentNodeId && c.data.kind === "views") ??
        mainCard(road, "views");
      const parentChoices = forCard(inputs, parentCard.data);
      const parentGarment = compose(preset.garment, parentChoices);
      return (
        <div className="fc-media fc-media-panel">
          <ViewsControlsNodePanel
            inputs={parentChoices}
            garment={parentGarment}
            edit={next => editById(parentCard.id, next)}
          />
        </div>
      );
    }
    case "fabric_controls": {
      const parentCard =
        road.cards.find(c => c.id === data.parentNodeId && c.data.kind === "fabric") ??
        mainCard(road, "fabric");
      const parentData = parentCard.data as Fabric;
      const parentChoices = forCard(inputs, parentData);
      const parentGarment = compose(preset.garment, parentChoices);
      return (
        <div className="fc-media fc-media-panel">
          <FabricControlsNodePanel
            data={parentData}
            garment={parentGarment}
            edit={next => editById(parentCard.id, next)}
          />
        </div>
      );
    }
    case "volume_controls": {
      const parentCard =
        road.cards.find(c => c.id === data.parentNodeId && c.data.kind === "volume") ??
        mainCard(road, "volume");
      const parentData = parentCard.data as Volume;
      const parentChoices = forCard(inputs, parentData);
      const parentGarment = compose(preset.garment, parentChoices);
      return (
        <div className="fc-media fc-media-panel">
          <VolumeControlsNodePanel
            data={parentData}
            garment={parentGarment}
            tier={fabricTier(parentChoices.fabric)}
            edit={next => editById(parentCard.id, next)}
            onBranchStyle={styleId => onBranchVolume(parentCard, styleId)}
          />
        </div>
      );
    }
    case "intent_review": return null;
    case "tryon_controls": {
      const parentCard =
        road.cards.find(c => c.id === data.parentNodeId && c.data.kind === "tryon") ??
        mainCard(road, "tryon");
      const parentResolved = resolveTryOnInputs(road, parentCard);
      const parentGarment = compose(preset.garment, parentResolved.choices);
      return (
        <div className="fc-media fc-media-panel">
          <TryOnControlsNodePanel
            node={parentCard}
            road={road}
            garment={parentGarment}
            inputs={parentResolved.choices}
            navigate={navigate}
            onToggleInput={inputCardId => onToggleTryOnInput(parentCard.id, inputCardId)}
            onUpdateJob={job => onUpdateTryOnJob(parentCard.id, job)}
            onUpdateTryOnConfig={patch => onUpdateTryOnConfig(parentCard.id, patch)}
            onSelectConflictWinner={(step, winnerId) =>
              onSelectConflictWinner(parentCard.id, step, winnerId)
            }
            onAddInputNode={targetKind => onAddAnyNode(parentCard, targetKind)}
          />
        </div>
      );
    }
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
            onLaunchLocal3D={launch}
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
          onOpenControls={() => onOpenControls(node)}
          onToggleInput={inputCardId => onToggleTryOnInput(node.id, inputCardId)}
          onUpdateJob={job => onUpdateTryOnJob(node.id, job)}
          onUpdateTryOnConfig={patch => onUpdateTryOnConfig(node.id, patch)}
          onSelectConflictWinner={(step, winnerId) =>
            onSelectConflictWinner(node.id, step, winnerId)
          }
          onAddInputNode={targetKind => onAddAnyNode(node, targetKind)}
        />
      );
    case "send":
      return (
        <SendCard
          {...result}
          node={node}
          road={road}
          hoveredSendSlot={hoveredSendSlot}
          onHoverSendSlot={onHoverSendSlot}
          onFocusNode={onFocusNode}
          onSelectConflictWinner={(step, winnerId) =>
            onSelectConflictWinner(node.id, step, winnerId)
          }
        />
      );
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
    case "views_controls":
    case "fabric_controls":
    case "volume_controls":
    case "intent_review":
    case "tryon_controls":
      label = "";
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

function isEdgeRemovable(road: Road, fromId: string, toId: string): boolean {
  const before = road.cards.find(c => c.id === toId);
  if (!before) return false;
  const afterRoad = disconnectNodes(road, fromId, toId);
  if (afterRoad === road) return false;
  const after = afterRoad.cards.find(c => c.id === toId);
  if (!after || after === before) return false;
  return !resolveParentIds(afterRoad, after).includes(fromId);
}

function resolveEdgeTargetSlot(from: Placed, to: Placed): SendSlotId | null {
  if (to.data.kind !== "send") return null;
  const slots = to.data.slotInputs;
  if (slots) {
    for (const slotId of SEND_SLOT_ORDER) {
      if (slots[slotId]?.includes(from.id)) return slotId;
    }
  }
  return sendSlotForStep(from.data.kind);
}

function Connections({
  cards,
  road,
  selected,
  done,
  lineage,
  liveEdgeSet,
  hoveredSendSlot,
  sendSlotStatus,
  counter,
  disconnectLabel,
  onDisconnect,
}: {
  cards: Placed[];
  road: Road;
  selected: string | null;
  done: Record<Step, boolean>;
  lineage: ReturnType<typeof resolveLineageSet>;
  liveEdgeSet: Set<string>;
  hoveredSendSlot: SendSlotId | null;
  sendSlotStatus: Partial<Record<SendSlotId, "ready" | "missing_asset" | "unwired">>;
  counter: number;
  disconnectLabel: string;
  onDisconnect: (fromId: string, toId: string) => void;
}) {
  const byId = new Map(cards.map(c => [c.id, c]));
  const mainIds = new Set(Object.values(road.main));
  const mainCards = cards.filter(c => mainIds.has(c.id));
  const minTopY = mainCards.length ? Math.min(...mainCards.map(c => c.y)) : 50;
  const maxBottomY = mainCards.length ? Math.max(...mainCards.map(c => c.y + c.h)) : 1000;
  const tryonMain = cards.find(c => c.id === road.main.tryon);
  const viewsMain = cards.find(c => c.id === road.main.views);
  const volumeMain = cards.find(c => c.id === road.main.volume);
  const seen = new Set<string>();
  const edges: Array<{
    key: string;
    from: Placed;
    to: Placed;
    isTryOnFanIn: boolean;
    isSatelliteEdge: boolean;
    targetSlot: SendSlotId | null;
  }> = [];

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
        isTryOnFanIn: isTryOn,
        isSatelliteEdge: isSat,
        targetSlot: resolveEdgeTargetSlot(parent, card),
      });
    }
  }

  const hoveredEdgeKeys = new Set<string>();
  if (hoveredSendSlot) {
    const directSources: string[] = [];
    for (const edge of edges) {
      if (edge.to.data.kind === "send" && edge.targetSlot === hoveredSendSlot) {
        hoveredEdgeKeys.add(edge.key);
        directSources.push(edge.from.id);
      }
    }
    const visitedUp = new Set<string>(directSources);
    const queue = [...directSources];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      for (const edge of edges) {
        if (edge.to.id === curId) {
          hoveredEdgeKeys.add(edge.key);
          if (!visitedUp.has(edge.from.id)) {
            visitedUp.add(edge.from.id);
            queue.push(edge.from.id);
          }
        }
      }
    }
  }

  return (
    <svg className="fc-wires" width="1" height="1">
      {edges.map(({ key, from, to, isTryOnFanIn, isSatelliteEdge, targetSlot }) => {
        const inLineage = lineage.edges.has(key);
        const endpointSelected = selected === from.id || selected === to.id;
        const slotHighlight = Boolean(hoveredSendSlot) && hoveredEdgeKeys.has(key);
        const slotDim = Boolean(hoveredSendSlot) && !slotHighlight;
        const active = slotHighlight || (!hoveredSendSlot && (inLineage || endpointSelected));
        const dimmed = slotDim || (!hoveredSendSlot && Boolean(selected) && !inLineage);
        const fromReady = isStep(from.data.kind) ? done[from.data.kind] : true;
        const sameColumn = Math.abs(from.x - to.x) < 40 && !isSatelliteEdge && !isTryOnFanIn && to.data.kind !== "send";

        let pathD: string;
        let midX: number;
        let midY: number;
        if (sameColumn) {
          const x = from.x;
          const y = from.y + from.h * 0.5;
          const u = to.x;
          const v = to.y + to.h * 0.5;
          const elbow = Math.min(x, u) - 58;
          pathD = `M ${x} ${y} C ${elbow} ${y}, ${elbow} ${v}, ${u} ${v}`;
          midX = (x + 6 * elbow + u) / 8;
          midY = (y + v) / 2;
        } else {
          const x = from.x + from.w;
          const y = from.y + from.h / 2;
          const u = to.x - 4;
          const slotIdx = targetSlot ? SEND_SLOT_ORDER.indexOf(targetSlot) : -1;
          const v =
            to.data.kind === "send" && slotIdx >= 0
              ? to.y + ((slotIdx + 0.5) / SEND_SLOT_ORDER.length) * to.h
              : to.y + to.h / 2;
          const isLongFrontSpan =
            from.data.kind === "photo" && to.data.kind === "send" && u - x > 700;
          const tryonBetween =
            to.data.kind === "send" &&
            tryonMain &&
            from.id !== tryonMain.id &&
            tryonMain.x > from.x + from.w - 40 &&
            tryonMain.x + tryonMain.w < to.x + 40;
          const viewsBetweenPhotoAndFabric =
            from.data.kind === "photo" &&
            to.data.kind === "fabric" &&
            viewsMain &&
            viewsMain.x > from.x + from.w - 20 &&
            viewsMain.x + viewsMain.w < to.x + 20 &&
            Math.abs(viewsMain.y - to.y) < 120;
          const volumeBetweenPhotoAndDetails =
            from.data.kind === "photo" &&
            to.data.kind === "details" &&
            volumeMain &&
            volumeMain.x > from.x + from.w - 20 &&
            volumeMain.x + volumeMain.w < to.x + 20 &&
            Math.abs(volumeMain.y - to.y) < 120;
          if (isSatelliteEdge && u < x && (to.y >= from.y + from.h || to.y + to.h <= from.y)) {
            const below = to.y > from.y;
            const rail = below ? from.y + from.h + 22 : to.y + to.h + 22;
            const bend = below ? 28 : -28;
            pathD = `M ${x} ${y} C ${x + 46} ${y} ${x + 36} ${rail - bend} ${x} ${rail}`
              + ` C ${x - 36} ${rail} ${u - 36} ${rail} ${u - 36} ${rail + 2 * bend} Q ${u - 36} ${v} ${u} ${v}`;
            midX = (x + u) / 2;
            midY = rail;
          } else if (isLongFrontSpan) {
            // Clean upper canopy arch sweeping gracefully above the entire 2-row landscape
            const span = u - x;
            const cp1x = x + span * 0.22;
            const cp2x = u - span * 0.22;
            const archY = minTopY - 78;
            pathD = `M ${x} ${y} C ${cp1x} ${archY}, ${cp2x} ${archY}, ${u} ${v}`;
            midX = 0.125 * x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * u;
            midY = 0.125 * y + 0.75 * archY + 0.125 * v;
          } else if (viewsBetweenPhotoAndFabric) {
            // Clean upper arc skipping cleanly over Views card
            const archY = viewsMain.y - 44;
            const cp1x = x + (u - x) * 0.32;
            const cp2x = u - (u - x) * 0.32;
            pathD = `M ${x} ${y} C ${cp1x} ${archY}, ${cp2x} ${archY}, ${u} ${v}`;
            midX = 0.125 * x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * u;
            midY = 0.125 * y + 0.75 * archY + 0.125 * v;
          } else if (volumeBetweenPhotoAndDetails) {
            // Follow the gap above the drawing. The clear node has no paper to hide a crossing.
            const rail = volumeMain.y - 78;
            const elbow = (volumeMain.x + volumeMain.w + u) / 2;
            pathD = `M ${x} ${y} Q ${x + 20} ${rail} ${x + 46} ${rail} H ${elbow - 20}`
              + ` q 20 0 20 20 V ${v - 20} Q ${elbow} ${v} ${u} ${v}`;
            midX = (x + elbow) / 2;
            midY = rail;
          } else if (to.data.kind === "send" && from.data.kind === "views") {
            // High upper rail clearing Fabric & Try-On headers cleanly
            const archY = minTopY - 46;
            const cp1x = x + (u - x) * 0.30;
            const cp2x = u - (u - x) * 0.24;
            pathD = `M ${x} ${y} C ${cp1x} ${archY}, ${cp2x} ${archY}, ${u} ${v}`;
            midX = 0.125 * x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * u;
            midY = 0.125 * y + 0.75 * archY + 0.125 * v;
          } else if (tryonBetween && from.data.kind === "fabric") {
            // Clean upper-shoulder arc clearing Try-On card AND its floating header
            const archY = Math.min(y, tryonMain.y - 78);
            const cp1x = x + (u - x) * 0.34;
            const cp2x = u - (u - x) * 0.28;
            pathD = `M ${x} ${y} C ${cp1x} ${archY}, ${cp2x} ${archY}, ${u} ${v}`;
            midX = 0.125 * x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * u;
            midY = 0.125 * y + 0.75 * archY + 0.125 * v;
          } else if (tryonBetween && (from.data.kind === "volume" || from.data.kind === "details")) {
            // Clean lower channel sweep clearing Details & Try-On cards cleanly
            const floorY = from.data.kind === "volume" ? maxBottomY + 42 : Math.max(y, tryonMain.y + tryonMain.h + 44);
            const cp1x = x + (u - x) * 0.34;
            const cp2x = u - (u - x) * 0.28;
            pathD = `M ${x} ${y} C ${cp1x} ${floorY}, ${cp2x} ${floorY}, ${u} ${v}`;
            midX = 0.125 * x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * u;
            midY = 0.125 * y + 0.75 * floorY + 0.125 * v;
          } else {
            const delta = Math.max(54, Math.abs(u - x) * 0.48);
            pathD = `M ${x} ${y} C ${x + delta} ${y}, ${u - delta} ${v}, ${u} ${v}`;
            midX = (x + u) / 2;
            midY = (y + v) / 2;
          }
        }

        const isLiveEdge = liveEdgeSet.has(key);
        const isMainBranch = mainIds.has(from.id) && mainIds.has(to.id);
        const isOptionLink = !isSatelliteEdge && !mainIds.has(to.id);
        const removable = !isSatelliteEdge && isEdgeRemovable(road, from.id, to.id);
        const slotStatus = to.data.kind === "send" && targetSlot ? sendSlotStatus[targetSlot] : undefined;
        const isDirectDeliveryEdge = to.data.kind === "send" && Boolean(targetSlot);
        const wireOpacity = slotDim
          ? 0.14
          : slotHighlight
            ? 1
            : !isLiveEdge
              ? dimmed
                ? 0.18
                : 0.46
              : dimmed
                ? 0.22
                : isDirectDeliveryEdge
                  ? 0.92
                  : 0.84;
        const idleDeliveryStroke =
          slotStatus === "ready"
            ? "var(--pass)"
            : slotStatus === "missing_asset"
              ? "var(--warn)"
              : "var(--flora-wire)";
        const resolvedStroke = slotHighlight
          ? "var(--accent)"
          : !isLiveEdge
            ? active
              ? "var(--flora-wire-active)"
              : "var(--flora-wire)"
            : inLineage || active
              ? "var(--flora-wire-active)"
              : isDirectDeliveryEdge
                ? idleDeliveryStroke
                : isMainBranch || isTryOnFanIn || isSatelliteEdge
                  ? (fromReady ? "var(--flora-wire-done)" : "var(--flora-wire)")
                  : "var(--flora-wire-done)";
        const wirePath = (
          <path
            key={removable ? undefined : key}
            aria-hidden="true"
            className={slotHighlight ? "fc-wire-active-flow" : undefined}
            data-road-link={isMainBranch && isStep(from.data.kind) ? from.data.kind : undefined}
            data-option-link={isOptionLink ? to.id : undefined}
            data-dag-link={key}
            data-from={from.id}
            data-to={to.id}
            data-target-slot={targetSlot ?? undefined}
            data-slot-highlight={slotHighlight ? "true" : undefined}
            data-edge-live={isLiveEdge ? "true" : "false"}
            data-lineage-edge={inLineage ? "true" : undefined}
            d={pathD}
            fill="none"
            opacity={wireOpacity}
            stroke={resolvedStroke}
            strokeWidth={
              slotHighlight
                ? 2.85
                : !isLiveEdge
                  ? (inLineage || active ? 1.85 : 1.35)
                  : (inLineage || active ? 2.35 : isDirectDeliveryEdge ? 2.0 : isMainBranch || isSatelliteEdge || isTryOnFanIn ? 1.85 : 1.6)
            }
            strokeDasharray={
              slotHighlight
                ? "10 6"
                : !isLiveEdge
                  ? "4 5"
                  : sameColumn
                    ? "2 5"
                    : slotStatus === "missing_asset" && isDirectDeliveryEdge
                      ? "6 4"
                      : undefined
            }
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        );

        if (!removable) return wirePath;

        return (
          <g key={key} className={`fc-wire-hit${endpointSelected ? " is-active" : ""}`}>
            <path
              aria-hidden="true"
              d={pathD}
              fill="none"
              stroke="transparent"
              strokeWidth={18}
              className="fc-wire-hover-target"
            />
            {wirePath}
            <g
              className="fc-wire-disconnect"
              data-disconnect-edge={key}
              transform={`translate(${midX}, ${midY}) scale(${counter})`}
              role="button"
              tabIndex={0}
              aria-label={disconnectLabel}
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation();
                onDisconnect(from.id, to.id);
              }}
              onKeyDown={e => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onDisconnect(from.id, to.id);
                }
              }}
            >
              <title>{disconnectLabel}</title>
              <circle r={11} className="fc-wire-disconnect-bg" />
              <path d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" className="fc-wire-disconnect-x" />
            </g>
          </g>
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
  const tx = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );
  const [dragging, setDragging] = useState<string | null>(null);
  const { road, setRoad, ready, saveFailed } = useBoard(preset.garment, dragging !== null);
  const latest = useRef(road);
  latest.current = road;
  const historyRef = useRef<RoadHistory>(createHistory(road));
  const historyInit = useRef(false);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const [selected, select] = useState<string | null>(null);
  const [hoveredSendSlot, setHoveredSendSlot] = useState<SendSlotId | null>(null);
  const [comparing, compare] = useState<Step | null>(null);
  const [removed, remember] = useState<{ card: Card; index: number } | null>(null);
  const [retargetCardId, setRetargetCardId] = useState<string | null>(null);
  const [freeAddOpen, setFreeAddOpen] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [remoteStepProbs, setRemoteStepProbs] = useState<Partial<Record<Step, number>>>({});
  const upload = useRef<HTMLInputElement>(null);
  const freeAddRef = useRef<HTMLDivElement>(null);
  const freeAddBtnRef = useRef<HTMLButtonElement>(null);

  const syncHistoryMeta = useCallback((h: RoadHistory) => {
    const canUndo = h.past.length > 0;
    const canRedo = h.future.length > 0;
    setHistoryMeta(prev =>
      prev.canUndo === canUndo && prev.canRedo === canRedo ? prev : { canUndo, canRedo },
    );
  }, []);

  useLayoutEffect(() => {
    if (!ready || historyInit.current) return;
    historyInit.current = true;
    const fresh = resetHistory(road);
    historyRef.current = fresh;
    syncHistoryMeta(fresh);
  }, [ready, road, syncHistoryMeta]);

  const commitRoad = useCallback(
    (updater: Road | ((prev: Road) => Road), coalesceKey?: string) => {
      const prev = latest.current;
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next === prev) return prev;
      latest.current = next;
      const base =
        historyRef.current.present === prev
          ? historyRef.current
          : { ...historyRef.current, present: prev };
      const nextHistory = pushHistory(base, next, coalesceKey);
      historyRef.current = nextHistory;
      setRoad(next);
      syncHistoryMeta(nextHistory);
      remember(null);
      return next;
    },
    [setRoad, syncHistoryMeta],
  );

  const updateRoadSilent = useCallback(
    (updater: (prev: Road) => Road) => {
      const prev = latest.current;
      const next = updater(prev);
      if (next === prev) return;
      latest.current = next;
      historyRef.current = { ...historyRef.current, present: next };
      setRoad(next);
    },
    [setRoad],
  );

  const main = useMemo(() => choices(road), [road]);
  const garment = useMemo(() => compose(preset.garment, main), [preset, main]);
  const globalLive = useMemo(() => evaluateLiveGraph(road), [road]);
  const liveEdgeSet = useMemo(() => new Set(globalLive.liveEdges), [globalLive.liveEdges]);
  const sendCard = mainCard(road, "send");
  const sendResolved = useMemo(() => resolveSendInputs(road, sendCard), [road, sendCard]);
  const source = sendResolved.choices.photo.source;
  const intentKey = JSON.stringify([sendCard.id, source]);
  const sendGarment = useMemo(() => ({
    ...compose(preset.garment, sendResolved.choices),
    designIntent: road.intents?.[intentKey] ?? {version:1 as const},
    intentSignals: road.signals?.[source],
  }), [preset.garment, sendResolved.choices, road.intents, road.signals, source, intentKey]);
  const report = useMemo(() => buildDesignIntent(sendGarment,locale), [sendGarment,locale]);
  const words = intentCopy(locale);
  function changeIntent(patch: IntentPatch) {
    let board = latest.current;
    let garment = sendGarment;
    const back = patch.decisions?.back;
    if (back?.status === "confirmed" && back.evidence) {
      const id = sendResolved.evaluation.winningByStep.views;
      const card = board.cards.find(c => c.id === id);
      if (!card || card.locked || card.data.kind !== "views") throw Error("Missing editable views");
      const views = card.data;
      const view = views.byPhoto[source] ?? {plates:[], options:{}, picks:{}};
      const candidate = view.options.back?.find(o => o.imageUrl === back.evidence);
      const picks = {...view.picks};
      if (candidate) picks.back = candidate.id;
      else delete picks.back;
      const origin = candidate ? "ai_generated" as const : "real_photo" as const;
      board = editCard(board, card.id, {...views, byPhoto:{...views.byPhoto,
        [source]:{...view,back:back.evidence, origin, picks}}});
      garment = {...garment,backImage:back.evidence,backImageSource:origin,viewsConfirmed:!!garment.frontImage};
      patch = {...patch,decisions:{...patch.decisions,back:{...back,evidence:undefined}}};
    }
    const updated = applyDesignIntent(garment,patch);
    commitRoad({...board,intents:{...board.intents,[intentKey]:updated.designIntent}});
    return buildDesignIntent(updated,locale);
  }
  const sendLineage = useMemo(
    () => buildGraphLineageSnapshot(road, sendCard.id),
    [road, sendCard.id],
  );
  const sendSlotLedger = useMemo(
    () => resolveSendSlotLedger(road, sendCard, sendGarment),
    [road, sendCard, sendGarment],
  );
  const livePresetFabricSnap = useLiveFabricSnapshot(
    sendResolved.choices.fabric.sloperPresetId
      ? `${sendGarment.id}:${sendResolved.choices.fabric.sloperPresetId}`
      : "",
  );
  const liveDefaultFabricSnap = useLiveFabricSnapshot(sendGarment.id);
  const liveFabricSnap = livePresetFabricSnap || liveDefaultFabricSnap;
  const sendSlotAssets = useMemo(() => {
    const tryonEntry = sendSlotLedger.find(entry => entry.slotId === "tryon");
    const tryonCard = tryonEntry?.sourceNodeIds
      .map(id => road.cards.find(c => c.id === id))
      .find(c => c && c.data.kind === "tryon");
    const tryonJob =
      tryonCard && tryonCard.data.kind === "tryon"
        ? tryonCard.data.job?.stage === "ready"
          ? tryonCard.data.job
          : tryonCard.data.jobHistory?.[0] ?? null
        : null;
    const tryonImageUrl = tryonJob?.tryonPhotoUrl || tryonJob?.sloperPngUrl || tryonEntry?.assetUrl;
    return {
      fabricImageUrl: liveFabricSnap || fabricUrl(sendResolved.choices.fabric),
      ...(tryonImageUrl ? { tryonImageUrl } : {}),
    };
  }, [road, sendSlotLedger, sendResolved.choices.fabric, liveFabricSnap]);
  const delivery = useExport(sendGarment, sendResolved.choices, sendLineage, sendSlotLedger, sendSlotAssets);
  const hoveredSlotNodes = useMemo(() => {
    if (!hoveredSendSlot) return null;
    const matched = new Set<string>();
    for (const card of road.cards) {
      if (card.data.kind !== "send") continue;
      matched.add(card.id);
      const ledger =
        card.id === sendCard.id
          ? sendSlotLedger
          : resolveSendSlotLedger(road, card, compose(preset.garment, resolveSendInputs(road, card).choices));
      const entry = ledger.find(item => item.slotId === hoveredSendSlot);
      if (entry) {
        for (const srcId of entry.sourceNodeIds) matched.add(srcId);
      }
    }
    return matched;
  }, [hoveredSendSlot, road, sendCard.id, sendSlotLedger, preset.garment]);
  const { viewport, vpSize, camera, animated, panning, begin, events, frame, zoom } = useRoadCanvas(
    setDragging,
    (id, x, y) =>
      commitRoad(old => {
        const card = old.cards.find(c => c.id === id);
        if (!card || card.locked || (card.x === x && card.y === y)) return old;
        return { ...old, cards: old.cards.map(c => c.id === id ? { ...c, x, y } : c) };
      }, `move:${id}`),
    () => {
      setRetargetCardId(null);
      select(null);
    },
  );
  // ResizeObserver reports unscaled CSS pixels even when the canvas is zoomed.
  // Use the visible panel height for ports, minimap and framing, never for saved positions.
  const [panelHeights, setPanelHeights] = useState<Record<string, number>>({});
  const panelIds = road.cards.filter(c => isSatellite(c.data)).map(c => c.id).join("|");
  useLayoutEffect(() => {
    if (!panelIds || comparing || !viewport.current) return;
    const panels = [...viewport.current.querySelectorAll<HTMLElement>('[data-satellite="true"]')];
    const measure = () => {
      const next = Object.fromEntries(panels.map(el => [el.dataset.nodeId!, el.offsetHeight]));
      setPanelHeights(prev => panels.every(el => prev[el.dataset.nodeId!] === el.offsetHeight) ? prev : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    panels.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [panelIds, comparing, viewport]);
  const spatial = useMemo(() => place(road.cards, main.photo.source, null, vpSize.width).map(card =>
    isSatellite(card.data) && panelHeights[card.id] ? { ...card, h: panelHeights[card.id] } : card
  ), [road.cards, main.photo.source, vpSize.width, panelHeights]);
  const phone = vpSize.width <= 540;
  const shown = useMemo(
    () => (comparing ? place(road.cards, main.photo.source, comparing, vpSize.width) : spatial),
    [spatial, road.cards, comparing, main.photo.source, vpSize.width],
  );
  const active = shown.find(c => c.id === selected);
  const lineage = useMemo(() => resolveLineageSet(road, selected), [road, selected]);
  const photoCards = useMemo(() => road.cards.filter(c => c.data.kind === "photo"), [road.cards]);

  useEffect(() => {
    if (!freeAddOpen) return;
    function onPointerDownOutside(e: globalThis.PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (freeAddRef.current?.contains(target) || freeAddBtnRef.current?.contains(target)) return;
      setFreeAddOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDownOutside, true);
    return () => window.removeEventListener("pointerdown", onPointerDownOutside, true);
  }, [freeAddOpen]);

  useEffect(() => {
    if (!retargetCardId) return;
    if (comparing || photoCards.length < 2) {
      setRetargetCardId(null);
      return;
    }
    function onPointerDownOutside(e: globalThis.PointerEvent) {
      const target = e.target as Element | null;
      if (target?.closest("[data-retarget-wrap]")) return;
      setRetargetCardId(null);
    }
    window.addEventListener("pointerdown", onPointerDownOutside, true);
    return () => window.removeEventListener("pointerdown", onPointerDownOutside, true);
  }, [retargetCardId, comparing, photoCards.length]);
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
          includeIntentSignals: true,
          locale,
        }),
      })
        .then(res => (res.ok ? res.json() : null))
        .then(json => {
          if (controller.signal.aborted) return;
          if (json?.intentSignals && choices(latest.current).photo.source === garment.id) {
            updateRoadSilent(old => ({...old, signals:{...old.signals,[garment.id]:json.intentSignals}}));
          }
          if (!json?.nextElementProbs) return;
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
    commitRoad(old => ({ ...old, reviewed: choices(old) }));
    navigate("send");
  }
  function overview() {
    compare(null);
    select(null);
    frame(spatial, 1);
  }
  function tidyLayout() {
    const tidied = tidyRoadLayout(latest.current);
    commitRoad(tidied);
    compare(null);
    setRetargetCardId(null);
    const placed = place(tidied.cards, choices(tidied).photo.source, null, vpSize.width);
    frame(placed, 1, true);
  }
  const applyHistoryTransition = useCallback(
    (nextHistory: RoadHistory, focusRestored: boolean) => {
      const prevRoad = latest.current;
      if (nextHistory.present === prevRoad) return;
      historyRef.current = nextHistory;
      latest.current = nextHistory.present;
      setRoad(nextHistory.present);
      syncHistoryMeta(nextHistory);
      remember(null);
      setRetargetCardId(null);

      const prevIds = new Set(prevRoad.cards.map(c => c.id));
      const nextRoad = nextHistory.present;
      const addedCard = nextRoad.cards.find(c => !prevIds.has(c.id));
      if (addedCard) {
        compare(null);
        select(addedCard.id);
        if (focusRestored) {
          frame(
            place([addedCard], choices(nextRoad).photo.source, null, vpSize.width),
            1,
            true,
            hasInspector(addedCard, null, vpSize.width),
          );
        }
        return;
      }
      if (selected && !nextRoad.cards.some(c => c.id === selected)) {
        select(nextRoad.main.views ?? nextRoad.cards[0]?.id ?? null);
      }
    },
    [setRoad, syncHistoryMeta, selected, frame, vpSize.width],
  );
  const undoBoard = useCallback(() => {
    if (historyRef.current.past.length === 0) return;
    applyHistoryTransition(undoHistory(historyRef.current), false);
  }, [applyHistoryTransition]);
  const redoBoard = useCallback(() => {
    if (historyRef.current.future.length === 0) return;
    applyHistoryTransition(redoHistory(historyRef.current), false);
  }, [applyHistoryTransition]);
  const editUnlocked = useCallback(
    (targetId: string, nextData: Content) => {
      commitRoad(old => {
        const card = old.cards.find(c => c.id === targetId);
        if (!card || card.locked) return old;
        return editCard(old, targetId, nextData);
      }, `edit:${targetId}`);
    },
    [commitRoad],
  );
  function toggleLock(cardId: string) {
    commitRoad(old => toggleCardLock(old, cardId));
  }
  function connectAndRecord(fromId: string, toId: string) {
    commitRoad(old => connectNodes(old, fromId, toId));
    select(toId);
  }
  function disconnectAndRecord(fromId: string, toId: string) {
    commitRoad(old => disconnectNodes(old, fromId, toId));
  }
  function retargetImage(cardId: string, photoCardId: string) {
    commitRoad(old => {
      const card = old.cards.find(c => c.id === cardId);
      if (!card || card.locked) return old;
      return retargetCardImage(old, cardId, photoCardId);
    });
    setRetargetCardId(null);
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
    const byId = new Map(spatial.map(c => [c.id, c]));
    const isNarrow = isPortraitLayout(vpSize.width, vpSize.height);
    const targetIds = isNarrow
      ? [road.main.photo]
      : [
          road.main.photo,
          road.main.views,
          road.main.fabric,
          road.main.volume,
          road.main.details,
          road.main.tryon,
          road.main.send,
        ];
    const targets = targetIds
      .map(id => byId.get(id))
      .filter((c): c is Placed => Boolean(c));
    select(null);
    if (targets.length > 0) {
      frame(targets, 0.94, false, false);
    }
  }, [ready, frame, spatial, road.main, vpSize.width, vpSize.height]);

  const shape = active ? [active.id, active.w, active.h, hasInspector(active, null, vpSize.width)].join(":") : "";
  const previous = useRef({ id: selected, shape });
  useLayoutEffect(() => {
    if (active && previous.current.id === active.id && previous.current.shape !== shape && !dragging) {
      const parentId = isSatellite(active.data) ? satelliteParentId(active.data) : null;
      const parent = parentId && vpSize.width > 540 ? shown.find(c => c.id === parentId) : null;
      frame(comparing ? shown : parent ? [parent, active] : [active], 1.05, true,
        hasInspector(active, comparing, vpSize.width), parent ? active : undefined);
    }
    previous.current = { id: selected, shape };
  }, [shape, selected, active, frame, dragging, comparing, shown, vpSize.width]);

  const lastVp = useRef(vpSize);
  useLayoutEffect(() => {
    if (!ready || dragging) return;
    if (lastVp.current.width === vpSize.width && lastVp.current.height === vpSize.height) return;
    lastVp.current = vpSize;
    const resized = comparing ? shown : active ? [active] : isPortraitLayout(vpSize.width, vpSize.height)
      ? spatial.filter(c => c.id === road.main.photo) : spatial;
    frame(resized, 1.04, false, hasInspector(active, comparing, vpSize.width));
  }, [ready, dragging, vpSize, frame, active, comparing, spatial, shown, road.main.photo]);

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
    const next = duplicate(latest.current, from, position);
    commitRoad(next);
    if (position) select(next.cards.at(-1)!.id);
    else revealPair(next, from);
  }
  function addAnyNode(from: Card, targetKind: Step, position?: Position) {
    const { road: next, nodeId } = addLinkedNode(latest.current, from, targetKind, { position });
    commitRoad(next);
    compare(null);
    if (position) select(nodeId);
    else revealPair(next, from, nodeId);
  }
  function addFreeNode(targetKind: Step) {
    const current = latest.current;
    const currentActive = selected ? current.cards.find(c => c.id === selected) : undefined;
    let anchor: Card;
    if (targetKind === "photo") {
      anchor = mainCard(current, "photo");
    } else if (targetKind === "send") {
      anchor = currentActive?.data.kind === "tryon" ? currentActive : mainCard(current, "tryon");
    } else if (targetKind === "tryon") {
      anchor =
        currentActive && !isSatellite(currentActive.data) && !isOutput(currentActive.data)
          ? currentActive
          : mainCard(current, "photo");
    } else {
      anchor = currentActive?.data.kind === "photo" ? currentActive : mainCard(current, "photo");
    }
    setFreeAddOpen(false);
    addAnyNode(anchor, targetKind);
  }
  function openControlNode(parentCard: Card) {
    const spawnedResult = spawnControlNode(latest.current, parentCard);
    if (!spawnedResult) return;
    const { road: next, nodeId } = spawnedResult;
    commitRoad(next);
    compare(null);
    const list = place(next.cards, choices(next).photo.source, null, vpSize.width);
    const spawned = spatial.find(c => c.id === nodeId) ?? list.find(c => c.id === nodeId);
    const parent = list.find(c => c.id === parentCard.id);
    select(nodeId);
    if (spawned) {
      const pair = parent && spawned.data.kind !== "intent_review" && vpSize.width > 540 ? [parent, spawned] : [spawned];
      frame(pair, 1.02, true, false, spawned);
    }
  }
  function openCraftNode(detailsCard: Card, zone: Details["dot"] | "all") {
    const { road: next, nodeId } = spawnCraftDetailNode(latest.current, detailsCard, zone);
    commitRoad(next);
    compare(null);
    const list = place(next.cards, choices(next).photo.source, null, vpSize.width);
    const spawned = spatial.find(c => c.id === nodeId) ?? list.find(c => c.id === nodeId);
    const parent = list.find(c => c.id === detailsCard.id);
    select(nodeId);
    if (spawned) {
      const pair = parent && vpSize.width > 540 ? [parent, spawned] : [spawned];
      frame(pair, 1.02, true, false, spawned);
    }
  }
  function branchVolumeStyle(fromCard: Card, styleId: string) {
    const { road: next, nodeId } = spawnVolumeDialNode(latest.current, fromCard, styleId);
    commitRoad(next);
    compare(null);
    const list = place(next.cards, choices(next).photo.source, null, vpSize.width);
    const spawned = spatial.find(c => c.id === nodeId) ?? list.find(c => c.id === nodeId);
    select(nodeId);
    if (spawned) frame([spawned], 1.02, true, false, spawned);
  }
  function useOption(card: Card) {
    if (isSatellite(card.data)) return;
    commitRoad(old => adopt(old, card.id));
    select(card.id);
  }
  function discard(card: Card) {
    const current = latest.current;
    const liveCard = current.cards.find(c => c.id === card.id);
    if (!liveCard || liveCard.locked) return;
    if (isStep(liveCard.data.kind) && current.main[liveCard.data.kind] === liveCard.id) return;
    const index = current.cards.findIndex(c => c.id === liveCard.id);
    const next = removeOption(current, liveCard.id);
    commitRoad(next);
    remember({ card: liveCard, index });
    if (comparing && shown.length > 2) {
      select(next.main[comparing]);
      frame(place(next.cards, main.photo.source, comparing), 1, true, hasInspector(mainCard(next, comparing), comparing));
    } else if (isSatellite(liveCard.data)) {
      focus(satelliteParentId(liveCard.data));
    } else {
      navigate(liveCard.data.kind);
    }
  }
  function undo() {
    if (removed && historyRef.current.past.length > 0) {
      applyHistoryTransition(undoHistory(historyRef.current), true);
      return;
    }
    if (!removed) return;
    const cards = [...latest.current.cards];
    cards.splice(removed.index, 0, removed.card);
    commitRoad({ ...latest.current, cards });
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
      commitRoad(next);
      compare(null);
      select(id);
      const pair = place(next.cards.filter(c => c.id === id || c.id === current.main.photo), main.photo.source, null);
      frame(pair, 1, true, false, pair.at(-1));
      setUploadError(false);
    } catch { setUploadError(true); }
  }

  function launchVolume(zone: string, fromMain: boolean) {
    if (!(LOCAL_CHECK_ZONES as readonly string[]).includes(zone)) return;
    const current = latest.current;
    const source = mainCard(current, "volume");
    if (fromMain && source.locked) return;
    const target = fromMain ? source : duplicate(current, source).cards.at(-1)!;
    const data = { ...main.volume, mode: "local3d" as const, zone: zone as Zone };
    commitRoad(r => {
      const next = fromMain ? r : duplicate(r, mainCard(r, "volume"));
      const liveTarget = next.cards.find(c => c.id === target.id);
      if (liveTarget?.locked) return r;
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
      const mod = e.metaKey || e.ctrlKey;
      const lower = e.key.toLowerCase();
      if (mod && !e.altKey) {
        if (lower === "z" && !e.shiftKey) {
          e.preventDefault();
          undoBoard();
          return;
        }
        if ((lower === "z" && e.shiftKey) || (lower === "y" && !e.shiftKey)) {
          e.preventDefault();
          redoBoard();
          return;
        }
        if (lower === "l" && e.shiftKey) {
          e.preventDefault();
          tidyLayout();
          return;
        }
        if (lower === "d" && !e.shiftKey && active && !isSatellite(active.data)) {
          e.preventDefault();
          add(active);
          return;
        }
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "Escape") {
        if (freeAddOpen) { setFreeAddOpen(false); return; }
        if (retargetCardId) { setRetargetCardId(null); return; }
        if (comparing) exitCompare();
        else select(null);
        return;
      }
      if (/^[1-7]$/.test(e.key)) { navigate(STEPS[Number(e.key) - 1]); return; }
      if (!active) return;
      const kind = active.data.kind;
      if (lower === "f") { focus(active.id); return; }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (active.locked) return;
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
    switch (kind) {
      case "craft_detail":
        return translateCanvasDag(t, locale, "canvasDag.satellite.craftDetailTitle");
      case "views_controls":
        return translateCanvasDag(t, locale, "canvasDag.satellite.viewsControlsTitle");
      case "fabric_controls":
        return translateCanvasDag(t, locale, "canvasDag.satellite.fabricControlsTitle");
      case "volume_controls":
        return translateCanvasDag(t, locale, "canvasDag.satellite.volumeControlsTitle");
      case "intent_review": return words.title;
      case "tryon_controls":
        return translateCanvasDag(t, locale, "canvasDag.satellite.tryonControlsTitle");
    }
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
        {!comparing && <button type="button" className="fc-pill-btn intent-entry" data-intent-open
          aria-label={words.title + " · " + report.pending} onClick={() => openControlNode(sendCard)}>
          {report.locked ? <Lock size={15}/> : <SlidersHorizontal size={15}/>}
          <span>{report.locked ? words.locked : report.ready ? words.lock : words.pending}</span>
          {!report.ready && <b>{report.pending}</b>}
        </button>}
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
          title={t("road.option.draft")}
          onClick={() => void delivery.pack(false)}
        >
          {delivery.exporting ? <Loader2 className="animate-spin" size={15} /> : <Download size={15} />}
          <span>{delivery.exporting ? `${tx("canvasDag.visual.draftShort")}…` : tx("canvasDag.visual.draftShort")}</span>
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
        <button
          ref={freeAddBtnRef}
          type="button"
          className={`fc-rail-btn${freeAddOpen ? " is-active" : ""}`}
          data-free-add-toggle="true"
          aria-expanded={freeAddOpen}
          aria-haspopup="menu"
          aria-label={tx("canvasDag.toolbar.addNode")}
          onClick={() => setFreeAddOpen(prev => !prev)}
        >
          <Plus size={16} /><span className="fc-rail-tooltip">{tx("canvasDag.toolbar.addNode")}</span>
        </button>
        <span className="fc-rail-divider" aria-hidden="true" />
        <button type="button" className="fc-rail-btn" aria-label={t("road.overview")} onClick={overview}>
          <Maximize2 size={16} /><span className="fc-rail-tooltip">{t("road.overview")}</span>
        </button>
        <button
          type="button"
          className="fc-rail-btn"
          data-canvas-tidy="true"
          aria-label={tx("canvasDag.ctrl.tidy")}
          onClick={tidyLayout}
        >
          <LayoutGrid size={16} /><span className="fc-rail-tooltip">{tx("canvasDag.ctrl.tidy")}</span>
        </button>
        <span className="fc-rail-divider" aria-hidden="true" />
        <button
          type="button"
          className="fc-rail-btn"
          data-canvas-undo="true"
          disabled={!historyMeta.canUndo}
          aria-label={tx("canvasDag.ctrl.undo")}
          onClick={undoBoard}
        >
          <Undo2 size={16} /><span className="fc-rail-tooltip">{tx("canvasDag.ctrl.undo")}</span>
        </button>
        <button
          type="button"
          className="fc-rail-btn"
          data-canvas-redo="true"
          disabled={!historyMeta.canRedo}
          aria-label={tx("canvasDag.ctrl.redo")}
          onClick={redoBoard}
        >
          <Redo2 size={16} /><span className="fc-rail-tooltip">{tx("canvasDag.ctrl.redo")}</span>
        </button>
      </aside>
      {freeAddOpen && (
        <div
          ref={freeAddRef}
          className="fc-free-add-palette"
          data-free-add-palette="true"
          role="menu"
          aria-label={tx("canvasDag.toolbar.addPaletteTitle")}
          onPointerDown={e => e.stopPropagation()}
        >
          <div className="fc-free-add-head">
            <span className="fc-free-add-title">{tx("canvasDag.toolbar.addPaletteTitle")}</span>
            <button
              type="button"
              className="fc-add-menu-close"
              aria-label={tx("canvasDag.addMenu.close")}
              onClick={() => setFreeAddOpen(false)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="fc-free-add-grid">
            {STEPS.map(kind => {
              const Icon = icons[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  className="fc-free-add-item"
                  data-free-add-kind={kind}
                  onClick={() => addFreeNode(kind)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{t(`road.step.${kind}`)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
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
          if (!(e.target as Element).closest("[data-flora-node], [data-disconnect-edge]")) begin(e);
        }}
        onDoubleClick={e => {
          if (!(e.target as Element).closest("[data-flora-node], [data-disconnect-edge]")) overview();
        }}
      >
        <div
          className={`fc-world${animated ? " is-animating" : ""}`}
          style={{ transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${scale})` }}
        >
          {!comparing && (
            <Connections
              cards={shown}
              road={road}
              selected={selected}
              done={done}
              lineage={lineage}
              liveEdgeSet={liveEdgeSet}
              hoveredSendSlot={hoveredSendSlot}
              sendSlotStatus={Object.fromEntries(sendSlotLedger.map(entry => [entry.slotId, entry.status]))}
              counter={counter}
              disconnectLabel={tx("canvasDag.ctrl.disconnectEdge")}
              onDisconnect={disconnectAndRecord}
            />
          )}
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
            const label = nodeStepTitle(kind);
            const multi = !sat && counts[kind as Step] > 1;
            const letter = variantLetter(node.index);
            const addLabel = t(output ? "road.option.capture" : "road.option.add", { step: label });
            const screenCenter = camera.x + scale * (node.x + node.w / 2);
            const bar = toolbarPosition(screenCenter, scale * counter, hasInspector(node, null, vpSize.width), vpSize.width);
            const headerWidth = node.w / counter;
            const targetImage = kind !== "photo" ? resolveCardTargetImage(road, node) : null;
            const predictions = predictNextNodes(road, original, done, remoteStepProbs).top3;
            const isLocked = Boolean(node.locked);
            const excludeReason = globalLive.excludedReasons[id] ?? null;
            const isLiveNode = !excludeReason;
            const slotMatch = Boolean(hoveredSlotNodes && hoveredSlotNodes.has(id) && kind !== "send");
            const slotDim = Boolean(hoveredSlotNodes && !hoveredSlotNodes.has(id));
            const lineageDim =
              slotDim ||
              (!hoveredSlotNodes && Boolean(selected) && !comparing && lineage.nodes.size > 0 && !lineage.nodes.has(id));
            const cardSendLedger =
              kind === "send" && !comparing
                ? id === sendCard.id
                  ? sendSlotLedger
                  : resolveSendSlotLedger(road, node, compose(preset.garment, resolveSendInputs(road, node).choices))
                : null;
            const retargetOpen = retargetCardId === id && photoCards.length >= 2 && Boolean(targetImage?.grounded);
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
                data-satellite={sat ? "true" : undefined}
                data-on-road={onRoad}
                data-letter={letter}
                data-locked={isLocked ? "true" : undefined}
                data-node-live={isLiveNode ? "true" : "false"}
                data-exclude-reason={excludeReason ?? undefined}
                data-lineage-dim={lineageDim ? "true" : undefined}
                data-slot-source-highlight={slotMatch ? "true" : undefined}
                data-compact={multi && headerWidth < 305 ? "true" : undefined}
                hidden={!visible}
                className={`fc-node${picked ? " is-selected" : ""}${dragging === id ? " is-dragging" : ""}${retargetOpen ? " is-popover-open" : ""}${slotMatch ? " is-slot-highlight" : ""}`}
                style={style}
                onPointerDownCapture={e => {
                  if (!(e.target as Element).closest("[data-option-action]")) select(id);
                }}
                onPointerDown={e => {
                  if (comparing || isLocked || (e.target as Element).closest(".fc-media-panel, .fc-media-3d, .fc-details-crafts-bar, .fc-add-menu, .fc-retarget-menu, .fc-draft-banner, .fc-pure-capsule, .fc-ctrl-panel")) return;
                  begin(e, node);
                }}
                onDoubleClick={e => {
                  if (!(e.target as Element).closest("button,input,select,canvas,dialog,.fc-add-menu,.fc-retarget-menu,.fc-draft-banner")) focus(id);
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
                  {isLocked && (
                    <span className="fc-locked-badge" data-locked-badge="true">
                      <Lock size={13} aria-hidden="true" />
                      <span>{tx("canvasDag.ctrl.lockedBadge")}</span>
                    </span>
                  )}
                  {targetImage && targetImage.grounded ? (() => {
                    const lineageTooltip =
                      photoCards.length >= 2
                        ? tx("canvasDag.ctrl.retargetImage")
                        : tx(
                            targetImage.isBack ? "canvasDag.lineage.backImage" : "canvasDag.lineage.targetImage",
                            { title: targetImage.title },
                          );
                    return (
                      <div className="fc-lineage-wrap" data-retarget-wrap="true" data-option-action="">
                        <button
                          type="button"
                          className="fc-lineage-pill is-thumb-only"
                          data-option-action=""
                          data-lineage-target={targetImage.photoCardId}
                          aria-expanded={photoCards.length >= 2 ? retargetOpen : undefined}
                          aria-haspopup={photoCards.length >= 2 ? "menu" : undefined}
                          aria-label={lineageTooltip}
                          title={lineageTooltip}
                          onClick={() => {
                            if (photoCards.length >= 2) {
                              setRetargetCardId(prev => (prev === id ? null : id));
                            } else {
                              focus(targetImage.photoCardId);
                            }
                          }}
                        >
                          <img src={targetImage.image} alt="" className="fc-lineage-thumb" draggable={false} />
                        </button>
                        {retargetOpen && (
                          <div
                            className="fc-retarget-menu"
                            data-retarget-picker="true"
                            data-option-action=""
                            role="menu"
                            onPointerDown={e => e.stopPropagation()}
                            onWheel={e => e.stopPropagation()}
                          >
                            <div className="fc-retarget-title">{tx("canvasDag.ctrl.retargetImage")}</div>
                            {photoCards.map(photoCard => {
                              const pData = photoCard.data as Photo;
                              const isCurrent = targetImage.photoCardId === photoCard.id;
                              const pTitle =
                                pData.title ||
                                `${t("road.step.photo")} ${variantLetter(photoCard.index)}`;
                              return (
                                <button
                                  key={photoCard.id}
                                  type="button"
                                  role="menuitemradio"
                                  className="fc-retarget-item"
                                  data-retarget-option={photoCard.id}
                                  aria-checked={isCurrent}
                                  disabled={isLocked}
                                  onClick={() => retargetImage(id, photoCard.id)}
                                >
                                  <img src={pData.image} alt="" className="fc-retarget-thumb" draggable={false} />
                                  <span className="fc-retarget-name">{pTitle}</span>
                                  {isCurrent && <Check size={14} className="fc-retarget-check" aria-hidden="true" />}
                                </button>
                              );
                            })}
                            <div className="fc-retarget-sep" aria-hidden="true" />
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-retarget-jump"
                              data-retarget-jump="true"
                              onClick={() => {
                                setRetargetCardId(null);
                                focus(targetImage.photoCardId);
                              }}
                            >
                              <span>{tx("canvasDag.ctrl.jumpToImage")}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })() : targetImage ? (
                    <button
                      type="button"
                      className="fc-lineage-pill is-ungrounded"
                      data-option-action=""
                      data-lineage-ungrounded="true"
                      disabled={isLocked || sat}
                      title={tx("canvasDag.lineage.connectInput")}
                      onClick={() => {
                        if (isLocked || sat) return;
                        commitRoad(old => wireNodeToInputSource(old, id));
                      }}
                    >
                      <Link2 size={13} aria-hidden="true" />
                      <span>{tx("canvasDag.lineage.ungroundedPill")}</span>
                    </button>
                  ) : null}
                  {(multi || sat) && <OptionLabel data={data} main={main} />}
                  <div className="fc-node-tools" data-option-action="">
                    <button
                      type="button"
                      data-lock-node=""
                      aria-pressed={isLocked}
                      aria-label={tx(isLocked ? "canvasDag.ctrl.unlock" : "canvasDag.ctrl.lock")}
                      title={tx(isLocked ? "canvasDag.ctrl.unlock" : "canvasDag.ctrl.lock")}
                      onClick={() => toggleLock(id)}
                    >
                      {isLocked ? <Lock size={14} aria-hidden="true" /> : <Unlock size={14} aria-hidden="true" />}
                    </button>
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
                    {!onRoad && !isLocked && (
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
                {cardSendLedger ? (
                  cardSendLedger.map((entry, idx) => {
                    const slotName = tx(`canvasDag.send.slot.${entry.slotId}` as CanvasDagKey);
                    const statusText = tx(`canvasDag.send.status.${entry.status}` as CanvasDagKey);
                    const portTitle = tx("canvasDag.send.slotAria", { slot: slotName, status: statusText });
                    return (
                      <span
                        key={entry.slotId}
                        className={`fc-port-slot${hoveredSendSlot === entry.slotId ? " is-active" : ""}`}
                        data-send-slot-port={entry.slotId}
                        data-slot-status={entry.status}
                        style={{ top: `${((idx + 0.5) / SEND_SLOT_ORDER.length) * 100}%` }}
                        title={`${portTitle} · ${entry.zipPath}`}
                        aria-hidden="true"
                        onMouseEnter={() => setHoveredSendSlot(entry.slotId)}
                        onMouseLeave={() => setHoveredSendSlot(null)}
                      />
                    );
                  })
                ) : (step > 0 || sat) && !comparing ? (
                  <span className="fc-port-in" aria-hidden="true" />
                ) : null}
                <OptionPort
                  source={original}
                  cards={spatial}
                  road={road}
                  label={addLabel}
                  comparing={!!comparing}
                  predictions={predictions}
                  stepTitleFor={nodeStepTitle}
                  add={position => add(original, position)}
                  onAddNode={(targetKind, position) => addAnyNode(original, targetKind, position)}
                  onConnectNode={targetId => connectAndRecord(original.id, targetId)}
                  onDuplicate={sat ? undefined : position => add(original, position)}
                />
                {!isLiveNode && excludeReason && (
                  <div
                    className="fc-draft-banner"
                    data-draft-banner="true"
                    data-option-action=""
                    title={tx(`canvasDag.lineage.reason.${excludeReason}` as CanvasDagKey)}
                    onPointerDown={e => e.stopPropagation()}
                  >
                    <span
                      className="fc-draft-badge"
                      title={tx(`canvasDag.lineage.reason.${excludeReason}` as CanvasDagKey)}
                    >
                      <span className="fc-draft-dot" aria-hidden="true" />
                      <span>{tx("canvasDag.lineage.notCounted")}</span>
                    </span>
                    {!sat && (
                      <div className="fc-draft-actions">
                        {(excludeReason === "no_input_source" || excludeReason === "both_unwired") &&
                          kind !== "photo" && (
                            <button
                              type="button"
                              className="fc-quick-wire-btn"
                              data-quick-wire-input={id}
                              disabled={isLocked}
                              title={tx("canvasDag.lineage.connectInput")}
                              aria-label={tx("canvasDag.lineage.connectInput")}
                              onClick={() => {
                                if (!isLocked) commitRoad(old => wireNodeToInputSource(old, id));
                              }}
                            >
                              <Link2 size={13} aria-hidden="true" />
                              <span>{tx("canvasDag.visual.linkShort")}</span>
                            </button>
                          )}
                        {(excludeReason === "no_image_set_target" || excludeReason === "both_unwired") &&
                          kind !== "send" && (
                            <button
                              type="button"
                              className="fc-quick-wire-btn"
                              data-quick-wire-sink={id}
                              disabled={isLocked}
                              title={tx("canvasDag.lineage.connectImageSet")}
                              aria-label={tx("canvasDag.lineage.connectImageSet")}
                              onClick={() => {
                                if (!isLocked) commitRoad(old => wireNodeToImageSet(old, id));
                              }}
                            >
                              <ArrowRight size={13} aria-hidden="true" />
                              <span>{tx("canvasDag.visual.linkShort")}</span>
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                )}
                {data.kind === "intent_review" ? data.parentNodeId === sendCard.id ?
                  <IntentReview key={intentKey} garment={sendGarment} report={report} change={changeIntent}
                    views={sendResolved.choices.views.byPhoto[source]} navigate={navigate} />
                  : <button className="fc-pill-btn" onClick={() => openControlNode(sendCard)}>{words.current}</button>
                : <NodeBody
                  node={node}
                  road={road}
                  selected={picked && !(phone && comparing)}
                  main={onRoad}
                  inputs={main}
                  preset={preset}
                  done={done}
                  navigate={navigate}
                  edit={nextData => editUnlocked(id, nextData)}
                  editById={(targetId, nextData) => editUnlocked(targetId, nextData)}
                  delivery={delivery}
                  launch={zone => launchVolume(zone, onRoad)}
                  review={review}
                  onOpenControls={parentCard => openControlNode(parentCard)}
                  onBranchVolume={(fromCard, styleId) => branchVolumeStyle(fromCard, styleId)}
                  onOpenCraftNode={zone => openCraftNode(node, zone)}
                  onToggleTryOnInput={(tryonId, inputCardId) =>
                    commitRoad(old => {
                      const currentCard = old.cards.find(c => c.id === tryonId);
                      if (!currentCard || currentCard.locked) return old;
                      return toggleTryOnInput(old, tryonId, inputCardId);
                    })
                  }
                  onUpdateTryOnJob={(tryonId, job) =>
                    updateRoadSilent(old => {
                      const currentCard = old.cards.find(c => c.id === tryonId);
                      if (!currentCard || currentCard.data.kind !== "tryon") return old;
                      return editCard(old, tryonId, recordTryOnJob(currentCard.data, job));
                    })
                  }
                  onUpdateTryOnConfig={(tryonId, patch) =>
                    commitRoad(old => {
                      const currentCard = old.cards.find(c => c.id === tryonId);
                      if (!currentCard || currentCard.locked || currentCard.data.kind !== "tryon") return old;
                      return editCard(old, tryonId, { ...currentCard.data, ...patch });
                    }, `edit:${tryonId}`)
                  }
                  onSelectConflictWinner={(sinkId, conflictStep, winnerId) =>
                    commitRoad(old => {
                      const currentCard = old.cards.find(c => c.id === sinkId);
                      if (!currentCard || currentCard.locked) return old;
                      return selectConflictWinner(old, sinkId, conflictStep, winnerId);
                    })
                  }
                  onAddAnyNode={(fromCard, targetKind) => addAnyNode(fromCard, targetKind)}
                  hoveredSendSlot={hoveredSendSlot}
                  onHoverSendSlot={setHoveredSendSlot}
                  onFocusNode={focus}
                />}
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
                fillOpacity={globalLive.excludedReasons[c.id] ? 0.45 : 1}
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
