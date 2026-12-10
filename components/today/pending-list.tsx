"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2 } from "lucide-react";

import { markLibraryItemRead } from "@/app/actions/library";
import type { LibraryItem } from "@/lib/library/search";
import { platformLabels } from "@/lib/library/taxonomy";

/** Rows shown on 今天; the full cards (summary, archive, paste) are on /library. */
const PENDING_LIMIT = 5;

const dateFormat = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric" });

/**
 * 待處理 on 今天: the newest unread library cards as one-line rows, short
 * enough to scan on a phone. Opening a row opens the original and marks it
 * read, like the card's 查看原文, and drops it from the count.
 */
export function PendingList({ unread }: { unread: LibraryItem[] }) {
  const [opened, setOpened] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const remaining = unread.filter((item) => !opened.includes(item.id));

  function onOpen(id: string) {
    setOpened((ids) => [...ids, id]);
    startTransition(async () => {
      const result = await markLibraryItemRead(id);
      if (!result.ok) {
        setOpened((ids) => ids.filter((other) => other !== id));
        setMessage(result.message ?? "無法標記已讀。");
      }
    });
  }

  return (
    <section aria-labelledby="pending-heading" className="mt-8">
      <h2 id="pending-heading" className="flex items-baseline gap-2 font-serif text-2xl font-semibold">
        待處理
        {remaining.length ? <span className="font-sans text-sm font-semibold text-[var(--pending)] tabular-nums">{remaining.length}</span> : null}
      </h2>

      {remaining.length ? (
        <>
          <ul className="mt-4 divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
            {remaining.slice(0, PENDING_LIMIT).map((item) => (
              <li key={item.id}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onOpen(item.id)}
                  className="group flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-[var(--surface-subtle)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] leading-snug font-medium [overflow-wrap:anywhere]">{item.title ?? item.url}</span>
                    <span className="mt-0.5 block text-[13px] text-[var(--muted)]">
                      {platformLabels[item.platform]} · 收藏 {dateFormat.format(new Date(item.createdAt))}
                    </span>
                  </span>
                  <ArrowUpRight aria-hidden="true" size={16} className="shrink-0 text-[var(--muted)] group-hover:text-[var(--accent)]" />
                </a>
              </li>
            ))}
          </ul>
          {message ? <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{message}</p> : null}
          <Link href="/library" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline">
            {remaining.length > PENDING_LIMIT ? `看全部 ${remaining.length} 張` : "到收藏看完整卡片"}
            <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </>
      ) : (
        <p className="mt-4 flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-[15px] text-[var(--ink-soft)]">
          <CheckCircle2 aria-hidden="true" size={18} className="shrink-0 text-[var(--accent)]" />
          沒有待處理，收藏都看過了。
        </p>
      )}
    </section>
  );
}
