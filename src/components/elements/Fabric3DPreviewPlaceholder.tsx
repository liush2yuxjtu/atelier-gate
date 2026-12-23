import { ArrowDown, Hand, Wind } from "lucide-react";
import { useId, useRef, useState, type PointerEvent } from "react";
import { VOLUME_TIERS } from "../../../shared/garment-spec.mjs";
import { useI18n } from "../../lib/i18n";
import type { VolumeTier } from "../../lib/types";

const AT_REST = { x: 0, y: 0 };

export function Fabric3DPreviewPlaceholder({ selected, volumeTier }: {
  selected: boolean;
  volumeTier: VolumeTier;
}) {
  const { t } = useI18n();
  const shade = useId();
  const material = useId();
  const [wind, setWind] = useState(false);
  const [gravity, setGravity] = useState(true);
  const [hand, setHand] = useState(false);
  const [pull, setPull] = useState(AT_REST);
  const start = useRef<{ x: number; y: number } | null>(null);
  const spread = VOLUME_TIERS[volumeTier].flareExpansionCm / 2;
  const drop = gravity ? 158 : 132;
  const drift = (wind ? 24 : 0) + pull.x;
  const hang = drop + pull.y;

  function moveCloth(event: PointerEvent<SVGSVGElement>) {
    if (!start.current) return;
    const factor = 260 / event.currentTarget.getBoundingClientRect().height;
    const clamp = (value: number) => Math.max(-35, Math.min(35, value * factor));
    setPull({ x: clamp(event.clientX - start.current.x), y: clamp(event.clientY - start.current.y) });
  }

  function releaseCloth() {
    start.current = null;
    setPull(AT_REST);
  }

  return (
    <section aria-label={t("v2.preview.title")} className="fabric-preview-stage">
      <svg className="fabric-preview-figure" viewBox="0 0 210 260" aria-hidden="true"
        data-tug={hand}
        onPointerDown={(event) => {
          if (!hand || event.button !== 0) return;
          event.stopPropagation();
          start.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={moveCloth} onPointerUp={releaseCloth} onLostPointerCapture={releaseCloth}>
        <defs>
          <linearGradient id={shade} x2="1" y2="0">
            <stop stopColor="#a4adbc" />
            <stop offset=".54" stopColor="#e5e9ee" />
            <stop offset="1" stopColor="#929eb0" />
          </linearGradient>
          <linearGradient id={material} x2="1" y2="0">
            <stop stopColor="#56524e" />
            <stop offset=".4" stopColor="#a39b91" />
            <stop offset="1" stopColor="#6a6259" />
          </linearGradient>
        </defs>
        <ellipse cx="105" cy="248" rx="65" ry="7" fill="#64748b" opacity=".26" />
        <path d="M105 179v56m-27 4h54" stroke="#8593a6" strokeWidth="3" strokeLinecap="round" />
        <path
          d="M91 13h28v14c0 8 7 11 19 14l14 5c7 3 12 8 15 16l17 58 16 42c2 5 0 9-5 10s-8-1-11-6l-22-41-17-41-1 23c-1 14 13 35 13 56 0 25-22 41-52 41s-52-16-52-41c0-21 14-42 13-56l-1-23-17 41-22 41c-3 5-6 7-11 6s-7-5-5-10l16-42 17-58c3-8 8-13 15-16l14-5c12-3 19-6 19-14Z"
          fill={`url(#${shade})`} stroke="#8392a6" strokeWidth="1.25" />
        <path d="M92 33q13 8 26 0M105 44v140M57 133q48 12 96 0" fill="none" stroke="#69788e"
          strokeWidth="1" strokeDasharray="3 4" />
        <path className="fabric-preview-swatch" opacity={selected || wind || hand || !gravity ? ".94" : ".6"}
          d={`M62 65Q105 73 148 65Q145 105 ${145 + spread + drift} ${hang}
              Q${105 + drift} ${hang + 14} ${65 - spread + drift} ${hang}Q65 103 62 65Z`}
          fill={`url(#${material})`} stroke="#57524e" strokeWidth="1" />
        <path d={`M79 75Q87 114 ${85 + drift} ${hang - 6} M128 75Q121 104 ${123 + drift} ${hang - 3}`}
          fill="none" stroke="#f3ede4" strokeWidth="1.3" opacity=".45" />
      </svg>
      <div className="fabric-preview-caption">
        <p>{t("v2.preview.placeholder")}</p>
        <div role="group" aria-label={t("v2.preview.controls")} className="fabric-preview-capsule">
          <button type="button" aria-pressed={wind} onClick={() => setWind((value) => !value)}>
            <Wind aria-hidden="true" />{t("v2.preview.wind")}
          </button>
          <button type="button" aria-pressed={gravity} onClick={() => setGravity((value) => !value)}>
            <ArrowDown aria-hidden="true" />{t("v2.preview.gravity")}
          </button>
          <button type="button" aria-pressed={hand} onClick={() => setHand((value) => !value)}>
            <Hand aria-hidden="true" />{t("v2.preview.tug")}
          </button>
        </div>
      </div>
    </section>
  );
}
