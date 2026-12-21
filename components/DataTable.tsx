"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { COLUMNS, type Column } from "./columns";
import { Chevron, Chip, Menu, MenuItem, MenuSeparator, Segmented, Toast, useFlash } from "./ui";
import { downloadBlob, slugify, toCsv, toTsv, type Cell } from "@/lib/export";
import type { CityRow, OrganicLabel, Verdict } from "@/lib/types";

type Filters = {
  search: string;
  states: string[];
  tiers: CityRow["tier"][];
  minPopulation: number | "";
  minVolume: number | "";
  minCpc: number | "";
  minAdsIndex: number | "";
  minAds: number | "";
  maxOrganic: number | "";
  minScore: number | "";
  minAdsScore: number | "";
  minEase: number | "";
  organic: OrganicLabel[];
  verdicts: Verdict[];
};

const EMPTY: Filters = {
  search: "", states: [], tiers: [], minPopulation: "", minVolume: "", minCpc: "", minAdsIndex: "", minAds: "",
  maxOrganic: "", minScore: "", minAdsScore: "", minEase: "", organic: [], verdicts: [],
};

const VERDICTS: Verdict[] = ["Target", "Target?", "Ads only", "Easy, low value", "Skip"];

/** "High ads / low organic" preset = Target rows (Target? = organic still estimated, shown until you untick it). */
const PRESET_VERDICTS: Verdict[] = ["Target", "Target?"];

const PAGE_SIZE = 100;

export type ActionContext = {
  /** Rows an action should apply to: the selected rows when "Selected" scope is active, else all filtered rows. */
  target: CityRow[];
  scope: "selected" | "all";
  selected: CityRow[];
  filtered: CityRow[];
  /** Readable list of active filters (plus the selection), for report summaries. */
  filters: string[];
  flash: (message: string) => void;
  clearSelection: () => void;
};

type Props = {
  /** Row ids must be unique. */
  rows: CityRow[];
  /** Base name for exported files. */
  exportName: string;
  /** Columns shown before the standard ones (e.g. Niche, Note on the lists page). */
  extraColumns?: Column[];
  /** Extra free-text to match in the search box, per row id. */
  searchText?: (r: CityRow) => string;
  /** Page-specific buttons (save to list, remove…). */
  actions?: (ctx: ActionContext) => ReactNode;
  /** Extra items at the top of the Export menu (e.g. the full Excel report). */
  exportActions?: (ctx: ActionContext, close: () => void) => ReactNode;
  /** Remembers which columns are shown (per browser) under this name, e.g. "research". */
  storageKey?: string;
};

const COLUMNS_KEY = (name: string) => `niche-locator:columns:${name}`;

type Sort = { key: string; dir: "asc" | "desc" };

/**
 * View settings per table (storageKey) kept for the whole session, so a new run / new keywords /
 * another list keep your hidden columns, filters and sort — even if browser storage is blocked.
 */
const sessionViews = new Map<string, { visible: string[]; filters: Filters; sort: Sort }>();

/** Columns added after column choices started being saved; shown once to people with saved choices. */
const ADDED_LATER = ["areaCode", "adsCount"];
const SEEN_KEY = (name: string) => `${COLUMNS_KEY(name)}:seen`;

function loadVisible(name: string | undefined, fallback: string[], known: Set<string>): Set<string> {
  if (!name) return new Set(fallback);
  const mem = sessionViews.get(name);
  if (mem) return new Set(mem.visible.filter((k) => known.has(k)));
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY(name)) ?? "null") as string[] | null;
    if (Array.isArray(saved)) {
      // Default columns that didn't exist when the choice was saved start visible.
      const seenRaw = JSON.parse(localStorage.getItem(SEEN_KEY(name)) ?? "null") as string[] | null;
      const seen = new Set(seenRaw ?? [...known].filter((k) => !ADDED_LATER.includes(k)));
      return new Set([...saved, ...fallback.filter((k) => !seen.has(k))].filter((k) => known.has(k)));
    }
  } catch {
    // per-browser convenience only
  }
  return new Set(fallback);
}

