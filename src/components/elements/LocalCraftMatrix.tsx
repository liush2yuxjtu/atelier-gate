import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowUpRight, Check, Plus, Search, X } from "lucide-react";
import {
  getLocalCraft,
  LOCAL_CRAFT_FAMILIES,
  LOCAL_CRAFT_TIERS,
  recommendLocalCrafts,
  searchLocalCraftBook,
  searchLocalCrafts,
  type BookReference,
  type LocalCraftEntry,
} from "../../../shared/local-craft-families.mjs";
import { patternReference } from "../../../shared/pattern-reference.mjs";
import { formatTemplate, useI18n } from "../../lib/i18n";
import { craftMatrixEn, craftMatrixZh } from "../../lib/i18n/slices/craftMatrix";
import type { BookCraftFamilyId, GarmentPackage, LocalCraftSelection, LocalCraftTier } from "../../lib/types";
import "../../styles/local-craft-matrix.css";

export interface LocalCraftMatrixProps {
  garment: GarmentPackage;
  selections: LocalCraftSelection[];
  onChange: (next: LocalCraftSelection[]) => void;
  onLaunchLocal3D?: (zone: string) => void;
}

type CopyKey = keyof typeof craftMatrixEn;
type CopyParams = Record<string, string | number>;
type Translate = (key: CopyKey, params?: CopyParams) => string;

const PAGE_SIZE = 12;
const SCHEMATICS: Record<BookCraftFamilyId, readonly string[]> = {
  darts_seams_pleats: ["M3 19 7 4h10l4 15H3Z", "m8 19 4-11 4 11M12 8v11"],
  necklines_collars: ["M3 16 5 7l4-2c1 3 5 3 6 0l4 2 2 9", "m5 7 3 7 4-4 4 4 3-7"],
  sleeves_cuffs: ["M4 19c0-6 2-9 6-15 0 0 4 0 5 3l5 12H4Z", "M4 16c5 1 10 1 15 0"],
  hoods_shoulders: ["M5 19 3 16c1-7 4-12 10-12s7 5 6 10l-2 5H5Z", "M14 4c-2 5-1 10 4 12M5 16h12"],
  skirts_trousers_hems: ["M8 4h8l4.5 16h-17L8 4Z", "M7 7h10m-7 0-1.5 13M14 7l1.5 13"],
  closures_edges_linings: ["M7 4h10v16H7z", "M12 4v16m0-11h2m-2 3h-2m2 3h2"],
};

function FamilyIcon({ familyId, size = 20 }: { familyId: BookCraftFamilyId; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {SCHEMATICS[familyId].map((path) => <path key={path} d={path} />)}
    </svg>
  );
}

function pageSpan(from: number, to: number) {
  return from === to ? String(from) : `${from}–${to}`;
}

function citePage(ref: BookReference | undefined, translate: Translate) {
  if (!ref) return translate("craftMatrix.atlas");
  return translate("craftMatrix.page", { volume: ref.volume, page: pageSpan(ref.fromPage, ref.toPage) });
}

function citeSource(ref: BookReference | undefined, translate: Translate, isChinese: boolean) {
  if (!ref) return translate("craftMatrix.atlas");
  return translate("craftMatrix.source", {
    book: translate("craftMatrix.book"),
    chapter: isChinese ? ref.chapterTitle : ref.chapterTitleEn,
    page: citePage(ref, translate),
    pdf: pageSpan(ref.pdfFromPage, ref.pdfToPage),
  });
}

