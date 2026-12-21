"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useDismiss } from "./ui";
import { ACCOUNT_CHANGED_EVENT, formatBalance, loadAccountStatus, type AccountStatus } from "@/lib/accountStatus";
import { supabaseConfigured } from "@/lib/supabase/config";

const REFRESH_MS = 60_000;

/**
 * Header pill: remaining DataForSEO credit with a status dot. Click for the login in use,
 * a refresh, and a link to change it. Refreshes on window focus, every minute, and right
 * after the login is changed on the Account page.
 */
export default function CreditsWidget() {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);

  const load = useCallback(async () => {
    setLoading(true);
    setStatus(await loadAccountStatus());
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
    const onFocus = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener(ACCOUNT_CHANGED_EVENT, load);
    const timer = setInterval(onFocus, REFRESH_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, load);
      clearInterval(timer);
    };
  }, [load]);

  const connected = status?.configured === true;
  const err = connected ? status.error : undefined;
  const balance = connected ? status.balance : null;
  const low = balance != null && balance < 1;
  const dot = !status ? "bg-ink-3" : !connected ? "bg-amber-500" : err ? "bg-rose-500" : low ? "bg-amber-500" : "bg-emerald-500";
  const text = !status ? "…" : !connected ? "Not connected" : err ? "Error" : formatBalance(balance);

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-medium tabular-nums transition hover:bg-[color-mix(in_srgb,var(--surface-2),var(--text)_6%)]"
        title="DataForSEO credit">
        <span className={`h-2 w-2 rounded-full ${dot} ${loading ? "animate-pulse" : ""}`} />
        <span className={connected && !err ? "" : "hidden sm:inline"}>{text}</span>
      </button>
      {open && (
        <div className="popover absolute right-0 z-40 mt-2 w-72 space-y-3 p-4 text-[13px]">
          <div>
            <div className="eyebrow">DataForSEO</div>
            {!status ? <p className="mt-1 text-ink-2">Loading…</p>
              : !connected ? <p className="mt-1 text-ink-2">Not connected — the app shows sample data.</p>
                : (
                  <div className="mt-1 space-y-0.5">
                    <div className="truncate font-medium">{status.login ?? "Connected"}</div>
                    {err ? <div className="text-rose-600 dark:text-rose-400">{err}</div>
                      : <div className="text-ink-2"><span className="text-[22px] font-semibold tracking-tight text-ink">{formatBalance(balance)}</span> credit left</div>}
                  </div>
                )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="btn" disabled={loading} onClick={load}>{loading ? "Refreshing…" : "Refresh"}</button>
            {supabaseConfigured && (
              <Link href="/account#dataforseo" className="btn-ghost" onClick={close}>Change login</Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
