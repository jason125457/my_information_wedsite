import Link from "next/link";
import { MessageSquareText } from "lucide-react";

import { noteKindLabels, type NoteSummary } from "@/lib/notes/load";

/** Notes as rows: title, source tag, one-line gist, date, and whether it has a review. */
export function NoteList({ notes }: { notes: NoteSummary[] }) {
  return (
    <ul className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
      {notes.map((note) => (
        <li key={note.slug}>
          <Link href={`/notes/${note.slug}`} className="block px-4 py-3.5 hover:bg-[var(--surface-subtle)]">
            <span className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
              <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent)]">{noteKindLabels[note.kind]}</span>
              {note.noteDate}
              {note.hasReview ? (
                <span className="inline-flex items-center gap-1">
                  <MessageSquareText aria-hidden="true" size={13} />
                  有回顧
                </span>
              ) : null}
            </span>
            <span className="mt-1 block text-[15px] leading-snug font-semibold">{note.title}</span>
            {note.oneLiner ? <span className="mt-0.5 line-clamp-2 block text-sm text-[var(--ink-soft)]">{note.oneLiner}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