function BookReferences({ query, familyId, translate, isChinese }: {
  query: string;
  familyId: BookCraftFamilyId | null;
  translate: Translate;
  isChinese: boolean;
}) {
  const chapters = useMemo(() => searchLocalCraftBook(query, familyId), [query, familyId]);
  const [expanded, setExpanded] = useState(false);
  const [openChapter, setOpenChapter] = useState<string | null>(null);
  const accordionName = useId();

  if (!chapters.length) return null;
  return (
    <details className="craft-matrix__references" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>{translate("craftMatrix.references")}</summary>
      {expanded && chapters.map((chapter) => (
        <details key={chapter.id} name={accordionName}
          onToggle={(event) => {
            if (event.currentTarget.open) setOpenChapter(chapter.id);
          }}>
          <summary>
            {isChinese ? chapter.title : chapter.titleEn}
            <span>{translate("craftMatrix.page", {
              volume: chapter.volume,
              page: pageSpan(chapter.fromPage, chapter.toPage),
            })}</span>
          </summary>
          {openChapter === chapter.id && chapter.sections.length > 0 && (
            <ul>
              {chapter.sections.map((section) => (
                <li key={section.id}>
                  <span lang="zh-CN">{section.title}</span>
                  <span>{translate("craftMatrix.page", { volume: chapter.volume, page: section.page })}</span>
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
    </details>
  );
}

export function LocalCraftMatrix({ garment, selections, onChange, onLaunchLocal3D }: LocalCraftMatrixProps) {
  const { t, locale } = useI18n();
  const isChinese = locale === "zh-CN";
  const copy = isChinese ? craftMatrixZh : craftMatrixEn;
  const translate: Translate = (key, params) => {
    const translated = (t as (key: string, params?: CopyParams) => string)(key, params);
    return translated === key ? formatTemplate(copy[key], params) : translated;
  };
  const labelFor = (entry: LocalCraftEntry) => isChinese ? entry.label : entry.labelEn;

  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const resultsBody = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tier, setTier] = useState<LocalCraftTier | null>(null);
  const [family, setFamily] = useState<BookCraftFamilyId>(LOCAL_CRAFT_FAMILIES[0].id);
  const [searchFamily, setSearchFamily] = useState<BookCraftFamilyId | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [checking, setChecking] = useState<LocalCraftEntry | null>(null);
  const selectedIds = useMemo(() => new Set(selections.map(({ id }) => id)), [selections]);
  const confirmedSelections = selections.filter(({ status }) => status === "confirmed");
  const recommended = useMemo(() => recommendLocalCrafts(garment, selectedIds), [garment, selectedIds]);
  const isSearching = query.trim().length > 0;
  const activeFamily = isSearching ? searchFamily : family;
  const results = useMemo(() => open ? searchLocalCrafts(query, { familyId: activeFamily, tier }) : [],
    [open, query, activeFamily, tier]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  function resetResults() {
    setLimit(PAGE_SIZE);
    if (resultsBody.current) resultsBody.current.scrollTop = 0;
  }

  function openDrawer() {
    setQuery("");
    setTier(null);
    resetResults();
    setFamily(recommended[0]?.familyId ?? selections[0]?.familyId ?? LOCAL_CRAFT_FAMILIES[0].id);
    setSearchFamily(null);
    setOpen(true);
  }

  function closeDrawer() {
    dialog.current?.close();
    setChecking(null);
    setOpen(false);
    trigger.current?.focus();
  }

  function remove(id: string) {
    onChange(selections.filter((selection) => selection.id !== id));
  }

  function newSelection(entry: LocalCraftEntry): LocalCraftSelection {
    return {
      id: entry.id,
      familyId: entry.familyId,
      tier: entry.tier,
      label: entry.label,
      bookRef: entry.bookRefs.length ? citeSource(entry.bookRefs[0], translate, isChinese) : undefined,
      local3dZone: entry.local3dZone,
      status: "confirmed",
      selectedAt: new Date().toISOString(),
    };
  }

  function toggle(entry: LocalCraftEntry) {
    if (selectedIds.has(entry.id)) {
      remove(entry.id);
      return;
    }
    onChange([...selections, newSelection(entry)]);
    if (entry.local3dZone) launch3d(entry.local3dZone);
  }

  function launch3d(zone: string) {
    if (!onLaunchLocal3D) return;
    if (open) closeDrawer();
    onLaunchLocal3D(zone);
  }

  function receiveCheck(event: MessageEvent) {
    if (!checking || !frame.current?.contentWindow || event.source !== frame.current.contentWindow ||
        event.origin !== window.location.origin || event.data?.type !== "check-garment.reference.v1") return;
    const returned = patternReference(event.data.entry);
    if (!returned || returned.id !== checking.atlasRefId) return;

    const existing = selections.find((selection) => selection.id === checking.id);
    const note = translate("craftMatrix.receipt", {
      result: translate(`craftMatrix.result.${returned.status}`),
    });
    const selection = existing ?? newSelection(checking);
    const notes = selection.notes?.split("\n") ?? [];
    if (!notes.includes(note)) notes.push(note);
    const updated: LocalCraftSelection = { ...selection, status: "confirmed", notes: notes.join("\n") };
    onChange(existing
      ? selections.map((item) => item.id === checking.id ? updated : item)
      : [...selections, updated]);
    setChecking(null);
  }

  useEffect(() => {
    if (!checking) return;
    window.addEventListener("message", receiveCheck);
    return () => window.removeEventListener("message", receiveCheck);
  });

  function addLabel(entry: LocalCraftEntry) {
    return translate(entry.local3dZone && onLaunchLocal3D ? "craftMatrix.addAndOpen" : "craftMatrix.add", {
      label: labelFor(entry),
    });
  }

  return (
    <section className="craft-matrix" aria-label={translate("craftMatrix.title")}>
      {confirmedSelections.length > 0 && (
        <ul className="craft-matrix__chips" aria-label={translate("craftMatrix.selected")}>
          {confirmedSelections.map((selection) => {
            const entry = getLocalCraft(selection.id);
            const label = entry ? labelFor(entry) : selection.label;
            const source = entry ? citeSource(entry.bookRefs[0], translate, isChinese) : selection.bookRef;
            return (
              <li key={selection.id}>
                <button type="button" className="craft-matrix__chip craft-matrix__chip--selected"
                  aria-label={translate("craftMatrix.remove", { label })} title={source}
                  onClick={() => remove(selection.id)}>
                  <FamilyIcon familyId={selection.familyId} size={16} />
                  <span>{label}</span><X size={14} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="craft-matrix__rail">
        {recommended.length > 0 && (
          <ul className="craft-matrix__chips" aria-label={translate("craftMatrix.suggested")}>
            {recommended.map((entry) => (
              <li key={entry.id}>
                <button type="button" className="craft-matrix__chip" aria-label={addLabel(entry)}
                  title={citeSource(entry.bookRefs[0], translate, isChinese)} onClick={() => toggle(entry)}>
                  <FamilyIcon familyId={entry.familyId} size={16} />
                  <span>{labelFor(entry)}</span><Plus size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button ref={trigger} type="button" className="craft-matrix__open"
          aria-label={translate("craftMatrix.browse")} aria-haspopup="dialog" aria-expanded={open}
          onClick={openDrawer}>
          <Plus size={16} aria-hidden="true" />{translate("craftMatrix.open")}
        </button>
      </div>

      {open && createPortal(
        <dialog ref={dialog} className="craft-matrix__drawer" aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            closeDrawer();
          }}>
          <header className="craft-matrix__heading">
            {checking && (
              <button type="button" className="craft-matrix__icon-button" aria-label={translate("craftMatrix.back")}
                onClick={() => setChecking(null)}>
                <ArrowLeft size={18} aria-hidden="true" />
              </button>
            )}
            <h2 id={titleId}>{checking ? labelFor(checking) : translate("craftMatrix.title")}</h2>
            <button type="button" className="craft-matrix__icon-button" aria-label={translate("craftMatrix.close")}
              onClick={closeDrawer}>
              <X size={19} aria-hidden="true" />
            </button>
          </header>
          {checking ? (
            <iframe className="craft-matrix__atlas" ref={frame}
              title={translate("craftMatrix.check2dLabel", { label: labelFor(checking) })}
              src="/app/data/check-garment.html?gate=1"
              onLoad={() => frame.current?.contentWindow?.postMessage({
                type: "check-garment.open.v1",
                entry: { id: checking.atlasRefId },
              }, window.location.origin)} />
          ) : (
            <>
              <div className="craft-matrix__controls">
                <label className="craft-matrix__search">
                  <Search size={17} aria-hidden="true" />
                  <input type="search" value={query} aria-label={translate("craftMatrix.search")}
                    placeholder={translate("craftMatrix.searchHint")} onChange={(event) => {
                      setQuery(event.target.value);
                      setSearchFamily(null);
                      resetResults();
                    }} />
                </label>
                <div className="craft-matrix__families" role="group" aria-label={translate("craftMatrix.families")}>
                  {LOCAL_CRAFT_FAMILIES.map(({ id }) => (
                    <button type="button" key={id} aria-pressed={activeFamily === id} onClick={() => {
                      if (isSearching) setSearchFamily(searchFamily === id ? null : id);
                      else setFamily(id);
                      resetResults();
                    }}>
                      <FamilyIcon familyId={id} size={19} />
                      {translate(`craftMatrix.family.${id}`)}
                    </button>
                  ))}
                </div>
                <div className="craft-matrix__tiers" role="group" aria-label={translate("craftMatrix.levels")}>
                  {[null, ...LOCAL_CRAFT_TIERS].map((value) => (
                    <button type="button" key={value ?? "all"} aria-pressed={tier === value}
                      onClick={() => { setTier(value); resetResults(); }}>
                      {translate(value ? `craftMatrix.${value}` : "craftMatrix.all")}
                    </button>
                  ))}
                </div>
              </div>
              <div ref={resultsBody} className="craft-matrix__body">
                {results.length === 0 && (
                  <p className="craft-matrix__empty" role="status">{translate("craftMatrix.empty")}</p>
                )}
                <ul className="craft-matrix__results">
                  {results.slice(0, limit).map((entry) => {
                    const label = labelFor(entry);
                    const selected = selectedIds.has(entry.id);
                    const ref = entry.bookRefs[0];
                    const zone = entry.local3dZone;
                    return (
                      <li key={entry.id} className="craft-matrix__result">
                        <button type="button" className="craft-matrix__option" aria-pressed={selected}
                          aria-label={selected ? translate("craftMatrix.remove", { label }) : addLabel(entry)}
                          title={citeSource(ref, translate, isChinese)} onClick={() => toggle(entry)}>
                          <span className="craft-matrix__drawing"><FamilyIcon familyId={entry.familyId} size={28} /></span>
                          <span className="craft-matrix__entry">
                            <span className="craft-matrix__label">{label}</span>
                            <span className="craft-matrix__page">{citePage(ref, translate)}</span>
                            {isChinese && entry.hint && <span className="craft-matrix__hint">{entry.hint}</span>}
                          </span>
                          <span className="craft-matrix__tier">{translate(`craftMatrix.${entry.tier}`)}</span>
                          {selected ? <Check size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                        </button>
                        {entry.atlasRefId && (entry.tier === "tier_b_2d" || !onLaunchLocal3D) && (
                          <button type="button" className="craft-matrix__open-check"
                            aria-label={translate("craftMatrix.check2dLabel", { label })}
                            title={translate("craftMatrix.check2d")}
                            onClick={() => setChecking(entry)}>
                            <ArrowUpRight size={16} aria-hidden="true" />
                          </button>
                        )}
                        {selected && zone && onLaunchLocal3D && (
                          <button type="button" className="craft-matrix__open-check" onClick={() => launch3d(zone)}
                            aria-label={translate("craftMatrix.check3dLabel", { label })}
                            title={translate("craftMatrix.check3d")}>
                            <ArrowUpRight size={16} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {results.length > limit && (
                  <button type="button" className="craft-matrix__more" onClick={() => setLimit(limit + PAGE_SIZE)}>
                    {translate("craftMatrix.more", { count: Math.min(PAGE_SIZE, results.length - limit) })}
                  </button>
                )}
                <BookReferences query={query} familyId={activeFamily}
                  translate={translate} isChinese={isChinese} />
              </div>
            </>
          )}
        </dialog>,
        document.body,
      )}
    </section>
  );
}
