import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronRight } from "lucide-react";

import type { LibraryItem } from "@/lib/library/search";

/** Rows shown on 今天; the rest are on /tools. */
const PENDING_LIMIT = 5;

export interface PendingTool {
  item: LibraryItem;
  /** 研究結論 when the Librarian has researched it (研究完). */
  verdict?: string;
}

/**
 * 待處理 on 今天: tools waiting on a decision, researched ones first with their
 * conclusion, then the rest. Each row opens the tool page with the research
 * and the buttons. Unread articles are not decisions and are not listed here.
 */
export function PendingList({ tools }: { tools: PendingTool[] }) {
  return (
    <section aria-labelledby="pending-heading" className="mt-8">
      <h2 id="pending-heading" className="flex items-baseline gap-2 font-serif text-2xl font-semibold">
        待處理
        {tools.length ? <span className="font-sans text-sm font-semibold text-[var(--pending)] tabular-nums">{tools.length}</span> : null}
      </h2>

      {tools.length ? (
        <>
          <ul className="mt-4 divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
            {tools.slice(0, PENDING_LIMIT).map(({ item, verdict }) => (
              <li key={item.id}>
                <Link href={`/tools/${item.id}`} className="group flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-[var(--surface-subtle)]">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span
                        className={
                          verdict
                            ? "shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent)]"
                            : "shrink-0 rounded-full border border-[var(--line-strong)] px-2 py-0.5 text-xs font-medium text-[var(--muted)]"
                        }
                      >
                        {verdict ? "研究完" : "未看"}
                      </span>
                      <span className="truncate text-[15px] font-semibold">{item.toolName ?? item.title}</span>
                    </span>
                    <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-[var(--muted)] [overflow-wrap:anywhere]">
                      {verdict ?? item.title ?? item.url}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-[var(--muted)] group-hover:text-[var(--accent)]" />
                </Link>
              </li>
            ))}
          </ul>
          {tools.length > PENDING_LIMIT ? (
            <Link href="/tools" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline">
              看全部 {tools.length} 個工具
              <ArrowRight aria-hidden="true" size={15} />
            </Link>
          ) : null}
        </>
      ) : (
        <p className="mt-4 flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-[15px] text-[var(--ink-soft)]">
          <CheckCircle2 aria-hidden="true" size={18} className="shrink-0 text-[var(--accent)]" />
          沒有待處理，工具都決定好了。
        </p>
      )}
    </section>
  );
}
