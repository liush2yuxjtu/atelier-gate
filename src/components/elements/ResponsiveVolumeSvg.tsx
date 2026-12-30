import { useId, useMemo } from "react";
import { clampVolumeRatio } from "../../../shared/garment-spec.mjs";
import {
  computeVolumeGeometry,
  VOLUME_SVG_CX,
  VOLUME_SVG_DIM_Y,
  VOLUME_SVG_HEM_BASE_Y,
  VOLUME_SVG_VIEW_H,
  VOLUME_SVG_VIEW_W,
  VOLUME_SVG_WAIST_BOT_Y,
  VOLUME_SVG_WAIST_TOP_Y,
} from "../../lib/volumeGeometry";

export { computeVolumeGeometry } from "../../lib/volumeGeometry";
export type { VolumeFoldPath, VolumeGatherTick, VolumeGeometry } from "../../lib/volumeGeometry";

export interface ResponsiveVolumeSvgProps {
  ratio: number;
  predictedRatio?: number | null;
  confirmed?: boolean;
  className?: string;
}

export function ResponsiveVolumeSvg({
  ratio,
  predictedRatio = null,
  confirmed = false,
  className = "",
}: ResponsiveVolumeSvgProps) {
  const uid = useId().replace(/:/g, "");
  const active = useMemo(() => computeVolumeGeometry(ratio), [ratio]);
  const ghost = useMemo(
    () =>
      predictedRatio !== null && Number.isFinite(predictedRatio)
        ? computeVolumeGeometry(clampVolumeRatio(predictedRatio))
        : null,
    [predictedRatio],
  );

  const isAlignedWithPrediction =
    ghost !== null && Math.abs(active.ratio - ghost.ratio) < 0.03;
  const dimText =
    active.flareExpansionCm > 0
      ? `+${active.flareExpansionCm % 1 === 0 ? active.flareExpansionCm.toFixed(0) : active.flareExpansionCm.toFixed(1)} cm`
      : "0 cm";
  const dimPillW = Math.max(40, dimText.length * 6.2 + 12);

  return (
    <svg
      viewBox={`0 0 ${VOLUME_SVG_VIEW_W} ${VOLUME_SVG_VIEW_H}`}
      preserveAspectRatio="xMidYMid meet"
      className={`spec-volume-svg ${className}`.trim()}
      data-volume-svg="true"
      data-ratio={active.ratio.toFixed(2)}
      data-predicted-ratio={ghost ? ghost.ratio.toFixed(2) : undefined}
      data-confirmed={confirmed ? "true" : "false"}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-fabric`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="52%" stopColor="#F5F2EC" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#EAE5DC" stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id={`${uid}-waist`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FAF8F4" />
          <stop offset="100%" stopColor="#E6E1D7" />
        </linearGradient>
        <linearGradient id={`${uid}-trough`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#171614" stopOpacity="0.02" />
          <stop offset="42%" stopColor="#171614" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#171614" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id={`${uid}-backhem`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#171614" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#171614" stopOpacity="0.09" />
        </linearGradient>
        <clipPath id={`${uid}-body-clip`}>
          <path d={active.bodyOutlinePath} />
        </clipPath>
      </defs>

      {/* Studio drafting datum hairlines */}
      <g className="spec-volume-guides" opacity="0.5">
        <line
          x1={VOLUME_SVG_CX}
          y1={10}
          x2={VOLUME_SVG_CX}
          y2={138}
          stroke="currentColor"
          strokeWidth="0.7"
          strokeDasharray="2.5 3.5"
          opacity="0.28"
        />
        <line
          x1={18}
          y1={VOLUME_SVG_WAIST_BOT_Y}
          x2={VOLUME_SVG_VIEW_W - 18}
          y2={VOLUME_SVG_WAIST_BOT_Y}
          stroke="currentColor"
          strokeWidth="0.6"
          opacity="0.12"
        />
        <line
          x1={18}
          y1={VOLUME_SVG_HEM_BASE_Y}
          x2={VOLUME_SVG_VIEW_W - 18}
          y2={VOLUME_SVG_HEM_BASE_Y}
          stroke="currentColor"
          strokeWidth="0.6"
          opacity="0.12"
        />
      </g>

      {/* Ghost dashed predicted silhouette (read-only hint, never auto-committed) */}
      {ghost ? (
        <g
          data-volume-ghost="true"
          opacity={isAlignedWithPrediction ? 0.32 : 0.92}
        >
          <path
            d={ghost.bodyOutlinePath}
            fill="var(--accent, #C45A2D)"
            fillOpacity={isAlignedWithPrediction ? 0.04 : 0.065}
            stroke="var(--accent, #C45A2D)"
            strokeWidth="1.25"
            strokeDasharray="4.2 3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={ghost.leftHemX}
            cy={VOLUME_SVG_HEM_BASE_Y}
            r="2"
            fill="var(--accent, #C45A2D)"
            opacity="0.7"
          />
          <circle
            cx={ghost.rightHemX}
            cy={VOLUME_SVG_HEM_BASE_Y}
            r="2"
            fill="var(--accent, #C45A2D)"
            opacity="0.7"
          />
        </g>
      ) : null}

      {/* Back-hem interior shadow (3D hollow drape depth) */}
      {active.backHemShadowPath ? (
        <path
          d={active.backHemShadowPath}
          fill={`url(#${uid}-backhem)`}
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
      ) : null}

      {/* Active garment body fill */}
      <path
        d={active.bodyOutlinePath}
        fill={`url(#${uid}-fabric)`}
      />

      {/* Shaded fold troughs & drape crease lines clipped cleanly inside silhouette */}
      <g clipPath={`url(#${uid}-body-clip)`}>
        {active.folds.map((fold) => (
          <g key={fold.id} opacity={fold.intensity}>
            <path d={fold.troughPath} fill={`url(#${uid}-trough)`} />
            <path
              d={fold.creasePath}
              fill="none"
              stroke="currentColor"
              strokeWidth={0.85 + active.normalized * 0.25}
              strokeOpacity="0.46"
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Tailored darts near 1.00x */}
        {active.dartOpacity > 0.02 ? (
          <g opacity={active.dartOpacity * 0.65}>
            <path
              d={active.leftDartPath}
              fill="none"
              stroke="currentColor"
              strokeWidth="0.95"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={active.rightDartPath}
              fill="none"
              stroke="currentColor"
              strokeWidth="0.95"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : null}

        {/* Waistband gather stitch ticks */}
        {active.gatherOpacity > 0.02 ? (
          <g opacity={active.gatherOpacity * 0.62}>
            {active.gatherTicks.map((tick, idx) => (
              <line
                key={idx}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke="currentColor"
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            ))}
          </g>
        ) : null}

        {/* Hem blind-stitch hairline */}
        <path
          d={active.hemStitchPath}
          fill="none"
          stroke="currentColor"
          strokeWidth="0.8"
          strokeDasharray="2.4 2.4"
          strokeOpacity="0.34"
          strokeLinecap="round"
        />
      </g>

      {/* Crisp primary outer garment silhouette stroke */}
      <path
        d={active.bodyOutlinePath}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle inner ghost dashed contour when active silhouette expands wider than predicted ratio */}
      {ghost && active.ratio > ghost.ratio + 0.03 ? (
        <g data-volume-ghost-inner="true" opacity="0.62">
          <path
            d={ghost.bodyOutlinePath}
            fill="none"
            stroke="var(--accent, #C45A2D)"
            strokeWidth="1.1"
            strokeDasharray="4 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={ghost.leftHemX}
            cy={VOLUME_SVG_HEM_BASE_Y}
            r="1.8"
            fill="var(--accent, #C45A2D)"
          />
          <circle
            cx={ghost.rightHemX}
            cy={VOLUME_SVG_HEM_BASE_Y}
            r="1.8"
            fill="var(--accent, #C45A2D)"
          />
        </g>
      ) : null}

      {/* Structured waistband / yoke header */}
      <path
        d={active.waistbandPath}
        fill={`url(#${uid}-waist)`}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d={active.waistStitchPath}
        fill="none"
        stroke="currentColor"
        strokeWidth="0.7"
        strokeDasharray="2 2"
        strokeOpacity="0.4"
      />
      <line
        x1={VOLUME_SVG_CX}
        y1={VOLUME_SVG_WAIST_TOP_Y + 2}
        x2={VOLUME_SVG_CX}
        y2={VOLUME_SVG_WAIST_BOT_Y - 1}
        stroke="currentColor"
        strokeWidth="0.85"
        strokeOpacity="0.42"
      />

      {/* Bottom editorial width-expansion span bracket */}
      <g className="spec-volume-dim">
        <line
          x1={active.leftHemX}
          y1={VOLUME_SVG_DIM_Y}
          x2={active.rightHemX}
          y2={VOLUME_SVG_DIM_Y}
          stroke="currentColor"
          strokeWidth="0.85"
          strokeOpacity="0.36"
        />
        <line
          x1={active.leftHemX}
          y1={VOLUME_SVG_DIM_Y - 3}
          x2={active.leftHemX}
          y2={VOLUME_SVG_DIM_Y + 3}
          stroke="currentColor"
          strokeWidth="0.9"
          strokeOpacity="0.46"
        />
        <line
          x1={active.rightHemX}
          y1={VOLUME_SVG_DIM_Y - 3}
          x2={active.rightHemX}
          y2={VOLUME_SVG_DIM_Y + 3}
          stroke="currentColor"
          strokeWidth="0.9"
          strokeOpacity="0.46"
        />
        <rect
          x={VOLUME_SVG_CX - dimPillW / 2}
          y={VOLUME_SVG_DIM_Y - 7.5}
          width={dimPillW}
          height={15}
          rx={7.5}
          fill="#F7F5F0"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="0.8"
        />
        <text
          x={VOLUME_SVG_CX}
          y={VOLUME_SVG_DIM_Y + 3.2}
          textAnchor="middle"
          fontSize="8.8"
          fontWeight="600"
          fill="currentColor"
          opacity="0.76"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {dimText}
        </text>
      </g>
    </svg>
  );
}
