"use client";

import { useMemo, useState } from "react";
import { Chip } from "./ui";
import { CITIES, STATE_CODES, type City, type Tier } from "@/lib/cities";

type Props = {
  selected: Set<string>;
  onChange: (ids: Set<string>) => void;
};

const TIERS: Tier[] = ["Major", "Mid", "Small"];

const POP_PRESETS = [10000, 25000, 50000, 100000, 150000, 250000, 500000, 1000000];
/** Most opportunities are in cities under 1M, so the picker starts there and the ranges stop at 1M. */
export const DEFAULT_MAX_POP = 1000000;
const RANGES: [string, number, number][] = [
  ["Under 1M", 0, DEFAULT_MAX_POP], ["10k–50k", 10000, 50000], ["50k–100k", 50000, 100000], ["100k–250k", 100000, 250000],
  ["250k–500k", 250000, 500000], ["500k–1M", 500000, DEFAULT_MAX_POP], ["250k–1M", 250000, DEFAULT_MAX_POP],
  ["1M+", DEFAULT_MAX_POP + 1, 0], ["Any", 0, 0],
];
const k = (n: number) => (n >= 1e6 ? `${n / 1e6}M` : `${n / 1000}k`);

const byState = (() => {
  const m = new Map<string, City[]>();
  for (const c of CITIES) {
    if (!m.has(c.stateCode)) m.set(c.stateCode, []);
    m.get(c.stateCode)!.push(c);
  }
  return m;
})();

