import { Lock, Unlock } from "lucide-react";
import { useId, useState } from "react";
import {
  BASE_SIZES, getTeeFitTier, hasCompletePom, isTeeReferenceSize, LEGACY_POM_KEYS,
  MEASUREMENT_CATEGORIES, MEASUREMENT_SOURCES, POM_KEYS, TEE_CHEST_BANDS,
} from "../../../shared/garment-spec.mjs";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n, type MessageKey } from "../../lib/i18n";
import {
  buildShirtTargets, getShirtArmholeDepth, getShirtChestEase, getShirtChestMinimum, SHIRT_FABRIC_POM,
  SHIRT_FIT_TIERS, type ShirtFitTier,
} from "../../lib/shirtEase";
import type {
  AvatarStandardChoice, GarmentMeasurements, GarmentPackage, MeasurementCategory, MeasurementSource, PomKey, SizeBaseChoice,
} from "../../lib/types";

const AVATAR_STANDARDS = [
  ["mia_apose", "pattern.avatar.mia_apose"],
  ["cn_165_84a", "pattern.avatar.cn_165_84a"],
  ["us_4_std", "pattern.avatar.us_4_std"],
] as const satisfies readonly (readonly [AvatarStandardChoice, MessageKey])[];

function TeeFitPicker({ baseSize, chest, locked, chooseChest }: {
  baseSize: SizeBaseChoice | null;
  chest: number | null;
  locked: boolean;
  chooseChest: (chest: number) => void;
}) {
  const { t } = useI18n();
  const tier = getTeeFitTier(baseSize, chest);
  const [opened, setOpened] = useState<ShirtFitTier | null>();
  const openBand = TEE_CHEST_BANDS.find((band) => band.tier === (opened === undefined ? tier : opened));
  if (!isTeeReferenceSize(baseSize)) return <p className="spec-quiet">{t("v2.tee.mOnly")}</p>;

  return (
    <fieldset className="spec-option-group">
      <legend>{t("v2.tee.fit")}</legend>
      <div className="pattern-fit-options tee-fit-options">
        {TEE_CHEST_BANDS.map((band) => (
          <button key={band.tier} type="button" aria-expanded={openBand === band} data-matched={tier === band.tier}
            onClick={() => setOpened(openBand === band ? null : band.tier)}>
            {t(`v2.fit.${band.tier}`)}
            <span>{band.min}–{band.max}</span>
          </button>
        ))}
      </div>
      {chest !== null ? (
        <p className={tier ? "spec-quiet" : "spec-warning"} role="status" data-tee-fit={tier ?? "unclassified"}>
          {tier ? t("v2.tee.matched", { chest, fit: t(`v2.fit.${tier}`) }) : t("v2.tee.unclassified", { chest })}
        </p>
      ) : null}
      {openBand?.suggestions.length ? (
        <div className="tee-suggestions" role="group" aria-label={t("v2.tee.suggestions")}>
          {openBand.suggestions.map(([value, ease]) => (
            <button key={value} type="button" disabled={locked} aria-pressed={chest === value}
              onClick={() => chooseChest(value)}>
              <strong>{value} cm</strong>
              <span>{t("v2.tee.ease", { ease })}</span>
            </button>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}

export function PatternMeasurements({ garment, onEdit, onConfirm, onInspect }: {
  garment: GarmentPackage;
  onEdit: (measurements: GarmentMeasurements, avatar: AvatarStandardChoice) => void;
  onConfirm: (patch: Partial<GarmentPackage>, label: string) => void;
  onInspect: (key: PomKey | null, source: "pointer" | "focus") => void;
}) {
  const { t } = useI18n();
  const spec = getGarmentSpec(garment);
  const saved = spec.measurements;
  const avatar = garment.avatarStandard ?? "mia_apose";
  const chestErrorId = useId();
  const { baseSize, shirtFitTier, pom, locked, source } = saved;
  const category = saved.category ?? "shirt";
  const shirt = category === "shirt";
  const keys = locked && saved.category === undefined ? LEGACY_POM_KEYS : POM_KEYS;
  const designLength = pom.length ?? garment.garmentLengthCm ?? null;
  const chest = pom.chest ?? null;
  const chestMinimum = shirt && baseSize && (!locked || saved.category || shirtFitTier)
    ? getShirtChestMinimum(baseSize, spec.fabric) : undefined;
  const chestBelowFloor = chestMinimum !== undefined && chest !== null && chest < chestMinimum;
  const complete = Boolean(baseSize) && hasCompletePom(pom) && !chestBelowFloor;

  function edit(patch: Partial<GarmentMeasurements>, nextAvatar = avatar) {
    if (!locked) onEdit({ ...saved, category, ...patch }, nextAvatar);
  }

  function changeCategory(next: MeasurementCategory) {
    if (saved.category === next) return;
    edit({ category: next, source: "designer_estimate", shirtFitTier: undefined, shirtAutoPom: undefined });
  }

  function applyShirtFit(tier: ShirtFitTier) {
    if (!baseSize) return;
    edit({
      shirtFitTier: tier,
      shirtAutoPom: [...SHIRT_FABRIC_POM],
      pom: buildShirtTargets(tier, baseSize, spec.fabric, garment.sleeveStyle, { ...pom, length: designLength }),
      source: "designer_estimate",
    });
  }

  function changeSize(size: SizeBaseChoice) {
    const nextPom = shirt && shirtFitTier
      ? buildShirtTargets(shirtFitTier, size, spec.fabric, garment.sleeveStyle, {
        ...pom, length: designLength, cuff: null, neckCirc: null,
      })
      : pom;
    edit({
      baseSize: size,
      pom: nextPom,
      shirtAutoPom: shirt && shirtFitTier ? [...SHIRT_FABRIC_POM] : undefined,
      source: "designer_estimate",
    });
  }

  function editMeasure(key: PomKey, value: number | null) {
    const nextPom = { ...pom, [key]: value };
    if (shirt && key === "chest" && value !== null && baseSize && saved.shirtAutoPom?.includes("armhole")) {
      nextPom.armhole = getShirtArmholeDepth(baseSize, value);
    }
    edit({
      pom: nextPom,
      shirtAutoPom: saved.shirtAutoPom?.filter((automatic) => automatic !== key),
    });
  }

  function unlock() {
    onConfirm({
      garmentSpec: { ...spec, measurements: { ...saved, category, locked: false, source: "designer_estimate" } },
      patternConfirmed: false,
    }, t("v2.pom.unlock"));
  }

  return (
    <form className="pattern-measurements" data-scrollable="true" onSubmit={(event) => {
      event.preventDefault();
      if (locked || !complete) return;
      onConfirm({
        garmentSpec: { ...spec, measurements: { ...saved, category, locked: true } },
        sizeBase: baseSize,
        avatarStandard: avatar,
        garmentLengthCm: pom.length ?? undefined,
        chestEaseCm: shirt && baseSize && chest !== null ? getShirtChestEase(baseSize, chest) : undefined,
        patternConfirmed: true,
      }, t("pattern.triggerLock"));
    }}>
      <div className="spec-segments" role="group" aria-label={t("v2.pom.category")}>
        {MEASUREMENT_CATEGORIES.map((value) => (
          <button type="button" key={value} aria-pressed={category === value} disabled={locked}
            onClick={() => changeCategory(value)}>{t(`v2.pom.category.${value}`)}</button>
        ))}
      </div>
      <div className="pattern-measurement-context">
        <label>
          <span>{t("v2.pom.baseSize")}</span>
          <select required disabled={locked} value={baseSize ?? ""}
            onChange={(event) => changeSize(event.target.value as SizeBaseChoice)}>
            <option value="" disabled>—</option>
            {BASE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <label>
          <span>{t("v2.pom.avatar")}</span>
          <select disabled={locked} value={avatar} onChange={(event) => edit({}, event.target.value as AvatarStandardChoice)}>
            {AVATAR_STANDARDS.map(([id, key]) => <option key={id} value={id}>{t(key)}</option>)}
          </select>
        </label>
      </div>
      {shirt ? (
        <>
          <fieldset className="spec-option-group" disabled={locked || !baseSize}>
            <legend>{t("v2.fit.title")}</legend>
            <div className="pattern-fit-options">
              {SHIRT_FIT_TIERS.map((tier) => (
                <button key={tier} type="button" aria-pressed={shirtFitTier === tier} onClick={() => applyShirtFit(tier)}>
                  {t(`v2.fit.${tier}`)}
                </button>
              ))}
            </div>
          </fieldset>
          {!locked && !baseSize ? <p className="spec-quiet">{t("v2.fit.chooseSize")}</p> : null}
          {shirtFitTier ? (
            <>
              {baseSize === "F" ? <p className="spec-quiet">{t("v2.fit.oneSize")}</p> : null}
              {!spec.fabric ? <p className="spec-quiet">{t("v2.fit.noFabric")}</p> : null}
              {shirtFitTier === "relaxed" ? <p className="spec-warning">{t("v2.fit.relaxedReview")}</p> : null}
              {shirtFitTier === "loose" ? <p className="spec-warning">{t("v2.fit.looseReview")}</p> : null}
            </>
          ) : null}
        </>
      ) : <TeeFitPicker baseSize={baseSize} chest={chest} locked={locked} chooseChest={(value) => editMeasure("chest", value)} />}
      <fieldset className="spec-option-group">
        <legend>{t("v2.pom.title")} <span className="spec-quiet">cm</span></legend>
        <div className="pattern-pom-grid">
          {keys.map((key) => (
            <label key={key} onPointerEnter={(event) => { if (event.pointerType !== "touch") onInspect(key, "pointer"); }}
              onPointerLeave={() => onInspect(null, "pointer")}>
              <span>{t(`v2.pom.${key}`)}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min={key === "chest" ? chestMinimum ?? 0 : 0}
                required
                readOnly={locked}
                name={key}
                value={pom[key] ?? ""}
                aria-invalid={key === "chest" && chestBelowFloor || undefined}
                aria-describedby={key === "chest" && chestBelowFloor ? chestErrorId : undefined}
                onFocus={() => onInspect(key, "focus")}
                onBlur={() => onInspect(null, "focus")}
                onChange={(event) => {
                  const value = event.target.valueAsNumber;
                  editMeasure(key, Number.isFinite(value) ? value : null);
                }}
              />
            </label>
          ))}
        </div>
        {chestBelowFloor && !locked ? (
          <p className="spec-warning" id={chestErrorId} role="status">{t("v2.fit.chestMinimum", { value: chestMinimum })}</p>
        ) : null}
      </fieldset>
      <div className="pattern-measurement-context">
        <label>
          <span>{t("v2.pom.source")}</span>
          <select disabled={locked} value={source}
            onChange={(event) => edit({ source: event.target.value as MeasurementSource })}>
            {MEASUREMENT_SOURCES.map((value) => (
              <option value={value} key={value}>{t(`v2.pom.${value}`)}</option>
            ))}
          </select>
        </label>
        {locked ? (
          <button key="unlock" type="button" className="pattern-lock-button pattern-unlock-button"
            onClick={(event) => {
              event.preventDefault();
              unlock();
            }}>
            <Unlock aria-hidden="true" />{t("v2.pom.unlock")}
          </button>
        ) : (
          <button key="lock" type="submit" className="pattern-lock-button" disabled={!complete}>
            <Lock aria-hidden="true" />{t("v2.pom.lock")}
          </button>
        )}
      </div>
    </form>
  );
}
