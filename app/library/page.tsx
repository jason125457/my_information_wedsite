import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { LibraryCard } from "@/components/library/library-card";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { savedPeriods } from "@/lib/feed/saved-search";
import { loadLibrary } from "@/lib/library/load";
import { PAGE_SIZE, librarySearchHref, libraryViews, parseLibrarySearch, searchLibrary } from "@/lib/library/search";
import { formatLabels, libraryFormats, libraryPlatforms, libraryTopics, platformLabels, topicLabels } from "@/lib/library/taxonomy";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "收藏庫 · Personal Feed" };

const selectClass =
  "h-10 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]";

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, user } = await requireAuthenticatedUser();
  const search = parseLibrarySearch(await searchParams);
  const items = await loadLibrary(supabase);
  const matches = searchLibrary(items, search);
  const visible = matches.slice(0, search.show);
  const remaining = matches.length - visible.length;

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        <header className="border-b-2 border-[var(--ink)] pt-10 pb-5">
          <p className="text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">私人</p>
          <h1 className="mt-1 font-serif text-[clamp(32px,5vw,50px)] leading-[1.08] font-semibold tracking-[-0.02em]">收藏庫</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">從手機分享進來的連結，AI 讀過後整理成卡片。只有你看得到。</p>
        </header>

        <nav aria-label="收藏庫分類" className="-mx-1 mt-5 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {libraryViews.map((view) => (
            <Link
              key={view.value}
              href={librarySearchHref(search, { view: view.value, show: PAGE_SIZE })}
              aria-current={search.view === view.value ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                search.view === view.value ? "bg-[var(--ink)] text-[var(--on-ink)]" : "text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]",
              )}
            >
              {view.label}
            </Link>
          ))}
        </nav>

        <form action="/library" method="get" className="mt-4 grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:grid-cols-2 lg:grid-cols-6">
          {search.view !== "all" ? <input type="hidden" name="view" value={search.view} /> : null}
          <label className="text-[13px] font-medium sm:col-span-2">
            關鍵字
            <input
              type="search"
              name="q"
              defaultValue={search.query}
              placeholder="標題、摘要、標籤…"
              className={cn(selectClass, "mt-1.5")}
            />
          </label>
          <label className="text-[13px] font-medium">
            主題
            <select name="topic" defaultValue={search.topic} className={cn(selectClass, "mt-1.5")}>
              <option value="all">全部主題</option>
              {libraryTopics.map((topic) => <option key={topic} value={topic}>{topicLabels[topic]}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-medium">
            形式
            <select name="format" defaultValue={search.format} className={cn(selectClass, "mt-1.5")}>
              <option value="all">全部形式</option>
              {libraryFormats.map((format) => <option key={format} value={format}>{formatLabels[format]}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-medium">
            平台
            <select name="platform" defaultValue={search.platform} className={cn(selectClass, "mt-1.5")}>
              <option value="all">全部平台</option>
              {libraryPlatforms.map((platform) => <option key={platform} value={platform}>{platformLabels[platform]}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-medium">
            收藏時間
            <select name="period" defaultValue={search.period} className={cn(selectClass, "mt-1.5")}>
              {savedPeriods.map((period) => <option key={period.value} value={period.value}>{period.label}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-6">
            <button type="submit" className="h-10 rounded-full bg-[var(--ink)] px-5 text-sm font-medium text-[var(--on-ink)]">篩選</button>
            <Link href={search.view === "all" ? "/library" : `/library?view=${search.view}`} className="text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]">
              清除條件
            </Link>
            <p className="ml-auto text-sm text-[var(--muted)] tabular-nums">共 {matches.length} 張</p>
          </div>
        </form>

        {visible.length === 0 ? (
          <p className="py-16 text-center text-[15px] text-[var(--muted)]">
            {items.length === 0 ? "還沒有收藏。在手機上用「存到收藏庫」捷徑分享一個連結試試。" : "沒有符合條件的收藏。"}
          </p>
        ) : (
          <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((item) => <LibraryCard key={item.id} item={item} />)}
          </div>
        )}

        {remaining > 0 ? (
          <div className="mt-8 flex justify-center">
            <Link
              href={librarySearchHref(search, { show: search.show + PAGE_SIZE })}
              scroll={false}
              className="inline-flex h-11 items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-6 text-sm font-medium hover:border-[var(--ink)]"
            >
              再看 {Math.min(PAGE_SIZE, remaining)} 張
            </Link>
          </div>
        ) : null}

        <footer className="mt-12 flex items-center justify-between border-t border-[var(--line)] py-8 text-[13px] text-[var(--muted)]">
          <p>沒有無限捲動。</p>
          <a href="#top" className="font-medium text-[var(--ink-soft)] hover:text-[var(--accent)]">回到頂端</a>
        </footer>
      </main>
    </>
  );
}
