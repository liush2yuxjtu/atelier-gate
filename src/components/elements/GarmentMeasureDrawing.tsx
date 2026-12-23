import { useI18n } from "../../lib/i18n";
import type { PomKey } from "../../lib/types";

const MEASURE_LINES: Record<PomKey, readonly [number, number, number, number]> = {
  chest: [70, 102, 150, 102],
  waist: [77, 146, 143, 146],
  hip: [70, 194, 150, 194],
  shoulder: [65, 55, 155, 55],
  armhole: [154, 58, 154, 103],
  neckCirc: [94, 48, 126, 48],
  cuff: [164, 173, 193, 166],
  length: [105, 43, 105, 206],
  sleeveLen: [154, 58, 181, 169],
  bicep: [153, 105, 176, 98],
  neckW: [94, 43, 126, 43],
};

export function GarmentMeasureDrawing({ active }: { active: PomKey | null }) {
  const { t } = useI18n();
  const line = active ? MEASURE_LINES[active] : null;
  return (
    <svg className="garment-measure-drawing" viewBox="10 27 200 197" role="img"
      aria-label={active ? t(`v2.pom.${active}`) : t("v2.pom.diagram")}>
      <path className="garment-measure-body"
        d="M94 42q16 13 32 0l30 12 18 24 20 89-30 7-14-75q-9 34-7 51l8 54q-41 7-82 0l8-54q2-17-7-51l-14 75-30-7 20-89 18-24Z" />
      <path className="garment-measure-details"
        d="M94 42q0 23 16 23t16-23m-62 12q11 16 6 45m86-45q-11 16-6 45m-122 58 30 7m134-7-30 7m-92 34q40 6 80 0" />
      {line && active ? (
        <g data-pom-line={active} className="garment-measure-line">
          <line x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]} />
          <circle cx={line[0]} cy={line[1]} r="2.4" />
          <circle cx={line[2]} cy={line[3]} r="2.4" />
        </g>
      ) : null}
    </svg>
  );
}
