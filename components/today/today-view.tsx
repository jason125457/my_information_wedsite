import Link from "next/link";
import { ArrowRight, BookmarkCheck, Newspaper, type LucideIcon } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { NoteList } from "@/components/notes/note-list";
import { PendingList, type PendingTool } from "@/components/today/pending-list";
import type { NoteSummary } from "@/lib/notes/load";

/** The 今天 page body, separate from auth and loading so it can be rendered with sample data. */
export function TodayView({
  email,
  tools,
  hasNextBatch,
  unreadCount,
  notes,
  newsCount,
}: {
  email?: string;
  tools: PendingTool[];
  /** More researched tools are queued behind this batch. */
  hasNextBatch: boolean;
  unreadCount: number;
  notes: NoteSummary[];
  newsCount: number;
}) {
  const date = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "long", day: "numeric", weekday: "long" }).format(new Date());

  return (
    <>
      <AppHeader email={email} />
      <main className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <header className="border-b-2 border-[var(--ink)] pt-10 pb-5">
          <h1 className="font-serif text-[clamp(32px,5vw,50px)] leading-[1.08] font-semibold tracking-[-0.02em]">今天</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{date}</p>
        </header>

        <PendingList tools={tools} hasNextBatch={hasNextBatch} />

        <section aria-labelledby="notes-heading" className="mt-12">
          <SectionHeading id="notes-heading" title="最新筆記" />
          {notes.length ? (
            <>
              <div className="mt-4">
                <NoteList notes={notes} />
              </div>
              <Link href="/notes" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline">
                所有筆記
                <ArrowRight aria-hidden="true" size={15} />
              </Link>
            </>
          ) : (
            <p className="mt-4 rounded-2xl border border-dashed border-[var(--line-strong)] px-5 py-4 text-sm text-[var(--muted)]">
              還沒有筆記。Muse 在 ai-brain 寫好 Podcast 或讀書筆記後會出現在這裡。
            </p>
          )}
        </section>

        <div className="mt-12 divide-y divide-[var(--line)] border-y border-[var(--line)]">
          <EntryLink href="/library" icon={BookmarkCheck} label="未讀收藏" count={`${unreadCount} 張`} />
          <EntryLink href="/news" icon={Newspaper} label="今日新聞" count={`${newsCount} 則`} />
        </div>
      </main>
    </>
  );
}

/** A one-line way into another section, with how much is waiting there. */
function EntryLink({ href, icon: Icon, label, count }: { href: string; icon: LucideIcon; label: string; count: string }) {
  return (
    <Link href={href} className="group flex min-h-14 items-center gap-3 py-3 text-[15px] font-medium hover:text-[var(--accent)]">
      <Icon aria-hidden="true" size={18} className="shrink-0 text-[var(--muted)]" />
      {label}
      <span className="text-[var(--muted)] tabular-nums">{count}</span>
      <ArrowRight aria-hidden="true" size={16} className="ml-auto text-[var(--accent)] transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function SectionHeading({ id, title }: { id: string; title: string }) {
  return (
    <h2 id={id} className="font-serif text-2xl font-semibold">
      {title}
    </h2>
  );
}
