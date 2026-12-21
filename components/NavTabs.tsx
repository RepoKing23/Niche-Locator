"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Research" },
  { href: "/check", label: <><span className="hidden sm:inline">Keyword </span>Check</> },
  { href: "/lists", label: "Lists" },
];

export default function NavTabs() {
  const path = usePathname();
  const current = path.startsWith("/lists") ? "/lists" : path.startsWith("/check") ? "/check" : "/";
  return (
    <nav className="segmented" aria-label="Sections">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined}
          className="segment whitespace-nowrap px-3 sm:px-4">
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
