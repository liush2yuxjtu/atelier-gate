import { ArrowDown, Hand, Wind } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { findCompanyFabric } from "../../lib/fabricCatalog";
import { useI18n } from "../../lib/i18n";
import type { CuffElasticTier, Interlining, VolumeTier } from "../../lib/types";

export interface Fabric3DPreviewPlaceholderProps {
  fabricSkuId: string | null;
  interlining: Interlining;
  cuffElasticTier: CuffElasticTier;
  volumeTier: VolumeTier;
  embedUrl?: string;
}

function getEmbedSrc({
  embedUrl,
  cuffElasticTier,
  volumeTier,
}: Fabric3DPreviewPlaceholderProps, fabricId: string | null): string | undefined {
  if (!embedUrl || !fabricId || typeof window === "undefined") return;
  try {
    const url = new URL(embedUrl, window.location.href);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.origin === window.location.origin)) return;
    url.searchParams.set("fabric", fabricId);
    url.searchParams.set("cuff", cuffElasticTier);
    url.searchParams.set("volume", volumeTier);
    url.searchParams.set("parentOrigin", window.location.origin);
    return url.href;
  } catch {
    return;
  }
}

export function Fabric3DPreviewPlaceholder(props: Fabric3DPreviewPlaceholderProps) {
  const { t } = useI18n();
  const shade = useId();
  const { fabricSkuId, cuffElasticTier, volumeTier, interlining } = props;
  const fabricId = fabricSkuId ? findCompanyFabric(fabricSkuId)?.previewPreset ?? fabricSkuId : null;
  const src = getEmbedSrc(props, fabricId);
  const frame = useRef<HTMLIFrameElement>(null);
  const [readySrc, setReadySrc] = useState<string>();
  const previewReady = Boolean(src && readySrc === src);

  useEffect(() => {
    if (!src) return;
    const { origin } = new URL(src);
    const channel = "atelier-fabric-preview:v1";
    const target = frame.current;
    const config = { fabricId, cuff: cuffElasticTier, volume: volumeTier, interlining };

    function configure() {
      target?.contentWindow?.postMessage({ channel, type: "configure", config }, origin);
    }

    function readPreview(event: MessageEvent) {
      if (event.origin !== origin || event.source !== target?.contentWindow || event.data?.channel !== channel) return;
      const { type, state } = event.data;
      if (type === "ready") configure();
      if (type === "error") {
        setReadySrc(undefined);
        return;
      }
      if (type === "state" && state?.status === "ready" && state.fabricId === fabricId) setReadySrc(src);
    }

    window.addEventListener("message", readPreview);
    target?.addEventListener("load", configure);
    configure();
    return () => {
      window.removeEventListener("message", readPreview);
      target?.removeEventListener("load", configure);
    };
  }, [src, fabricId, cuffElasticTier, volumeTier, interlining]);

  return (
    <section aria-label={t("v2.preview.title")} className="fabric-preview-stage">
      {src ? (
        <iframe
          key={src}
          ref={frame}
          className="absolute inset-0 h-full w-full border-0"
          style={{ visibility: previewReady ? "visible" : "hidden" }}
          src={src}
          title={t("v2.preview.title")}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          loading="lazy"
          tabIndex={previewReady ? 0 : -1}
        />
      ) : null}
      {!previewReady ? (
        <>
          <svg className="fabric-preview-figure" viewBox="0 0 210 260" aria-hidden="true">
            <defs>
              <linearGradient id={shade} x2="1" y2="0">
                <stop stopColor="#c0c7d1" />
                <stop offset=".54" stopColor="#e5e9ee" />
                <stop offset="1" stopColor="#a8b3c2" />
              </linearGradient>
            </defs>
            <ellipse cx="105" cy="248" rx="65" ry="7" fill="#64748b" opacity=".14" />
            <path d="M105 179v56m-27 4h54" stroke="#8593a6" strokeWidth="3" strokeLinecap="round" />
            <path
              d="M91 13h28v14c0 8 7 11 19 14l14 5c7 3 12 8 15 16l17 58 16 42c2 5 0 9-5 10s-8-1-11-6l-22-41-17-41-1 23c-1 14 13 35 13 56 0 25-22 41-52 41s-52-16-52-41c0-21 14-42 13-56l-1-23-17 41-22 41c-3 5-6 7-11 6s-7-5-5-10l16-42 17-58c3-8 8-13 15-16l14-5c12-3 19-6 19-14Z"
              fill={`url(#${shade})`}
              stroke="#8392a6"
              strokeWidth="1.25"
            />
            <path d="M92 33q13 8 26 0M105 44v140M57 133q48 12 96 0" fill="none" stroke="#8795a8" strokeWidth="1" strokeDasharray="3 4" />
            <path d="M68 50q15 6 23 18c8 6 20 6 28 0q8-12 23-18m-78 39q1 30-9 54m91-54q-1 30 9 54" fill="none" stroke="#f8fafc" strokeWidth="1.6" opacity=".8" />
          </svg>
          <div className="fabric-preview-caption">
            <p>{t("v2.preview.placeholder")}</p>
            <div role="group" aria-label={t("v2.preview.controls")} className="fabric-preview-capsule">
              <button type="button" disabled><Wind aria-hidden="true" />{t("v2.preview.wind")}</button>
              <button type="button" disabled><ArrowDown aria-hidden="true" />{t("v2.preview.gravity")}</button>
              <button type="button" disabled><Hand aria-hidden="true" />{t("v2.preview.tug")}</button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