export default function DataTable({ rows, exportName, extraColumns = [], searchText, actions, exportActions, storageKey }: Props) {
  const allColumns = useMemo(() => [...extraColumns, ...COLUMNS], [extraColumns]);
  const defaultVisible = useMemo(() => allColumns.filter((c) => c.defaultVisible).map((c) => c.key), [allColumns]);
  const [filters, setFilters] = useState<Filters>(() => (storageKey && sessionViews.get(storageKey)?.filters) || EMPTY);
  const [sort, setSort] = useState<Sort>(() => (storageKey && sessionViews.get(storageKey)?.sort) || { key: "score", dir: "desc" });
  const [visible, setVisibleState] = useState<Set<string>>(() => {
    const all = [...extraColumns, ...COLUMNS];
    return loadVisible(storageKey, all.filter((c) => c.defaultVisible).map((c) => c.key), new Set(all.map((c) => c.key)));
  });
  /** Update shown columns and remember the choice for next time. */
  const setVisible = (next: Set<string> | ((v: Set<string>) => Set<string>)) => {
    setVisibleState((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      if (storageKey) {
        try {
          localStorage.setItem(COLUMNS_KEY(storageKey), JSON.stringify([...value]));
          localStorage.setItem(SEEN_KEY(storageKey), JSON.stringify(allColumns.map((c) => c.key)));
        } catch {
          // per-browser convenience only
        }
      }
      return value;
    });
  };
  // Remember this table's view for the session (survives new results, which rebuild the table).
  useEffect(() => {
    if (storageKey) sessionViews.set(storageKey, { visible: [...visible], filters, sort });
  }, [storageKey, visible, filters, sort]);

  const hideColumn = (key: string) => setVisible((v) => {
    const n = new Set(v);
    n.delete(key);
    return n;
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scopePref, setScopePref] = useState<"selected" | "all">("selected");
  const [page, setPage] = useState(0);
  const [toast, flash] = useFlash();
  const [showFilters, setShowFilters] = useState(false);

  const states = useMemo(() => [...new Set(rows.map((r) => r.stateCode))].sort(), [rows]);
  const columns = allColumns.filter((c) => visible.has(c.key));

  const filtered = useMemo(() => {
    const f = filters;
    const q = f.search.trim().toLowerCase();
    const col = allColumns.find((c) => c.key === sort.key) ?? allColumns[0];
    return rows
      .filter((r) => {
        if (q && !`${r.city} ${r.state} ${r.stateCode} ${r.keyword} ${searchText?.(r) ?? ""}`.toLowerCase().includes(q)) return false;
        if (f.states.length && !f.states.includes(r.stateCode)) return false;
        if (f.tiers.length && !f.tiers.includes(r.tier)) return false;
        if (f.minPopulation !== "" && r.population < f.minPopulation) return false;
        if (f.minVolume !== "" && r.searchVolume < f.minVolume) return false;
        if (f.minCpc !== "" && r.cpc < f.minCpc) return false;
        if (f.minAdsIndex !== "" && (r.competitionIndex ?? 0) < f.minAdsIndex) return false;
        if (f.minAds !== "" && (r.adsCount ?? -1) < f.minAds) return false;
        if (f.maxOrganic !== "" && (r.organicDifficulty == null || r.organicDifficulty > f.maxOrganic)) return false;
        if (f.minScore !== "" && r.score < f.minScore) return false;
        if (f.minAdsScore !== "" && (r.adsScore ?? 0) < f.minAdsScore) return false;
        if (f.minEase !== "" && (r.organicEase ?? 0) < f.minEase) return false;
        if (f.verdicts.length && (!r.verdict || !f.verdicts.includes(r.verdict))) return false;
        if (f.organic.length && !f.organic.includes(r.organic)) return false;
        return true;
      })
      .sort((a, b) =>
        compare(col.value(a), col.value(b), sort.dir === "asc" ? 1 : -1) ||
        // Ties: higher Ads Score first — the goal is high ads value.
        compare(a.adsScore ?? null, b.adsScore ?? null, -1));
  }, [rows, filters, sort, allColumns, searchText]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const pageRows = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  const selectedRows = useMemo(() => filtered.filter((r) => selected.has(r.id)), [filtered, selected]);
  const scope: "selected" | "all" = selectedRows.length && scopePref === "selected" ? "selected" : "all";
  const target = scope === "selected" ? selectedRows : filtered;

  const updateFilters = (f: Filters) => {
    setFilters(f);
    setPage(0);
  };

  const exportData = () => ({
    headers: columns.map((c) => c.label),
    data: target.map((r) => columns.map((c) => c.value(r))),
  });

  const copy = async (withHeaders = true) => {
    const { headers, data } = exportData();
    if (!headers.length) return flash("All columns are hidden — show at least one under Columns.");
    try {
      const tsv = toTsv(headers, data);
      await navigator.clipboard.writeText(withHeaders ? tsv : tsv.split("\n").slice(1).join("\n"));
      flash(`Copied ${data.length} rows × ${headers.length} column${headers.length === 1 ? "" : "s"}${withHeaders ? "" : " (values only)"} — paste into Google Sheets or Excel.`);
    } catch {
      flash("Clipboard blocked by the browser. Use Export CSV instead.");
    }
  };

  const exportCsv = () => {
    const { headers, data } = exportData();
    downloadBlob(new Blob([toCsv(headers, data)], { type: "text/csv;charset=utf-8" }), `${slugify(exportName)}.csv`);
  };

  const exportXlsx = async () => {
    const { headers, data } = exportData();
    const { buildTableWorkbook, downloadWorkbook } = await import("@/lib/reportWorkbook");
    await downloadWorkbook(buildTableWorkbook(exportName, headers, data), `${slugify(exportName)}.xlsx`);
  };

  const toggleSort = (c: Column) =>
    setSort((s) => (s.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: c.numeric ? "desc" : "asc" }));

  const allSelected = filtered.length > 0 && selectedRows.length === filtered.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(filtered.map((r) => r.id)));
  const toggleRow = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const filterList = describeFilters(filters);
  if (scope === "selected") filterList.push(`Selected rows: ${selectedRows.length}`);
  const presetActive = filters.verdicts.length > 0 && filters.verdicts.every((v) => PRESET_VERDICTS.includes(v));
  const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  /** Filters hidden under "More filters", counted on its button. */
  const advancedCount = [filters.minAdsScore, filters.minEase, filters.minCpc, filters.minAdsIndex, filters.minAds, filters.maxOrganic,
    filters.minVolume, filters.minPopulation, filters.minScore].filter((v) => v !== "").length +
    filters.states.length + filters.tiers.length + filters.organic.length;
  const anyFilter = describeFilters(filters).length > 0;
  const ctx: ActionContext = { target, scope, selected: selectedRows, filtered, filters: filterList, flash, clearSelection: () => setSelected(new Set()) };
  const set = <K extends keyof Filters>(key: K) => (v: Filters[K]) => updateFilters({ ...filters, [key]: v });

  return (
    <section className="card">
      {/* Filters */}
      <div className="space-y-3 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Preset" value={presetActive ? "preset" : "all"}
            onChange={(v) => updateFilters(v === "preset" ? { ...filters, verdicts: PRESET_VERDICTS } : { ...filters, verdicts: [] })}
            options={[
              { value: "all", label: "All rows" },
              { value: "preset", label: "High Ads · Low Organic", title: "Verdict Target / Target?: Ads Score ≥ 60 and Organic Ease ≥ 60. Untick “Target?” to show only confirmed rows." },
            ]} />
          <div className="relative">
            <svg className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" width="13" height="13" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <input className="input w-52 rounded-full py-1 pl-8" placeholder="Search city, state, niche…" aria-label="Search rows"
              value={filters.search} onChange={(e) => set("search")(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Verdict">
            {VERDICTS.map((v) => (
              <Chip key={v} on={filters.verdicts.includes(v)} onClick={() => set("verdicts")(toggleIn(filters.verdicts, v))}>{v}</Chip>
            ))}
          </div>
          <button type="button" className={advancedCount ? "btn-tinted" : "btn"} aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}>
            Filters{advancedCount > 0 && ` · ${advancedCount}`}
            <Chevron open={showFilters} />
          </button>
          {anyFilter && <button type="button" className="btn-ghost" onClick={() => updateFilters(EMPTY)}>Reset</button>}
        </div>
        {showFilters && (
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-xl bg-surface-2 p-3">
            <NumField label="Min Ads Score" value={filters.minAdsScore} onChange={set("minAdsScore")} />
            <NumField label="Min Organic Ease" value={filters.minEase} onChange={set("minEase")} />
            <NumField label="Min Score" value={filters.minScore} onChange={set("minScore")} />
            <NumField label="Min CPC $" value={filters.minCpc} onChange={set("minCpc")} />
            <NumField label="Min Ads Index" value={filters.minAdsIndex} onChange={set("minAdsIndex")} />
            <NumField label="Min ads seen" value={filters.minAds} onChange={set("minAds")} />
            <NumField label="Max Organic Diff." value={filters.maxOrganic} onChange={set("maxOrganic")} />
            <NumField label="Min Searches" value={filters.minVolume} onChange={set("minVolume")} />
            <NumField label="Min Population" value={filters.minPopulation} onChange={set("minPopulation")} />
            <label className="flex flex-col gap-1">
              <span className="hint">State</span>
              <select className="input w-28" value=""
                onChange={(e) => e.target.value && set("states")([...new Set([...filters.states, e.target.value])])}>
                <option value="">Add…</option>
                {states.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <Group label="Market size">
              {(["Major", "Mid", "Small"] as CityRow["tier"][]).map((t) => (
                <Chip key={t} on={filters.tiers.includes(t)} onClick={() => set("tiers")(toggleIn(filters.tiers, t))}>{t}</Chip>
              ))}
            </Group>
            <Group label="Organic competition">
              {(["Low", "Medium", "High"] as OrganicLabel[]).map((l) => (
                <Chip key={l} on={filters.organic.includes(l)} onClick={() => set("organic")(toggleIn(filters.organic, l))}>{l}</Chip>
              ))}
            </Group>
            {filters.states.length > 0 && (
              <div className="flex w-full flex-wrap gap-1">
                {filters.states.map((s) => (
                  <button key={s} type="button" onClick={() => set("states")(filters.states.filter((x) => x !== s))}
                    className="chip border-transparent bg-accent-soft text-accent" aria-label={`Remove ${s}`}>
                    {s} <span aria-hidden>×</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <span className="text-[13px] text-ink-2">
          <span className="font-medium text-ink">{filtered.length.toLocaleString()}</span> of {rows.length.toLocaleString()} rows
          {selectedRows.length > 0 && (
            <> · <span className="font-medium text-ink">{selectedRows.length}</span> selected{" "}
              <button type="button" className="btn-ghost px-1.5" onClick={() => setSelected(new Set())}>Clear</button></>
          )}
        </span>
        {selectedRows.length > 0 && (
          <Segmented label="Apply actions to" value={scope} onChange={setScopePref}
            options={[
              { value: "selected", label: `Selected (${selectedRows.length})` },
              { value: "all", label: `All filtered (${filtered.length.toLocaleString()})` },
            ]} />
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {actions?.(ctx)}
          <Menu label={`Export${scope === "selected" ? ` (${target.length})` : ""}`} width="w-72"
            title="Copy and exports include only the shown columns">
            {(close) => (
              <>
                {exportActions?.(ctx, close)}
                {exportActions && <MenuSeparator />}
                <MenuItem onClick={() => { close(); void copy(true); }} hint="Paste into Google Sheets or Excel">Copy table</MenuItem>
                <MenuItem onClick={() => { close(); void copy(false); }} hint="Cell values only, no header row">Copy values only</MenuItem>
                <MenuItem onClick={() => { close(); exportCsv(); }}>Download CSV</MenuItem>
                <MenuItem onClick={() => { close(); void exportXlsx(); }}>Download table (Excel)</MenuItem>
              </>
            )}
          </Menu>
          <Menu label={`Columns ${columns.length}/${allColumns.length}`} width="w-64" title="Choose which columns to show">
            {() => (
              <div className="p-1.5">
                <p className="hint mb-2">Copy and exports include only the ticked columns, in this order.</p>
                <div className="mb-2 flex flex-wrap gap-1">
                  <button type="button" className="chip" onClick={() => setVisible(new Set(allColumns.map((c) => c.key)))}>Show all</button>
                  <button type="button" className="chip" onClick={() => setVisible(new Set())}>Hide all</button>
                  <button type="button" className="chip" onClick={() => setVisible(new Set(defaultVisible))}>Defaults</button>
                </div>
                <div className="max-h-72 overflow-auto">
                  {allColumns.map((c) => (
                    <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-[13px] hover:bg-surface-2">
                      <input type="checkbox" checked={visible.has(c.key)}
                        onChange={() => setVisible((v) => {
                          const n = new Set(v);
                          if (n.has(c.key)) n.delete(c.key);
                          else n.add(c.key);
                          return n;
                        })} />
                      {c.label}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </Menu>
        </div>
      </div>
      <Toast message={toast} />

      {/* Table */}
      <div className={`max-h-[70vh] overflow-auto border-t border-line ${pages > 1 ? "" : "rounded-b-2xl"}`}>
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] backdrop-blur">
            <tr className="border-b border-line">
              <th className="w-8 px-3 py-2.5">
                <input type="checkbox" aria-label="Select all filtered rows" title="Select all filtered rows (all pages)"
                  checked={allSelected} ref={(el) => { if (el) el.indeterminate = selectedRows.length > 0 && !allSelected; }}
                  onChange={toggleAll} />
              </th>
              {columns.map((c) => (
                <th key={c.key} title={c.help} aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={`group whitespace-nowrap px-2.5 py-2.5 text-xs font-medium text-ink-2 ${c.numeric ? "text-right" : "text-left"}`}>
                  <button type="button" onClick={() => toggleSort(c)}
                    className={`inline-flex items-center gap-1 hover:text-ink ${sort.key === c.key ? "text-ink" : ""}`}>
                    {c.label}
                    <span className={`text-[9px] ${sort.key === c.key ? "" : "opacity-0 group-hover:opacity-40"}`}>
                      {sort.key === c.key && sort.dir === "asc" ? "▲" : "▼"}
                    </span>
                  </button>
                  <button type="button" aria-label={`Hide ${c.label} column`} title={`Hide “${c.label}” (bring it back under Columns)`}
                    onClick={() => hideColumn(c.key)}
                    className="ml-0.5 rounded px-1 text-ink-3 opacity-0 hover:text-ink group-hover:opacity-100 focus:opacity-100">
                    ×
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={r.id} className={`border-b border-line last:border-0 ${selected.has(r.id) ? "bg-accent-soft" : "hover:bg-surface-2/60"}`}>
                <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${r.city}`} checked={selected.has(r.id)} onChange={() => toggleRow(r.id)} /></td>
                {columns.map((c) => (
                  <td key={c.key} className={`whitespace-nowrap px-2.5 py-2 ${c.numeric ? "text-right tabular-nums" : ""}`}>
                    {c.render ? c.render(r) : (c.value(r) ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1} className="px-3 py-12 text-center text-ink-2">
                  No rows match these filters.{" "}
                  {anyFilter && <button type="button" className="btn-ghost" onClick={() => updateFilters(EMPTY)}>Reset filters</button>}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2.5 text-[13px]">
          <button type="button" className="btn" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <span className="tabular-nums text-ink-2">Page {currentPage + 1} of {pages}</span>
          <button type="button" className="btn" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}

/** Human-readable list of active filters for report summaries. */
function describeFilters(f: Filters): string[] {
  const out: string[] = [];
  if (f.search.trim()) out.push(`Search: "${f.search.trim()}"`);
  if (f.states.length) out.push(`States: ${f.states.join(", ")}`);
  if (f.tiers.length) out.push(`Market size: ${f.tiers.join(", ")}`);
  if (f.minPopulation !== "") out.push(`Population ≥ ${f.minPopulation.toLocaleString("en-US")}`);
  if (f.minVolume !== "") out.push(`Monthly searches ≥ ${f.minVolume}`);
  if (f.minCpc !== "") out.push(`CPC ≥ $${f.minCpc}`);
  if (f.minAdsIndex !== "") out.push(`Ads index ≥ ${f.minAdsIndex}`);
  if (f.minAds !== "") out.push(`Ads seen ≥ ${f.minAds}`);
  if (f.maxOrganic !== "") out.push(`Organic difficulty ≤ ${f.maxOrganic}`);
  if (f.minScore !== "") out.push(`Opportunity score ≥ ${f.minScore}`);
  if (f.minAdsScore !== "") out.push(`Ads Score ≥ ${f.minAdsScore}`);
  if (f.minEase !== "") out.push(`Organic Ease ≥ ${f.minEase}`);
  if (f.verdicts.length) out.push(`Verdict: ${f.verdicts.join(", ")}`);
  if (f.organic.length) out.push(`Organic competition: ${f.organic.join(", ")}`);
  return out;
}

/** Sort comparator; empty values always go last. */
function compare(a: Cell, b: Cell, dir: 1 | -1): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return (a - b) * dir;
  return String(a).localeCompare(String(b)) * dir;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={label}>
      <span className="hint">{label}</span>
      <div className="flex gap-1 py-[5px]">{children}</div>
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number | ""; onChange: (v: number | "") => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="hint">{label}</span>
      <input type="number" className="input w-24" value={value}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
    </label>
  );
}
