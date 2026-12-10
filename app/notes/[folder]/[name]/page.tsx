import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { NoteBody } from "@/components/notes/note-body";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadNote, noteKindLabels } from "@/lib/notes/load";

export const dynamic = "force-dynamic";

export const metadata = { title: "筆記 · Personal Feed" };

/** One note, read-only: ai-brain is where notes are written and edited. */
export default async function NotePage({ params }: { params: Promise<{ folder: string; name: string }> }) {
  const { folder, name } = await params;
  if (!/^(podcasts|books)$/.test(folder) || !/^[a-z0-9-]+$/.test(name)) notFound();
  const { supabase, user } = await requireAuthenticatedUser();
  const note = await loadNote(supabase, `${folder}/${name}`);
  if (!note) notFound();

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <Link href="/notes" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]">
          <ArrowLeft aria-hidden="true" size={15} />
          筆記
        </Link>
        <header className="border-b-2 border-[var(--ink)] pt-2 pb-5">
          <p className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent)]">{noteKindLabels[note.kind]}</span>
            {note.noteDate}
          </p>
          <h1 className="mt-2 font-serif text-[clamp(26px,4vw,38px)] leading-[1.25] font-semibold tracking-[-0.01em]">{note.title}</h1>
          {note.oneLiner ? <p className="mt-3 font-serif text-lg text-[var(--ink-soft)]">{note.oneLiner}</p> : null}
        </header>

        {note.sections.map((section) => (
          <section key={section.heading} className="mt-9">
            <h2 className="mb-3 font-serif text-xl font-semibold">{section.heading}</h2>
            {section.body ? <NoteBody text={section.body} /> : <p className="text-sm text-[var(--muted)]">（還沒有內容）</p>}
          </section>
        ))}
      </main>
    </>
  );
}

