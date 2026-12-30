import { Check, Minus, PauseCircle, PlayCircle, Plus, Sparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import { buildGarmentFeel, getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { evaluateAtelierGateRedZoneReport } from "../../lib/liteViewer3d";
import type { FixedPresetKind, GarmentPackage, PomKey, QualityTier } from "../../lib/types";
import { GarmentMeasureDrawing } from "../elements/GarmentMeasureDrawing";

export type WorkspaceAct = "clarify" | "fit3d" | "craft";

type FitRouteTarget = "pattern" | "sew" | "fabric" | "pass";

const BASE_BUST_CM = 93.35;
const BASE_WAIST_CM = 73.66;
const BASE_HIP_CM = 100.33;

interface CraftOpRow {
  id: string;
  zoneLabel: string;
  desc: string;
  checkLabel: string;
  price: number;
  smv: number;
  svgX: number;
  svgY: number;
  svgLx: number;
  svgLy: number;
  conditional?: boolean;
}

export function Fit3DRepairStage({
  garment,
  onAdjustPom,
  onJumpToClarifyCard,
}: {
  garment: GarmentPackage;
  onAdjustPom: (patch: Partial<Record<PomKey, number>>, label: string) => void;
  onJumpToClarifyCard: (preset: FixedPresetKind) => void;
}) {
  const { t } = useI18n();
  const [activePom, setActivePom] = useState<PomKey>("chest");
  const [route, setRoute] = useState<FitRouteTarget>("pattern");
  const [doneFixes, setDoneFixes] = useState<Record<number, boolean>>({});

  const spec = getGarmentSpec(garment);
  const pom = spec.measurements.pom;
  const chestCm = pom.chest ?? 98;
  const waistCm = pom.waist ?? 86;
  const hipCm = pom.hip ?? 102;
  const lengthCm = pom.length ?? 62;
  const armholeCm = pom.armhole ?? 20.5;

  const chestEase = Number((chestCm - BASE_BUST_CM).toFixed(1));
  const waistEase = Number((waistCm - BASE_WAIST_CM).toFixed(1));
  const hipEase = Number((hipCm - BASE_HIP_CM).toFixed(1));

  // Real live AX red-zone evaluation from liteViewer3d!
  const axReport = useMemo(
    () =>
      evaluateAtelierGateRedZoneReport({
        garmentId: garment.title || garment.id,
        engine: "atelier-gate-lv3d",
        easeDeltasCm: [
          { key: "chest", label: t("v2.pom.chest"), deltaCm: chestEase },
          { key: "waist", label: t("v2.pom.waist"), deltaCm: waistEase },
          { key: "hip", label: t("v2.pom.hip"), deltaCm: hipEase },
        ],
        enabledPlugins: ["fit-maps", "ax-red-zone-report", "mia-garment-stage", "dimensions"],
      }),
    [chestEase, garment.id, garment.title, hipEase, t, waistEase],
  );

  const hasRed = axReport.red_zone_count > 0;
  const hasWarn = axReport.warning_count > 0;

  const routeLabel: Record<FitRouteTarget, string> = {
    pattern: t("fit3d.routePattern"),
    sew: t("fit3d.routeSew"),
    fabric: t("fit3d.routeFabric"),
    pass: t("fit3d.routePass"),
  };

  const garmentFixes = useMemo(() => {
    if (garment.scopeTarget === "dress_only" || garment.ruchingStyle === "side_gather") {
      return [
        [0, t("fit3d.fixDress1"), false, "neckCirc" as PomKey],
        [1, t("fit3d.fixDress2"), true, "waist" as PomKey],
        [2, t("fit3d.fixDress3"), false, "hip" as PomKey],
      ] as const;
    }
    if (garment.surfaceSplicing === "sheer_sleeves_opaque_body") {
      return [
        [0, t("fit3d.fixSheer1"), false, "chest" as PomKey],
        [1, t("fit3d.fixSheer2"), true, "waist" as PomKey],
        [2, t("fit3d.fixSheer3"), false, "armhole" as PomKey],
      ] as const;
    }
    return [
      [0, t("fit3d.fix1"), false, "neckCirc" as PomKey],
      [1, t("fit3d.fix2"), true, "armhole" as PomKey],
      [2, t("fit3d.fix3"), false, "cuff" as PomKey],
    ] as const;
  }, [garment.ruchingStyle, garment.scopeTarget, garment.surfaceSplicing, t]);

  const easeRows: Array<{
    key: PomKey;
    label: string;
    value: number;
    ease?: number;
    step: number;
    min: number;
    max: number;
  }> = [
    { key: "chest", label: t("v2.pom.chest"), value: chestCm, ease: chestEase, step: 2, min: 76, max: 136 },
    { key: "waist", label: t("v2.pom.waist"), value: waistCm, ease: waistEase, step: 2, min: 60, max: 120 },
    { key: "armhole", label: t("v2.pom.armhole"), value: armholeCm, step: 0.5, min: 17, max: 28 },
    { key: "length", label: t("v2.pom.length"), value: lengthCm, step: 2, min: 42, max: 135 },
  ];

  return (
    <div
      data-unified-stage="fit3d"
      className="fixed inset-x-3 top-[106px] bottom-3 z-[35] mx-auto flex max-w-[1280px] flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface)] sm:inset-x-5 sm:top-[122px] sm:bottom-5 lg:grid lg:grid-cols-[1.45fr_380px]"
      style={{ boxShadow: "var(--shadow-float)" }}
    >
      {/* Left: REAL Interactive 3D WebGL Mia Garment + Live Fit Map Stage */}
      <div
        className="relative flex min-h-[280px] flex-1 flex-col overflow-hidden"
        style={{
          background:
            "radial-gradient(ellipse at 50% 38%, var(--preview-light), var(--preview-edge) 76%)",
        }}
      >
        <span className="pointer-events-none absolute top-3 right-3 z-20 hidden rounded-full border border-[var(--border)] bg-[var(--surface)]/92 px-3 py-1 text-[11.5px] font-semibold text-[var(--pass)] backdrop-blur-md sm:inline-flex">
          {t("fit3d.liveEngine")} · {t("fit3d.offlineBadge")}
        </span>
        <div className="relative h-full w-full flex-1">
          <GarmentMeasureDrawing
            active={activePom}
            garment={garment}
            initialDisplayMode="fitmap"
          />
        </div>
      </div>

      {/* Right: Live 4 Fit Bulbs + Real Ease Steppers + 4-Way Attribution + Garment-Aware Repair List */}
      <aside className="flex flex-col gap-3 overflow-y-auto border-t border-[var(--border)] bg-[var(--surface)] p-4 lg:border-t-0 lg:border-l">
        <div className="flex items-center justify-between gap-2">
          <h2 className="atelier-body m-0 font-bold text-[var(--ink)]">
            {t("fit3d.title")}
          </h2>
          <span
            data-fit3d-verdict={axReport.verdict}
            className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
            style={{
              backgroundColor: hasRed
                ? "var(--accent-soft)"
                : hasWarn
                  ? "var(--warn-soft)"
                  : "var(--pass-soft)",
              color: hasRed
                ? "var(--accent)"
                : hasWarn
                  ? "var(--warn)"
                  : "var(--pass)",
            }}
          >
            {hasRed
              ? t("fit3d.verdictRed", { count: axReport.red_zone_count })
              : hasWarn
                ? t("fit3d.verdictWarn", { count: axReport.warning_count })
                : t("fit3d.verdictPass")}
          </span>
        </div>

        {/* Live 4 Fit Bulbs (Driven by real ease & red-zone math!) */}
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["fit", t("fit3d.bulbFit"), hasRed ? "red" : hasWarn ? "warn" : "pass"],
              ["strain", t("fit3d.bulbStrain"), chestEase < 1 ? "red" : chestEase < 4 ? "warn" : "pass"],
              ["pressure", t("fit3d.bulbPressure"), waistEase < 0 ? "red" : waistEase < 3 ? "warn" : "pass"],
              ["poke", t("fit3d.bulbPoke"), chestEase < -2 ? "red" : "pass"],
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
                    tone === "red"
                      ? "var(--accent)"
                      : tone === "warn"
                        ? "var(--warn)"
                        : "var(--pass)",
                }}
              />
            </div>
          ))}
        </div>

        {/* Live 3D Ease Steppers — Deforms WebGL 3D mesh & heatmap in real time! */}
        <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11.5px] font-semibold text-[var(--ink-muted)]">
              {t("fit3d.easeControls")}
            </span>
            {(hasRed || hasWarn) ? (
              <button
                type="button"
                data-fit3d-auto-relax="true"
                onClick={() => {
                  onAdjustPom(
                    {
                      chest: Math.max(chestCm, 98),
                      waist: Math.max(waistCm, 82),
                      hip: Math.max(hipCm, 105),
                    },
                    t("fit3d.applySafeEase"),
                  );
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[11px] font-bold text-white"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                <span>{t("fit3d.applySafeEase")}</span>
              </button>
            ) : null}
          </div>
          {easeRows.map((row) => {
            const focused = activePom === row.key;
            return (
              <div
                key={row.key}
                onClick={() => setActivePom(row.key)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition-colors"
                style={{
                  borderColor: focused ? "var(--ink)" : "transparent",
                  backgroundColor: focused ? "var(--surface)" : "transparent",
                }}
              >
                <div className="min-w-0">
                  <span className="text-[12.5px] font-semibold text-[var(--ink)]">
                    {row.label}
                  </span>
                  {row.ease !== undefined ? (
                    <span
                      className="ml-1.5 text-[11px] font-semibold tabular-nums"
                      style={{
                        color:
                          row.ease < 1
                            ? "var(--accent)"
                            : row.ease < 4
                              ? "var(--warn)"
                              : "var(--pass)",
                      }}
                    >
                      {t("fit3d.easeDelta", {
                        val: `${row.ease >= 0 ? "+" : ""}${row.ease}`,
                      })}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`${row.label} -${row.step}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePom(row.key);
                      const next = Math.max(row.min, Number((row.value - row.step).toFixed(1)));
                      onAdjustPom({ [row.key]: next }, `${row.label} ${next} cm`);
                    }}
                    className="flex size-6 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)]"
                  >
                    <Minus className="size-3" />
                  </button>
                  <span className="w-12 text-center text-[12.5px] font-bold tabular-nums text-[var(--ink)]">
                    {row.value}
                  </span>
                  <button
                    type="button"
                    data-ease-inc={row.key}
                    aria-label={`${row.label} +${row.step}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePom(row.key);
                      const next = Math.min(row.max, Number((row.value + row.step).toFixed(1)));
                      onAdjustPom({ [row.key]: next }, `${row.label} ${next} cm`);
                    }}
                    className="flex size-6 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)]"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* 4-Way Attribution */}
        <div className="grid grid-cols-2 gap-1.5">
          {(["pattern", "sew", "fabric", "pass"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRoute(item)}
              className="cursor-pointer rounded-xl border px-3 py-1.5 text-[12.5px] font-semibold transition-colors"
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

        {/* Garment-Aware Top-Down Repair Order */}
        <div className="flex flex-col gap-1.5">
          {garmentFixes.map(([idx, label, isRef, pomFocus]) => {
            const done = Boolean(doneFixes[idx]);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setActivePom(pomFocus);
                  setDoneFixes((prev) => ({ ...prev, [idx]: !prev[idx] }));
                }}
                className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-left text-[12px] text-[var(--ink)]"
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
                    <span className="ml-1.5 inline-block rounded bg-[var(--hint-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--hint)]">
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

function buildDynamicCraftOps(
  garment: GarmentPackage,
  tier: QualityTier,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): CraftOpRow[] {
  const spec = getGarmentSpec(garment);
  const mult = tier === "premium" ? 1.45 : tier === "basic" ? 0.68 : 1.0;
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const base: CraftOpRow[] = [
    {
      id: "collar",
      zoneLabel: t("craft.zoneCollar"),
      desc: t(tier === "premium" ? "craft.opCollar1" : tier === "basic" ? "craft.opCollar3" : "craft.opCollar2"),
      checkLabel: t("craft.checkFuse"),
      price: tier === "premium" ? 4.8 : tier === "basic" ? 2.5 : 3.4,
      smv: tier === "premium" ? 145 : tier === "basic" ? 75 : 102,
      svgX: 160, svgY: 46, svgLx: 12, svgLy: 4,
    },
    {
      id: "shoulder",
      zoneLabel: t("craft.zoneShoulder"),
      desc: t(tier === "premium" ? "craft.opShoulder1" : tier === "basic" ? "craft.opShoulder3" : "craft.opShoulder2"),
      checkLabel: t("craft.checkInside"),
      price: tier === "premium" ? 2.4 : tier === "basic" ? 0.9 : 1.5,
      smv: tier === "premium" ? 72 : tier === "basic" ? 28 : 46,
      svgX: 102, svgY: 54, svgLx: -40, svgLy: 4,
    },
    {
      id: "armhole",
      zoneLabel: t("craft.zoneArmhole"),
      desc: t(tier === "premium" ? "craft.opArmhole1" : tier === "basic" ? "craft.opArmhole3" : "craft.opArmhole2"),
      checkLabel: t("craft.checkFront"),
      price: tier === "premium" ? 3.6 : tier === "basic" ? 1.6 : 2.3,
      smv: tier === "premium" ? 108 : tier === "basic" ? 48 : 70,
      svgX: 92, svgY: 98, svgLx: 11, svgLy: 4,
    },
    {
      id: "placket",
      zoneLabel: t("craft.zonePlacket"),
      desc: t(tier === "premium" ? "craft.opPlacket1" : tier === "basic" ? "craft.opPlacket3" : "craft.opPlacket2"),
      checkLabel: t("craft.checkFuse"),
      price: tier === "premium" ? 4.2 : tier === "basic" ? 2.2 : 3.0,
      smv: tier === "premium" ? 126 : tier === "basic" ? 66 : 90,
      svgX: 160, svgY: 136, svgLx: 11, svgLy: 4,
    },
    {
      id: "dart",
      zoneLabel: t("craft.zoneDart"),
      desc: t(tier === "premium" ? "craft.opDart1" : tier === "basic" ? "craft.opDart3" : "craft.opDart2"),
      checkLabel: t("craft.checkInside"),
      price: tier === "premium" ? 1.6 : tier === "basic" ? 0.8 : 1.0,
      smv: tier === "premium" ? 48 : tier === "basic" ? 24 : 30,
      svgX: 206, svgY: 164, svgLx: 10, svgLy: 4,
    },
    {
      id: "cuff",
      zoneLabel: t("craft.zoneCuff"),
      desc: t(tier === "premium" ? "craft.opCuff1" : tier === "basic" ? "craft.opCuff3" : "craft.opCuff2"),
      checkLabel: t("craft.checkFuse"),
      price: tier === "premium" ? 3.8 : tier === "basic" ? 1.2 : 2.6,
      smv: tier === "premium" ? 114 : tier === "basic" ? 36 : 78,
      svgX: 274, svgY: 194, svgLx: -10, svgLy: 20,
    },
    {
      id: "side",
      zoneLabel: t("craft.zoneSide"),
      desc: t(tier === "premium" ? "craft.opSide1" : tier === "basic" ? "craft.opSide3" : "craft.opSide2"),
      checkLabel: t("craft.checkInside"),
      price: tier === "premium" ? 2.8 : tier === "basic" ? 1.2 : 1.7,
      smv: tier === "premium" ? 84 : tier === "basic" ? 36 : 52,
      svgX: 86, svgY: 232, svgLx: -46, svgLy: 4,
    },
    {
      id: "cb",
      zoneLabel: t("craft.zoneCb"),
      desc: t(tier === "premium" ? "craft.opCb1" : tier === "basic" ? "craft.opCb3" : "craft.opCb2"),
      checkLabel: t("craft.checkFront"),
      price: tier === "premium" ? 3.5 : tier === "basic" ? 1.1 : 2.2,
      smv: tier === "premium" ? 105 : tier === "basic" ? 33 : 66,
      svgX: 232, svgY: 232, svgLx: 11, svgLy: 4,
    },
    {
      id: "hem",
      zoneLabel: t("craft.zoneHem"),
      desc: t(tier === "premium" ? "craft.opHem1" : tier === "basic" ? "craft.opHem3" : "craft.opHem2"),
      checkLabel: t("craft.checkFront"),
      price: tier === "premium" ? 1.8 : tier === "basic" ? 0.75 : 1.1,
      smv: tier === "premium" ? 54 : tier === "basic" ? 22 : 33,
      svgX: 160, svgY: 330, svgLx: 11, svgLy: 4,
    },
    {
      id: "finish",
      zoneLabel: t("craft.zoneFinish"),
      desc: t(tier === "premium" ? "craft.opFinish1" : tier === "basic" ? "craft.opFinish3" : "craft.opFinish2"),
      checkLabel: t("craft.checkFront"),
      price: tier === "premium" ? 2.8 : tier === "basic" ? 1.2 : 1.8,
      smv: tier === "premium" ? 84 : tier === "basic" ? 36 : 54,
      svgX: 274, svgY: 322, svgLx: -34, svgLy: -12,
    },
  ];

  // Dynamic garment-specific operations derived from real active garment specs
  if (garment.surfaceSplicing === "sheer_sleeves_opaque_body" || spec.topology.splicing === "spliced_panels") {
    base.push({
      id: "splice",
      zoneLabel: t("card.surface_splicing"),
      desc: t("craft.opSplice"),
      checkLabel: t("craft.checkInside"),
      price: round2(2.4 * mult),
      smv: Math.round(72 * mult),
      svgX: 118, svgY: 84, svgLx: 10, svgLy: -6,
      conditional: true,
    });
  }
  if (garment.ruchingStyle !== "smooth") {
    base.push({
      id: "ruching",
      zoneLabel: t("card.ruching_pleats"),
      desc: t("craft.opRuching"),
      checkLabel: t("craft.checkFront"),
      price: round2(2.2 * mult),
      smv: Math.round(68 * mult),
      svgX: 186, svgY: 220, svgLx: 10, svgLy: 4,
      conditional: true,
    });
  }
  if (garment.lining !== "unlined_sheer") {
    base.push({
      id: "lining",
      zoneLabel: t("v2.lining"),
      desc: t("craft.opLining"),
      checkLabel: t("craft.checkInside"),
      price: round2(3.6 * mult),
      smv: Math.round(110 * mult),
      svgX: 132, svgY: 274, svgLx: 10, svgLy: 4,
      conditional: true,
    });
  }
  const interliningCount = Object.values(spec.feel.interlining).filter(Boolean).length;
  if (interliningCount > 0) {
    base.push({
      id: "interlining",
      zoneLabel: t("v2.interlining"),
      desc: t("craft.opFuse", { count: interliningCount }),
      checkLabel: t("craft.checkFuse"),
      price: round2(0.85 * interliningCount * mult),
      smv: Math.round(28 * interliningCount * mult),
      svgX: 160, svgY: 74, svgLx: 11, svgLy: 4,
      conditional: true,
    });
  }

  return base;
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

  const ops = useMemo(
    () => buildDynamicCraftOps(garment, activeTier, t),
    [activeTier, garment, t],
  );
  const draftTotal = useMemo(
    () => ops.reduce((acc, row) => acc + row.price, 0),
    [ops],
  );
  const totalSmv = useMemo(
    () => ops.reduce((acc, row) => acc + row.smv, 0),
    [ops],
  );

  const catLabel =
    garment.scopeTarget === "dress_only"
      ? t("craft.catDress")
      : spec.measurements.category === "shirt"
        ? t("craft.catShirt")
        : t("craft.catTop");

  return (
    <div
      data-unified-stage="craft"
      className="fixed inset-x-3 top-[106px] bottom-3 z-[35] mx-auto flex max-w-[1280px] flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface)] sm:inset-x-5 sm:top-[122px] sm:bottom-5 lg:grid lg:grid-cols-[1.2fr_420px]"
      style={{ boxShadow: "var(--shadow-float)" }}
    >
      {/* Left: Interactive Garment Technical Schematic (Dress vs Top/Shirt silhouette!) */}
      <div className="relative flex min-h-[220px] flex-none items-center justify-center bg-[var(--bg-canvas)] px-4 pt-3 pb-14 lg:flex-1">
        <span className="pointer-events-none absolute top-3 left-3 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 px-3 py-1 text-[12px] font-semibold text-[var(--ink)]">
          {catLabel} · {t("craft.smvTotal", { sec: totalSmv })}
        </span>
        <svg
          viewBox="0 0 320 380"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-[190px] w-full max-w-[360px] text-[var(--ink)] lg:h-auto lg:max-h-[420px]"
          aria-label={t("craft.title")}
        >
          <path
            d={
              garment.scopeTarget === "dress_only"
                ? "M116 42 L160 56 L204 42 L254 68 L296 202 L262 214 L236 130 L256 350 Q160 364 64 350 L84 130 L58 214 L24 202 L66 68 Z"
                : "M116 42 L160 56 L204 42 L254 68 L296 202 L262 214 L236 130 L232 332 Q160 344 88 332 L84 130 L58 214 L24 202 L66 68 Z"
            }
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
          {ops.map((row) => {
            const active = row.id === activeZoneId;
            return (
              <g
                key={row.id}
                transform={`translate(${row.svgX},${row.svgY})`}
                onClick={() => setActiveZoneId(row.id)}
                className="cursor-pointer"
              >
                <circle
                  r={active ? 7.5 : 6}
                  fill={
                    active
                      ? "var(--accent)"
                      : row.conditional
                        ? "var(--hint)"
                        : "var(--figure-line)"
                  }
                  stroke="#ffffff"
                  strokeWidth="2"
                />
                <text
                  x={row.svgLx}
                  y={row.svgLy}
                  fill="currentColor"
                  fontSize="11"
                  fontWeight={active ? "700" : "500"}
                >
                  {row.zoneLabel}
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

      {/* Right: Dynamic Operations Breakdown + Draft vs Verified Separation */}
      <aside className="flex flex-col gap-3 overflow-y-auto border-t border-[var(--border)] bg-[var(--surface)] p-4 lg:border-t-0 lg:border-l">
        <div className="flex items-center justify-between gap-2">
          <h2 className="atelier-body m-0 font-bold text-[var(--ink)]">
            {t("craft.title")}
          </h2>
          <span className="rounded-full bg-[var(--pass-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--pass)]">
            {t("craft.readOnlyBadge")}
          </span>
        </div>

        {spec.feel.specialCraftAlert ? (
          <div className="rounded-xl border border-[var(--warn)] bg-[var(--warn-soft)] px-3 py-2 text-[12px] font-semibold text-[var(--warn)]">
            {t("craft.specialBanner")}
          </div>
        ) : null}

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
          {ops.map((row) => {
            const active = row.id === activeZoneId;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => setActiveZoneId(row.id)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active
                    ? "var(--hint-soft)"
                    : "var(--bg-canvas)",
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink)]">
                    <span>{row.zoneLabel}</span>
                    {row.conditional ? (
                      <span className="size-1.5 rounded-full bg-[var(--hint)]" />
                    ) : null}
                  </div>
                  <div className="truncate text-[11.5px] text-[var(--ink-muted)]">
                    {row.desc} · {row.smv}s · {row.checkLabel}
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-bold tabular-nums text-[var(--ink)]">
                  ¥{row.price.toFixed(2)}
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
          fullnessRatio: spec.feel.customFullnessVerified ? spec.feel.fullnessRatio : undefined,
          flareExpansionCm: spec.feel.customFullnessVerified ? spec.feel.flareExpansionCm : undefined,
          customFullnessVerified: spec.feel.customFullnessVerified,
          cuffContractionRatio: spec.feel.customCuffVerified ? spec.feel.cuffContractionRatio : undefined,
          customCuffVerified: spec.feel.customCuffVerified,
        },
      ),
    },
  };
}
