"use client";

import { useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";

/** Sets a new password for the signed-in user (also used after a password-reset email). */
export default function ChangePasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    if (password !== confirm) return setError("The passwords don’t match.");
    setBusy(true);
    try {
      const { error } = await getBrowserSupabase().auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      setMessage("Password updated.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <h2 className="text-[17px] font-semibold tracking-tight">Password</h2>
      <label className="block space-y-1.5">
        <span className="label">New password</span>
        <input type="password" required minLength={6} autoComplete="new-password" className="input w-full py-2.5"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="block space-y-1.5">
        <span className="label">Confirm new password</span>
        <input type="password" required minLength={6} autoComplete="new-password" className="input w-full py-2.5"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? "Please wait…" : "Update password"}</button>
      {message && <p className="text-[13px] text-emerald-700 dark:text-emerald-400">{message}</p>}
      {error && <p className="text-[13px] text-rose-600 dark:text-rose-400">{error}</p>}
    </form>
  );
}
