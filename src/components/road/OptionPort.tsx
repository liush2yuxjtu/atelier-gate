import {
  Copy,
  Image as ImageIcon,
  Layers,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  User,
  Wind,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { PredictedNodeChoice } from "../../lib/canvasDecisions";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { translateCanvasDag, type CanvasDagKey } from "../../lib/i18n/slices/canvasDag";
import {
  STEPS,
  canConnectNodes,
  isSatellite,
  variantLetter,
  type NodeKind,
  type Position,
  type Road,
  type SatelliteKind,
  type Step,
} from "./roadState";
import type { Placed } from "./useRoadCanvas";
import "../../styles/parametric-dial.css";

const STEP_ICONS = {
  photo: ImageIcon,
  views: Sparkles,
  fabric: Layers,
  volume: Wind,
  details: SlidersHorizontal,
  tryon: User,
  send: Send,
} as const;

const THRESHOLD_PRESETS = [65, 75, 85] as const;

type Drop = Position & { blocked: boolean; snapTarget?: Placed };

type PortProps = {
  source: Placed;
  cards: Placed[];
  label: string;
  comparing: boolean;
  add: (at?: Position) => void;
  road?: Road;
  predictions?: PredictedNodeChoice[];
  onAddNode?: (kind: Step, at?: Position) => void;
  onConnectNode?: (targetId: string) => void;
  onDuplicate?: (at?: Position) => void;
  stepTitleFor?: (kind: NodeKind) => string;
};

function satelliteStepFor(kind: SatelliteKind): Step {
  switch (kind) {
    case "views_controls": return "views";
    case "fabric_controls": return "fabric";
    case "volume_controls": return "volume";
    case "tryon_controls": return "tryon";
    case "craft_detail":
    case "pattern_2d":
      return "details";
  }
}

function satelliteTitleKeyFor(kind: SatelliteKind): CanvasDagKey {
  switch (kind) {
    case "craft_detail": return "canvasDag.satellite.craftDetailTitle";
    case "pattern_2d": return "canvasDag.satellite.pattern2dTitle";
    case "views_controls": return "canvasDag.satellite.viewsControlsTitle";
    case "fabric_controls": return "canvasDag.satellite.fabricControlsTitle";
    case "volume_controls": return "canvasDag.satellite.volumeControlsTitle";
    case "tryon_controls": return "canvasDag.satellite.tryonControlsTitle";
  }
}

function buildFallbackPredictions(source: Placed): PredictedNodeChoice[] {
  const fromStep: Step = isSatellite(source.data)
    ? satelliteStepFor(source.data.kind)
    : source.data.kind;
  const idx = STEPS.indexOf(fromStep);
  const candidates: Step[] = [];
  for (let offset = 1; offset < STEPS.length && candidates.length < 3; offset++) {
    const step = STEPS[(idx + offset) % STEPS.length];
    if (step !== fromStep) candidates.push(step);
  }
  const probs = [0.84, 0.68, 0.54];
  return candidates.map((kind, i) => ({
    kind,
    probability: probs[i],
    percentText: `${Math.round(probs[i] * 100)}%`,
    reasonKey: `canvasDag.predict.reason.${kind}` as CanvasDagKey,
  }));
}

// Keep tentative drag geometry local and anchor the predictive add menu cleanly in-canvas.
export function OptionPort({
  source,
  cards,
  label,
  comparing,
  add,
  road,
  predictions,
  onAddNode,
  onConnectNode,
  onDuplicate,
  stepTitleFor,
}: PortProps) {
  const { t, locale } = useI18n();
  const start = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const moved = useRef(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [drop, preview] = useState<Drop | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropAnchor, setDropAnchor] = useState<Position | null>(null);
  const [threshold, setThreshold] = useState<number>(65);
  const { w, h } = source;

  const tx = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );

  const stepLabel = useCallback(
    (step: Step) => {
      const roadKey = `road.step.${step}` as MessageKey;
      const fromRoad = t(roadKey);
      if (fromRoad && fromRoad !== roadKey) return fromRoad;
      return tx(`canvasDag.step.${step}` as CanvasDagKey);
    },
    [t, tx],
  );

  const topPredictions = useMemo<PredictedNodeChoice[]>(
    () => (predictions && predictions.length > 0 ? predictions.slice(0, 3) : buildFallbackPredictions(source)),
    [predictions, source],
  );

  const visiblePredictions = useMemo(
    () => topPredictions.filter((pred) => Math.round(pred.probability * 100) >= threshold),
    [topPredictions, threshold],
  );

  const targetTitle = useCallback(
    (card: Placed) => {
      const baseTitle = stepTitleFor
        ? stepTitleFor(card.data.kind)
        : isSatellite(card.data)
          ? tx(satelliteTitleKeyFor(card.data.kind))
          : stepLabel(card.data.kind);
      const sameKindCount = cards.filter((c) => c.data.kind === card.data.kind).length;
      return sameKindCount > 1 ? `${baseTitle} ${variantLetter(card.index)}` : baseTitle;
    },
    [cards, stepLabel, stepTitleFor, tx],
  );

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setDropAnchor(null);
  }, []);

  const cancelDrag = useCallback(() => {
    start.current = null;
    preview(null);
  }, []);

  const moving = !!drop;
  useEffect(() => {
    if (!moving) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      cancelDrag();
    }
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancelDrag);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancelDrag);
    };
  }, [moving, cancelDrag]);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
    }
    function onPointerDownOutside(event: globalThis.PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      closeMenu();
    }
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDownOutside, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDownOutside, true);
    };
  }, [menuOpen, closeMenu]);

  useEffect(() => {
    if (comparing && menuOpen) closeMenu();
  }, [comparing, menuOpen, closeMenu]);

  function point(e: PointerEvent<HTMLButtonElement>): Drop {
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    const x = source.x + ((e.clientX - box.left) * w) / box.width;
    const y = source.y + ((e.clientY - box.top) * h) / box.height;
    const inViewport = Boolean(
      document.elementFromPoint(e.clientX, e.clientY)?.closest(".fc-viewport"),
    );
    const onSelf =
      x >= source.x && x <= source.x + source.w && y >= source.y && y <= source.y + source.h;
    const hitCard =
      inViewport && !onSelf
        ? cards.find(
            (c) =>
              c.id !== source.id && x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h,
          ) ??
          cards.find(
            (c) =>
              c.id !== source.id &&
              x >= c.x - 28 &&
              x <= c.x + 36 &&
              y >= c.y + c.h / 2 - 48 &&
              y <= c.y + c.h / 2 + 48,
          )
        : undefined;

    if (hitCard && road && onConnectNode && canConnectNodes(road, source.id, hitCard.id)) {
      return {
        x: hitCard.x,
        y: hitCard.y + hitCard.h / 2,
        blocked: false,
        snapTarget: hitCard,
      };
    }

    const blocked =
      cards.some((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) || !inViewport;
    return { x: Math.round(x - w / 2), y: Math.round(y - h / 2), blocked };
  }

  function handleSelectStep(kind: Step) {
    const at = dropAnchor ?? undefined;
    closeMenu();
    if (onAddNode) {
      onAddNode(kind, at);
    } else {
      add(at);
    }
  }

  function handleDuplicate() {
    const at = dropAnchor ?? undefined;
    closeMenu();
    if (onDuplicate) {
      onDuplicate(at);
    } else {
      add(at);
    }
  }

  const menuStyle = dropAnchor
    ? {
        left: dropAnchor.x - source.x + w / 2,
        top: dropAnchor.y - source.y + h / 2,
      }
    : {
        left: w + 48,
        top: h / 2,
      };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`fc-port-plus${menuOpen ? " is-menu-open" : ""}`}
        data-option-action=""
        data-add-option=""
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title={label}
        aria-label={label}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          moved.current = false;
          if (comparing) return;
          start.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const origin = start.current;
          if (origin?.pointer !== e.pointerId) return;
          if (!moved.current && Math.hypot(origin.x - e.clientX, origin.y - e.clientY) < 6) return;
          moved.current = true;
          if (menuOpen) closeMenu();
          preview(point(e));
        }}
        onPointerUp={(e) => {
          if (start.current?.pointer !== e.pointerId) return;
          cancelDrag();
          if (!moved.current) return;
          const nextDrop = point(e);
          if (nextDrop.snapTarget && onConnectNode) {
            onConnectNode(nextDrop.snapTarget.id);
            return;
          }
          if (!nextDrop.blocked) {
            if (onAddNode) {
              setDropAnchor({ x: nextDrop.x, y: nextDrop.y });
              setMenuOpen(true);
            } else {
              add({ x: nextDrop.x, y: nextDrop.y });
            }
          }
        }}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
        onClick={(e) => {
          if (e.detail === 0 || !moved.current) {
            if (comparing) {
              (onDuplicate ?? add)();
              return;
            }
            setDropAnchor(null);
            setMenuOpen((prev) => !prev);
          }
        }}
      >
        <Plus size={17} />
      </button>

      {drop && drop.snapTarget && (() => {
        const snapX = drop.snapTarget.x - source.x;
        const snapY = drop.snapTarget.y + drop.snapTarget.h / 2 - source.y;
        const delta = Math.max(54, Math.abs(snapX - w) * 0.48);
        const snapPath = `M ${w} ${h / 2} C ${w + delta} ${h / 2}, ${snapX - delta} ${snapY}, ${snapX} ${snapY}`;
        return (
          <>
            <svg aria-hidden="true" width="1" height="1" className="fc-wires fc-snap-tether">
              <path
                d={snapPath}
                fill="none"
                stroke="var(--flora-wire-active, var(--accent))"
                strokeWidth="2.4"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div
              aria-hidden="true"
              className="fc-snap-target"
              data-snap-target={drop.snapTarget.id}
              style={{ left: snapX, top: snapY }}
            />
            <div
              aria-hidden="true"
              className="fc-snap-pill"
              data-snap-pill="true"
              style={{ left: snapX, top: snapY }}
            >
              {tx("canvasDag.ctrl.connectTo", { target: targetTitle(drop.snapTarget) })}
            </div>
          </>
        );
      })()}

      {drop && !drop.snapTarget && (
        <div
          aria-hidden="true"
          className="fc-drop"
          data-blocked={drop.blocked}
          style={{ left: drop.x - source.x, top: drop.y - source.y, width: w, height: h }}
        >
          <svg width="1" height="1" className="fc-wires">
            <path
              d={`M ${source.x + w + 24 - drop.x} ${source.y + h / 2 - drop.y} Q ${w / 2} ${source.y + h / 2 - drop.y} ${w / 2} ${h / 2}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {drop.blocked ? <X /> : <Plus />}
        </div>
      )}

      {menuOpen && dropAnchor && (
        <svg aria-hidden="true" width="1" height="1" className="fc-wires fc-add-tether">
          <path
            d={`M ${w + 24} ${h / 2} Q ${dropAnchor.x - source.x + w / 2} ${h / 2} ${dropAnchor.x - source.x + w / 2} ${dropAnchor.y - source.y + h / 2}`}
            fill="none"
            stroke="var(--accent, #C45A2D)"
            strokeWidth="1.6"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}

      {menuOpen && (
        <div
          ref={menuRef}
          role="menu"
          className={`fc-add-menu${dropAnchor ? " is-dropped" : ""}`}
          data-add-menu="true"
          data-option-action=""
          style={menuStyle}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="fc-add-menu-head">
            <span className="fc-add-menu-title">
              {dropAnchor ? tx("canvasDag.addMenu.dropHint") : tx("canvasDag.addMenu.title")}
            </span>
            <button
              type="button"
              className="fc-add-menu-close"
              aria-label={tx("canvasDag.addMenu.close")}
              onClick={closeMenu}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div
            className="fc-threshold-bar"
            data-threshold-picker="true"
            role="group"
            aria-label={tx("canvasDag.ctrl.threshold")}
          >
            <span className="fc-threshold-label">{tx("canvasDag.ctrl.threshold")}</span>
            <div className="fc-threshold-pills">
              {THRESHOLD_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`fc-threshold-btn${threshold === pct ? " is-active" : ""}`}
                  data-threshold-btn={String(pct)}
                  aria-pressed={threshold === pct}
                  onClick={() => setThreshold(pct)}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="fc-add-pred-list" data-add-predictions="true">
            {visiblePredictions.length === 0 ? (
              <p className="fc-add-empty" data-add-below-threshold="true">
                {tx("canvasDag.ctrl.belowThreshold", { pct: threshold })}
              </p>
            ) : (
              visiblePredictions.map((pred) => {
                const Icon = STEP_ICONS[pred.kind];
                const pct = Math.max(0, Math.min(100, Math.round(pred.probability * 100)));
                return (
                  <button
                    key={pred.kind}
                    type="button"
                    role="menuitem"
                    className="fc-add-pred-btn"
                    data-add-predicted={pred.kind}
                    onClick={() => handleSelectStep(pred.kind)}
                  >
                    <span
                      className="fc-add-pred-fill"
                      aria-hidden="true"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="fc-add-pred-body">
                      <span className="fc-add-pred-left">
                        <Icon size={15} className="fc-add-step-icon" aria-hidden="true" />
                        <span className="fc-add-pred-text">
                          <span className="fc-add-step-name">{stepLabel(pred.kind)}</span>
                          <span className="fc-add-step-cue">{tx(pred.reasonKey)}</span>
                        </span>
                      </span>
                      <span className="fc-add-pred-pct">{pred.percentText}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="fc-add-divider" aria-hidden="true" />

          <div className="fc-add-section-label">{tx("canvasDag.addMenu.allNodes")}</div>
          <div className="fc-add-all-grid" data-add-all-steps="true">
            {STEPS.map((step) => {
              const Icon = STEP_ICONS[step];
              return (
                <button
                  key={step}
                  type="button"
                  role="menuitem"
                  className="fc-add-step-chip"
                  data-add-node-kind={step}
                  onClick={() => handleSelectStep(step)}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{stepLabel(step)}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            role="menuitem"
            className="fc-add-duplicate-btn"
            data-add-duplicate="true"
            onClick={handleDuplicate}
          >
            <Copy size={14} aria-hidden="true" />
            <span>{tx("canvasDag.addMenu.duplicate")}</span>
          </button>
        </div>
      )}
    </>
  );
}
