"use client";

import { useMemo, useRef, useState } from "react";
import DataTable from "./DataTable";
import AdsSourcePicker, { useAdsSource } from "./AdsSourcePicker";
import { Notice, OptionRow, ProgressBar, SectionHeader, Switch } from "./ui";
import SaveToList from "./SaveToList";
import { PRICES, QUEUE_POLL_MS } from "@/lib/api";
import { CITIES, type City } from "@/lib/cities";
import { getKeywordCheck, getLiveSerps, getQueuedSerps, type Batch } from "@/lib/fetchers";
import { chunk, cleanKeyword } from "@/lib/keywords";
import { TARGET_ADS, TARGET_EASE, buildKeywordRow } from "@/lib/scoring";
import { getStore } from "@/lib/store";
import type { CityRow, KeywordMetrics, SerpInfo } from "@/lib/types";

const MAX_KEYWORDS = 500;
const cityLabel = (c: City) => `${c.name}, ${c.stateCode}`;
const CITY_BY_LABEL = new Map(CITIES.map((c) => [cityLabel(c).toLowerCase(), c]));

/** Google Ads accepts keywords up to 80 characters and 10 words. */
const validKeyword = (k: string) => k.length >= 2 && k.length <= 80 && k.split(" ").length <= 10;

type SerpMode = "live" | "queued" | "off";

type Result = {
  city: City;
  keywords: string[];
  ads: Record<string, KeywordMetrics | null>;
  kd: Record<string, number | null>;
  serps: Record<string, SerpInfo>;
  errors: Record<string, string>;
  serpPending: boolean;
  spent: number;
  cached: number;
};

