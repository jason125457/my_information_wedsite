import Link from "next/link";

import { cn } from "@/lib/utils";

export const newsTabs = [
  { value: "front", label: "精選", personal: false },
  { value: "digest", label: "每日精選", personal: false },
  { value: "saved", label: "已儲存", personal: true },
  { value: "read-later", label: "有空再看", personal: true },
  { value: "history", label: "已讀", personal: true },
] as const;

export type NewsTab = (typeof newsTabs)[number]["value"];

export function newsTabHref(tab: NewsTab) {
  return tab === "front" ? "/news" : `/news?view=${tab}`;
}

export function parseNewsTab(value: string | string[] | undefined): NewsTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return newsTabs.find((tab) => tab.value === raw)?.value ?? "front";
}

/** The news section's filters: the front page, digests, and the owner's saved / read-later / read stories. */
export function NewsTabs({ current, signedIn }: { current: NewsTab; signedIn: boolean }) {
  return (
    <nav aria-label="新聞分類" className="-mx-1 flex gap-1 overflow-x-auto px-1 pt-6 [scrollbar-width:none]">
      {newsTabs
        .filter((tab) => signedIn || !tab.personal)
        .map((tab) => (
          <Link
            key={tab.value}
            href={newsTabHref(tab.value)}
            aria-current={tab.value === current ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium transition-colors sm:min-h-9 sm:px-3.5",
              tab.value === current ? "bg-[var(--ink)] text-[var(--on-ink)]" : "text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]",
            )}
          >
            {tab.label}
          </Link>
        ))}
    </nav>
  );
}
