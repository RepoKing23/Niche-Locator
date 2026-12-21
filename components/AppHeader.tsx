import Link from "next/link";
import CreditsWidget from "./CreditsWidget";
import NavTabs from "./NavTabs";
import { supabaseConfigured } from "@/lib/supabase/config";
import { currentUserEmail } from "@/lib/supabase/server";

/** Sticky, translucent top bar: app name, page tabs, DataForSEO credit and the account. */
export default async function AppHeader() {
  const email = supabaseConfigured ? await currentUserEmail() : null;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--bg)_80%,transparent)] backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-2 px-3 sm:gap-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" title="High ad value, weak organic competition — by US city">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-white">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="m10.5 10.5 3.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">Niche Locator</span>
        </Link>
        <div className="flex flex-1 justify-center">
          <NavTabs />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CreditsWidget />
          {supabaseConfigured ? (
            <Link href="/account" title={email ? `Account — ${email}` : "Account"}
              className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-[13px] font-semibold uppercase text-ink-2 transition hover:text-ink">
              {email?.[0] ?? "?"}
            </Link>
          ) : (
            <span className="hidden rounded-full bg-surface-2 px-3 py-1 text-xs text-ink-2 md:inline"
              title="Add Supabase env vars to enable login and cloud storage">
              Local only
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
