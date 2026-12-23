import { Lock, Unlock } from "lucide-react";
import { useId, useState } from "react";
import { BASE_SIZES, hasCompletePom, MEASUREMENT_SOURCES, POM_KEYS } from "../../../shared/garment-spec.mjs";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { buildShirtTargets, getShirtChestEase, getShirtChestMinimum, SHIRT_FIT_TIERS, type ShirtFitTier } from "../../lib/shirtEase";
import type { AvatarStandardChoice, GarmentPackage, MeasurementSource, SizeBaseChoice } from "../../lib/types";

const AVATAR_STANDARDS = [
  ["mia_apose", "pattern.avatar.mia_apose"],
  ["cn_165_84a", "pattern.avatar.cn_165_84a"],
  ["us_4_std", "pattern.avatar.us_4_std"],
] as const satisfies readonly (readonly [AvatarStandardChoice, MessageKey])[];

export function PatternMeasurements({
  garment,
  onConfirm,
}: {
  garment: GarmentPackage;
  onConfirm: (patch: Partial<GarmentPackage>, label: string) => void;
}) {
  const { t } = useI18n();
  const spec = getGarmentSpec(garment);
  const saved = spec.measurements;
  const [draft, setDraft] = useState(saved);
  const [avatar, setAvatar] = useState(garment.avatarStandard ?? "mia_apose");
  const fitNoteId = useId();
  const chestErrorId = useId();
  const { baseSize, shirtFitTier, pom } = draft;
  const designLength = pom.length ?? garment.garmentLengthCm ?? null;
  const chestMinimum = shirtFitTier && baseSize ? getShirtChestMinimum(baseSize, spec.fabric) : undefined;
  const chestBelowFloor = chestMinimum !== undefined && pom.chest !== null && pom.chest < chestMinimum;
  const complete = Boolean(baseSize) && hasCompletePom(pom) && !chestBelowFloor;

  function applyShirtFit(tier: ShirtFitTier) {
    if (saved.locked || !baseSize) return;
    setDraft({
      ...draft,
      shirtFitTier: tier,
      pom: buildShirtTargets(tier, baseSize, spec.fabric, garment.sleeveStyle, { ...pom, length: designLength }),
      source: "designer_estimate",
    });
  }

  function changeSize(size: SizeBaseChoice) {
    const empty = getGarmentSpec({ sizeBase: null }).measurements.pom;
    const nextPom = shirtFitTier
      ? buildShirtTargets(shirtFitTier, size, spec.fabric, garment.sleeveStyle, {
        ...empty, length: designLength, sleeveLen: pom.sleeveLen,
      })
      : baseSize === null ? pom : empty;
    setDraft({ ...draft, baseSize: size, pom: nextPom, source: "designer_estimate" });
  }

  function unlock() {
    onConfirm({
      garmentSpec: { ...spec, measurements: { ...saved, locked: false, source: "designer_estimate" } },
      patternConfirmed: false,
    }, t("v2.pom.unlock"));
  }

  return (
    <form className="pattern-measurements" onSubmit={(event) => {
      event.preventDefault();
      if (saved.locked || !complete) return;
      onConfirm({
        garmentSpec: { ...spec, measurements: { ...draft, locked: true } },
        sizeBase: draft.baseSize,
        avatarStandard: avatar,
        garmentLengthCm: draft.pom.length ?? undefined,
        ...(shirtFitTier && baseSize && pom.chest !== null ? { chestEaseCm: getShirtChestEase(baseSize, pom.chest) } : {}),
        patternConfirmed: true,
      }, t("pattern.triggerLock"));
    }}>
      <div className="pattern-measurement-context">
        <label>
          <span>{t("v2.pom.baseSize")}</span>
          <select required disabled={saved.locked} value={baseSize ?? ""}
            onChange={(event) => changeSize(event.target.value as SizeBaseChoice)}>
            <option value="" disabled>—</option>
            {BASE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <label>
          <span>{t("v2.pom.avatar")}</span>
          <select disabled={saved.locked} value={avatar} onChange={(event) => setAvatar(event.target.value as AvatarStandardChoice)}>
            {AVATAR_STANDARDS.map(([id, key]) => <option key={id} value={id}>{t(key)}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="spec-option-group" aria-describedby={!baseSize || shirtFitTier ? fitNoteId : undefined}
        disabled={saved.locked || !baseSize}>
        <legend>{t("v2.fit.title")}</legend>
        <div className="pattern-fit-options">
          {SHIRT_FIT_TIERS.map((tier) => (
            <button key={tier} type="button" aria-pressed={shirtFitTier === tier} onClick={() => applyShirtFit(tier)}>
              {t(`v2.fit.${tier}`)}
            </button>
          ))}
        </div>
      </fieldset>
      {!baseSize || shirtFitTier ? (
        <div id={fitNoteId} role="status">
          {!baseSize ? <p className="spec-quiet">{t("v2.fit.chooseSize")}</p> : null}
          {shirtFitTier ? (
            <>
              <p className="spec-quiet">{t("v2.fit.estimate")} {t("v2.fit.designEstimate")}</p>
              {baseSize === "F" ? <p className="spec-quiet">{t("v2.fit.oneSize")}</p> : null}
              {!spec.fabric ? <p className="spec-quiet">{t("v2.fit.noFabric")}</p> : null}
              {shirtFitTier === "relaxed" ? <p className="spec-warning">{t("v2.fit.relaxedReview")}</p> : null}
              {shirtFitTier === "loose" ? <p className="spec-warning">{t("v2.fit.looseReview")}</p> : null}
            </>
          ) : null}
        </div>
      ) : null}
      <fieldset className="spec-option-group">
        <legend>{t("v2.pom.title")} <span className="spec-quiet">cm</span></legend>
        <div className="pattern-pom-grid">
          {POM_KEYS.map((key) => (
            <label key={key}>
              <span>{t(`v2.pom.${key}`)}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min={key === "chest" ? chestMinimum ?? 0 : 0}
                required
                readOnly={saved.locked}
                name={key}
                value={pom[key] ?? ""}
                aria-invalid={key === "chest" && chestBelowFloor || undefined}
                aria-describedby={key === "chest" && chestBelowFloor ? chestErrorId : undefined}
                onChange={(event) => {
                  const value = event.target.valueAsNumber;
                  setDraft((previous) => ({
                    ...previous,
                    pom: { ...previous.pom, [key]: Number.isFinite(value) ? value : null },
                  }));
                }}
              />
            </label>
          ))}
        </div>
        {chestBelowFloor && !saved.locked ? (
          <p className="spec-warning" id={chestErrorId} role="status">{t("v2.fit.chestMinimum", { value: chestMinimum })}</p>
        ) : null}
      </fieldset>
      <div className="pattern-measurement-context">
        <label>
          <span>{t("v2.pom.source")}</span>
          <select disabled={saved.locked} value={draft.source}
            onChange={(event) => setDraft((previous) => ({ ...previous, source: event.target.value as MeasurementSource }))}>
            {MEASUREMENT_SOURCES.map((source) => (
              <option value={source} key={source}>{t(`v2.pom.${source}`)}</option>
            ))}
          </select>
        </label>
        {saved.locked ? (
          <button type="button" className="pattern-lock-button pattern-unlock-button" onClick={unlock}>
            <Unlock aria-hidden="true" />{t("v2.pom.unlock")}
          </button>
        ) : (
          <button type="submit" className="pattern-lock-button" disabled={!complete}>
            <Lock aria-hidden="true" />{t("v2.pom.lock")}
          </button>
        )}
      </div>
    </form>
  );
}
