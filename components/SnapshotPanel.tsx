"use client";

import { useState } from "react";
import { Sparkline } from "./columns";
import { toTsv } from "@/lib/export";
import type { NicheSnapshot } from "@/lib/types";

const money = (n: number | null) => (n == null ? "—" : `$${n.toFixed(2)}`);
const int = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("en-US"));

export default function SnapshotPanel({ snapshot, mode, spent, cachedHits = 0 }: {
  snapshot: NicheSnapshot;
  mode: "live" | "demo";
  spent: number;
  cachedHits?: number;
}) {
  const [copied, setCopied] = useState(false);
  const headers = ["Keyword", "US Monthly Searches", "CPC", "Bid Low", "Bid High", "Ads Competition", "Ads Index", "Keyword Difficulty"];
  const data = snapshot.variants.map((v) => [
    v.keyword, v.searchVolume, v.cpc, v.lowBid, v.highBid, v.competition, v.competitionIndex, v.difficulty ?? null,
  ]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toTsv(headers, data));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked; nothing else to do.
    }
  };

  const cards = [
    { label: "Monthly searches", value: int(snapshot.nationalVolume) },
    { label: "Avg CPC", value: money(snapshot.cpc) },
    { label: "Top-of-page bids", value: `${money(snapshot.lowBid)} – ${money(snapshot.highBid)}` },
    { label: "Ads competition", value: snapshot.competition ? `${snapshot.competition} (${snapshot.competitionIndex})` : "—" },
    { label: "Keyword difficulty", value: int(snapshot.difficulty) },
    { label: mode === "demo" ? "Spent (demo)" : "Spent on this report", value: `$${spent.toFixed(3)}` },
  ];

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Niche snapshot · US</div>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight">{snapshot.niche}</h2>
        </div>
        <div className="flex items-center gap-2 text-ink-2">
          <Sparkline values={snapshot.trend} />
          <span className="text-xs">12-month trend</span>
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => (
          <div key={c.label} className="min-w-0">
            <dt className="text-xs text-ink-2">{c.label}</dt>
            <dd className="mt-0.5 truncate text-[20px] font-semibold tracking-tight tabular-nums">{c.value}</dd>
          </div>
        ))}
      </dl>
      {cachedHits > 0 && (
        <p className="mt-4 text-xs text-emerald-700 dark:text-emerald-400">
          {cachedHits.toLocaleString()} results reused from earlier checks — free.
        </p>
      )}
      <details className="group mt-4 border-t border-line pt-3">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-accent">
          <span className="inline-block transition-transform group-open:rotate-90" aria-hidden>›</span>
          Keyword variants ({snapshot.variants.length})
        </summary>
        <div className="mt-3 overflow-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-2">
                {headers.map((h, i) => <th key={h} className={`px-2 py-1.5 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {snapshot.variants.map((v) => (
                <tr key={v.keyword} className="border-b border-line last:border-0">
                  <td className="px-2 py-1.5 font-medium">{v.keyword}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{int(v.searchVolume)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(v.cpc)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(v.lowBid)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(v.highBid)}</td>
                  <td className="px-2 py-1.5 text-right">{v.competition ?? "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{int(v.competitionIndex)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{int(v.difficulty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn mt-3" onClick={copy}>{copied ? "Copied ✓" : "Copy variants"}</button>
        </div>
      </details>
    </section>
  );
}
