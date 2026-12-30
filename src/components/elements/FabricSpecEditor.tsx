import { Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  clampVolumeRatio,
  CUFF_ELASTIC_TIERS,
  flareExpansionForRatio,
  hasCompleteTopology,
  INTERLINING_FIRMNESS,
  INTERLINING_ZONES,
  QUALITY_TIERS,
  TOPOLOGY_OPTIONS,
  TOPSTITCH_OPTIONS,
  VOLUME_RATIO_MAX,
  VOLUME_RATIO_MIN,
  VOLUME_RATIO_STEP,
  VOLUME_TIER_ANCHORS,
  VOLUME_TIERS,
  volumeTierForRatio,
} from "../../../shared/garment-spec.mjs";
import {
  defaultForceForFabric,
  evaluateL4CornerHeights,
  evaluateTensileBranch,
} from "../../../shared/clo3d-cloth-test.mjs";
import { toFabricSelection, type FabricCatalogEntry } from "../../lib/fabricCatalog";
import { buildGarmentFeel, getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n } from "../../lib/i18n";
import {
  isOutsideHintThreshold,
  resolveOptionHintVisual,
  resolveVolumePredictionHint,
} from "../../lib/optionHints";
import { getShirtChestMinimum, refreshShirtTargets } from "../../lib/shirtEase";
import type {
  FabricDrapeCompareReceipt,
  FabricElasticityTier,
  GarmentPackage,
  LocalCheckReceipt,
  LocalCraftSelection,
  NodeHintProps,
  ParametricDialReceipt,
  SloperTryOnAudit,
  TopologyField,
  VolumeTier,
} from "../../lib/types";
import { Fabric3DPreviewPlaceholder } from "./Fabric3DPreviewPlaceholder";
import { PatternAtlas } from "./PatternAtlas";
import { patternReferences } from "../../../shared/pattern-reference.mjs";
import { Local3DCheckCard } from "./Local3DCheckCard";
import { LocalCraftMatrix } from "./LocalCraftMatrix";
import { OptionConfirmedCheck, OptionHintBar, OptionHintProb } from "./OptionHintPrimitives";
import { ParametricDialCard } from "./ParametricDialCard";
import { ResponsiveVolumeSvg } from "./ResponsiveVolumeSvg";
import { StockFabricPicker } from "./StockFabricPicker";

const TOPOLOGY_FIELDS = Object.keys(TOPOLOGY_OPTIONS) as TopologyField[];
const SECTIONS = ["stock", "topology", "local3d", "feel"] as const;
const HINT_THRESHOLDS = [60, 75, 80, 85, 90, 95];
const LININGS = ["full_lined", "half_lined", "unlined_sheer"] as const;
const VOLUMES = ["fitted", "soft_a", "balloon", "full_flare"] as const satisfies readonly (keyof typeof VOLUME_TIERS)[];
const CUFFS = ["loose", "soft_gather", "tight_balloon"] as const satisfies readonly (keyof typeof CUFF_ELASTIC_TIERS)[];

const OPTION_DRAWINGS = {
  separate_collar: "M9 29Q24 39 39 29 M16 10h16v10H16z",
  integrated_collar: "M9 31 17 11h14l8 20 M15 21h18",
  bound_collar: "M8 15Q24 36 40 15 M8 20Q24 41 40 20",
  set_in: "M5 21 14 13h20l9 8-7 12-7-5v12H19V28l-7 5z M14 13l5 15 M34 13l-5 15",
  raglan: "M5 21 18 12h12l13 9-7 12-7-5v12H19V28l-7 5z M18 12l-7 17 M30 12l7 17",
  kimono: "M3 19 17 12h14l14 7-5 16-9-3v8H17v-8l-9 3z",
  sleeveless_cutout: "M16 12h5q3 8 6 0h5q-2 10 4 15l-4 13H16l-4-13q6-5 4-15z M16 16l-4 5 M32 16l4 5",
  no_dart: "M12 13h24v26H12z",
  bust_waist_dart: "M12 13h24v26H12z M12 24l11 3-11 3m12 9v-8",
  underbust_seam: "M12 13h24v26H12z M12 26h24",
  princess_seam: "M12 13h24v26H12z M20 13q-5 11-2 26m10-26q5 11 2 26",
  single_fabric: "M9 13h30v26H9z",
  spliced_panels: "M6 13h15v26H6z M27 13h15v26H27z M31 18l7 7m-7 2 7 7",
  single_fold: "M8 21h32v7H8z M13 33h22",
  binding: "M10 20h28q6 0 6 5t-6 5H10q-6 0-6-5t6-5z",
  facing_rib: "M8 18h32v14H8z M14 20v10m7-10v10m7-10v10m6-10v10",
  loose: "M12 13h24v24H12z",
  soft_gather: "M10 13h28l-7 24H17z M17 30q7 4 14 0",
  tight_balloon: "M9 13h30q7 16-8 24H17Q2 29 9 13z M17 31q7 4 14 0",
  basic: "M10 24h28 M12 19l4 10 4-10 4 10 4-10 4 10 4-10",
  standard: "M10 19h28 M10 27h28 M13 31h4m5 0h4m5 0h4",
  premium: "M10 16h28 M10 24h28 M10 32h28 M13 20h4m5 0h4m5 0h4 M13 28h4m5 0h4m5 0h4",
  hidden: "M10 14h28v20H10z M24 14v20",
  single: "M10 14h28v20H10z M24 14v20 M28 17v3m0 4v3m0 4v2",
  double: "M10 14h28v20H10z M24 14v20 M20 17v3m0 4v3m0 4v2 M28 17v3m0 4v3m0 4v2",
} as const;

