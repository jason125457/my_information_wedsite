"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
}

/** Primary navigation; the longest matching href is the current page. An href's query (e.g. ?view=tools) must match too. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const matches = (href: string) => {
    const [path, query] = href.split("?");
    const pathMatch = path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);
    return pathMatch && [...new URLSearchParams(query)].every(([key, value]) => searchParams.get(key) === value);
  };
  const current = items
    .filter((item) => matches(item.href))
    .sort((first, second) => second.href.length - first.href.length)[0]?.href;

  return (
    <>
      {items.map((item) => {
        const active = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium transition-colors sm:min-h-9 sm:px-3.5",
              active ? "bg-[var(--ink)] text-[var(--on-ink)]" : "text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}
