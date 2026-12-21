import LoginForm from "@/components/LoginForm";
import { safeNext } from "@/lib/safeNext";

export const metadata = { title: "Sign in · Niche Locator" };

const ERRORS: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Request a new one below.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-[400px] flex-col justify-center px-4 py-10">
      <div className="mb-8 text-center">
        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-accent text-white">
          <svg width="22" height="22" viewBox="0 0 16 16" aria-hidden>
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="m10.5 10.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
        <h1 className="text-[28px] font-semibold tracking-tight">Niche Locator</h1>
        <p className="mt-1 text-[15px] text-ink-2">Sign in to research niches and manage your keyword lists.</p>
      </div>
      <LoginForm next={safeNext(typeof next === "string" ? next : null)}
        initialError={typeof error === "string" ? ERRORS[error] ?? "" : ""} />
    </main>
  );
}
