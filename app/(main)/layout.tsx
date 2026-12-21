import AppHeader from "@/components/AppHeader";
import MainShell from "@/components/MainShell";
import { hasCredentials } from "@/lib/dataforseo";

export const dynamic = "force-dynamic";

/**
 * Shared by the Research, Keyword Check and Lists tabs. Layouts stay mounted when you switch
 * between their pages, so MainShell keeps every tab (and its results, filters and any
 * running check) alive; the pages themselves render nothing.
 */
export default async function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-[1600px] px-4 pb-16 pt-6 sm:px-6">
        <MainShell mode={(await hasCredentials()) ? "live" : "demo"} />
        {children}
      </main>
    </>
  );
}
