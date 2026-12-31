import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { attachSafariGestureZoom, classifyWheelIntent, createWheelGestureSession } from "../../lib/trackpadGestures.ts";
import { cardSize, isSatellite, type Bounds, type Card, type Step } from "./roadState.ts";

export type Placed = Card & Bounds;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

export function measureViewport(el?: HTMLElement | null): { width: number; height: number } {
  if (el && el.clientWidth > 0 && el.clientHeight > 0) {
    return { width: el.clientWidth, height: el.clientHeight };
  }
  if (typeof window === "undefined") return { width: 1280, height: 800 };
  const vv = window.visualViewport;
  const width = Math.round(document.documentElement?.clientWidth || vv?.width || window.innerWidth || 1280);
  const height = Math.round(document.documentElement?.clientHeight || vv?.height || window.innerHeight || 800);
  return { width: Math.max(240, width), height: Math.max(240, height) };
}

export function isPortraitLayout(width?: number, height?: number) {
  const size = width && height ? { width, height } : measureViewport();
  return size.width <= 760 || size.height > size.width * 1.18;
}

export function place(cards: Card[], source: string, comparing: Step | null, viewportWidth?: number): Placed[] {
  const list = cards
    .filter(c => !comparing || (!isSatellite(c.data) && c.data.kind === comparing))
    .map(c => {
      const size = cardSize(c.data, source);
      if (c.data.kind !== "intent_review") return { ...c, ...size };
      const width = viewportWidth ?? measureViewport().width;
      return { ...c, ...size, w: width < 880 ? Math.max(350, Math.min(510, width - 32)) : size.w };
    });
  if (comparing && list.length > 0) {
    // A temporary contact sheet. The actual coordinates never change.
    const width = viewportWidth ?? measureViewport().width;
    const columns = width <= 540 ? Math.ceil(Math.sqrt(list.length / 2))
      : list.length <= 3 ? list.length : Math.ceil(Math.sqrt(list.length * 1.5));
    const dx = Math.max(...list.map(c => c.w)) + 100;
    const dy = Math.max(...list.map(c => c.h)) + 154;
    list.forEach((c, i) => {
      const rowLength = Math.min(columns, list.length - Math.floor(i / columns) * columns);
      c.x = (i % columns + (columns - rowLength) / 2) * dx + (dx - c.w) / 2;
      c.y = Math.floor(i / columns) * dy;
    });
  }
  return list;
}

export function bounds(list: Bounds[]): Bounds {
  if (!list.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...list.map(c => c.x));
  const y = Math.min(...list.map(c => c.y));
  return {
    x, y,
    w: Math.max(...list.map(c => c.x + c.w)) - x,
    h: Math.max(...list.map(c => c.y + c.h)) - y,
  };
}

type Camera = { x: number; y: number; scale: number };
type Point = { x: number; y: number };
type Pointer = ReactPointerEvent<HTMLDivElement>;

// Leave space for the tools that sit outside the transformed canvas.
function margins(inspector: boolean, width: number, height: number) {
  if (isPortraitLayout(width, height)) {
    return {
      // Leave a full hit target beyond the outgoing edge on narrow screens.
      left: width <= 540 ? 22 : 16,
      right: width <= 540 ? 48 : 16,
      top: 142,
      bottom: inspector ? 210 : 88,
    };
  }
  const below = inspector && width <= 960;
  return {
    left: 78,
    right: inspector && !below ? 310 : 54,
    top: 138,
    bottom: below ? 204 : 36,
  };
}

export function toolbarPosition(center: number, scale: number, _inspector: boolean, viewportWidth?: number) {
  const vw = viewportWidth ?? measureViewport().width;
  const width = Math.min(790, Math.max(220, vw - 24));
  const minCenter = 12 + width / 2;
  const maxCenter = Math.max(minCenter, vw - 12 - width / 2);
  return { center: clamp(center, minCenter, maxCenter), width: width / scale };
}

function fit(list: Placed[], limit: number, inspector: boolean, width: number, height: number) {
  const { x, y, w, h } = bounds(list);
  const { left, right, top: focusedTop, bottom } = margins(inspector, width, height);
  const top = list.length > 1 ? 98 : Math.min(focusedTop, height * 0.25);
  const usableW = Math.max(152, width - left - right);
  const usableH = Math.max(180, height - top - bottom);
  const scale = Math.min(usableW / w, usableH / h, limit);
  return { scale, x: left + usableW / 2 - (x + w / 2) * scale, y: top + usableH / 2 - (y + h / 2) * scale };
}

export function hasInspector(c?: Card, comparing?: Step | null, viewportWidth?: number) {
  const width = viewportWidth ?? measureViewport().width;
  if (comparing && width <= 540) return false;
  // Only the single-fabric swatch dock still occupies space outside its node.
  return c?.data.kind === "fabric" && c.data.mode === "single";
}

