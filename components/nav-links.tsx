"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, House, Newspaper, NotebookPen, Wrench, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes that belong to this section; "/" matches only the home page. */
  paths: string[];
}

const today: NavItem = { href: "/", label: "今天", icon: House, paths: ["/"] };
const news: NavItem = {
  href: "/news",
  label: "新聞",
  icon: Newspaper,
  // The old feed pages redirect into /news; digests and weekly reviews keep their own URLs (LINE links to them).
  paths: ["/news", "/digest", "/weekly", "/saved", "/read-later", "/history"],
};

/** The five sections. Signed out, only the public news section is offered. */
export function navItemsFor(signedIn: boolean): NavItem[] {
  if (!signedIn) return [news];
  return [
    today,
    { href: "/library", label: "收藏", icon: Bookmark, paths: ["/library"] },
    { href: "/tools", label: "工具", icon: Wrench, paths: ["/tools"] },
    { href: "/notes", label: "筆記", icon: NotebookPen, paths: ["/notes"] },
    news,
  ];
}

function inSection(pathname: string, item: NavItem) {
  return item.paths.some((path) => (path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`)));
}

/** Primary navigation: pills in the top bar on tablets and computers, a five-column tab bar on phones. */
export function NavLinks({ signedIn, variant }: { signedIn: boolean; variant: "top" | "tabbar" }) {
  const pathname = usePathname();
  const items = navItemsFor(signedIn);

  return (
    <>
      {items.map((item) => {
        const active = inSection(pathname, item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "transition-colors",
              variant === "top"
                ? "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium"
                : "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
              variant === "top" && (active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]"),
              variant === "tabbar" && (active ? "text-[var(--accent)]" : "text-[var(--muted)]"),
            )}
          >
            <Icon aria-hidden="true" size={variant === "top" ? 16 : 21} strokeWidth={active ? 2.25 : 1.75} />
            {item.label}
          </Link>
        );
      })}
    </>
  );
}
