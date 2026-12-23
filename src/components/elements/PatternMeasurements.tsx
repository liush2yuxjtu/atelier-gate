import { Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { BASE_SIZES, hasCompletePom, MEASUREMENT_SOURCES, POM_KEYS } from "../../../shared/garment-spec.mjs";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n, type MessageKey } from "../../lib/i18n";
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
  const complete = Boolean(draft.baseSize) && hasCompletePom(draft.pom);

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
        patternConfirmed: true,
      }, t("pattern.triggerLock"));
    }}>
      <div className="pattern-measurement-context">
        <label>
          <span>{t("v2.pom.baseSize")}</span>
          <select required disabled={saved.locked} value={draft.baseSize ?? ""} onChange={(event) => {
            const baseSize = event.target.value as SizeBaseChoice;
            setDraft((previous) => ({
              ...previous,
              baseSize,
              pom: previous.baseSize === null
                ? previous.pom
                : getGarmentSpec({ sizeBase: null }).measurements.pom,
              source: "designer_estimate",
            }));
          }}>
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
                min="0"
                required
                readOnly={saved.locked}
                name={key}
                defaultValue={draft.pom[key] ?? ""}
                key={`${key}-${draft.baseSize ?? ""}`}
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
