"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/config";

type Mode = "signin" | "signup" | "magic" | "forgot";

const TABS: { mode: Mode; label: string }[] = [
  { mode: "signin", label: "Sign in" },
  { mode: "signup", label: "Create account" },
  { mode: "magic", label: "Email link" },
];

const SUBMIT_LABEL: Record<Mode, string> = {
  signin: "Sign in",
  signup: "Create account",
  magic: "Send sign-in link",
  forgot: "Send reset link",
};

/** `next` is where to go after signing in (already checked by safeNext). */
export default function LoginForm({ next = "/", initialError = "" }: { next?: string; initialError?: string }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initialError);
  const router = useRouter();

  if (!supabaseConfigured) {
    return <p className="card p-6 text-center text-[13px]">Login is disabled because Supabase isn’t configured. <Link className="font-medium text-accent hover:underline" href="/">Open the app</Link></p>;
  }

  const switchMode = (m: Mode) => {
    setMode(m);
    setError("");
    setMessage("");
  };

  const callback = (to: string) => `${window.location.origin}/auth/callback?next=${encodeURIComponent(to)}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const supabase = getBrowserSupabase();
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback(next) } });
        if (error) throw error;
        if (data.session) {
          router.replace(next);
          router.refresh();
        }
        else setMessage("Check your email to confirm your account, then sign in.");
      } else if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback(next) } });
        if (error) throw error;
        setMessage("Check your email for a sign-in link.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callback("/account?reset=1") });
        if (error) throw error;
        setMessage("If that email has an account, a link to set a new password is on its way.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      {mode === "forgot" ? (
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight">Reset password</h2>
          <p className="hint mt-0.5">Enter your email and we’ll send you a link to set a new password.</p>
        </div>
      ) : (
        <div className="segmented flex w-full" role="tablist">
          {TABS.map((t) => (
            <button key={t.mode} type="button" role="tab" aria-selected={mode === t.mode}
              onClick={() => switchMode(t.mode)} className="segment flex-1">
              {t.label}
            </button>
          ))}
        </div>
      )}
      <label className="block space-y-1.5">
        <span className="label">Email</span>
        <input type="email" required autoComplete="email" className="input w-full py-2.5" value={email}
          onChange={(e) => setEmail(e.target.value)} />
      </label>
      {(mode === "signin" || mode === "signup") && (
        <label className="block space-y-1.5">
          <span className="flex items-baseline justify-between">
            <span className="label">Password</span>
            {mode === "signin" && (
              <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => switchMode("forgot")}>
                Forgot password?
              </button>
            )}
          </span>
          <input type="password" required minLength={6} className="input w-full py-2.5" value={password}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
      )}
      <button className="btn-primary btn-lg w-full" disabled={busy}>{busy ? "Please wait…" : SUBMIT_LABEL[mode]}</button>
      {mode === "forgot" && (
        <button type="button" className="btn-ghost mx-auto flex" onClick={() => switchMode("signin")}>
          Back to sign in
        </button>
      )}
      {message && <p className="text-center text-[13px] text-emerald-700 dark:text-emerald-400">{message}</p>}
      {error && <p className="text-center text-[13px] text-rose-600 dark:text-rose-400">{error}</p>}
    </form>
  );
}