/** Choose exactly which cities to research before spending API credits. */
export default function CityPicker({ selected, onChange }: Props) {
  const [search, setSearch] = useState("");
  const [states, setStates] = useState<string[]>([]);
  const [tiers, setTiers] = useState<Tier[]>([]);
  // 0 = no limit.
  const [minPop, setMinPop] = useState(0);
  const [maxPop, setMaxPop] = useState(DEFAULT_MAX_POP);
  const [topN, setTopN] = useState(10);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const inRange = (c: City) => c.population >= minPop && (!maxPop || c.population <= maxPop);
  const badRange = maxPop > 0 && minPop > maxPop;

  /** Cities matching the picker's own filters (what "select all shown" acts on). */
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CITIES.filter((c) =>
      (!states.length || states.includes(c.stateCode)) &&
      (!tiers.length || tiers.includes(c.tier)) &&
      c.population >= minPop && (!maxPop || c.population <= maxPop) &&
      (!q || c.name.toLowerCase().includes(q)),
    );
  }, [search, states, tiers, minPop, maxPop]);

  const shownByState = useMemo(() => {
    const m = new Map<string, City[]>();
    for (const c of shown) {
      if (!m.has(c.stateCode)) m.set(c.stateCode, []);
      m.get(c.stateCode)!.push(c);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [shown]);

  const set = (ids: Iterable<string>) => onChange(new Set(ids));
  const add = (cities: City[]) => set([...selected, ...cities.map((c) => c.id)]);
  const remove = (cities: City[]) => {
    const drop = new Set(cities.map((c) => c.id));
    set([...selected].filter((id) => !drop.has(id)));
  };
  const topPerState = () =>
    add(
      [...byState.entries()]
        .filter(([s]) => !states.length || states.includes(s))
        .flatMap(([, list]) => list.filter((c) => (!tiers.length || tiers.includes(c.tier)) && inRange(c)).slice(0, topN)),
    );

  const selectedCount = selected.size;
  const selectedStates = new Set([...selected].map((id) => id.slice(-2)));
  const toggleOpen = (s: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="hint">Search</span>
          <input className="input w-40" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. Tampa" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="hint">State</span>
          <select className="input w-24" value="" onChange={(e) => e.target.value && setStates((s) => [...new Set([...s, e.target.value])])}>
            <option value="">Add…</option>
            {STATE_CODES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="hint">Min population</span>
          <input type="number" min={0} step={1000} className="input w-32" list="pop-presets" placeholder="No min"
            value={minPop || ""} onChange={(e) => setMinPop(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="hint">Max population</span>
          <input type="number" min={0} step={1000} className="input w-32" list="pop-presets" placeholder="No max"
            value={maxPop || ""} onChange={(e) => setMaxPop(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <datalist id="pop-presets">
          {POP_PRESETS.map((p) => <option key={p} value={p}>{k(p)}</option>)}
        </datalist>
        <div className="flex flex-col gap-1" role="group" aria-label="Market size">
          <span className="hint">Market size</span>
          <div className="flex gap-1 py-[5px]">
            {TIERS.map((t) => (
              <Chip key={t} on={tiers.includes(t)} onClick={() => setTiers((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]))}
                title={t === "Major" ? "250k+ people (combine with Max population to cap it)" : t === "Mid" ? "50k–250k" : "Under 50k"}>
                {t}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Population range">
        <span className="hint mr-1">Population</span>
        {RANGES.map(([label, lo, hi]) => (
          <Chip key={label} on={minPop === lo && maxPop === hi} onClick={() => { setMinPop(lo); setMaxPop(hi); }}>{label}</Chip>
        ))}
        {badRange && <span className="text-xs text-rose-600">Min is above max — no cities match.</span>}
      </div>
      {states.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {states.map((s) => (
            <button key={s} type="button" onClick={() => setStates(states.filter((x) => x !== s))} aria-label={`Remove ${s}`}
              className="chip border-transparent bg-accent-soft text-accent">{s} <span aria-hidden>×</span></button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-full bg-surface-2 py-0.5 pl-3 pr-0.5 text-[13px]">
          Top
          <input type="number" min={1} max={500} className="input w-14 rounded-full px-2 py-0.5 text-center" aria-label="Cities per state"
            value={topN} onChange={(e) => setTopN(Math.max(1, Number(e.target.value) || 1))} />
          per state
          <button type="button" className="btn-primary py-1" onClick={topPerState}>Add</button>
        </span>
        <button type="button" className="btn" onClick={() => add(shown)}>Select shown ({shown.length.toLocaleString()})</button>
        <button type="button" className="btn" onClick={() => remove(shown)}>Unselect shown</button>
        {(minPop > 0 || maxPop > 0) && (
          <button type="button" className="btn" title="Unselect selected cities outside the population range"
            onClick={() => set(CITIES.filter((c) => selected.has(c.id) && inRange(c)).map((c) => c.id))}>
            Keep only in range
          </button>
        )}
        <button type="button" className="btn-ghost" disabled={!selectedCount} onClick={() => set([])}>Clear selection</button>
      </div>

      <div className="max-h-80 overflow-auto rounded-xl border border-line">
        {shownByState.map(([state, cities]) => {
          const picked = cities.filter((c) => selected.has(c.id)).length;
          const isOpen = open.has(state) || search.trim().length > 0;
          return (
            <div key={state} className="border-b border-line last:border-0">
              <div className="flex items-center gap-3 px-3 py-2 text-[13px] hover:bg-surface-2/60">
                <input type="checkbox" aria-label={`Select all shown in ${state}`}
                  checked={picked === cities.length}
                  ref={(el) => { if (el) el.indeterminate = picked > 0 && picked < cities.length; }}
                  onChange={() => (picked === cities.length ? remove(cities) : add(cities))} />
                <button type="button" onClick={() => toggleOpen(state)} aria-expanded={isOpen}
                  className="flex flex-1 items-center justify-between text-left">
                  <span><span className="font-semibold">{state}</span> <span className="text-ink-2">{cities[0].state}</span></span>
                  <span className="flex items-center gap-2 text-xs tabular-nums text-ink-2">
                    {picked}/{cities.length}
                    <span className={`inline-block transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden>›</span>
                  </span>
                </button>
              </div>
              {isOpen && (
                <div className="grid grid-cols-1 gap-x-6 px-10 pb-2 sm:grid-cols-2 xl:grid-cols-3">
                  {cities.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2 py-0.5 text-[13px]">
                      <input type="checkbox" checked={selected.has(c.id)}
                        onChange={() => (selected.has(c.id) ? remove([c]) : add([c]))} />
                      <span className="truncate">{c.name}</span>
                      <span className="ml-auto text-xs tabular-nums text-ink-2">
                        {c.population.toLocaleString()}{c.areaCode && <span className="ml-2 text-ink-3" title="Area code">{c.areaCode}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {shownByState.length === 0 && <div className="p-6 text-center text-[13px] text-ink-2">No cities match.</div>}
      </div>

      <div className="text-[13px] text-ink-2">
        <span className="font-semibold text-ink">{selectedCount.toLocaleString()}</span> cities selected in {selectedStates.size} states
        {" "}· {CITIES.length.toLocaleString()} available
        {(minPop > 0 || maxPop > 0) && <> · showing population {minPop.toLocaleString()}–{maxPop ? maxPop.toLocaleString() : "any"}</>}
      </div>
    </div>
  );
}
