import Link from "next/link";
import { ArrowRight, Newspaper } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { PendingList } from "@/components/today/pending-list";
import type { LibraryItem } from "@/lib/library/search";

/** The 今天 page body, separate from auth and loading so it can be rendered with sample data. */
export function TodayView({ email, unread, newsCount }: { email?: string; unread: LibraryItem[]; newsCount: number }) {
  const date = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "long", day: "numeric", weekday: "long" }).format(new Date());

  return (
    <>
      <AppHeader email={email} />
      <main className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <header className="border-b-2 border-[var(--ink)] pt-10 pb-5">
          <h1 className="font-serif text-[clamp(32px,5vw,50px)] leading-[1.08] font-semibold tracking-[-0.02em]">今天</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{date}</p>
        </header>

        <PendingList unread={unread} />

        <section aria-labelledby="notes-heading" className="mt-12">
          <SectionHeading id="notes-heading" title="最新筆記" />
          <p className="mt-4 rounded-2xl border border-dashed border-[var(--line-strong)] px-5 py-4 text-sm text-[var(--muted)]">
            筆記還沒接上。之後 ai-brain 裡的 Podcast 和讀書筆記會出現在這裡。
          </p>
        </section>

        <Link
          href="/news"
          className="group mt-12 flex min-h-14 items-center gap-3 border-y border-[var(--line)] py-3 text-[15px] font-medium hover:text-[var(--accent)]"
        >
          <Newspaper aria-hidden="true" size={18} className="shrink-0 text-[var(--muted)]" />
          今日新聞
          <span className="text-[var(--muted)] tabular-nums">{newsCount} 則</span>
          <ArrowRight aria-hidden="true" size={16} className="ml-auto text-[var(--accent)] transition-transform group-hover:translate-x-0.5" />
        </Link>
      </main>
    </>
  );
}

function SectionHeading({ id, title }: { id: string; title: string }) {
  return (
    <h2 id={id} className="font-serif text-2xl font-semibold">
      {title}
    </h2>
  );
}
