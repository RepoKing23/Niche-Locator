import Link from "next/link";
import { redirect } from "next/navigation";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import DataForSeoSettings from "@/components/DataForSeoSettings";
import SignOutButton from "@/components/SignOutButton";
import { Notice } from "@/components/ui";
import { supabaseConfigured } from "@/lib/supabase/config";
import { currentUserEmail } from "@/lib/supabase/server";

export const metadata = { title: "Account · Niche Locator" };
export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  if (!supabaseConfigured) redirect("/");
  const email = await currentUserEmail();
  if (!email) redirect("/login?next=/account");
  const { reset } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-[480px] space-y-6 px-4 py-10">
      <div>
        <Link href="/" className="btn-ghost -ml-2.5">‹ Niche Locator</Link>
        <h1 className="mt-3 text-[28px] font-semibold tracking-tight">Account</h1>
        <div className="mt-1 flex items-center justify-between gap-3">
          <p className="truncate text-[15px] text-ink-2">{email}</p>
          <SignOutButton />
        </div>
      </div>
      {reset === "1" && <Notice tone="success">Choose a new password below.</Notice>}
      <DataForSeoSettings />
      <ChangePasswordForm />
    </main>
  );
}
