import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { NoteBody } from "@/components/notes/note-body";
import { ToolDecision } from "@/components/tools/tool-decision";
import type { ToolResearch } from "@/lib/library/load";
import type { LibraryItem } from "@/lib/library/search";
import { platformLabels } from "@/lib/library/taxonomy";

/** Fields of the research note that only repeat the card or ai-brain bookkeeping. */
const hiddenFields = new Set(["類型", "主題"]);

/** One tool: the Librarian's research when there is one, otherwise the card, and the next decision. */
export function ToolDetail({ email, item, research }: { email?: string; item: LibraryItem; research: ToolResearch | null }) {
  return (
    <>
      <AppHeader email={email} />
      <main className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <Link href="/tools" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]">
          <ArrowLeft aria-hidden="true" size={15} />
          工具
        </Link>
        <header className="border-b-2 border-[var(--ink)] pt-2 pb-5">
          <p className="text-[13px] text-[var(--muted)]">{research ? "研究完" : "還沒研究"}</p>
          <h1 className="mt-1 font-serif text-[clamp(26px,4vw,38px)] leading-[1.25] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
            {item.toolName ?? item.title ?? item.url}
          </h1>
          {research?.verdict ? (
            <p className="mt-3 rounded-xl bg-[var(--accent-soft)] px-4 py-3 text-[15px] leading-[1.7] text-[var(--ink)]">
              <span className="font-semibold">研究結論：</span>
              {research.verdict}
            </p>
          ) : null}
        </header>

        <div className="mt-6">
          <ToolDecision itemId={item.id} status={item.toolStatus} researched={Boolean(research)} closedNote={item.toolStatusNote} />
        </div>

        {research ? (
          research.sections
            .filter((section) => !hiddenFields.has(section.heading) && section.body)
            .map((section) => (
              <section key={section.heading} className="mt-8">
                <h2 className="mb-2 font-serif text-xl font-semibold">{section.heading}</h2>
                <NoteBody text={section.body} />
              </section>
            ))
        ) : (
          <section className="mt-8 space-y-3 text-[16px] leading-[1.8] text-[var(--ink-soft)]">
            {item.whySaved ? <p className="font-medium text-[var(--ink)]">{item.whySaved}</p> : null}
            {item.summary ? <p>{item.summary}</p> : null}
            {item.keyPoints.length ? (
              <ul className="list-disc space-y-1.5 pl-5">
                {item.keyPoints.map((point) => <li key={point}>{point}</li>)}
              </ul>
            ) : null}
          </section>
        )}

        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="mt-10 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline"
        >
          收藏的原文（{platformLabels[item.platform]}）
          <ArrowUpRight aria-hidden="true" size={15} />
        </a>
        {research ? <p className="mt-2 text-[13px] text-[var(--muted)]">研究筆記在 ai-brain 編輯，這裡只能看。</p> : null}
      </main>
    </>
  );
}
