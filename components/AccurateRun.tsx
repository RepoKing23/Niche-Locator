"use client";

import { useCallback, useRef, useState } from "react";
import AdsSourcePicker, { useAdsSource } from "./AdsSourcePicker";
import { CheckRow, Chevron, ProgressBar, Segmented, Switch, useDismiss } from "./ui";
import { LOCAL_INTERVAL_MS, PRICES, QUEUE_POLL_MS, sleep } from "@/lib/api";
import { getCityAds, getCityKd, getLiveSerps, getLocal, getQueuedSerps, type Batch } from "@/lib/fetchers";
import { refreshRow, withScores } from "@/lib/scoring";
import { getStore } from "@/lib/store";
import type { ListItem, SerpInfo } from "@/lib/types";

type Props = {
  /** Saved rows to refresh (the selected rows, or all rows in the list). */
  items: ListItem[];
  mode: "live" | "demo";
  flash: (message: string) => void;
  /** Called with each batch of refreshed items as soon as it is saved. */
  onUpdated: (items: ListItem[]) => void;
};

type Progress = { label: string; done: number; total: number };

/**
 * Runs DataForSEO checks on saved list rows only, so credits are spent on the shortlist
 * instead of every city. Results younger than 30 days are reused from the cache for free.
 */
export default function AccurateRun({ items: allItems, mode, flash, onUpdated }: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const [onlyTargets, setOnlyTargets] = useState(false);
  const [doAds, setDoAds] = useState(true);
  const [doKd, setDoKd] = useState(true);
  const [serpMode, setSerpMode] = useState<"off" | "queued" | "live">("queued");
  const [doLocal, setDoLocal] = useState(false);
  const [refresh, setRefresh] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const stopRef = useRef(false);

  const isTarget = (i: ListItem) => {
    const v = withScores(i.row).verdict;
    return v === "Target" || v === "Target?";
  };
  const targetCount = allItems.filter(isTarget).length;
  const items = onlyTargets ? allItems.filter(isTarget) : allItems;
  const n = items.length;
  const keywords = new Set(items.map((i) => i.keyword)).size;
  const source = useAdsSource();
  const labs = source === "labs";
  const cost =
    (doAds ? (labs ? keywords * PRICES.labsRequest + n * PRICES.labsKeyword : keywords * PRICES.cityAdsRequest) : 0) +
    // Labs ads data already includes keyword difficulty.
    (doKd && !(labs && doAds) ? keywords * PRICES.kdRequest + n * PRICES.kdKeyword : 0) +
    (serpMode === "queued" ? n * PRICES.serpQueued : serpMode === "live" ? n * PRICES.serp : 0) +
    (doLocal ? n * PRICES.local : 0);
  const minutes = doLocal && mode === "live" ? Math.ceil((n * LOCAL_INTERVAL_MS) / 60000) : serpMode === "queued" ? 5 : 1;

  const run = async () => {
    if (!n || (!doAds && !doKd && serpMode === "off" && !doLocal)) return;
    stopRef.current = false;
    const store = getStore();
    const opts = { store, refresh, shouldStop: () => stopRef.current, source };
    // Work on a local copy so KD, SERP and volume updates stack on the same row.
    const current = new Map(items.map((i) => [i.id, i]));
    let failures = 0;
    let cachedHits = 0;
    const byKeyword = new Map<string, ListItem[]>();
    items.forEach((i) => byKeyword.set(i.keyword, [...(byKeyword.get(i.keyword) ?? []), i]));

    const save = async (updated: ListItem[]) => {
      if (!updated.length) return;
      await Promise.all(updated.map((i) => store.updateItem(i.id, { row: i.row, serp: i.serp })));
      onUpdated(updated);
    };
    const apply = (keyword: string, cityId: string, fn: (i: ListItem) => ListItem) =>
      (byKeyword.get(keyword) ?? []).filter((i) => i.cityId === cityId).map((i) => {
        const next = fn(current.get(i.id)!);
        current.set(i.id, next);
        return next;
      });

    try {
      if (doAds) {
        setProgress({ label: "City Google Ads data", done: 0, total: n });
        for (const [keyword, group] of byKeyword) {
          if (stopRef.current) break;
          const r = await getCityAds(keyword, [...new Set(group.map((i) => i.cityId))], opts);
          cachedHits += r.cached;
          failures += Object.keys(r.errors).length;
          await save(Object.entries(r.results).flatMap(([cityId, ads]) =>
            ads ? apply(keyword, cityId, (i) => ({ ...i, row: refreshRow(i.row, { cityAds: ads }) })) : []));
        }
      }

      if (doKd && !stopRef.current) {
        setProgress({ label: "City keyword difficulty", done: 0, total: n });
        for (const [keyword, group] of byKeyword) {
          if (stopRef.current) break;
          // After a Labs ads step the KD is already cached, so read it from there.
          const r = await getCityKd(keyword, [...new Set(group.map((i) => i.cityId))], labs && doAds ? { ...opts, refresh: false } : opts);
          cachedHits += r.cached;
          failures += Object.keys(r.errors).length;
          await save(Object.entries(r.results).flatMap(([cityId, kd]) =>
            apply(keyword, cityId, (i) => ({ ...i, row: refreshRow(i.row, { cityKd: kd }) }))));
        }
      }

      if (serpMode !== "off" && !stopRef.current) {
        let done = 0;
        const label = serpMode === "queued" ? "Queued SERP check — waiting for DataForSEO" : "Live SERP check";
        setProgress({ label, done, total: n });
        for (const [keyword, group] of byKeyword) {
          if (stopRef.current) break;
          const onBatch = async (b: Batch<SerpInfo>) => {
            cachedHits += b.cached;
            failures += Object.keys(b.errors).length;
            const updated = Object.entries(b.results).flatMap(([cityId, serp]) =>
              apply(keyword, cityId, (i) => ({ ...i, serp, row: refreshRow(i.row, { serp }) })));
            done += updated.length + Object.keys(b.errors).length;
            setProgress({ label, done, total: n });
            await save(updated);
          };
          const cityIds = [...new Set(group.map((i) => i.cityId))];
          if (serpMode === "queued") {
            await getQueuedSerps(keyword, cityIds, {
              ...opts, pollMs: mode === "demo" ? QUEUE_POLL_MS.demo : QUEUE_POLL_MS.live, onBatch: (b) => void onBatch(b),
            });
          } else {
            await getLiveSerps(keyword, cityIds, { ...opts, onBatch: (b) => void onBatch(b) });
          }
        }
      }

      if (doLocal && !stopRef.current) {
        const list = [...current.values()];
        for (let k = 0; k < list.length; k++) {
          if (stopRef.current) break;
          setProgress({ label: "Exact city volume & CPC (Google Ads)", done: k, total: list.length });
          const started = Date.now();
          const item = current.get(list[k].id)!;
          let cached = false;
          try {
            const variants = [...new Set([item.niche, item.keyword])].filter((v) => v.length >= 2);
            const r = await getLocal(variants, item.cityId, opts);
            cached = r.cached;
            if (cached) cachedHits++;
            const next = { ...item, row: refreshRow(item.row, { local: r.demand }) };
            current.set(item.id, next);
            await save([next]);
          } catch {
            failures++;
          }
          if (mode === "live" && !cached && k < list.length - 1) await sleep(Math.max(0, LOCAL_INTERVAL_MS - (Date.now() - started)));
        }
      }
      const cacheNote = cachedHits ? ` · ${cachedHits} reused from cache (free)` : "";
      flash(stopRef.current
        ? `Stopped. Rows checked so far were saved${cacheNote}.`
        : `Updated ${n} row${n === 1 ? "" : "s"} with DataForSEO data${cacheNote}${failures ? ` · ${failures} checks without data` : ""}.`);
    } finally {
      setProgress(null);
      setOpen(false);
    }
  };

  if (progress) {
    return <ProgressBar compact {...progress} onStop={() => { stopRef.current = true; }} />;
  }

  const nothing = !doAds && !doKd && serpMode === "off" && !doLocal;

  return (
    <div className="relative" ref={ref}>
      <button type="button" className="btn-tinted" disabled={!allItems.length} onClick={() => setOpen((v) => !v)} aria-expanded={open}
        title="Run DataForSEO checks on these saved rows only">
        Accurate data ({allItems.length.toLocaleString()})
        <Chevron open={open} />
      </button>
      {open && (
        <div className="popover absolute right-0 z-40 mt-2 w-[26rem] max-w-[calc(100vw-2rem)] space-y-3 p-4">
          <div>
            <div className="text-[15px] font-semibold tracking-tight">Refresh {n.toLocaleString()} saved row{n === 1 ? "" : "s"}</div>
            <p className="hint">Runs DataForSEO checks on these rows only. Results are saved to the list; notes are kept.</p>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <Switch checked={onlyTargets} onChange={setOnlyTargets} label={`Only Target / Target? rows (${targetCount})`}
              hint="Spend only on cities that already look like high ads + low organic." />
          </div>
          <div className="-mx-3">
            <CheckRow checked={doAds} onChange={setDoAds} title="City Google Ads data"
              hint={`City CPC, bids & competition · ${labs ? "~$0.01 per keyword + $0.0001/row (includes difficulty)" : "~$0.09 per keyword (up to 1,000 cities)"}`} />
            {doAds && <div className="px-3 pb-2 pl-10"><AdsSourcePicker compact /></div>}
            <CheckRow checked={doKd} onChange={setDoKd} title="City keyword difficulty" hint="~$0.0001/row (+$0.01 per keyword)" />
            <CheckRow checked={doLocal} onChange={setDoLocal} title="Exact city volume & CPC" hint="Google Ads · ~$0.09/row · ~5 s each" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="label block">SERP check</span>
              <span className="hint block">Weak sites, local competitors, map pack</span>
            </span>
            <Segmented label="SERP check" value={serpMode} onChange={setSerpMode}
              options={[
                { value: "queued", label: "Queued", title: "~$0.0006/row, results in 1–5 min" },
                { value: "live", label: "Live", title: "~$0.002/row, results in seconds" },
                { value: "off", label: "Skip" },
              ]} />
          </div>
          <Switch checked={refresh} onChange={setRefresh} label="Ignore cached results" hint="Results under 30 days old are free by default." />
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <div className="text-[13px] text-ink-2">
              <span className="font-semibold text-ink">{mode === "demo" ? "$0 (demo)" : `~$${cost.toFixed(3)}`}</span> · ~{minutes} min
              {!refresh && mode === "live" && <span className="block text-xs">Less if some results are cached.</span>}
            </div>
            <button type="button" className="btn-primary" disabled={!n || nothing} onClick={() => {
              if (mode === "live" && cost > 1 && !window.confirm(`This will cost up to about $${cost.toFixed(2)} in DataForSEO credits. Continue?`)) return;
              void run();
            }}>
              Run check
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