function OptionDrawing({ option }: { option: keyof typeof OPTION_DRAWINGS }) {
  return (
    <svg viewBox="0 0 48 48" className="spec-option-drawing" aria-hidden="true">
      <path d={OPTION_DRAWINGS[option]} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface FabricSpecEditorProps extends NodeHintProps {
  garment: GarmentPackage;
  onChange: (patch: Partial<GarmentPackage>, label: string) => void;
}

export function FabricSpecEditor({
  garment,
  optionHints,
  showHints = true,
  onChange,
}: FabricSpecEditorProps) {
  const { t, locale } = useI18n();
  const spec = getGarmentSpec(garment);
  const { fabric, topology, feel } = spec;
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("stock");
  const [stockTierFilter, setStockTierFilter] = useState<FabricElasticityTier | "all">("all");
  const [externalLocal3dZone, setExternalLocal3dZone] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(95);
  const [showFolded, setShowFolded] = useState(false);
  const [activeOption, setActiveOption] = useState<string | null>(null);
  const [editingOrder, setEditingOrder] = useState<TopologyField[] | null>(null);
  const [weftInput, setWeftInput] = useState("15");
  const [warpInput, setWarpInput] = useState("5");
  const [forceInput, setForceInput] = useState(() => defaultForceForFabric(fabric));
  const [realCornerInput, setRealCornerInput] = useState(() =>
    fabric?.clothTestReceipt?.l4Drape?.realCornerCm != null
      ? String(fabric.clothTestReceipt.l4Drape.realCornerCm)
      : "",
  );
  const [realFoldsInput, setRealFoldsInput] = useState(() =>
    fabric?.clothTestReceipt?.l4Drape?.realFolds != null
      ? String(fabric.clothTestReceipt.l4Drape.realFolds)
      : "",
  );
  const [liveL4, setLiveL4] = useState<{
    cornerHeightsCm: [number, number, number, number];
    digitalFolds: number;
  }>({ cornerHeightsCm: [12, 12, 12, 12], digitalFolds: 4 });
  const [liveTryOn, setLiveTryOn] = useState<SloperTryOnAudit | null>(null);
  const [retestOpen, setRetestOpen] = useState(false);
  const [inspectedRigs, setInspectedRigs] = useState<string[]>([]);
  const [inspectedViews, setInspectedViews] = useState<string[]>([]);
  const [inspectedGrains, setInspectedGrains] = useState<string[]>([]);

  useEffect(() => {
    setForceInput(
      fabric?.clothTestReceipt
        ? String(fabric.clothTestReceipt.forceAt1mmKgf)
        : defaultForceForFabric(fabric),
    );
    setRetestOpen(false);
    setInspectedRigs([]);
    setInspectedViews([]);
    setInspectedGrains([]);
  }, [fabric?.skuId]);

  const branchEval = evaluateTensileBranch(forceInput);
  const l4Eval = evaluateL4CornerHeights({
    digitalCornersCm: liveL4.cornerHeightsCm,
    realCornerCm: realCornerInput,
    realFolds: realFoldsInput,
    digitalFolds: liveL4.digitalFolds,
  });
  const hasValidStretchNums =
    weftInput.trim() !== "" &&
    warpInput.trim() !== "" &&
    Number.isFinite(Number(weftInput)) &&
    Number.isFinite(Number(warpInput)) &&
    Number(weftInput) >= 0 &&
    Number(warpInput) >= 0;
  const canApplyClothTest = branchEval.status === "ok" && hasValidStretchNums;
  const needsStretchGate = Boolean(
    fabric &&
      (retestOpen ||
        fabric.physics.weftStretchPct === null ||
        fabric.physics.warpStretchPct === null ||
        (fabric.company?.risk?.length ?? 0) > 0),
  );
  const handleTestInspect = (event: { kind: "rig" | "view" | "grain"; value: string }) => {
    if (event.kind === "rig") {
      setInspectedRigs((prev) => (prev.includes(event.value) ? prev : [...prev, event.value]));
    } else if (event.kind === "view") {
      setInspectedViews((prev) => (prev.includes(event.value) ? prev : [...prev, event.value]));
    } else {
      setInspectedGrains((prev) => (prev.includes(event.value) ? prev : [...prev, event.value]));
    }
  };
  const hintFor = (field: TopologyField) => optionHints?.[`topology_${field}`];
  const hasTopologyHints = showHints && TOPOLOGY_FIELDS.some((field) => hintFor(field));
  const priority = (field: TopologyField) => {
    if (topology[field]) return 2;
    const hint = hintFor(field);
    return hasTopologyHints && hint?.status !== "abstain" ? hint?.maxProbability ?? 1 : 1;
  };
  const order = editingOrder ?? [...TOPOLOGY_FIELDS].sort((a, b) => priority(a) - priority(b));
  const isFolded = (field: TopologyField, option: string) => {
    const hint = hintFor(field);
    if (!hasTopologyHints || !hint || hint.status === "abstain" || topology[field] === option) return false;
    const probability = (hint.distribution ?? hint.top).find((entry) => entry.value === option)?.probability;
    return probability !== undefined && isOutsideHintThreshold(probability, threshold / 100);
  };
  const foldedCount = TOPOLOGY_FIELDS.reduce((count, field) =>
    count + TOPOLOGY_OPTIONS[field].filter((option) => isFolded(field, option)).length, 0);

  function chooseFabric(entry: FabricCatalogEntry): number | null {
    const nextFabric = toFabricSelection(entry);
    const measurements = spec.measurements;
    if (measurements.locked && (measurements.category === "shirt" ||
        (measurements.category === undefined && measurements.shirtFitTier)) &&
        measurements.baseSize && measurements.pom.chest != null) {
      const minimum = getShirtChestMinimum(measurements.baseSize, nextFabric);
      if (measurements.pom.chest < minimum) {
        return minimum;
      }
    }
    const { warpStretchPct, weftStretchPct, gsm } = entry.physics;
    const stretchLevel = warpStretchPct === null && weftStretchPct === null
      ? undefined
      : Math.max(warpStretchPct ?? 0, weftStretchPct ?? 0);
    onChange({
      garmentSpec: {
        ...spec,
        fabric: nextFabric,
        measurements: refreshShirtTargets(measurements, nextFabric, garment.sleeveStyle),
      },
      fabric: entry.fabricClass,
      fabricConfirmed: true,
      gsmWeight: gsm,
      stretchLevel,
    }, t("fabric.triggerSelect", { label: entry.name[locale] }));
    return null;
  }

  function setFeel(next: Partial<Pick<typeof feel, "volumeTier" | "cuffElasticTier" | "interlining" | "qualityTier" | "topstitch" | "interliningFirmness" | "specialCraftAlert">>) {
    const merged = { ...feel, ...next };
    const preserveCustomFullness = next.volumeTier === undefined && feel.customFullnessVerified === true;
    const preserveCustomCuff = next.cuffElasticTier === undefined && feel.customCuffVerified === true;
    onChange({
      garmentSpec: {
        ...spec,
        feel: buildGarmentFeel(merged.volumeTier, merged.cuffElasticTier, merged.interlining, {
          qualityTier: merged.qualityTier,
          topstitch: merged.topstitch,
          interliningFirmness: merged.interliningFirmness,
          specialCraftAlert: merged.specialCraftAlert,
          ...(preserveCustomFullness
            ? {
                fullnessRatio: feel.fullnessRatio,
                flareExpansionCm: feel.flareExpansionCm,
                customFullnessVerified: true,
              }
            : {}),
          ...(preserveCustomCuff
            ? {
                cuffContractionRatio: feel.cuffContractionRatio,
                customCuffVerified: true,
              }
            : {}),
        }),
      },
    }, t("v2.section.feel"));
  }

  function setContinuousVolume(rawRatio: number) {
    const ratio = clampVolumeRatio(rawRatio);
    const derivedTier = volumeTierForRatio(ratio) as VolumeTier;
    const flareExpansionCm = flareExpansionForRatio(ratio);
    const preserveCustomCuff = feel.customCuffVerified === true;
    onChange({
      garmentSpec: {
        ...spec,
        feel: buildGarmentFeel(derivedTier, feel.cuffElasticTier, feel.interlining, {
          qualityTier: feel.qualityTier,
          topstitch: feel.topstitch,
          interliningFirmness: feel.interliningFirmness,
          specialCraftAlert: feel.specialCraftAlert,
          fullnessRatio: ratio,
          flareExpansionCm,
          customFullnessVerified: true,
          ...(preserveCustomCuff
            ? {
                cuffContractionRatio: feel.cuffContractionRatio,
                customCuffVerified: true,
              }
            : {}),
        }),
      },
    }, `${t("v2.volume")} ${ratio.toFixed(2)}×`);
  }

  const volumeRatio = clampVolumeRatio(
    Number.isFinite(feel.fullnessRatio)
      ? feel.fullnessRatio
      : VOLUME_TIER_ANCHORS[feel.volumeTier] ?? VOLUME_RATIO_MIN,
  );
  const volumeRatioPct =
    ((volumeRatio - VOLUME_RATIO_MIN) / (VOLUME_RATIO_MAX - VOLUME_RATIO_MIN)) * 100;
  const volumePrediction = useMemo(
    () => resolveVolumePredictionHint(optionHints?.feel_volume, garment, showHints),
    [optionHints?.feel_volume, garment, showHints],
  );
  const predictedRatio = volumePrediction.predictedRatio;
  const predictedRatioPct =
    predictedRatio !== null
      ? ((predictedRatio - VOLUME_RATIO_MIN) / (VOLUME_RATIO_MAX - VOLUME_RATIO_MIN)) * 100
      : null;
  const activeVolumeTier = volumeTierForRatio(volumeRatio) as VolumeTier;
  const isVolumeMatched =
    feel.customFullnessVerified === true &&
    predictedRatio !== null &&
    Math.abs(volumeRatio - predictedRatio) <= 0.05;

  function handleLockLocalCheck(receipt: LocalCheckReceipt) {
    const existing = spec.localChecks ?? [];
    const nextChecks = [...existing.filter((item) => item.zone !== receipt.zone), receipt];
    const nextFeel = { ...feel };
    if (receipt.zone === "elastic-cuff") {
      const contraction = Number(Math.max(0.45, Math.min(1.0, 1 / Math.max(1, receipt.ratio))).toFixed(2));
      nextFeel.cuffContractionRatio = contraction;
      nextFeel.cuffElasticTier = contraction <= 0.76 ? "tight_balloon" : contraction <= 0.92 ? "soft_gather" : "loose";
      nextFeel.customCuffVerified = true;
    } else {
      nextFeel.fullnessRatio = Number(receipt.ratio.toFixed(2));
      nextFeel.volumeTier = volumeTierForRatio(receipt.ratio) as typeof feel.volumeTier;
      nextFeel.flareExpansionCm = Math.round(Math.max(0, (receipt.ratio - 1) * 24));
      nextFeel.customFullnessVerified = true;
    }
    onChange({
      garmentSpec: {
        ...spec,
        feel: nextFeel,
        localChecks: nextChecks,
      },
    }, `${t("v2.section.local3d")} ${receipt.ratio.toFixed(1)}×`);
  }

  function handleRemoveLocalCheck(zone: string) {
    const nextChecks = (spec.localChecks ?? []).filter((item) => item.zone !== zone);
    onChange({
      garmentSpec: {
        ...spec,
        localChecks: nextChecks,
      },
    }, t("v2.section.local3d"));
  }

  function handleSaveParametricDial(receipt: ParametricDialReceipt) {
    const existing = spec.parametricDials ?? [];
    const nextDials = [...existing.filter((item) => item.styleId !== receipt.styleId), receipt];
    onChange({
      garmentSpec: {
        ...spec,
        parametricDials: nextDials,
      },
    }, `${receipt.label} ${receipt.valueCm} cm`);
  }

  function handleRemoveParametricDial(styleId: string) {
    const nextDials = (spec.parametricDials ?? []).filter((item) => item.styleId !== styleId);
    onChange({
      garmentSpec: {
        ...spec,
        parametricDials: nextDials,
      },
    }, t("v2.section.feel"));
  }

  function handleUpdateLocalCrafts(nextCrafts: LocalCraftSelection[]) {
    onChange({
      garmentSpec: {
        ...spec,
        localCrafts: nextCrafts,
      },
    }, t("v2.section.local3d"));
  }

  function handleSelectMultiDrape(_presetId: string, receipt: FabricDrapeCompareReceipt) {
    onChange({
      garmentSpec: {
        ...spec,
        fabricDrapeCompare: receipt,
      },
    }, t("v2.preview.rig.multiDrape"));
  }

  const lockedChecks = spec.localChecks ?? [];
  const hasLockedFullness = lockedChecks.some((check) =>
    check.status === "confirmed" && check.zone !== "elastic-cuff" && check.ratio === feel.fullnessRatio,
  );
  const activeFabricTier: FabricElasticityTier = fabric?.elasticityTier ?? "none";
  const hasInterlining = INTERLINING_ZONES.some((zone) => feel.interlining[zone]);
  const currentQualityTier = feel.qualityTier ?? "standard";
  const currentTopstitch = feel.topstitch ?? "hidden";
  const currentFirmness = feel.interliningFirmness ?? "medium";
  const currentSpecialCraft = feel.specialCraftAlert === true;

  return (
    <>
      <Fabric3DPreviewPlaceholder
        selected={Boolean(fabric)}
        volumeTier={feel.volumeTier}
        fabric={fabric}
        feel={feel}
        fabricClass={garment.fabric}
        garment={garment}
        l4Ref={{ realCornerCm: realCornerInput, realFolds: realFoldsInput }}
        onTestInspect={handleTestInspect}
        onL4Metrics={setLiveL4}
        onTryOnReport={setLiveTryOn}
        onSelectStretchTier={(tier) => {
          setStockTierFilter(tier);
          setSection("stock");
        }}
        onSelectMultiDrape={handleSelectMultiDrape}
      />
      <div className="fabric-spec-controls">
        <div className="spec-section-bar" role="group" aria-label={t("v2.sections")}>
          {SECTIONS.map((id) => (
            <button key={id} type="button" aria-pressed={section === id} data-spec-section={id} onClick={() => setSection(id)}>
              {t(`v2.section.${id}`)}
              {id === "topology" && !hasCompleteTopology(topology) ? <span className="spec-required-dot" aria-hidden="true" /> : null}
              {id === "local3d" && lockedChecks.length > 0 ? (
                <span className="ml-1 inline-flex items-center rounded-full bg-[var(--pass-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pass)]">
                  {lockedChecks.length}
                </span>
              ) : null}
            </button>
          ))}
          {fabric ? <span className="spec-route-chip">{t(`v2.route.${fabric.prototypeRoute}`)}</span> : null}
        </div>

        <PatternAtlas
          key={garment.id}
          entries={patternReferences(spec)}
          onChange={(entries) => onChange({ garmentSpec: { ...spec, patternReferences: entries } }, t("atlas.open"))}
        />
        <div key={section} className="spec-editor-panel" data-scrollable="true"
          onFocusCapture={() => { if (section === "topology") setEditingOrder((value) => value ?? order); }}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setEditingOrder(null);
              setActiveOption(null);
            }
          }}>
          {section === "stock" ? (
            <>
              {needsStretchGate && fabric ? (
                <div
                  data-stretch-gate="true"
                  data-cloth-test-branch={branchEval.branch ?? branchEval.status}
                  className="mb-2.5 flex flex-col gap-2 rounded-xl border border-[var(--warn)] bg-[var(--warn-soft)] p-2.5 text-[12px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-[var(--warn)]">
                      {t("fabric.stretchGateTitle")}
                    </span>
                    <div className="flex flex-wrap items-center gap-1 text-[11px]">
                      <span
                        data-check-done={inspectedRigs.length > 0 ? "true" : "false"}
                        className="rounded-full border px-2 py-0.5 font-semibold"
                        style={{
                          borderColor: inspectedRigs.length > 0 ? "var(--pass)" : "var(--border)",
                          backgroundColor: inspectedRigs.length > 0 ? "var(--pass-soft)" : "var(--surface)",
                          color: inspectedRigs.length > 0 ? "var(--pass)" : "var(--ink-muted)",
                        }}
                      >
                        {inspectedRigs.length > 0 ? "✓ " : ""}
                        {t("fabric.stretchCheckDrape")}
                      </span>
                      <span
                        data-check-done={inspectedGrains.includes("45°") ? "true" : "false"}
                        className="rounded-full border px-2 py-0.5 font-semibold"
                        style={{
                          borderColor: inspectedGrains.includes("45°") ? "var(--pass)" : "var(--border)",
                          backgroundColor: inspectedGrains.includes("45°") ? "var(--pass-soft)" : "var(--surface)",
                          color: inspectedGrains.includes("45°") ? "var(--pass)" : "var(--ink-muted)",
                        }}
                      >
                        {inspectedGrains.includes("45°") ? "✓ " : ""}
                        {t("fabric.stretchCheckBias")}
                      </span>
                      <span
                        data-check-done={inspectedViews.includes("strain") ? "true" : "false"}
                        className="rounded-full border px-2 py-0.5 font-semibold"
                        style={{
                          borderColor: inspectedViews.includes("strain") ? "var(--pass)" : "var(--border)",
                          backgroundColor: inspectedViews.includes("strain") ? "var(--pass-soft)" : "var(--surface)",
                          color: inspectedViews.includes("strain") ? "var(--pass)" : "var(--ink-muted)",
                        }}
                      >
                        {inspectedViews.includes("strain") ? "✓ " : ""}
                        {t("fabric.stretchCheckStrain")}
                      </span>
                      <span
                        data-check-done={inspectedRigs.includes("tryon") ? "true" : "false"}
                        className="rounded-full border px-2 py-0.5 font-semibold"
                        style={{
                          borderColor: inspectedRigs.includes("tryon") ? "var(--pass)" : "var(--border)",
                          backgroundColor: inspectedRigs.includes("tryon") ? "var(--pass-soft)" : "var(--surface)",
                          color: inspectedRigs.includes("tryon") ? "var(--pass)" : "var(--ink-muted)",
                        }}
                      >
                        {inspectedRigs.includes("tryon") ? "✓ " : ""}
                        {t("fabric.stretchCheckTryOn")}
                      </span>
                    </div>
                  </div>
                  <div className="text-[var(--ink)]">
                    {t("fabric.stretchGateBody")}
                  </div>
                  <div
                    data-tensile-verdict={branchEval.branch ?? "review"}
                    className="rounded-lg border px-2 py-1 text-[11.5px] font-semibold"
                    style={{
                      borderColor: branchEval.status === "ok" ? "var(--pass)" : "var(--warn)",
                      backgroundColor: branchEval.status === "ok" ? "var(--pass-soft)" : "var(--surface)",
                      color: branchEval.status === "ok" ? "var(--pass)" : "var(--warn)",
                    }}
                  >
                    {branchEval.branch === "step_10mm"
                      ? t("fabric.stretchBranch10mm")
                      : branchEval.branch === "step_1mm"
                        ? t("fabric.stretchBranch1mm")
                        : t("fabric.stretchBranchReview")}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ink)]">
                      <span>{t("fabric.stretchForce")}</span>
                      <input
                        type="number"
                        step="0.005"
                        min={0}
                        max={10}
                        value={forceInput}
                        onChange={(e) => setForceInput(e.target.value)}
                        className="w-[74px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[16px] font-semibold text-[var(--ink)] sm:text-[13px]"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ink)]">
                      <span>{t("fabric.stretchWeft")}</span>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={weftInput}
                        onChange={(e) => setWeftInput(e.target.value)}
                        className="w-16 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[16px] font-semibold text-[var(--ink)] sm:text-[13px]"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ink)]">
                      <span>{t("fabric.stretchWarp")}</span>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={warpInput}
                        onChange={(e) => setWarpInput(e.target.value)}
                        className="w-16 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[16px] font-semibold text-[var(--ink)] sm:text-[13px]"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ink)]">
                      <span>{t("fabric.l4RealCorner")}</span>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={60}
                        placeholder={liveL4.cornerHeightsCm[0].toFixed(1)}
                        data-l4-real-corner="true"
                        value={realCornerInput}
                        onChange={(e) => setRealCornerInput(e.target.value)}
                        className="w-[68px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[16px] font-semibold text-[var(--ink)] sm:text-[13px]"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ink)]">
                      <span>{t("fabric.l4RealFolds")}</span>
                      <input
                        type="number"
                        step="1"
                        min={1}
                        max={24}
                        placeholder={String(liveL4.digitalFolds)}
                        data-l4-real-folds="true"
                        value={realFoldsInput}
                        onChange={(e) => setRealFoldsInput(e.target.value)}
                        className="w-14 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[16px] font-semibold text-[var(--ink)] sm:text-[13px]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={!canApplyClothTest}
                      onClick={() => {
                        if (!canApplyClothTest || (branchEval.branch !== "step_10mm" && branchEval.branch !== "step_1mm")) {
                          return;
                        }
                        const weft = Math.max(0, Math.min(120, Number(weftInput) || 0));
                        const warp = Math.max(0, Math.min(120, Number(warpInput) || 0));
                        const branchText =
                          branchEval.branch === "step_10mm"
                            ? t("fabric.stretchBranch10mm")
                            : t("fabric.stretchBranch1mm");
                        const parsedCorner =
                          realCornerInput.trim() !== "" && Number.isFinite(Number(realCornerInput))
                            ? Number(realCornerInput)
                            : null;
                        const parsedFolds =
                          realFoldsInput.trim() !== "" && Number.isFinite(Number(realFoldsInput))
                            ? Number(realFoldsInput)
                            : null;
                        const updatedFabric = {
                          ...fabric,
                          physics: {
                            ...fabric.physics,
                            weftStretchPct: weft,
                            warpStretchPct: warp,
                          },
                          company: fabric.company
                            ? { ...fabric.company, risk: [] }
                            : fabric.company,
                          clothTestReceipt: {
                            forceAt1mmKgf: branchEval.forceKgf ?? 0,
                            tensileBranch: (branchEval.branch === "step_1mm" ? "step_1mm" : "step_10mm") as "step_10mm" | "step_1mm",
                            inspectedRigs: [...inspectedRigs],
                            inspectedViews: [...inspectedViews],
                            inspectedGrains: [...inspectedGrains],
                            weftStretchPct: weft,
                            warpStretchPct: warp,
                            l4Drape:
                              parsedCorner !== null || parsedFolds !== null
                                ? {
                                    cornerHeightsCm: liveL4.cornerHeightsCm,
                                    realCornerCm: parsedCorner,
                                    maxCornerDiffCm: l4Eval.maxCornerDiffCm,
                                    realFolds: parsedFolds,
                                    digitalFolds: liveL4.digitalFolds,
                                    status: l4Eval.status as "pass" | "fail" | "review",
                                  }
                                : undefined,
                            sloperTryOn:
                              inspectedRigs.includes("tryon") && liveTryOn
                                ? liveTryOn
                                : undefined,
                            verifiedAt: new Date().toISOString(),
                          },
                        };
                        setRetestOpen(false);
                        onChange(
                          {
                            garmentSpec: { ...spec, fabric: updatedFabric },
                            stretchLevel: Math.max(weft, warp),
                          },
                          t("fabric.stretchSaved", { branch: branchText, weft, warp }),
                        );
                      }}
                      className="cursor-pointer rounded-full bg-[var(--ink)] px-3 py-1 text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {t("fabric.stretchApply")}
                    </button>
                  </div>
                </div>
              ) : fabric?.clothTestReceipt ? (
                <div
                  data-cloth-test-verified="true"
                  className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--pass)] bg-[var(--pass-soft)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--pass)]"
                >
                  <span className="truncate">
                    ✓{" "}
                    {t("fabric.stretchVerified", {
                      branch:
                        fabric.clothTestReceipt.tensileBranch === "step_10mm"
                          ? "10 mm"
                          : "1 mm",
                      weft: fabric.clothTestReceipt.weftStretchPct,
                      warp: fabric.clothTestReceipt.warpStretchPct,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRetestOpen(true)}
                    className="shrink-0 cursor-pointer underline"
                  >
                    {t("fabric.stretchRetest")}
                  </button>
                </div>
              ) : null}
              <StockFabricPicker
                selected={fabric}
                choose={chooseFabric}
                tierFilter={stockTierFilter}
                onTierFilterChange={setStockTierFilter}
              />
            </>
          ) : section === "topology" ? (
            <>
              {hasTopologyHints ? (
                <div className="spec-hint-controls">
                  <label className="spec-threshold">{t("v2.hint.threshold")}
                    <select value={threshold} onChange={(event) => setThreshold(Number(event.target.value))}>
                      {HINT_THRESHOLDS.map((pct) => <option value={pct} key={pct}>{pct}%</option>)}
                    </select>
                  </label>
                  {foldedCount > 0 ? (
                    <button type="button" className="spec-text-button" aria-expanded={showFolded}
                      onClick={() => setShowFolded((value) => !value)}>
                      {showFolded ? t("v2.hint.fold") : t("v2.hint.expand", { count: foldedCount })}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {order.map((field) => {
                const choice = topology[field];
                const hint = hintFor(field);
                return (
                  <fieldset key={field} className="spec-option-group">
                    <legend>
                      {t(`v2.topologyField.${field}`)}
                      {showHints && !choice && hint?.status === "abstain" ? (
                        <span className="spec-quiet"> · {t(hint.reasonCode === "missing_back" ? "v2.hint.missingBack" : "v2.hint.manual")}</span>
                      ) : null}
                    </legend>
                    <div className="spec-option-grid">
                      {TOPOLOGY_OPTIONS[field].map((option) => {
                        const selected = choice === option;
                        const label = t(`v2.topology.${option}`);
                        const optionId = field + ":" + option;
                        const hidden = !showFolded && activeOption !== optionId && isFolded(field, option);
                        const visual = resolveOptionHintVisual(hint, option, choice, showHints && !choice, false, threshold / 100);
                        return (
                          <button key={option} type="button" hidden={hidden} aria-pressed={selected} data-selected={selected}
                            data-hint={visual.dataHint} className="luna-opt spec-option"
                            onFocus={() => setActiveOption(optionId)} onBlur={() => setActiveOption(null)}
                            onClick={() => onChange({
                              garmentSpec: { ...spec, topology: { ...topology, [field]: option } },
                            }, label)}>
                            {selected ? <OptionConfirmedCheck /> : null}
                            <OptionDrawing option={option} />
                            <span>{label}</span>
                            <OptionHintProb visual={visual} />
                            <OptionHintBar barWidthPct={visual.barWidthPct} />
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </>
          ) : section === "local3d" ? (
            <>
              <Local3DCheckCard
                garment={garment}
                fabricTier={activeFabricTier}
                lockedChecks={lockedChecks}
                externalZone={externalLocal3dZone}
                onLockCheck={handleLockLocalCheck}
                onRemoveCheck={handleRemoveLocalCheck}
              />
              <LocalCraftMatrix
                garment={garment}
                selections={spec.localCrafts ?? []}
                onChange={handleUpdateLocalCrafts}
                onLaunchLocal3D={(zone) => setExternalLocal3dZone(zone)}
              />
            </>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px]">
                <span className="font-medium text-[var(--ink)]">
                  {hasLockedFullness
                    ? t("v2.local3d.feelLocked", { ratio: feel.fullnessRatio.toFixed(1) })
                    : t("v2.local3d.feelPrompt")}
                </span>
                <button
                  type="button"
                  onClick={() => setSection("local3d")}
                  className="shrink-0 cursor-pointer font-semibold text-[var(--accent)] hover:underline"
                >
                  {t("v2.local3d.openCta")}
                </button>
              </div>
              <fieldset className="spec-option-group">
                <legend>{t("v2.qualityTier")}</legend>
                <div className="spec-option-grid">
                  {QUALITY_TIERS.map((tier) => (
                    <button key={tier} type="button" aria-pressed={currentQualityTier === tier}
                      data-selected={currentQualityTier === tier} className="luna-opt spec-option"
                      onClick={() => setFeel({ qualityTier: tier })}>
                      <OptionDrawing option={tier} />{t(`v2.qualityTier.${tier}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="spec-option-group">
                <legend>{t("v2.topstitch")}</legend>
                <div className="spec-option-grid">
                  {TOPSTITCH_OPTIONS.map((stitch) => (
                    <button key={stitch} type="button" aria-pressed={currentTopstitch === stitch}
                      data-selected={currentTopstitch === stitch} className="luna-opt spec-option"
                      onClick={() => setFeel({ topstitch: stitch })}>
                      <OptionDrawing option={stitch} />{t(`v2.topstitch.${stitch}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset
                className="spec-option-group spec-volume-card"
                data-volume-control="true"
                data-volume-ratio={volumeRatio.toFixed(2)}
                data-volume-predicted={predictedRatio !== null ? predictedRatio.toFixed(2) : undefined}
                data-volume-hint-status={volumePrediction.status}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="spec-volume-head">
                  <legend className="spec-volume-legend">
                    <span>{t("v2.volume")}</span>
                    <span className="spec-volume-tier-tag">{t(`v2.volume.${activeVolumeTier}`)}</span>
                    {showHints && !feel.customFullnessVerified && volumePrediction.status === "abstain" ? (
                      <span className="spec-quiet"> · {t("v2.hint.manual")}</span>
                    ) : null}
                  </legend>
                  <span
                    className={`spec-volume-readout tabular-nums${feel.customFullnessVerified ? " is-confirmed" : ""}`}
                    data-volume-confirmed={feel.customFullnessVerified ? "true" : "false"}
                  >
                    {feel.customFullnessVerified ? (
                      <Check size={11} strokeWidth={3} aria-hidden="true" />
                    ) : null}
                    <span>{volumeRatio.toFixed(2)}×</span>
                  </span>
                </div>

                <div className="spec-volume-stage">
                  <ResponsiveVolumeSvg
                    ratio={volumeRatio}
                    predictedRatio={predictedRatio}
                    confirmed={feel.customFullnessVerified === true}
                  />
                  {predictedRatio !== null && volumePrediction.probText ? (
                    <button
                      type="button"
                      className={`spec-volume-hint-pill tabular-nums${isVolumeMatched ? " is-matched" : ""}`}
                      data-volume-hint-badge="true"
                      title={t("v2.volume.adoptHint", { ratio: predictedRatio.toFixed(2) })}
                      onClick={() => setContinuousVolume(predictedRatio)}
                    >
                      {!isVolumeMatched ? (
                        <span className="luna-hint-diamond" aria-hidden="true" />
                      ) : null}
                      <span>{volumePrediction.probText}</span>
                    </button>
                  ) : null}
                </div>

                <div className="spec-volume-slider-block">
                  <div className="spec-volume-track-wrap">
                    <div className="spec-volume-track-rail" aria-hidden="true">
                      <span
                        className="spec-volume-track-fill"
                        style={{ width: `${volumeRatioPct}%` }}
                      />
                    </div>
                    {predictedRatio !== null && predictedRatioPct !== null ? (
                      <button
                        type="button"
                        className={`spec-volume-hint-pin${isVolumeMatched ? " is-matched" : ""}`}
                        data-volume-hint-marker="true"
                        style={{ left: `${predictedRatioPct}%` }}
                        aria-label={t("v2.volume.adoptHint", { ratio: predictedRatio.toFixed(2) })}
                        title={t("v2.volume.adoptHint", { ratio: predictedRatio.toFixed(2) })}
                        onClick={() => setContinuousVolume(predictedRatio)}
                      >
                        <span className="spec-volume-hint-diamond" aria-hidden="true" />
                      </button>
                    ) : null}
                    <input
                      type="range"
                      className="spec-volume-range"
                      data-volume-slider="true"
                      aria-label={t("v2.volume.sliderAria")}
                      min={VOLUME_RATIO_MIN}
                      max={VOLUME_RATIO_MAX}
                      step={VOLUME_RATIO_STEP}
                      value={volumeRatio}
                      onChange={(event) => setContinuousVolume(Number(event.target.value))}
                    />
                  </div>

                  <div className="spec-volume-anchors" role="group" aria-label={t("v2.volume")}>
                    {VOLUMES.map((tier) => {
                      const anchorRatio = VOLUME_TIER_ANCHORS[tier];
                      const isNear = Math.abs(volumeRatio - anchorRatio) <= 0.05;
                      const isHinted =
                        !feel.customFullnessVerified && volumePrediction.predictedTier === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          className={`spec-volume-anchor${isNear ? " is-active" : ""}${isHinted ? " is-hinted" : ""}`}
                          data-volume-anchor={tier}
                          aria-pressed={isNear}
                          onClick={() => setContinuousVolume(anchorRatio)}
                        >
                          <span>{t(`v2.volume.${tier}`)}</span>
                          <span className="spec-volume-anchor-num tabular-nums">
                            {anchorRatio.toFixed(1)}×
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </fieldset>
              <ParametricDialCard
                garment={garment}
                fabricTier={activeFabricTier}
                savedDials={spec.parametricDials ?? []}
                onSaveDial={handleSaveParametricDial}
                onRemoveDial={handleRemoveParametricDial}
              />
              <fieldset className="spec-option-group">
                <legend>{t("v2.cuff")}</legend>
                <div className="spec-option-grid">
                  {CUFFS.map((tier) => (
                    <button key={tier} type="button" aria-pressed={feel.cuffElasticTier === tier}
                      data-selected={feel.cuffElasticTier === tier} className="luna-opt spec-option"
                      onClick={() => setFeel({ cuffElasticTier: tier })}>
                      <OptionDrawing option={tier} />{t(`v2.cuff.${tier}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="spec-option-group">
                <legend>{t("v2.interlining")}</legend>
                <div className="spec-option-grid">
                  {INTERLINING_ZONES.map((zone) => (
                    <label className="spec-interlining" key={zone}>
                      <input type="checkbox" checked={feel.interlining[zone]}
                        onChange={(event) => setFeel({ interlining: { ...feel.interlining, [zone]: event.target.checked } })} />
                      {t(`v2.interlining.${zone}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              {hasInterlining ? (
                <label className="spec-threshold">{t("v2.interliningFirmness")}
                  <select value={currentFirmness} onChange={(event) => setFeel({
                    interliningFirmness: event.target.value as NonNullable<typeof feel.interliningFirmness>,
                  })}>
                    {INTERLINING_FIRMNESS.map((firmness) => (
                      <option value={firmness} key={firmness}>{t(`v2.interliningFirmness.${firmness}`)}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="spec-threshold">{t("v2.lining")}
                <select value={garment.lining} onChange={(event) => onChange({
                  lining: event.target.value as GarmentPackage["lining"],
                }, t("fabric.triggerLining"))}>
                  {LININGS.map((lining) => <option value={lining} key={lining}>{t(`fabric.lining.${lining}`)}</option>)}
                </select>
              </label>
              <label className="spec-interlining">
                <input type="checkbox" checked={currentSpecialCraft}
                  onChange={(event) => setFeel({ specialCraftAlert: event.target.checked })} />
                {t("v2.specialCraftAlert")}
              </label>
              {currentSpecialCraft ? (
                <span className="spec-warning" role="status">{t("v2.specialCraftNotice")}</span>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}
