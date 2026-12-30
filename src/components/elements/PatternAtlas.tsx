import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, X } from "lucide-react";
import { patternReference } from "../../../shared/pattern-reference.mjs";
import { useI18n } from "../../lib/i18n";
import type { PatternReference } from "../../lib/types";
import "../../styles/pattern-atlas.css";

interface Props {
  entries: PatternReference[];
  onChange: (entries: PatternReference[]) => void;
}

export function PatternAtlas({ entries, onChange }: Props) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<PatternReference | null | undefined>();
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const open = selected !== undefined;

  useEffect(() => {
    if (!open) return;
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function receive(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow ||
          event.origin !== window.location.origin || event.data?.type !== "check-garment.reference.v1") return;
      const entry = patternReference(event.data.entry);
      if (!entry) return;
      setSelected(undefined);
      onChange([...entries.filter((item) => item.id !== entry.id), entry]);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [entries, onChange, open]);

  return (
    <div className="pattern-atlas">
      <button type="button" className="atlas-launch" onClick={() => setSelected(null)} data-open-atlas>
        <BookOpen size={16} />{t("atlas.open")}
      </button>
      {entries.map((entry) => (
        <span key={entry.id} data-pattern-reference={entry.id} className="atlas-entry">
          <button type="button" onClick={() => setSelected(entry)}>
            {entry.label} · {t(`atlas.${entry.status}`)}
          </button>
          <button type="button" aria-label={t("atlas.remove", { label: entry.label })}
            onClick={() => onChange(entries.filter((r) => r.id !== entry.id))}><X size={14} /></button>
        </span>
      ))}
      {open && createPortal(
        <dialog ref={dialog} className="atlas-dialog" aria-label={t("atlas.open")} onCancel={() => setSelected(undefined)}>
          <header>
            <span>{t("atlas.scope")}</span>
            <button type="button" onClick={() => setSelected(undefined)}>{t("atlas.back")} <X size={16} /></button>
          </header>
          <iframe ref={frame} title={t("atlas.open")} src="/app/data/check-garment.html?gate=1"
            onLoad={() => frame.current?.contentWindow?.postMessage(
              { type: "check-garment.open.v1", entry: selected }, window.location.origin,
            )} />
        </dialog>, document.body,
      )}
    </div>
  );
}