export function useRoadCanvas(
  drag: (id: string | null) => void,
  move: (id: string, x: number, y: number) => void,
  deselect: () => void,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const [vpSize, setVpSize] = useState(() => measureViewport());
  const [camera, setCamera] = useState<Camera>({ x: 40, y: 40, scale: 0.86 });
  const [animated, animate] = useState(false);
  const [panning, setPanning] = useState(false);
  const live = useRef(camera);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; center: Point; start: Camera } | null>(null);
  const pointer = useRef<{ number: number; card?: string; start: Point; origin: Point } | null>(null);

  useEffect(() => {
    const sync = () => {
      const next = measureViewport(viewport.current);
      setVpSize(prev => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    sync();
    const el = viewport.current;
    const ro = typeof ResizeObserver !== "undefined" && el ? new ResizeObserver(sync) : null;
    if (el && ro) ro.observe(el);
    window.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("resize", sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, []);

  const update = useCallback((next: Camera, smooth = false) => {
    live.current = next;
    animate(smooth);
    setCamera(next);
  }, []);
  const frame = useCallback((list: Placed[], limit = 1.06, smooth = true, inspect = false, focus?: Placed) => {
    if (!list.length) return;
    const { width, height } = measureViewport(viewport.current);
    const all = fit(list, limit, inspect, width, height);
    // A distant sibling or a short display must never strand a new editor
    // at overview size. The Compare action always frames the whole group.
    update(focus && all.scale < 0.55 ? fit([focus], limit, inspect, width, height) : all, smooth);
  }, [update]);
  const zoom = useCallback((scale: number, px?: number, py?: number, smooth = true) => {
    const { width, height } = measureViewport(viewport.current);
    const targetX = px ?? width / 2;
    const targetY = py ?? height / 2;
    const cur = live.current;
    const next = clamp(scale, Math.min(0.08, cur.scale), 2.5);
    update({
      scale: next,
      x: targetX - (targetX - cur.x) * next / cur.scale,
      y: targetY - (targetY - cur.y) * next / cur.scale,
    }, smooth);
  }, [update]);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const session = createWheelGestureSession();
    function wheel(e: WheelEvent) {
      const target = e.target as HTMLElement;
      if (target.closest(".lv-measure-stage, .fc-context-bar, .fc-add-menu, dialog, input, select, textarea")) return;
      if (!e.ctrlKey && !e.metaKey && target.closest(".intent-scroll")) return;
      const panel = target.closest(".cpps-node-body, .fc-media-panel");
      if (panel && !e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)
          && (e.deltaY > 0 ? panel.scrollHeight > panel.scrollTop + panel.clientHeight + 1 : panel.scrollTop > 1)) return;
      e.preventDefault();
      const cur = live.current;
      const intent = classifyWheelIntent(e, "trackpad", session, performance.now());
      if (intent.kind === "zoom") zoom(cur.scale * intent.factor, e.clientX, e.clientY, false);
      else if (intent.kind === "pan") update({ ...cur, x: cur.x - intent.dx, y: cur.y - intent.dy });
    }
    el.addEventListener("wheel", wheel, { passive: false });
    const detach = attachSafariGestureZoom(el, session, (ratio, x, y) => zoom(live.current.scale * ratio, x, y, false));
    return () => { el.removeEventListener("wheel", wheel); detach(); };
  }, [zoom, update]);

  function pair() {
    const [a, b] = [...touches.current.values()];
    return { distance: Math.max(12, Math.hypot(b.x - a.x, b.y - a.y)), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }

  function begin(e: Pointer, card?: Placed) {
    if (e.button !== 0 && e.button !== 1) return;
    if ((e.target as Element).closest("button:not(.fc-node-label), input, select, textarea, a, summary, iframe, dialog, canvas, .fc-context-bar, .fc-add-menu")) return;
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        if (touches.current.size === 2) pinch.current = { ...pair(), start: live.current };
        pointer.current = null;
        drag(null);
        setPanning(false);
        viewport.current?.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (pointer.current) return;
    if (card) drag(card.id);
    else { deselect(); setPanning(true); }
    animate(false);
    pointer.current = {
      number: e.pointerId, start: { x: e.clientX, y: e.clientY },
      origin: card ?? live.current, card: card?.id,
    };
    const handle = (e.target as Element).closest(".fc-node-label");
    (handle ?? viewport.current)?.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: Pointer) {
    if (touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.current && touches.current.size >= 2) {
        const { start, distance, center } = pinch.current;
        const now = pair();
        const scale = clamp(start.scale * now.distance / distance, Math.min(0.08, start.scale), 2.5);
        update({
          scale, x: now.center.x - (center.x - start.x) * scale / start.scale,
          y: now.center.y - (center.y - start.y) * scale / start.scale,
        });
        return;
      }
    }
    const p = pointer.current;
    if (!p || p.number !== e.pointerId) return;
    const dx = e.clientX - p.start.x;
    const dy = e.clientY - p.start.y;
    if (p.card && Math.hypot(dx, dy) < 3) return;
    // Retarget the click after a drag so releasing on the title won't zoom.
    if (p.card && !viewport.current?.hasPointerCapture(e.pointerId)) {
      viewport.current?.setPointerCapture(e.pointerId);
    }
    if (p.card) move(p.card, Math.round(p.origin.x + dx / live.current.scale), Math.round(p.origin.y + dy / live.current.scale));
    else update({ scale: live.current.scale, x: p.origin.x + dx, y: p.origin.y + dy });
  }
  function end(e: Pointer) {
    if (e.type === "lostpointercapture" && e.target !== viewport.current &&
        viewport.current?.hasPointerCapture(e.pointerId)) return;
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    if (pointer.current?.number === e.pointerId) {
      pointer.current = null;
      setPanning(false);
      drag(null);
    }
  }

  return { viewport, vpSize, camera, animated, panning, frame, zoom, begin, events: {
    onPointerMove, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
  } };
}
