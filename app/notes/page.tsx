import { NotebookPen } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";

export const dynamic = "force-dynamic";

export const metadata = { title: "筆記 · Personal Feed" };

/** Podcast and reading notes. Syncing them from ai-brain is the next phase; until then this is an empty state. */
export default async function NotesPage() {
  const { user } = await requireAuthenticatedUser();
  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <header className="border-b-2 border-[var(--ink)] pt-10 pb-5">
          <p className="text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">私人</p>
          <h1 className="mt-1 font-serif text-[clamp(32px,5vw,50px)] leading-[1.08] font-semibold tracking-[-0.02em]">筆記</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Podcast 和讀書筆記，用來源標籤區分。</p>
        </header>
        <div className="mt-10 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)] px-6 py-12 text-center">
          <NotebookPen aria-hidden="true" size={28} className="mx-auto text-[var(--accent)]" />
          <p className="mt-4 font-serif text-xl font-semibold">筆記還沒接上</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--muted)]">之後 ai-brain 裡的 Podcast 和讀書筆記會自動同步到這裡。</p>
        </div>
      </main>
    </>
  );
}
