import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ArrowUpRight, Check, Plus, Search, X } from "lucide-react";
import {
  getLocalCraft,
  LOCAL_CRAFT_CATALOG,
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
import {
  CRAFT_PIN_ZONES,
  craftPinStageEn,
  craftPinStageZh,
  getCraftPinZone,
  getPinZoneForFamily,
  type CraftPinStageKey,
  type CraftPinZoneId,
} from "../../lib/i18n/slices/craftPinStage";
import type {
  BookCraftFamilyId,
  GarmentPackage,
  LocalCraftSelection,
  LocalCraftTier,
} from "../../lib/types";
import "../../styles/craft-pin-popover.css";

export { CRAFT_PIN_ZONES, getCraftPinZone, getPinZoneForFamily };
export type { CraftPinZoneId };

export interface CraftPinPopoverStageProps {
  garment: GarmentPackage;
  activeDot: "collar" | "sleeve" | "closure" | "hem";
  onSelectDot: (dot: "collar" | "sleeve" | "closure" | "hem") => void;
  selections: LocalCraftSelection[];
  onChange: (next: LocalCraftSelection[]) => void;
  onOpenCraftNode?: (zone: CraftPinZoneId | "all") => void;
  onLaunchLocal3D?: (zone: string) => void;
}

export interface CraftDetailNodePanelProps {
  garment: GarmentPackage;
  zone: CraftPinZoneId | "all";
  selections: LocalCraftSelection[];
  onChange: (next: LocalCraftSelection[]) => void;
  onChangeZone: (zone: CraftPinZoneId | "all") => void;
  onOpen2dNode?: (entry: { id: string; atlasRefId: string; label: string; labelEn: string }) => void;
  onLaunchLocal3D?: (zone: string) => void;
}

export interface Pattern2dNodePanelProps {
  entryId: string;
  atlasRefId: string;
  label: string;
  labelEn: string;
  onReceipt: (status: string) => void;
}

type CopyParams = Record<string, string | number>;
type Translate = (key: CraftPinStageKey, params?: CopyParams) => string;

const NODE_PAGE_SIZE = 24;
const CHAPTERS_BY_FAMILY = new Map<BookCraftFamilyId, ReadonlySet<string>>(
  LOCAL_CRAFT_FAMILIES.map((family) => [family.id, new Set(family.chapterIds)]),
);

const SCHEMATICS: Record<BookCraftFamilyId, readonly string[]> = {
  darts_seams_pleats: ["M3 19 7 4h10l4 15H3Z", "m8 19 4-11 4 11M12 8v11"],
  necklines_collars: ["M3 16 5 7l4-2c1 3 5 3 6 0l4 2 2 9", "m5 7 3 7 4-4 4 4 3-7"],
  sleeves_cuffs: ["M4 19c0-6 2-9 6-15 0 0 4 0 5 3l5 12H4Z", "M4 16c5 1 10 1 15 0"],
  hoods_shoulders: ["M5 19 3 16c1-7 4-12 10-12s7 5 6 10l-2 5H5Z", "M14 4c-2 5-1 10 4 12M5 16h12"],
  skirts_trousers_hems: ["M8 4h8l4.5 16h-17L8 4Z", "M7 7h10m-7 0-1.5 13M14 7l1.5 13"],
  closures_edges_linings: ["M7 4h10v16H7z", "M12 4v16m0-11h2m-2 3h-2m2 3h2"],
};

function FamilyIcon({ familyId, size = 18 }: { familyId: BookCraftFamilyId; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SCHEMATICS[familyId].map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

function pageSpan(from: number, to: number) {
  return from === to ? String(from) : `${from}-${to}`;
}

function citePage(ref: BookReference | undefined, translate: Translate) {
  if (!ref) return translate("craftPin.atlas");
  return translate("craftPin.page", {
    volume: ref.volume,
    page: pageSpan(ref.fromPage, ref.toPage),
  });
}

function citeSource(ref: BookReference | undefined, translate: Translate, isChinese: boolean) {
  if (!ref) return translate("craftPin.atlas");
  return translate("craftPin.source", {
    book: translate("craftPin.book"),
    chapter: isChinese ? ref.chapterTitle : ref.chapterTitleEn,
    page: citePage(ref, translate),
  });
}

function useCraftCopy() {
  const { t, locale, displayGarmentTitle } = useI18n();
  const isChinese = locale === "zh-CN";
  const copy = isChinese ? craftPinStageZh : craftPinStageEn;
  const translate: Translate = useCallback(
    (key, params) => {
      const translated = (t as (k: string, p?: CopyParams) => string)(key, params);
      return translated === key ? formatTemplate(copy[key], params) : translated;
    },
    [t, copy],
  );
  const labelFor = useCallback(
    (entry: LocalCraftEntry) => (isChinese ? entry.label : entry.labelEn),
    [isChinese],
  );
  return { isChinese, translate, labelFor, displayGarmentTitle };
}

function countByZone(confirmedSelections: LocalCraftSelection[]) {
  const counts: Record<CraftPinZoneId, number> = {
    collar: 0,
    sleeve: 0,
    closure: 0,
    hem: 0,
  };
  for (const selection of confirmedSelections) {
    const zoneId = getPinZoneForFamily(selection.familyId);
    counts[zoneId] += 1;
  }
  return counts;
}

function buildCraftSelection(
  entry: LocalCraftEntry,
  translate: Translate,
  isChinese: boolean,
): LocalCraftSelection {
  return {
    id: entry.id,
    familyId: entry.familyId,
    tier: entry.tier,
    label: entry.label,
    bookRef: entry.bookRefs.length
      ? citeSource(entry.bookRefs[0], translate, isChinese)
      : undefined,
    local3dZone: entry.local3dZone,
    status: "confirmed",
    selectedAt: new Date().toISOString(),
  };
}

function CraftBookReferences({
  query,
  familyIds,
  translate,
  isChinese,
}: {
  query: string;
  familyIds: readonly BookCraftFamilyId[] | null;
  translate: Translate;
  isChinese: boolean;
}) {
  const chapters = useMemo(() => {
    if (!familyIds || familyIds.length === 0) {
      return searchLocalCraftBook(query, null);
    }
    if (familyIds.length === 1) {
      return searchLocalCraftBook(query, familyIds[0]);
    }
    const allowedChapters = new Set<string>();
    for (const familyId of familyIds) {
      const ids = CHAPTERS_BY_FAMILY.get(familyId);
      if (ids) {
        for (const id of ids) allowedChapters.add(id);
      }
    }
    return searchLocalCraftBook(query, null).filter((chapter) => allowedChapters.has(chapter.id));
  }, [query, familyIds]);

  const [expanded, setExpanded] = useState(false);
  const [openChapter, setOpenChapter] = useState<string | null>(null);
  const accordionName = useId();

  if (!chapters.length) return null;
  return (
    <details
      className="cpps-references"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>{translate("craftPin.references")}</summary>
      {expanded &&
        chapters.map((chapter) => (
          <details
            key={chapter.id}
            name={accordionName}
            onToggle={(event) => {
              if (event.currentTarget.open) setOpenChapter(chapter.id);
            }}
          >
            <summary>
              {isChinese ? chapter.title : chapter.titleEn}
              <span>
                {translate("craftPin.page", {
                  volume: chapter.volume,
                  page: pageSpan(chapter.fromPage, chapter.toPage),
                })}
              </span>
            </summary>
            {openChapter === chapter.id && chapter.sections.length > 0 && (
              <ul>
                {chapter.sections.map((section) => (
                  <li key={section.id}>
                    <span lang="zh-CN">{section.title}</span>
                    <span>
                      {translate("craftPin.page", {
                        volume: chapter.volume,
                        page: section.page,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
    </details>
  );
}

export function CraftPinPopoverStage({
  garment,
  activeDot,
  onSelectDot,
  selections,
  onChange,
  onOpenCraftNode,
  onLaunchLocal3D,
}: CraftPinPopoverStageProps) {
  const { isChinese, translate, labelFor, displayGarmentTitle } = useCraftCopy();
  const totalCrafts = LOCAL_CRAFT_CATALOG.length;

  const selectedIds = useMemo(() => new Set(selections.map(({ id }) => id)), [selections]);
  const confirmedSelections = useMemo(
    () => selections.filter(({ status }) => status === "confirmed"),
    [selections],
  );
  const recommended = useMemo(
    () => recommendLocalCrafts(garment, selectedIds),
    [garment, selectedIds],
  );
  const zoneCounts = useMemo(() => countByZone(confirmedSelections), [confirmedSelections]);

  const removeSelection = useCallback(
    (id: string) => {
      onChange(selections.filter((selection) => selection.id !== id));
    },
    [onChange, selections],
  );

  function toggleQuickEntry(entry: LocalCraftEntry) {
    if (selectedIds.has(entry.id)) {
      removeSelection(entry.id);
      return;
    }
    onChange([...selections, buildCraftSelection(entry, translate, isChinese)]);
    if (entry.local3dZone && onLaunchLocal3D) {
      onLaunchLocal3D(entry.local3dZone);
    }
  }

  function handlePinClick(zoneId: CraftPinZoneId) {
    onSelectDot(zoneId);
    onOpenCraftNode?.(zoneId);
  }

  function handleStageKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      event.stopPropagation();
      onOpenCraftNode?.("all");
    }
  }

  function addAriaLabel(entry: LocalCraftEntry) {
    return translate(
      entry.local3dZone && onLaunchLocal3D ? "craftPin.addAndOpen3d" : "craftPin.add",
      { label: labelFor(entry) },
    );
  }

  const showingBack = activeDot === "closure" && Boolean(garment.backImage);
  const photoSrc = showingBack && garment.backImage ? garment.backImage : garment.frontImage;
  const garmentTitle = displayGarmentTitle(garment);
  const photoAlt = translate(
    showingBack ? "craftPin.garmentBackAlt" : "craftPin.garmentFrontAlt",
    { title: garmentTitle },
  );
  const quickPicks = recommended.slice(0, 3);

  return (
    <div
      className="cpps-stage"
      tabIndex={-1}
      role="region"
      aria-label={translate("craftPin.stageLabel")}
      data-craft-pin-stage="true"
      onKeyDown={handleStageKeyDown}
    >
      <img src={photoSrc} alt={photoAlt} className="cpps-photo" draggable={false} />

      {CRAFT_PIN_ZONES.map((zone) => {
        const isActive = activeDot === zone.id;
        const count = zoneCounts[zone.id];
        const zoneLabel = translate(`craftPin.zone.${zone.id}` as CraftPinStageKey);
        return (
          <button
            key={zone.id}
            type="button"
            data-craft-pin={zone.id}
            aria-pressed={isActive}
            aria-label={translate("craftPin.pinAria", { zone: zoneLabel, count })}
            className={`fc-pin cpps-pin${isActive ? " is-active" : ""}${count > 0 ? " is-done" : ""}`}
            style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => handlePinClick(zone.id)}
          >
            <span className="fc-pin-dot cpps-pin-dot" aria-hidden="true" />
            <span>{zoneLabel}</span>
            {count > 0 && <span className="cpps-pin-count">{count}</span>}
          </button>
        );
      })}

      <div
        className="cpps-capsule"
        role="toolbar"
        aria-label={translate("craftPin.capsuleAria")}
        data-craft-bottom-capsule="true"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {confirmedSelections.length > 0 ? (
          <ul
            className="cpps-capsule-chips"
            aria-label={translate("craftPin.selectedGroup")}
          >
            {confirmedSelections.map((selection) => {
              const entry = getLocalCraft(selection.id);
              const label = entry ? labelFor(entry) : selection.label;
              const title = entry
                ? citeSource(entry.bookRefs[0], translate, isChinese)
                : selection.bookRef;
              return (
                <li key={selection.id}>
                  <button
                    type="button"
                    className="cpps-capsule-chip is-confirmed"
                    aria-label={translate("craftPin.remove", { label })}
                    title={title}
                    onClick={() => removeSelection(selection.id)}
                  >
                    <FamilyIcon familyId={selection.familyId} size={15} />
                    <span>{label}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          quickPicks.length > 0 && (
            <ul
              className="cpps-capsule-chips"
              aria-label={translate("craftPin.suggestedGroup")}
            >
              {quickPicks.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="cpps-capsule-chip"
                    aria-label={addAriaLabel(entry)}
                    title={citeSource(entry.bookRefs[0], translate, isChinese)}
                    onClick={() => toggleQuickEntry(entry)}
                  >
                    <FamilyIcon familyId={entry.familyId} size={15} />
                    <span>{labelFor(entry)}</span>
                    <Plus size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        {(confirmedSelections.length > 0 || quickPicks.length > 0) && (
          <span className="cpps-capsule-sep" aria-hidden="true" />
        )}

        <button
          type="button"
          className="cpps-all-btn"
          data-open-craft-node="all"
          aria-label={translate("craftPin.openAllAria", { total: totalCrafts })}
          onClick={() => onOpenCraftNode?.("all")}
        >
          <span>{translate("craftPin.openAll", { total: totalCrafts })}</span>
          <span className="cpps-kbd" aria-hidden="true">
            {translate("craftPin.shortcutHint")}
          </span>
        </button>
      </div>
    </div>
  );
}

export function CraftDetailNodePanel({
  garment,
  zone,
  selections,
  onChange,
  onChangeZone,
  onOpen2dNode,
  onLaunchLocal3D,
}: CraftDetailNodePanelProps) {
  const { isChinese, translate, labelFor } = useCraftCopy();
  const totalCrafts = LOCAL_CRAFT_CATALOG.length;
  const bodyRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [familyFilter, setFamilyFilter] = useState<BookCraftFamilyId | null>(null);
  const [tier, setTier] = useState<LocalCraftTier | null>(null);
  const [limit, setLimit] = useState(NODE_PAGE_SIZE);

  useEffect(() => {
    setFamilyFilter(null);
    setLimit(NODE_PAGE_SIZE);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [zone]);

  const selectedIds = useMemo(() => new Set(selections.map(({ id }) => id)), [selections]);
  const confirmedSelections = useMemo(
    () => selections.filter(({ status }) => status === "confirmed"),
    [selections],
  );
  const zoneCounts = useMemo(() => countByZone(confirmedSelections), [confirmedSelections]);
  const recommendedIds = useMemo(
    () => new Set(recommendLocalCrafts(garment, selectedIds).map(({ id }) => id)),
    [garment, selectedIds],
  );

  const availableFamilies: readonly BookCraftFamilyId[] = useMemo(
    () =>
      zone === "all"
        ? LOCAL_CRAFT_FAMILIES.map(({ id }) => id)
        : getCraftPinZone(zone).families,
    [zone],
  );

  const activeFamily = useMemo(() => {
    if (!familyFilter) return null;
    return availableFamilies.includes(familyFilter) ? familyFilter : null;
  }, [familyFilter, availableFamilies]);

  const results = useMemo(() => {
    let matched: LocalCraftEntry[];
    if (activeFamily) {
      matched = searchLocalCrafts(query, { familyId: activeFamily, tier });
    } else if (zone === "all") {
      matched = searchLocalCrafts(query, { tier });
    } else {
      const allowed = new Set<BookCraftFamilyId>(getCraftPinZone(zone).families);
      matched = searchLocalCrafts(query, { tier }).filter((entry) => allowed.has(entry.familyId));
    }

    if (!query.trim() && !tier && recommendedIds.size > 0) {
      const prioritized: LocalCraftEntry[] = [];
      const rest: LocalCraftEntry[] = [];
      for (const entry of matched) {
        if (recommendedIds.has(entry.id)) prioritized.push(entry);
        else rest.push(entry);
      }
      return [...prioritized, ...rest];
    }
    return matched;
  }, [query, activeFamily, tier, zone, recommendedIds]);

  const bookFamilies: readonly BookCraftFamilyId[] | null = useMemo(() => {
    if (activeFamily) return [activeFamily];
    if (zone === "all") return null;
    return getCraftPinZone(zone).families;
  }, [activeFamily, zone]);

  function resetScroll() {
    setLimit(NODE_PAGE_SIZE);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }

  function removeSelection(id: string) {
    onChange(selections.filter((selection) => selection.id !== id));
  }

  function toggleEntry(entry: LocalCraftEntry) {
    if (selectedIds.has(entry.id)) {
      removeSelection(entry.id);
      return;
    }
    onChange([...selections, buildCraftSelection(entry, translate, isChinese)]);
  }

  return (
    <div
      className="cpps-node-panel"
      data-craft-detail-node="true"
      data-craft-zone={zone}
    >
      <div className="cpps-node-controls">
        <div
          className="cpps-pill-row cpps-zone-row"
          role="group"
          aria-label={translate("craftPin.familiesAria")}
        >
          <button
            type="button"
            className="cpps-pill"
            data-craft-zone-tab="all"
            aria-pressed={zone === "all"}
            onClick={() => {
              onChangeZone("all");
              setFamilyFilter(null);
              resetScroll();
            }}
          >
            {translate("craftPin.allFamilies", { total: totalCrafts })}
          </button>
          {CRAFT_PIN_ZONES.map((pinZone) => {
            const count = zoneCounts[pinZone.id];
            return (
              <button
                key={pinZone.id}
                type="button"
                className="cpps-pill"
                data-craft-zone-tab={pinZone.id}
                aria-pressed={zone === pinZone.id}
                onClick={() => {
                  onChangeZone(pinZone.id);
                  setFamilyFilter(null);
                  resetScroll();
                }}
              >
                <span>{translate(`craftPin.zone.${pinZone.id}` as CraftPinStageKey)}</span>
                {count > 0 && <span className="cpps-pill-badge">{count}</span>}
              </button>
            );
          })}
        </div>

        <label className="cpps-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            aria-label={translate("craftPin.searchLabel")}
            placeholder={
              zone === "all"
                ? translate("craftPin.spotlightPlaceholder", { total: totalCrafts })
                : translate("craftPin.searchPlaceholder")
            }
            onChange={(event) => {
              setQuery(event.target.value);
              resetScroll();
            }}
          />
          <span className="cpps-node-count">
            {translate("craftPin.popoverCount", { count: results.length })}
          </span>
        </label>

        {availableFamilies.length > 1 && (
          <div
            className="cpps-pill-row"
            role="group"
            aria-label={translate("craftPin.familiesAria")}
          >
            {availableFamilies.map((familyId) => (
              <button
                key={familyId}
                type="button"
                className="cpps-pill"
                data-craft-family={familyId}
                aria-pressed={activeFamily === familyId}
                onClick={() => {
                  setFamilyFilter(activeFamily === familyId ? null : familyId);
                  resetScroll();
                }}
              >
                <FamilyIcon familyId={familyId} size={15} />
                <span>{translate(`craftPin.family.${familyId}` as CraftPinStageKey)}</span>
              </button>
            ))}
          </div>
        )}

        <div
          className="cpps-pill-row"
          role="group"
          aria-label={translate("craftPin.tiersAria")}
        >
          {([null, ...LOCAL_CRAFT_TIERS] as const).map((tierValue) => (
            <button
              key={tierValue ?? "all"}
              type="button"
              className="cpps-pill"
              data-craft-tier={tierValue ?? "all"}
              aria-pressed={tier === tierValue}
              onClick={() => {
                setTier(tierValue);
                resetScroll();
              }}
            >
              {translate(
                tierValue
                  ? (`craftPin.${tierValue}` as CraftPinStageKey)
                  : "craftPin.all",
              )}
            </button>
          ))}
        </div>

        {confirmedSelections.length > 0 && (
          <ul
            className="cpps-node-selected"
            aria-label={translate("craftPin.selectedGroup")}
          >
            {confirmedSelections.map((selection) => {
              const entry = getLocalCraft(selection.id);
              const label = entry ? labelFor(entry) : selection.label;
              return (
                <li key={selection.id}>
                  <button
                    type="button"
                    className="cpps-capsule-chip is-confirmed"
                    aria-label={translate("craftPin.remove", { label })}
                    onClick={() => removeSelection(selection.id)}
                  >
                    <FamilyIcon familyId={selection.familyId} size={14} />
                    <span>{label}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div ref={bodyRef} className="cpps-node-body">
        {results.length === 0 ? (
          <p className="cpps-empty" role="status">
            {translate("craftPin.empty")}
          </p>
        ) : (
          <ul className="cpps-node-list">
            {results.slice(0, limit).map((entry) => {
              const label = labelFor(entry);
              const isSelected = selectedIds.has(entry.id);
              const ref = entry.bookRefs[0];
              const has2dAction = Boolean(
                entry.atlasRefId && onOpen2dNode && (entry.tier === "tier_b_2d" || !onLaunchLocal3D),
              );
              const has3dAction = Boolean(entry.local3dZone && onLaunchLocal3D);

              return (
                <li
                  key={entry.id}
                  className={`cpps-row${isSelected ? " is-selected" : ""}`}
                  data-craft-entry={entry.id}
                >
                  <button
                    type="button"
                    className="cpps-row-main"
                    aria-pressed={isSelected}
                    aria-label={
                      isSelected
                        ? translate("craftPin.remove", { label })
                        : translate("craftPin.add", { label })
                    }
                    title={citeSource(ref, translate, isChinese)}
                    onClick={() => toggleEntry(entry)}
                  >
                    <span className="cpps-row-icon">
                      <FamilyIcon familyId={entry.familyId} size={18} />
                    </span>
                    <span className="cpps-row-text">
                      <span className="cpps-row-label">{label}</span>
                      <span className="cpps-row-meta">
                        <span>{citePage(ref, translate)}</span>
                        <span
                          className={`cpps-tier-badge${entry.tier === "tier_a_3d" ? " is-3d" : ""}`}
                        >
                          {translate(`craftPin.${entry.tier}` as CraftPinStageKey)}
                        </span>
                      </span>
                      {isChinese && entry.hint && (
                        <span className="cpps-row-hint">{entry.hint}</span>
                      )}
                    </span>
                    <span className="cpps-row-toggle" aria-hidden="true">
                      {isSelected ? <Check size={14} /> : <Plus size={14} />}
                    </span>
                  </button>

                  {has2dAction && entry.atlasRefId && onOpen2dNode && (
                    <button
                      type="button"
                      className="cpps-row-action"
                      data-open-2d-node={entry.id}
                      aria-label={translate("craftPin.check2dLabel", { label })}
                      title={translate("craftPin.check2d")}
                      onClick={() =>
                        onOpen2dNode({
                          id: entry.id,
                          atlasRefId: entry.atlasRefId as string,
                          label: entry.label,
                          labelEn: entry.labelEn,
                        })
                      }
                    >
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </button>
                  )}

                  {!has2dAction && has3dAction && entry.local3dZone && onLaunchLocal3D && (
                    <button
                      type="button"
                      className="cpps-row-action"
                      data-open-3d-zone={entry.local3dZone}
                      aria-label={translate("craftPin.check3dLabel", { label })}
                      title={translate("craftPin.check3d")}
                      onClick={() => onLaunchLocal3D(entry.local3dZone as string)}
                    >
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {results.length > limit && (
          <div className="cpps-more-row">
            <button
              type="button"
              className="cpps-more-btn"
              onClick={() => setLimit((prev) => prev + NODE_PAGE_SIZE)}
            >
              {translate("craftPin.more", {
                count: Math.min(NODE_PAGE_SIZE, results.length - limit),
              })}
            </button>
          </div>
        )}

        <CraftBookReferences
          query={query}
          familyIds={bookFamilies}
          translate={translate}
          isChinese={isChinese}
        />
      </div>
    </div>
  );
}

export function Pattern2dNodePanel({
  entryId,
  atlasRefId,
  label,
  labelEn,
  onReceipt,
}: Pattern2dNodePanelProps) {
  const { isChinese, translate } = useCraftCopy();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const loadedRef = useRef(false);
  const [receiptStatus, setReceiptStatus] = useState<string | null>(null);

  const displayLabel = isChinese ? label : labelEn;
  const baseUrl = import.meta.env?.BASE_URL ?? "/app/";
  const atlasSrc = `${baseUrl}data/check-garment.html?gate=1`;

  const postOpen = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      {
        type: "check-garment.open.v1",
        entry: { id: atlasRefId },
      },
      window.location.origin,
    );
  }, [atlasRefId]);

  useEffect(() => {
    setReceiptStatus(null);
    if (loadedRef.current) {
      postOpen();
    }
  }, [atlasRefId, postOpen]);

  useEffect(() => {
    const receiveCheck = (event: MessageEvent) => {
      if (
        !frameRef.current?.contentWindow ||
        event.source !== frameRef.current.contentWindow ||
        event.origin !== window.location.origin ||
        event.data?.type !== "check-garment.reference.v1"
      ) {
        return;
      }
      const returned = patternReference(event.data.entry);
      if (!returned || returned.id !== atlasRefId) return;
      setReceiptStatus(returned.status);
      onReceipt(returned.status);
    };
    window.addEventListener("message", receiveCheck);
    return () => window.removeEventListener("message", receiveCheck);
  }, [atlasRefId, onReceipt]);

  return (
    <div
      className="cpps-pattern-node"
      data-pattern-2d-node="true"
      data-pattern-entry={entryId}
      data-atlas-ref={atlasRefId}
    >
      <header className="cpps-pattern-head">
        <span className="cpps-pattern-title">{displayLabel}</span>
        {receiptStatus && (
          <span
            className={`cpps-pattern-receipt is-${receiptStatus.toLowerCase()}`}
            data-pattern-receipt={receiptStatus}
          >
            {translate("craftPin.receipt", {
              result: translate(`craftPin.result.${receiptStatus}` as CraftPinStageKey),
            })}
          </span>
        )}
      </header>
      <iframe
        ref={frameRef}
        className="cpps-pattern-frame"
        title={translate("craftPin.check2dLabel", { label: displayLabel })}
        src={atlasSrc}
        onLoad={() => {
          loadedRef.current = true;
          postOpen();
        }}
      />
    </div>
  );
}
