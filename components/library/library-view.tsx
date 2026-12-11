import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { LibraryCard } from "@/components/library/library-card";
import { savedPeriods } from "@/lib/feed/saved-search";
import { ChevronDown } from "lucide-react";

import { DEFAULT_SEARCH, DEFAULT_VIEW, PAGE_SIZE, librarySearchHref, libraryViews, type LibraryItem, type LibrarySearch } from "@/lib/library/search";
import { formatLabels, libraryFormats, libraryPlatforms, libraryTopics, platformLabels, toolStatusLabels, toolStatuses, topicLabels } from "@/lib/library/taxonomy";
import { cn } from "@/lib/utils";

// 16px text on phones: iOS Safari zooms into any field with smaller text.
const fieldClass =
  "h-11 w-full min-w-0 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] sm:h-10 sm:text-sm";
// Phones show only the fields (each select's first option names it); larger screens add the labels.
const labelClass = "min-w-0 text-[13px] font-medium";
const labelTextClass = "max-sm:sr-only";

/** The /library and /tools page body, separate from auth and loading so it can be rendered with sample data. */
export function LibraryView({
  email,
  search,
  totalCount,
  matches,
  readMatches = [],
  verdicts = {},
}: {
  email?: string;
  search: LibrarySearch;
  totalCount: number;
  matches: LibraryItem[];
  /** Read items the unread view folds away below its list. */
  readMatches?: LibraryItem[];
  /** 研究結論 by card id, for the tool cards. */
  verdicts?: Record<string, string>;
}) {
  const visible = matches.slice(0, search.show);
  const remaining = matches.length - visible.length;
  const readVisible = readMatches.slice(0, PAGE_SIZE);
  const isTools = search.view === "tools";
  const clearHref = librarySearchHref(DEFAULT_SEARCH, { view: search.view });

  return (
    <>
      <AppHeader email={email} />
      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        <header className="border-b-2 border-[var(--ink)] pt-10 pb-5">
          <p className="text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">私人</p>
          <h1 className="mt-1 font-serif text-[clamp(32px,5vw,50px)] leading-[1.08] font-semibold tracking-[-0.02em]">{isTools ? "工具" : "收藏"}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {isTools
              ? "收藏裡 AI 判定為工具的卡片：可以安裝或試用的 skill、CLI、App。按狀態追蹤要不要裝。"
              : "從手機分享進來的連結，AI 讀過後整理成卡片。只有你看得到。"}
          </p>
        </header>

        {isTools ? null : (
        <nav aria-label="收藏分類" className="-mx-1 mt-5 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {libraryViews.filter((view) => view.value !== "tools").map((view) => (
            <Link
              key={view.value}
              href={librarySearchHref(search, { view: view.value, show: PAGE_SIZE })}
              aria-current={search.view === view.value ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium transition-colors sm:px-3.5",
                search.view === view.value ? "bg-[var(--ink)] text-[var(--on-ink)]" : "text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]",
              )}
            >
              {view.label}
            </Link>
          ))}
        </nav>
        )}

        {isTools ? (
          <nav aria-label="工具狀態" className="-mx-1 mt-5 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
            {(["all", ...toolStatuses] as const).map((status) => (
              <Link
                key={status}
                href={librarySearchHref(search, { toolStatus: status, show: PAGE_SIZE })}
                aria-current={search.toolStatus === status ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-[13px] font-medium transition-colors",
                  search.toolStatus === status
                    ? "border-[var(--ink)] text-[var(--ink)]"
                    : "border-transparent text-[var(--muted)] hover:bg-[var(--surface-subtle)]",
                )}
              >
                {status === "all" ? "全部狀態" : toolStatusLabels[status]}
              </Link>
            ))}
          </nav>
        ) : null}

        <form action={isTools ? "/tools" : "/library"} method="get" className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:gap-3 sm:p-4 lg:grid-cols-6">
          {search.view !== DEFAULT_VIEW && !isTools ? <input type="hidden" name="view" value={search.view} /> : null}
          {isTools && search.toolStatus !== "all" ? <input type="hidden" name="tool" value={search.toolStatus} /> : null}
          <label className={cn(labelClass, "col-span-2")}>
            <span className={labelTextClass}>關鍵字</span>
            <input
              type="search"
              name="q"
              defaultValue={search.query}
              placeholder="標題、摘要、重點、標籤…"
              className={cn(fieldClass, "sm:mt-1.5")}
            />
          </label>
          <label className={labelClass}>
            <span className={labelTextClass}>主題</span>
            <select name="topic" defaultValue={search.topic} className={cn(fieldClass, "sm:mt-1.5")}>
              <option value="all">全部主題</option>
              {libraryTopics.map((topic) => <option key={topic} value={topic}>{topicLabels[topic]}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            <span className={labelTextClass}>形式</span>
            <select name="format" defaultValue={search.format} className={cn(fieldClass, "sm:mt-1.5")}>
              <option value="all">全部形式</option>
              {libraryFormats.map((format) => <option key={format} value={format}>{formatLabels[format]}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            <span className={labelTextClass}>平台</span>
            <select name="platform" defaultValue={search.platform} className={cn(fieldClass, "sm:mt-1.5")}>
              <option value="all">全部平台</option>
              {libraryPlatforms.map((platform) => <option key={platform} value={platform}>{platformLabels[platform]}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            <span className={labelTextClass}>收藏時間</span>
            <select name="period" defaultValue={search.period} className={cn(fieldClass, "sm:mt-1.5")}>
              {savedPeriods.map((period) => <option key={period.value} value={period.value}>{period.label}</option>)}
            </select>
          </label>
          <div className="col-span-2 flex items-center gap-1 lg:col-span-6">
            <button type="submit" className="h-11 rounded-full bg-[var(--ink)] px-5 text-sm font-medium text-[var(--on-ink)] sm:h-10">篩選</button>
            <Link href={clearHref} className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]">
              清除條件
            </Link>
            <p className="ml-auto text-sm text-[var(--muted)] tabular-nums">共 {matches.length} 張</p>
          </div>
        </form>

        {visible.length === 0 ? (
          <p className="py-16 text-center text-[15px] text-[var(--muted)]">
            {totalCount === 0
              ? "還沒有收藏。在手機上用「存到收藏庫」捷徑分享一個連結試試。"
              : search.view === "unread" && readMatches.length > 0
                ? "沒有未讀的收藏，都看過了。"
                : isTools
                  ? "沒有符合條件的工具。AI 整理卡片時會標出可以安裝或試用的工具。"
                  : "沒有符合條件的收藏。"}
          </p>
        ) : (
          <div className="mt-6 grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((item) => <LibraryCard key={item.id} item={item} verdict={verdicts[item.id]} />)}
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

        {readMatches.length > 0 ? (
          <details className="group mt-10 border-t border-[var(--line)] pt-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-[var(--ink-soft)] [&::-webkit-details-marker]:hidden">
              已讀 {readMatches.length} 張
              <ChevronDown aria-hidden="true" size={16} className="transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-4 grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
              {readVisible.map((item) => <LibraryCard key={item.id} item={item} verdict={verdicts[item.id]} />)}
            </div>
            {readMatches.length > readVisible.length ? (
              <div className="mt-6 flex justify-center">
                <Link
                  href={librarySearchHref(search, { view: "all", show: PAGE_SIZE })}
                  className="inline-flex h-11 items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-6 text-sm font-medium hover:border-[var(--ink)]"
                >
                  在「全部」看其餘 {readMatches.length - readVisible.length} 張已讀
                </Link>
              </div>
            ) : null}
          </details>
        ) : null}

        <footer className="mt-12 flex items-center justify-between border-t border-[var(--line)] py-8 text-[13px] text-[var(--muted)]">
          <p>沒有無限捲動。</p>
          <a href="#top" className="inline-flex min-h-11 items-center font-medium text-[var(--ink-soft)] hover:text-[var(--accent)]">回到頂端</a>
        </footer>
      </main>
    </>
  );
}
