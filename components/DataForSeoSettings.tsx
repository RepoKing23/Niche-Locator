"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ACCOUNT_CHANGED_EVENT, formatBalance, loadAccountStatus, type AccountStatus } from "@/lib/accountStatus";

/** Shows the DataForSEO login in use and lets a signed-in user replace it (checked, then saved in Supabase). */
export default function DataForSeoSettings() {
  const router = useRouter();
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => setStatus(await loadAccountStatus()), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
  useEffect(() => { load(); }, [load]);

  const changed = async () => {
    await load();
    window.dispatchEvent(new Event(ACCOUNT_CHANGED_EVENT));
    router.refresh();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await fetch("/api/dataforseo-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not save the login");
      setPassword("");
      setMessage(`Connected as ${json.login} · ${formatBalance(json.balance)} credit. The app now uses this login.`);
      await changed();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const useEnv = async () => {
    if (!window.confirm("Remove the saved login and use the DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD env vars instead?")) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await fetch("/api/dataforseo-credentials", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not remove the login");
      setMessage("Saved login removed. Using the env vars.");
      await changed();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id="dataforseo" onSubmit={submit} className="card scroll-mt-20 space-y-4 p-6">
      <div>
        <h2 className="text-[17px] font-semibold tracking-tight">DataForSEO API</h2>
        <div className="mt-2 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]">
          {!status ? <span className="text-ink-2">Loading…</span>
            : !status.configured ? <span className="text-ink-2">Not connected — the app shows sample data.</span>
              : (
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{status.login}</span>
                    <span className="block text-xs text-ink-2">{status.source === "app" ? "Saved here" : "From env vars"}</span>
                  </span>
                  {status.error
                    ? <span className="text-rose-600 dark:text-rose-400">{status.error}</span>
                    : <span className="shrink-0 text-[17px] font-semibold tabular-nums">{formatBalance(status.balance)}</span>}
                </div>
              )}
        </div>
      </div>
      <label className="block space-y-1.5">
        <span className="label">API login</span>
        <input type="text" required autoComplete="off" className="input w-full py-2.5" placeholder="you@example.com"
          value={login} onChange={(e) => setLogin(e.target.value)} />
      </label>
      <label className="block space-y-1.5">
        <span className="label">API password</span>
        <input type="password" required autoComplete="new-password" className="input w-full py-2.5"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <p className="hint">
        From <a href="https://app.dataforseo.com/api-access" target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">app.dataforseo.com/api-access</a> —
        the API password, not your website password. It is checked before saving and applies to everyone signed in.
      </p>
      <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? "Checking…" : "Save & connect"}</button>
      {status?.configured && status.source === "app" && (
        <button type="button" onClick={useEnv} disabled={busy} className="btn-ghost mx-auto flex">
          Use the env vars instead
        </button>
      )}
      {message && <p className="text-[13px] text-emerald-700 dark:text-emerald-400">{message}</p>}
      {error && <p className="text-[13px] text-rose-600 dark:text-rose-400">{error}</p>}
    </form>
  );
}
