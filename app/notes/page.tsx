import Link from "next/link";
import { NotebookPen } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { NoteList } from "@/components/notes/note-list";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadNotes, noteKindLabels } from "@/lib/notes/load";
import type { NoteKind } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "筆記 · Personal Feed" };

const kinds = Object.keys(noteKindLabels) as NoteKind[];

/** Podcast and reading notes synced from ai-brain, filtered by source. Private: read-only copies. */
export default async function NotesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, user } = await requireAuthenticatedUser();
  const raw = (await searchParams).kind;
  const kind = kinds.find((value) => value === raw);
  const notes = await loadNotes(supabase, { kind });

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <header className="border-b-2 border-[var(--ink)] pt-10 pb-5">
          <p className="text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">私人</p>
          <h1 className="mt-1 font-serif text-[clamp(32px,5vw,50px)] leading-[1.08] font-semibold tracking-[-0.02em]">筆記</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Podcast 和讀書筆記，從 ai-brain 同步過來，約每 2 小時更新一次。</p>
        </header>

        <nav aria-label="筆記來源" className="-mx-1 mt-5 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {[undefined, ...kinds].map((value) => (
            <Link
              key={value ?? "all"}
              href={value ? `/notes?kind=${value}` : "/notes"}
              aria-current={kind === value ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium transition-colors sm:min-h-9 sm:px-3.5",
                kind === value ? "bg-[var(--ink)] text-[var(--on-ink)]" : "text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]",
              )}
            >
              {value ? noteKindLabels[value] : "全部"}
            </Link>
          ))}
        </nav>

        {notes.length ? (
          <div className="mt-5">
            <NoteList notes={notes} />
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)] px-6 py-12 text-center">
            <NotebookPen aria-hidden="true" size={28} className="mx-auto text-[var(--accent)]" />
            <p className="mt-4 font-serif text-xl font-semibold">{kind ? `還沒有${noteKindLabels[kind]}筆記` : "還沒有筆記"}</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--muted)]">Muse 在 ai-brain 寫好 Podcast 或讀書筆記後，下一次同步就會出現在這裡。</p>
          </div>
        )}
      </main>
    </>
  );
}
