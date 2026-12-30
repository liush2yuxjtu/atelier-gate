import { Check, Minus, PauseCircle, PlayCircle, Plus, Sparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n } from "../../lib/i18n";
import { evaluateAtelierGateRedZoneReport } from "../../lib/liteViewer3d";
import type { FixedPresetKind, GarmentPackage, PomKey } from "../../lib/types";
import { GarmentMeasureDrawing } from "../elements/GarmentMeasureDrawing";

export type WorkspaceAct = "clarify" | "fit3d";

type FitRouteTarget = "pattern" | "sew" | "fabric" | "pass";

const BASE_BUST_CM = 93.35;
const BASE_WAIST_CM = 73.66;
const BASE_HIP_CM = 100.33;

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
