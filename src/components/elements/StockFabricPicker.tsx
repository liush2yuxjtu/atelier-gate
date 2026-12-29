import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ERP_STRETCH_TIERS, getErpStretchTier } from "../../../shared/fabric-stretch-tiers.mjs";
import { loadCompanyStock, loadStockFabrics, type FabricCatalogEntry } from "../../lib/fabricCatalog";
import { useI18n, type MessageKey } from "../../lib/i18n";
import type { FabricElasticityTier, FabricSelection } from "../../lib/types";

const PAGE_SIZE = 12;
// Ordered 4 -> 3 -> 2 -> 1 to match company ERP stretch codes (4=none -> 1=high)
const ALL_TIERS = ["all", ...ERP_STRETCH_TIERS.map((entry) => entry.tier)] as const;
const normalize = (value: string) => value.normalize("NFKC").toLowerCase().trim();

export function StockFabricPicker({
  selected,
  choose,
  tierFilter,
  onTierFilterChange,
}: {
  selected: FabricSelection | null;
  choose: (entry: FabricCatalogEntry) => number | null;
  tierFilter?: FabricElasticityTier | "all";
  onTierFilterChange?: (tier: FabricElasticityTier | "all") => void;
}) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [internalTier, setInternalTier] = useState<FabricElasticityTier | "all">("all");
  const tier = tierFilter ?? internalTier;
  const setTier = (next: FabricElasticityTier | "all") => {
    setInternalTier(next);
    onTierFilterChange?.(next);
  };
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [entries, setEntries] = useState<FabricCatalogEntry[]>();
  const [additional, setAdditional] = useState<FabricCatalogEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const [blockedChest, setBlockedChest] = useState<number | null>(null);
  const supplementalUrl = import.meta.env.VITE_ATELIER_FABRIC_CATALOG_URL;

  useEffect(() => {
    let active = true;
    void loadCompanyStock().then((stock) => {
      if (active) setEntries(stock);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!supplementalUrl) return;
    const request = new AbortController();
    void loadStockFabrics(supplementalUrl, request.signal).then(setAdditional).catch(() => {});
    return () => request.abort();
  }, [supplementalUrl]);

  const results = useMemo(() => {
    const company = entries ?? [];
    const known = new Set(company.map((entry) => entry.skuId));
    const tokens = normalize(query).split(/\s+/).filter(Boolean);
    return [...company, ...additional.filter((entry) => !known.has(entry.skuId))].filter((entry) => {
      if (tier !== "all" && entry.elasticityTier !== tier) return false;
      const fields = normalize([
        entry.skuId, entry.company?.spu, entry.name[locale], entry.company?.composition,
      ].filter(Boolean).join(" "));
      return tokens.every((token) => fields.includes(token));
    });
  }, [entries, additional, locale, query, tier]);

  const pageCount = Math.ceil(results.length / PAGE_SIZE);
  const activePage = Math.min(page, Math.max(0, pageCount - 1));

  return (
    <>
      <div className="stock-tools">
        <label className="stock-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label={t("v2.catalog.search")} placeholder={t("v2.catalog.search")}
            value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} />
        </label>
        <div className="spec-segments" role="group" aria-label={t("v2.catalog.filter")}>
          {ALL_TIERS.map((value) => (
            <button type="button" key={value} aria-pressed={tier === value}
              data-tier-filter={value}
              onClick={() => { setTier(value); setPage(0); }}>
              {value === "all"
                ? t("v2.catalog.all")
                : t(`dfc.tier.${getErpStretchTier(value).erpCode}.short` as MessageKey)}
            </button>
          ))}
        </div>
      </div>
      {tier !== "all" ? (
        <p className="dfc-tier-guide" role="status" data-active-tier-guide={tier}>
          <strong>{t(`dfc.tier.${getErpStretchTier(tier).erpCode}.short` as MessageKey)}</strong>
          <span> · {getErpStretchTier(tier).weftRange} · {t(`dfc.tier.${getErpStretchTier(tier).erpCode}.route` as MessageKey)}</span>
        </p>
      ) : null}
      {blockedChest !== null ? (
        <p className="spec-warning" role="status">{t("v2.catalog.unlockChest", { value: blockedChest })}</p>
      ) : null}
      {failed ? (
        <p className="spec-stock-note" role="status">
          {t("v2.catalog.failed")}
          <button type="button" className="spec-text-button" onClick={() => {
            setFailed(false);
            setAttempt((value) => value + 1);
          }}>{t("v2.catalog.retry")}</button>
        </p>
      ) : null}
      <p className="spec-quiet" role="status">
        {entries || additional.length > 0
          ? results.length > 0 ? t("v2.catalog.count", { count: results.length }) : t("v2.catalog.empty")
          : !failed ? t("v2.catalog.loading") : ""}
      </p>
      <div className="stock-grid">
        {results.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE).map((entry) => {
          const company = entry.company;
          const isSelected = selected?.skuId === entry.skuId ||
            Boolean(company && selected?.company?.colorCard === company.colorCard);
          const width = company?.widthCm;
          return (
            <button key={entry.skuId} type="button" aria-pressed={isSelected} data-selected={isSelected}
              data-stock-card={entry.skuId} className="luna-opt spec-option spec-swatch-option"
              onClick={() => setBlockedChest(choose(entry))}>
              <span className="spec-swatch" data-fabric={entry.fabricClass}
                style={{ "--swatch-color": entry.color } as CSSProperties} aria-hidden="true" />
              <span className="spec-quiet" title={company?.elasticitySource
                ? t(`v2.catalog.tierSource.${company.elasticitySource}`) : undefined}>
                {company?.colorCard ?? entry.skuId} · {t(`dfc.tier.${getErpStretchTier(entry.elasticityTier).erpCode}.short` as MessageKey)}
              </span>
              <strong>{entry.name[locale]}</strong>
              {company ? <span className="spec-quiet">{company.spu}</span> : null}
              <span className="spec-quiet" title={company?.gsmSource
                ? t(`v2.catalog.gsmSource.${company.gsmSource}`) : undefined}>
                {width === undefined ? t("v2.catalog.weight", { gsm: entry.physics.gsm })
                  : t("v2.catalog.dimensions", { gsm: entry.physics.gsm, width })}
                {entry.feel ? " · " + entry.feel[locale] : ""}
              </span>
              {company ? <span className="spec-quiet">{company.composition || t("v2.catalog.noComposition")}</span> : null}
              {company?.gsmSource === "estimated" ? (
                <span className="spec-warning">{t("v2.catalog.gsmSource.estimated")}</span>
              ) : null}
              {company?.risk.map((risk) => <span className="spec-warning" key={risk.en}>{risk[locale]}</span>)}
            </button>
          );
        })}
      </div>
      {pageCount > 1 ? (
        <nav className="stock-pagination" aria-label={t("v2.catalog.results")}>
          <button type="button" aria-label={t("v2.catalog.prev")} disabled={activePage === 0}
            onClick={() => setPage(activePage - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
          <span>{activePage + 1} / {pageCount}</span>
          <button type="button" aria-label={t("v2.catalog.next")} disabled={activePage + 1 >= pageCount}
            onClick={() => setPage(activePage + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
        </nav>
      ) : null}
    </>
  );
}
