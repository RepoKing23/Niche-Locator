"use client";

import { useSyncExternalStore } from "react";
import { Segmented } from "./ui";
import type { AdsSource } from "@/lib/dataforseo";

// One app-wide choice, remembered per browser.
const KEY = "niche-locator:ads-source";
const listeners = new Set<() => void>();
let memory: AdsSource | null = null;

function read(): AdsSource {
  if (memory) return memory;
  try {
    return localStorage.getItem(KEY) === "ads" ? "ads" : "labs";
  } catch {
    return "labs";
  }
}

function write(v: AdsSource) {
  memory = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // per-browser convenience only
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The chosen Google Ads data source (Labs = cheap default). */
export function useAdsSource(): AdsSource {
  return useSyncExternalStore(subscribe, read, () => "labs");
}

const OPTIONS: { value: AdsSource; label: string; hint: string }[] = [
  { value: "labs", label: "Labs · cheap", hint: "Google Ads CPC, bids, competition & volume, refreshed monthly; includes keyword difficulty · ~$0.01 + $0.0001/keyword" },
  { value: "ads", label: "Live Google Ads", hint: "Today's Google Ads data · flat ~$0.09 per request (up to 1,000 keywords)" },
];

/** Segmented control to pick where ads data comes from (one app-wide choice). */
export default function AdsSourcePicker({ compact = false }: { compact?: boolean }) {
  const source = useAdsSource();
  const current = OPTIONS.find((o) => o.value === source)!;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label">Ads data</span>
        <Segmented label="Ads data source" value={source} onChange={write}
          options={OPTIONS.map((o) => ({ value: o.value, label: o.label, title: o.hint }))} />
      </div>
      {!compact && <p className="hint">{current.hint}</p>}
    </div>
  );
}
