import { Check, PauseCircle, PlayCircle, RefreshCw, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { buildGarmentFeel, getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n, type MessageKey } from "../../lib/i18n";
import type { FixedPresetKind, GarmentPackage, QualityTier } from "../../lib/types";

export type WorkspaceAct = "clarify" | "fit3d" | "craft";

type FitRouteTarget = "pattern" | "sew" | "fabric" | "pass";

interface CraftZoneDef {
  id: string;
  labelKey: MessageKey;
  x: number;
  y: number;
  lx: number;
  ly: number;
  checkKey: MessageKey;
  ops: Record<QualityTier, { descKey: MessageKey; price: number; smv: number }>;
}

const CRAFT_ZONES: CraftZoneDef[] = [
  {
    id: "collar",
    labelKey: "craft.zoneCollar",
    x: 160, y: 46, lx: 12, ly: 4,
    checkKey: "craft.checkFuse",
    ops: {
      premium: { descKey: "craft.opCollar1", price: 4.8, smv: 145 },
      standard: { descKey: "craft.opCollar2", price: 3.4, smv: 102 },
      basic: { descKey: "craft.opCollar3", price: 2.5, smv: 75 },
    },
  },
  {
    id: "shoulder",
    labelKey: "craft.zoneShoulder",
    x: 102, y: 54, lx: -40, ly: 4,
    checkKey: "craft.checkInside",
    ops: {
      premium: { descKey: "craft.opShoulder1", price: 2.4, smv: 72 },
      standard: { descKey: "craft.opShoulder2", price: 1.5, smv: 46 },
      basic: { descKey: "craft.opShoulder3", price: 0.9, smv: 28 },
    },
  },
  {
    id: "armhole",
    labelKey: "craft.zoneArmhole",
    x: 92, y: 98, lx: 11, ly: 4,
    checkKey: "craft.checkFront",
    ops: {
      premium: { descKey: "craft.opArmhole1", price: 3.6, smv: 108 },
      standard: { descKey: "craft.opArmhole2", price: 2.3, smv: 70 },
      basic: { descKey: "craft.opArmhole3", price: 1.6, smv: 48 },
    },
  },
  {
    id: "placket",
    labelKey: "craft.zonePlacket",
    x: 160, y: 136, lx: 11, ly: 4,
    checkKey: "craft.checkFuse",
    ops: {
      premium: { descKey: "craft.opPlacket1", price: 4.2, smv: 126 },
      standard: { descKey: "craft.opPlacket2", price: 3.0, smv: 90 },
      basic: { descKey: "craft.opPlacket3", price: 2.2, smv: 66 },
    },
  },
  {
    id: "dart",
    labelKey: "craft.zoneDart",
    x: 206, y: 164, lx: 10, ly: 4,
    checkKey: "craft.checkInside",
    ops: {
      premium: { descKey: "craft.opDart1", price: 1.6, smv: 48 },
      standard: { descKey: "craft.opDart2", price: 1.0, smv: 30 },
      basic: { descKey: "craft.opDart3", price: 0.8, smv: 24 },
    },
  },
  {
    id: "cuff",
    labelKey: "craft.zoneCuff",
    x: 274, y: 194, lx: -10, ly: 20,
    checkKey: "craft.checkFuse",
    ops: {
      premium: { descKey: "craft.opCuff1", price: 3.8, smv: 114 },
      standard: { descKey: "craft.opCuff2", price: 2.6, smv: 78 },
      basic: { descKey: "craft.opCuff3", price: 1.2, smv: 36 },
    },
  },
  {
    id: "side",
    labelKey: "craft.zoneSide",
    x: 86, y: 232, lx: -46, ly: 4,
    checkKey: "craft.checkInside",
    ops: {
      premium: { descKey: "craft.opSide1", price: 2.8, smv: 84 },
      standard: { descKey: "craft.opSide2", price: 1.7, smv: 52 },
      basic: { descKey: "craft.opSide3", price: 1.2, smv: 36 },
    },
  },
  {
    id: "cb",
    labelKey: "craft.zoneCb",
    x: 232, y: 232, lx: 11, ly: 4,
    checkKey: "craft.checkFront",
    ops: {
      premium: { descKey: "craft.opCb1", price: 3.5, smv: 105 },
      standard: { descKey: "craft.opCb2", price: 2.2, smv: 66 },
      basic: { descKey: "craft.opCb3", price: 1.1, smv: 33 },
    },
  },
  {
    id: "hem",
    labelKey: "craft.zoneHem",
    x: 160, y: 330, lx: 11, ly: 4,
    checkKey: "craft.checkFront",
    ops: {
      premium: { descKey: "craft.opHem1", price: 1.8, smv: 54 },
      standard: { descKey: "craft.opHem2", price: 1.1, smv: 33 },
      basic: { descKey: "craft.opHem3", price: 0.75, smv: 22 },
    },
  },
  {
    id: "finish",
    labelKey: "craft.zoneFinish",
    x: 274, y: 322, lx: -34, ly: -12,
    checkKey: "craft.checkFront",
    ops: {
      premium: { descKey: "craft.opFinish1", price: 2.8, smv: 84 },
      standard: { descKey: "craft.opFinish2", price: 1.8, smv: 54 },
      basic: { descKey: "craft.opFinish3", price: 1.2, smv: 36 },
    },
  },
];

export function Fit3DRepairStage({
  garment,
  onJumpToClarifyCard,
}: {
  garment: GarmentPackage;
  onJumpToClarifyCard: (preset: FixedPresetKind) => void;
}) {
  const { t, displayGarmentTitle } = useI18n();
  const [angle, setAngle] = useState<"front" | "side" | "back" | "pattern">("front");
  const [curtainPct, setCurtainPct] = useState(50);
  const [route, setRoute] = useState<FitRouteTarget>("pattern");
  const [doneFixes, setDoneFixes] = useState<Record<number, boolean>>({ 0: true });
  const [recalcState, setRecalcState] = useState<"idle" | "running" | "done">("idle");
  const curtainRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const beforeImg = useMemo(() => {
    if (angle === "pattern") return garment.technicalSvg ?? "/samples/fit3d-mock/before-front.jpg";
    return "/samples/fit3d-mock/before-front.jpg";
  }, [angle, garment.technicalSvg]);

  const afterImg = useMemo(() => {
    if (angle === "side") return "/samples/fit3d-mock/after-side.jpg";
    if (angle === "back") return "/samples/fit3d-mock/after-back.jpg";
    if (angle === "pattern") return garment.technicalSvg ?? "/samples/fit3d-mock/after-front.jpg";
    return "/samples/fit3d-mock/after-front.jpg";
  }, [angle, garment.technicalSvg]);

  const garmentFixes = useMemo(() => {
    if (garment.scopeTarget === "dress_only" || garment.ruchingStyle === "side_gather") {
      return [
        [0, t("fit3d.fixDress1"), false],
        [1, t("fit3d.fixDress2"), true],
        [2, t("fit3d.fixDress3"), false],
      ] as const;
    }
    if (garment.surfaceSplicing === "sheer_sleeves_opaque_body") {
      return [
        [0, t("fit3d.fixSheer1"), false],
        [1, t("fit3d.fixSheer2"), true],
        [2, t("fit3d.fixSheer3"), false],
      ] as const;
    }
    return [
      [0, t("fit3d.fix1"), false],
      [1, t("fit3d.fix2"), true],
      [2, t("fit3d.fix3"), false],
    ] as const;
  }, [garment.ruchingStyle, garment.scopeTarget, garment.surfaceSplicing, t]);

  const updateCurtain = (clientX: number) => {
    const el = curtainRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const next = Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100));
    setCurtainPct(next);
  };

  const routeLabel: Record<FitRouteTarget, string> = {
    pattern: t("fit3d.routePattern"),
    sew: t("fit3d.routeSew"),
    fabric: t("fit3d.routeFabric"),
    pass: t("fit3d.routePass"),
  };

  const hasTightZone = route !== "pass" && !doneFixes[1];

  return (
    <div
      data-unified-stage="fit3d"
      className="fixed inset-x-3 top-[106px] bottom-3 z-[35] mx-auto flex max-w-[1280px] flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface)] sm:inset-x-5 sm:top-[122px] sm:bottom-5 lg:grid lg:grid-cols-[1.45fr_360px]"
      style={{ boxShadow: "var(--shadow-float)" }}
    >
      {/* Left: Offline-First Drape Curtain Stage */}
      <div
        ref={curtainRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          updateCurtain(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateCurtain(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
        className="relative flex min-h-[260px] flex-1 cursor-ew-resize items-center justify-center overflow-hidden bg-gradient-to-b from-[var(--preview-light)] to-[var(--preview-edge)] select-none"
      >
        <span className="pointer-events-none absolute top-3 left-3 z-10 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-3 py-1 text-[12px] font-semibold text-[var(--ink)] backdrop-blur-md">
          {t("fit3d.before")}
        </span>
        <span className="pointer-events-none absolute top-3 right-3 z-10 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-3 py-1 text-[12px] font-semibold text-[var(--pass)] backdrop-blur-md">
          {t("fit3d.after")} · {t("fit3d.offlineBadge")}
        </span>

        {beforeImg && afterImg ? (
          <>
            <img
              src={beforeImg}
              alt={displayGarmentTitle(garment)}
              draggable={false}
              className="pointer-events-none h-full w-full object-contain px-4 pt-12 pb-16"
            />
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              style={{ clipPath: `inset(0 0 0 ${curtainPct.toFixed(1)}%)` }}
            >
              <img
                src={afterImg}
                alt=""
                draggable={false}
                className="h-full w-full object-contain px-4 pt-12 pb-16"
              />
            </div>
          </>
        ) : null}

        <div
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white/95 shadow-md"
          style={{ left: `${curtainPct.toFixed(1)}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[12px] font-bold text-[#111214] shadow-lg">
            ⇆
          </div>
        </div>

        {/* Single Floating Frosted Glass Capsule */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 p-1 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          {(["front", "side", "back", "pattern"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setAngle(item)}
              className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold transition-colors"
              style={{
                backgroundColor: angle === item ? "var(--ink)" : "transparent",
                color: angle === item ? "var(--selected-ink)" : "var(--ink-muted)",
              }}
            >
              {item === "front"
                ? t("fit3d.angleFront")
                : item === "side"
                  ? t("fit3d.angleSide")
                  : item === "back"
                    ? t("fit3d.angleBack")
                    : t("fit3d.anglePattern")}
            </button>
          ))}
          <span className="mx-0.5 h-4 w-px bg-[var(--border)]" />
          <button
            type="button"
            onClick={() => {
              setRecalcState("running");
              window.setTimeout(() => setRecalcState("done"), 750);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
          >
            <RefreshCw
              className={`size-3.5 ${recalcState === "running" ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>
              {recalcState === "running"
                ? t("fit3d.recalcing")
                : recalcState === "done"
                  ? t("fit3d.recalcDone")
                  : t("fit3d.recalc")}
            </span>
          </button>
        </div>
      </div>

      {/* Right: 4 Fit Bulbs + 4-Way Attribution + Top-Down Repair Checklist */}
      <aside className="flex flex-col gap-3 overflow-y-auto border-t border-[var(--border)] bg-[var(--surface)] p-4 lg:border-t-0 lg:border-l">
        <div className="flex items-center justify-between gap-2">
          <h2 className="atelier-body m-0 font-bold text-[var(--ink)]">
            {t("fit3d.title")}
          </h2>
          <span
            className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
            style={{
              backgroundColor:
                route === "pass" ? "var(--pass-soft)" : "var(--warn-soft)",
              color: route === "pass" ? "var(--pass)" : "var(--warn)",
            }}
          >
            {route === "pass"
              ? t("fit3d.statusPass")
              : hasTightZone
                ? t("fit3d.statusTight")
                : t("fit3d.statusAssigned", { target: routeLabel[route] })}
          </span>
        </div>

        {/* 4 Fit Bulbs */}
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["fit", t("fit3d.bulbFit"), "pass"],
              ["strain", t("fit3d.bulbStrain"), hasTightZone ? "warn" : "pass"],
              ["pressure", t("fit3d.bulbPressure"), "pass"],
              ["poke", t("fit3d.bulbPoke"), "pass"],
            ] as const
          ).map(([key, label, tone]) => (
            <div
              key={key}
              className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] font-semibold text-[var(--ink)]"
            >
              <span>{label}</span>
              <span
                className="size-2.5 rounded-full"
                style={{
                  backgroundColor:
                    tone === "pass" ? "var(--pass)" : "var(--warn)",
                }}
              />
            </div>
          ))}
        </div>

        {/* 4-Way Attribution */}
        <div className="grid grid-cols-2 gap-2">
          {(["pattern", "sew", "fabric", "pass"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRoute(item)}
              className="cursor-pointer rounded-xl border px-3 py-2 text-[13px] font-semibold transition-colors"
              style={{
                borderColor: route === item ? "transparent" : "var(--border)",
                backgroundColor:
                  route === item ? "var(--ink)" : "var(--surface)",
                color: route === item ? "var(--selected-ink)" : "var(--ink)",
              }}
            >
              {routeLabel[item]}
            </button>
          ))}
        </div>

        {/* Top-Down Repair Order (Garment-Aware: Big Structure -> Small Detail) */}
        <div className="flex flex-col gap-2">
          {garmentFixes.map(([idx, label, isRef]) => {
            const done = Boolean(doneFixes[idx]);
            return (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setDoneFixes((prev) => ({ ...prev, [idx]: !prev[idx] }))
                }
                className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-left text-[13px] text-[var(--ink)]"
                style={{ opacity: done ? 0.58 : 1 }}
              >
                <span
                  className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border text-[10px]"
                  style={{
                    borderColor: done ? "var(--pass)" : "var(--border-strong)",
                    backgroundColor: done ? "var(--pass)" : "transparent",
                    color: "#ffffff",
                  }}
                >
                  {done ? <Check className="size-2.5" strokeWidth={3} /> : null}
                </span>
                <span className={done ? "line-through" : ""}>
                  {label}
                  {isRef ? (
                    <span className="ml-1.5 inline-block rounded bg-[var(--hint-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--hint)]">
                      {t("fit3d.refBadge")}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        {(route === "pattern" || route === "fabric") ? (
          <button
            type="button"
            onClick={() =>
              onJumpToClarifyCard(route === "fabric" ? "fabric_drape" : "dxf_frame")
            }
            className="mt-auto cursor-pointer rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
          >
            {t("fit3d.jumpCard")} · {routeLabel[route]}
          </button>
        ) : null}
      </aside>
    </div>
  );
}

export function CraftCostingStage({
  garment,
  onSelectQualityTier,
}: {
  garment: GarmentPackage;
  onSelectQualityTier: (tier: QualityTier) => void;
}) {
  const { t } = useI18n();
  const spec = getGarmentSpec(garment);
  const activeTier: QualityTier = spec.feel.qualityTier ?? "standard";
  const [activeZoneId, setActiveZoneId] = useState<string>("collar");

  const draftTotal = useMemo(
    () =>
      CRAFT_ZONES.reduce((acc, zone) => acc + zone.ops[activeTier].price, 0),
    [activeTier],
  );

  return (
    <div
      data-unified-stage="craft"
      className="fixed inset-x-3 top-[106px] bottom-3 z-[35] mx-auto flex max-w-[1280px] flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface)] sm:inset-x-5 sm:top-[122px] sm:bottom-5 lg:grid lg:grid-cols-[1.2fr_400px]"
      style={{ boxShadow: "var(--shadow-float)" }}
    >
      {/* Left: Interactive 10-Zone Garment Technical Schematic */}
      <div className="relative flex min-h-[220px] flex-none items-center justify-center bg-[var(--bg-canvas)] px-4 pt-3 pb-14 lg:flex-1">
        <svg
          viewBox="0 0 320 380"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-[190px] w-full max-w-[360px] text-[var(--ink)] lg:h-auto lg:max-h-[420px]"
          aria-label={t("craft.title")}
        >
          <path
            d="M116 42 L160 56 L204 42 L254 68 L296 202 L262 214 L236 130 L232 332 Q160 344 88 332 L84 130 L58 214 L24 202 L66 68 Z"
            stroke="currentColor"
            strokeOpacity="0.72"
            strokeWidth="2"
            fill="currentColor"
            fillOpacity="0.04"
            strokeLinejoin="round"
          />
          <path
            d="M116 42 Q160 28 204 42 L192 66 L160 56 L128 66 Z"
            stroke="currentColor"
            strokeOpacity="0.82"
            strokeWidth="1.8"
            fill="currentColor"
            fillOpacity="0.07"
          />
          <line
            x1="160"
            y1="56"
            x2="160"
            y2="336"
            stroke="currentColor"
            strokeOpacity="0.52"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          {CRAFT_ZONES.map((zone) => {
            const active = zone.id === activeZoneId;
            return (
              <g
                key={zone.id}
                transform={`translate(${zone.x},${zone.y})`}
                onClick={() => setActiveZoneId(zone.id)}
                className="cursor-pointer"
              >
                <circle
                  r={active ? 7.5 : 6}
                  fill={active ? "var(--accent)" : "var(--figure-line)"}
                  stroke="#ffffff"
                  strokeWidth="2"
                />
                <text
                  x={zone.lx}
                  y={zone.ly}
                  fill="currentColor"
                  fontSize="11"
                  fontWeight={active ? "700" : "500"}
                >
                  {t(zone.labelKey)}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Single Floating Capsule: 3 Tiers */}
        <div
          className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 p-1 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          {(
            [
              ["premium", t("craft.tierPremium")],
              ["standard", t("craft.tierStandard")],
              ["basic", t("craft.tierBasic")],
            ] as const
          ).map(([tier, label]) => (
            <button
              key={tier}
              type="button"
              onClick={() => onSelectQualityTier(tier)}
              className="cursor-pointer rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors"
              style={{
                backgroundColor:
                  activeTier === tier ? "var(--ink)" : "transparent",
                color:
                  activeTier === tier
                    ? "var(--selected-ink)"
                    : "var(--ink-muted)",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Read-Only 3-Tier Menu with Draft Placeholder vs Coster Verified Separation */}
      <aside className="flex flex-col gap-3 overflow-y-auto border-t border-[var(--border)] bg-[var(--surface)] p-4 lg:border-t-0 lg:border-l">
        <div className="flex items-center justify-between gap-2">
          <h2 className="atelier-body m-0 font-bold text-[var(--ink)]">
            {t("craft.title")}
          </h2>
          <span className="rounded-full bg-[var(--pass-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--pass)]">
            {t("craft.readOnlyBadge")}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--surface-subtle)] p-3">
          <div>
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">
              {t("craft.draftTotal")}
            </div>
            <div className="text-[20px] font-bold tabular-nums text-[var(--ink)]">
              ¥{draftTotal.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">
              {t("craft.verifiedTotal")}
            </div>
            <div className="pt-1 text-[14px] font-bold text-[var(--warn)]">
              {t("craft.pendingPrice")}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 overflow-y-auto">
          {CRAFT_ZONES.map((zone) => {
            const op = zone.ops[activeTier];
            const active = zone.id === activeZoneId;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => setActiveZoneId(zone.id)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active
                    ? "var(--hint-soft)"
                    : "var(--bg-canvas)",
                }}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--ink)]">
                    {t(zone.labelKey)}
                  </div>
                  <div className="truncate text-[11.5px] text-[var(--ink-muted)]">
                    {t(op.descKey)} · {t(zone.checkKey)}
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-bold tabular-nums text-[var(--ink)]">
                  ¥{op.price.toFixed(2)}
                </span>
              </button>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

export function DraftHoldModal({
  open,
  currentReason,
  onClose,
  onConfirmHold,
  onReleaseHold,
}: {
  open: boolean;
  currentReason: string | null;
  onClose: () => void;
  onConfirmHold: (reason: string) => void;
  onReleaseHold: () => void;
}) {
  const { t } = useI18n();
  const reasons = [
    t("hold.reasonBack"),
    t("hold.reasonStretch"),
    t("hold.reasonRework"),
    t("hold.reasonSpecial"),
  ];
  const [selected, setSelected] = useState(currentReason ?? reasons[0]);

  if (!open) return null;

  return (
    <div
      data-canvas-ui="true"
      role="dialog"
      aria-modal="true"
      aria-label={t("hold.title")}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[440px] flex-col gap-3 rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-5"
        style={{ boxShadow: "var(--shadow-float)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PauseCircle className="size-5 text-[var(--warn)]" aria-hidden="true" />
            <h2 className="atelier-heading m-0">{t("hold.title")}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("hold.close")}
            className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="m-0 text-[13px] text-[var(--ink-muted)]">
          {t("hold.subtitle")}
        </p>

        <div className="flex flex-col gap-2">
          {reasons.map((reason) => {
            const active = selected === reason;
            return (
              <button
                key={reason}
                type="button"
                onClick={() => setSelected(reason)}
                className="cursor-pointer rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active
                    ? "var(--surface-subtle)"
                    : "var(--surface)",
                  color: "var(--ink)",
                }}
              >
                {reason}
              </button>
            );
          })}
        </div>

        <div className="mt-1 flex items-center justify-end gap-2">
          {currentReason ? (
            <button
              type="button"
              onClick={() => {
                onReleaseHold();
                onClose();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--pass)] bg-[var(--pass-soft)] px-4 py-2 text-[13px] font-semibold text-[var(--pass)]"
            >
              <PlayCircle className="size-4" aria-hidden="true" />
              <span>{t("hold.release")}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onConfirmHold(selected);
              onClose();
            }}
            className="cursor-pointer rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
          >
            {t("hold.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function applyQualityTierToSpec(
  garment: GarmentPackage,
  qualityTier: QualityTier,
): Partial<GarmentPackage> {
  const spec = getGarmentSpec(garment);
  return {
    garmentSpec: {
      ...spec,
      feel: buildGarmentFeel(
        spec.feel.volumeTier,
        spec.feel.cuffElasticTier,
        spec.feel.interlining,
        {
          qualityTier,
          topstitch: spec.feel.topstitch,
          interliningFirmness: spec.feel.interliningFirmness,
          specialCraftAlert: spec.feel.specialCraftAlert,
        },
      ),
    },
  };
}
