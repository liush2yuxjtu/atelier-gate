import { useCallback, useEffect, useState } from "react";

export type NavInputMode = "trackpad" | "mouse";

const STORAGE_KEY = "atelier_gate_nav_mode";
const SYNC_EVENT = "atelier-gate:nav-mode";
const POST_PINCH_SHIELD_MS = 220;

export interface WheelGestureSession {
  lastZoomAt: number;
}

export type WheelIntent =
  | { kind: "zoom"; factor: number; dy: number }
  | { kind: "pan"; dx: number; dy: number }
  | { kind: "absorb" };

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function detectDefaultNavMode(): NavInputMode {
  if (typeof window === "undefined") return "trackpad";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "trackpad" || saved === "mouse") return saved;
  } catch {
    // Ignore storage access errors in restricted frames
  }
  const nav = window.navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = `${nav.userAgentData?.platform ?? ""} ${nav.platform ?? ""} ${nav.userAgent ?? ""}`;
  if (/mac|iphone|ipad|ipod/i.test(platform)) return "trackpad";
  return "trackpad";
}

let currentNavMode: NavInputMode = detectDefaultNavMode();

export function getNavInputMode(): NavInputMode {
  return currentNavMode;
}

export function setNavInputMode(next: NavInputMode): void {
  currentNavMode = next;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<NavInputMode>(SYNC_EVENT, { detail: next }));
}

export function useNavInputMode(): [NavInputMode, (next: NavInputMode) => void] {
  const [mode, setModeState] = useState<NavInputMode>(() => getNavInputMode());

  useEffect(() => {
    const onSync = (event: Event) => {
      const custom = event as CustomEvent<NavInputMode>;
      if (custom.detail === "trackpad" || custom.detail === "mouse") {
        setModeState(custom.detail);
      }
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, []);

  const update = useCallback((next: NavInputMode) => {
    setNavInputMode(next);
    setModeState(next);
  }, []);

  return [mode, update];
}

export function createWheelGestureSession(): WheelGestureSession {
  return { lastZoomAt: -10_000 };
}

export function normalizeWheelDelta(event: WheelEvent): { dx: number; dy: number } {
  let scale = 1;
  if (event.deltaMode === 1) {
    scale = 16;
  } else if (event.deltaMode === 2) {
    scale = 300;
  }
  return {
    dx: event.deltaX * scale,
    dy: event.deltaY * scale,
  };
}

/**
 * Deterministic pan vs. zoom arbiter designed for macOS Trackpads (and external mice):
 * - In "trackpad" mode (default):
 *   - Two-finger pinch (`ctrlKey` / `metaKey`) ALWAYS zooms cleanly with calibrated sensitivity.
 *   - Two-finger swipe (`!ctrlKey && !metaKey`) ALWAYS pans (even when `deltaX === 0`!).
 *   - For 220 ms right after a pinch, stray non-ctrl inertial ticks are absorbed so lifting
 *     fingers after zooming never causes a sudden sideways pan lurch.
 * - In "mouse" mode:
 *   - Plain scroll wheel zooms cleanly around the cursor; `Shift + wheel` pans horizontally.
 */
export function classifyWheelIntent(
  event: WheelEvent,
  mode: NavInputMode,
  session: WheelGestureSession,
  nowMs = performance.now(),
): WheelIntent {
  const { dx, dy } = normalizeWheelDelta(event);

  if (mode === "trackpad") {
    if (event.ctrlKey || event.metaKey) {
      session.lastZoomAt = nowMs;
      const clampedDy = clamp(dy, -28, 28);
      if (Math.abs(clampedDy) < 0.01) return { kind: "absorb" };
      // macOS trackpad pinch emits small deltaY values (~1-14px); 0.0085 gives crisp 1:1 Figma feel.
      return {
        kind: "zoom",
        factor: Math.exp(-clampedDy * 0.0085),
        dy: clampedDy,
      };
    }

    if (nowMs - session.lastZoomAt < POST_PINCH_SHIELD_MS) {
      return { kind: "absorb" };
    }

    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
      return { kind: "absorb" };
    }
    return { kind: "pan", dx, dy };
  }

  // External scroll-wheel mouse mode
  if (event.shiftKey && !event.ctrlKey && !event.metaKey) {
    const panX = Math.abs(dx) > 0.01 ? dx : dy;
    return { kind: "pan", dx: panX, dy: 0 };
  }

  session.lastZoomAt = nowMs;
  const clampedDy = clamp(dy, -120, 120);
  if (Math.abs(clampedDy) < 0.01) return { kind: "absorb" };
  const sensitivity = event.ctrlKey || event.metaKey ? 0.0085 : 0.0017;
  return {
    kind: "zoom",
    factor: Math.exp(-clampedDy * sensitivity),
    dy: clampedDy,
  };
}

interface SafariGestureEvent extends Event {
  scale: number;
  clientX: number;
  clientY: number;
}

/**
 * Attach non-passive Safari trackpad pinch listeners (`gesturestart`/`gesturechange`/`gestureend`)
 * so Safari macOS users get native pinch zoom without triggering browser-level page zoom.
 */
export function attachSafariGestureZoom(
  el: HTMLElement,
  session: WheelGestureSession,
  onZoom: (scaleRatio: number, clientX: number, clientY: number) => void,
): () => void {
  let prevScale = 1;

  const onStart = (raw: Event) => {
    raw.preventDefault();
    raw.stopPropagation();
    const e = raw as SafariGestureEvent;
    prevScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
    session.lastZoomAt = performance.now();
  };

  const onChange = (raw: Event) => {
    raw.preventDefault();
    raw.stopPropagation();
    const e = raw as SafariGestureEvent;
    const nextScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : prevScale;
    const ratio = clamp(nextScale / Math.max(0.05, prevScale), 0.72, 1.38);
    prevScale = nextScale;
    session.lastZoomAt = performance.now();
    onZoom(ratio, e.clientX || 0, e.clientY || 0);
  };

  const onEnd = (raw: Event) => {
    raw.preventDefault();
    raw.stopPropagation();
    prevScale = 1;
    session.lastZoomAt = performance.now();
  };

  el.addEventListener("gesturestart", onStart, { passive: false });
  el.addEventListener("gesturechange", onChange, { passive: false });
  el.addEventListener("gestureend", onEnd, { passive: false });

  return () => {
    el.removeEventListener("gesturestart", onStart);
    el.removeEventListener("gesturechange", onChange);
    el.removeEventListener("gestureend", onEnd);
  };
}