/** Paste keywords + pick a city → are ads strong there, and is organic competition hard? */
export default function KeywordChecker({ mode }: { mode: "live" | "demo" }) {
  const [text, setText] = useState("");
  const [cityInput, setCityInput] = useState("");
  const [serpMode, setSerpMode] = useState<SerpMode>("live");
  const [refresh, setRefresh] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [progress, setProgress] = useState<{ label: string; done: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const stopRef = useRef(false);

  const parsed = useMemo(() => {
    const all = [...new Set(text.split(/[\n,]+/).map(cleanKeyword).filter(Boolean))];
    return { valid: all.filter(validKeyword).slice(0, MAX_KEYWORDS), invalid: all.filter((k) => !validKeyword(k)), total: all.length };
  }, [text]);
  const city = CITY_BY_LABEL.get(cityInput.trim().toLowerCase()) ?? null;

  const source = useAdsSource();
  const n = parsed.valid.length;
  const requests = Math.max(1, Math.ceil(n / 1000));
  const estCost = n
    ? (source === "labs"
      ? Math.ceil(n / 700) * PRICES.labsRequest + n * PRICES.labsKeyword
      : requests * (PRICES.cityAdsRequest + PRICES.kdRequest) + n * PRICES.kdKeyword) +
      (serpMode === "live" ? n * PRICES.serp : serpMode === "queued" ? n * PRICES.serpQueued : 0)
    : 0;

  const run = async () => {
    setError("");
    if (!city) return setError("Pick a target city from the list (e.g. “Tampa, FL”).");
    if (!n) return setError("Paste at least one keyword (one per line).");
    if (mode === "live" && estCost > 2 && !window.confirm(`Checking ${n} keywords costs up to about $${estCost.toFixed(2)}. Continue?`)) return;
    stopRef.current = false;
    const opts = { store: getStore(), refresh, shouldStop: () => stopRef.current, source };
    const keywords = parsed.valid;
    setResult(null);
    setProgress({ label: `Google Ads data in ${cityLabel(city)} + keyword difficulty`, done: 0, total: keywords.length });
    let base: Result;
    try {
      const d = await getKeywordCheck(keywords, city.id, opts);
      base = {
        city, keywords, ads: d.ads, kd: d.kd, serps: {}, errors: {}, serpPending: serpMode !== "off",
        spent: d.cost, cached: d.cached,
      };
      setResult(base);
    } catch (e) {
      setProgress(null);
      return setError((e as Error).message);
    }

    if (serpMode !== "off") {
      let done = 0;
      const label = serpMode === "live" ? `Live Google results in ${cityLabel(city)}` : "Queued SERP checks — waiting for DataForSEO";
      setProgress({ label, done, total: keywords.length });
      const onBatch = (keyword: string) => (b: Batch<SerpInfo>) => {
        const serp = b.results[city.id];
        const err = b.errors[city.id];
        if (serp || err) done++;
        setProgress({ label, done, total: keywords.length });
        setResult((prev) => prev && ({
          ...prev,
          serps: serp ? { ...prev.serps, [keyword]: serp } : prev.serps,
          errors: err ? { ...prev.errors, [keyword]: err } : prev.errors,
          spent: prev.spent + b.cost,
          cached: prev.cached + b.cached,
        }));
      };
      for (const group of chunk(keywords, serpMode === "live" ? 5 : 20)) {
        if (stopRef.current) break;
        await Promise.all(group.map((k) => serpMode === "live"
          ? getLiveSerps(k, [city.id], { ...opts, onBatch: onBatch(k) })
          : getQueuedSerps(k, [city.id], {
            ...opts, pollMs: mode === "demo" ? QUEUE_POLL_MS.demo : QUEUE_POLL_MS.live, onBatch: onBatch(k),
            onQueued: (_n, cost) => setResult((prev) => prev && { ...prev, spent: prev.spent + cost }),
          })));
      }
      setResult((prev) => prev && { ...prev, serpPending: false });
    }
    setProgress(null);
  };

  const rows: CityRow[] = useMemo(() => {
    if (!result) return [];
    return result.keywords.map((k) => {
      const status = result.serps[k] ? "done" : result.errors[k] ? "error" : result.serpPending ? "pending" : "skipped";
      return buildKeywordRow(result.city, k, result.ads[k] ?? null, result.kd[k] ?? null, result.serps[k] ?? null, status);
    });
  }, [result]);

  const summary = useMemo(() => ({
    strongAds: rows.filter((r) => (r.adsScore ?? 0) >= TARGET_ADS).length,
    noAds: rows.filter((r) => !r.cpc && r.competitionIndex == null).length,
    easy: rows.filter((r) => r.organicDifficulty != null && (r.organicEase ?? 0) >= TARGET_EASE).length,
    hard: rows.filter((r) => r.organicDifficulty != null && (r.organicEase ?? 100) < 40).length,
    targets: rows.filter((r) => r.verdict === "Target").length,
  }), [rows]);

  const busy = progress !== null;

  const stop = () => { stopRef.current = true; };

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <SectionHeader title="Keyword check"
          description="Paste keywords and pick a city: are ads strong there, and is the organic competition beatable?" />
        <div className="mt-5 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <label className="block space-y-1.5">
            <span className="label">Keywords</span>
            <span className="hint block">One per line or comma-separated, up to {MAX_KEYWORDS}.</span>
            <textarea className="input h-56 w-full font-mono text-xs leading-relaxed" value={text} onChange={(e) => setText(e.target.value)}
              placeholder={"stair lift installation\nstair lift repair\ncurved stair lift cost\nwheelchair ramp installer"} />
            <span className="hint block">
              {n} keyword{n === 1 ? "" : "s"}{parsed.invalid.length > 0 && ` · ${parsed.invalid.length} skipped (over 80 characters or 10 words)`}
              {parsed.total > MAX_KEYWORDS && ` · only the first ${MAX_KEYWORDS} are checked`}
            </span>
          </label>
          <div className="space-y-5">
            <label className="block space-y-1.5">
              <span className="label">Target city</span>
              <input className="input w-full" list="kc-cities" placeholder="Start typing, e.g. Tampa, FL" value={cityInput}
                aria-invalid={Boolean(cityInput && !city)} onChange={(e) => setCityInput(e.target.value)} />
              <datalist id="kc-cities">
                {CITIES.map((c) => <option key={c.id} value={cityLabel(c)} />)}
              </datalist>
              {cityInput && !city && <span className="block text-xs text-rose-600">Pick a city from the list.</span>}
            </label>
            <fieldset className="space-y-1">
              <legend className="label mb-1.5">Organic check</legend>
              {([
                ["live", "Live SERP check", "Real top 10 + ads shown in this city · ~$0.002/keyword"],
                ["queued", "Queued SERP check", "Same, cheaper · ~$0.0006/keyword · 1–5 min"],
                ["off", "Keyword difficulty only", "Cheapest — no SERP check"],
              ] as const).map(([v, label, hint]) => (
                <OptionRow key={v} name="kc-serp" checked={serpMode === v} onChange={() => setSerpMode(v)} title={label} hint={hint} />
              ))}
            </fieldset>
            <AdsSourcePicker />
            <div className="border-t border-line pt-4">
              <Switch checked={refresh} onChange={setRefresh} label="Ignore cached results"
                hint="Results under 30 days old are reused for free unless this is on." />
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="text-[13px] text-ink-2">
            {n.toLocaleString()} keyword{n === 1 ? "" : "s"}{city && <> in {cityLabel(city)}</>} ·{" "}
            <span className="font-medium text-ink">{mode === "demo" ? "$0 (demo)" : `~$${estCost.toFixed(3)}`}</span>
            {" "}· {source === "labs" ? "Labs looks up “keyword + city”" : "Google Ads targeted to the city"} · cached results are free
          </p>
          {busy
            ? <button type="button" className="btn btn-lg" onClick={stop}>Stop</button>
            : <button type="button" className="btn-primary btn-lg" onClick={run}>Check keywords</button>}
        </div>
      </section>

      {error && <Notice tone="error" onClose={() => setError("")}>{error}</Notice>}
      {progress && <ProgressBar {...progress} onStop={stop} />}

      {result && (
        <>
          <section className="card p-5 sm:p-6">
            <div className="eyebrow">Results · {cityLabel(result.city)}</div>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
              {([
                ["Targets", String(summary.targets), "text-emerald-600 dark:text-emerald-400"],
                ["Strong ads", `${summary.strongAds} / ${rows.length}`, ""],
                ["Easy organic", String(summary.easy), ""],
                ["Hard organic", String(summary.hard), ""],
                ["No ads data", String(summary.noAds), ""],
                ["Spent", mode === "demo" ? "$0" : `$${result.spent.toFixed(3)}`, ""],
              ] as const).map(([label, value, cls]) => (
                <div key={label}>
                  <dt className="text-xs text-ink-2">{label}</dt>
                  <dd className={`mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums ${cls}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="hint mt-4">
              Strong ads = Ads Score ≥ {TARGET_ADS} · Easy organic = Organic Ease ≥ {TARGET_EASE} · Hard = Ease under 40
              {result.cached > 0 && <> · <span className="text-emerald-700 dark:text-emerald-400">{result.cached} results reused from cache (free)</span></>}
            </p>
          </section>
          <DataTable
            key={`${result.city.id}:${result.keywords.length}:${result.keywords[0]}`}
            storageKey="check"
            rows={rows}
            exportName={`keyword check ${cityLabel(result.city)}`}
            actions={(ctx) => (
              <SaveToList count={ctx.target.length} flash={ctx.flash} buttonClass="btn-primary"
                items={() => ctx.target.map((r) => ({
                  niche: r.keyword, cityId: result.city.id, keyword: r.keyword, row: { ...r, id: result.city.id },
                  serp: result.serps[r.keyword] ?? null,
                }))} />
            )}
          />
        </>
      )}
    </div>
  );
}
