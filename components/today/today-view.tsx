import Link from "next/link";
import { ArrowRight, CheckCircle2, Newspaper } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { LibraryCard } from "@/components/library/library-card";
import type { LibraryItem } from "@/lib/library/search";

/** Unread cards shown on 今天; the rest wait on /library. */
const PENDING_LIMIT = 6;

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

        <section aria-labelledby="pending-heading" className="mt-8">
          <SectionHeading id="pending-heading" title="待處理" count={unread.length} />
          {unread.length ? (
            <>
              <div className="mt-4 grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
                {unread.slice(0, PENDING_LIMIT).map((item) => <LibraryCard key={item.id} item={item} />)}
              </div>
              <MoreLink href="/library" label={unread.length > PENDING_LIMIT ? `看全部 ${unread.length} 張未讀收藏` : "到收藏"} />
            </>
          ) : (
            <p className="mt-4 flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-[15px] text-[var(--ink-soft)]">
              <CheckCircle2 aria-hidden="true" size={18} className="shrink-0 text-[var(--accent)]" />
              沒有待處理，收藏都看過了。
            </p>
          )}
        </section>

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

function SectionHeading({ id, title, count }: { id: string; title: string; count?: number }) {
  return (
    <h2 id={id} className="flex items-baseline gap-2 font-serif text-2xl font-semibold">
      {title}
      {count ? <span className="font-sans text-sm font-semibold text-[var(--pending)] tabular-nums">{count}</span> : null}
    </h2>
  );
}

function MoreLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline">
      {label}
      <ArrowRight aria-hidden="true" size={15} />
    </Link>
  );
}
