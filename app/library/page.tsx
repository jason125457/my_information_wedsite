import { redirect } from "next/navigation";

import { LibraryView } from "@/components/library/library-view";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadLibrary } from "@/lib/library/load";
import { librarySearchHref, parseLibrarySearch, readLibraryMatches, searchLibrary } from "@/lib/library/search";

export const dynamic = "force-dynamic";

export const metadata = { title: "收藏 · Personal Feed" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const search = parseLibrarySearch(await searchParams);
  // Tools moved to their own section; keep old /library?view=tools links working.
  if (search.view === "tools") redirect(librarySearchHref(search));

  const { supabase, user } = await requireAuthenticatedUser();
  const items = await loadLibrary(supabase);
  const matches = searchLibrary(items, search);
  const readMatches = readLibraryMatches(items, search);

  return <LibraryView email={user.email} search={search} totalCount={items.length} matches={matches} readMatches={readMatches} />;
}
