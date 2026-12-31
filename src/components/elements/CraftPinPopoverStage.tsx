import { PinnedPhoto } from "./PinnedPhoto";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ArrowUpRight, Check, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import {
  getLocalCraft,
  LOCAL_CRAFT_CATALOG,
  LOCAL_CRAFT_FAMILIES,
  LOCAL_CRAFT_TIERS,
  recommendLocalCrafts,
  searchLocalCrafts,
  type LocalCraftEntry,
} from "../../../shared/local-craft-families.mjs";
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
  onLaunchLocal3D?: (zone: string) => void;
}

type CopyParams = Record<string, string | number>;
type Translate = (key: CraftPinStageKey, params?: CopyParams) => string;

const NODE_PAGE_SIZE = 24;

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
): LocalCraftSelection {
  return {
    id: entry.id,
    familyId: entry.familyId,
    tier: entry.tier,
    label: entry.label,
    local3dZone: entry.local3dZone,
    status: "confirmed",
    selectedAt: new Date().toISOString(),
  };
}

export function CraftPinPopoverStage({
  garment,
  activeDot,
  onSelectDot,
  selections,
  onChange,
  onOpenCraftNode,
}: CraftPinPopoverStageProps) {
  const { translate, labelFor, displayGarmentTitle } = useCraftCopy();
  const totalCrafts = LOCAL_CRAFT_CATALOG.length;

  const confirmedSelections = useMemo(
    () => selections.filter(({ status }) => status === "confirmed"),
    [selections],
  );
  const zoneCounts = useMemo(() => countByZone(confirmedSelections), [confirmedSelections]);

  const removeSelection = useCallback(
    (id: string) => {
      onChange(selections.filter((selection) => selection.id !== id));
    },
    [onChange, selections],
  );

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

  const showingBack = activeDot === "closure" && Boolean(garment.backImage);
  const photoSrc = showingBack && garment.backImage ? garment.backImage : garment.frontImage;
  const garmentTitle = displayGarmentTitle(garment);
  const photoAlt = translate(
    showingBack ? "craftPin.garmentBackAlt" : "craftPin.garmentFrontAlt",
    { title: garmentTitle },
  );
  const visibleConfirmed = confirmedSelections.slice(0, 4);

  return (
    <div
      className="cpps-stage"
      tabIndex={-1}
      role="region"
      aria-label={translate("craftPin.stageLabel")}
      data-craft-pin-stage="true"
      onKeyDown={handleStageKeyDown}
    >
      <PinnedPhoto key={photoSrc} src={photoSrc} alt={photoAlt}>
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
      </PinnedPhoto>
      <div
        className="cpps-capsule"
        role="toolbar"
        aria-label={translate("craftPin.capsuleAria")}
        data-craft-bottom-capsule="true"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {visibleConfirmed.length > 0 && (
          <>
            <ul
              className="cpps-capsule-chips"
              aria-label={translate("craftPin.selectedGroup")}
            >
              {visibleConfirmed.map((selection) => {
                const entry = getLocalCraft(selection.id);
                const label = entry ? labelFor(entry) : selection.label;
                return (
                  <li key={selection.id}>
                    <button
                      type="button"
                      className="cpps-capsule-chip is-confirmed"
                      style={{ padding: "0 7px", minWidth: "30px", justifyContent: "center" }}
                      aria-label={translate("craftPin.remove", { label })}
                      title={label}
                      onClick={() => removeSelection(selection.id)}
                    >
                      <FamilyIcon familyId={selection.familyId} size={15} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <span className="cpps-capsule-sep" aria-hidden="true" />
          </>
        )}

        <button
          type="button"
          className="cpps-all-btn"
          data-open-craft-node="all"
          aria-label={translate("craftPin.openAllAria", { total: totalCrafts })}
          title={translate("craftPin.openAllAria", { total: totalCrafts })}
          onClick={() => onOpenCraftNode?.("all")}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>{totalCrafts}</span>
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
    onChange([...selections, buildCraftSelection(entry)]);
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
            placeholder={translate("craftPin.searchLabel")}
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

      <div ref={bodyRef} className="cpps-node-body" data-scroll-list="true">
        {results.length === 0 ? (
          <p className="cpps-empty" role="status">
            {translate("craftPin.empty")}
          </p>
        ) : (
          <ul className="cpps-node-list">
            {results.slice(0, limit).map((entry) => {
              const label = labelFor(entry);
              const isSelected = selectedIds.has(entry.id);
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
                    title={label}
                    onClick={() => toggleEntry(entry)}
                  >
                    <span className="cpps-row-icon">
                      <FamilyIcon familyId={entry.familyId} size={18} />
                    </span>
                    <span className="cpps-row-text">
                      <span className="cpps-row-label">{label}</span>
                      <span className="cpps-row-meta">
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

                  {has3dAction && entry.local3dZone && onLaunchLocal3D && (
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
      </div>
    </div>
  );
}
