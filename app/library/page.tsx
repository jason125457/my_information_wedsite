import { LibraryView } from "@/components/library/library-view";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadLibrary } from "@/lib/library/load";
import { parseLibrarySearch, readLibraryMatches, searchLibrary } from "@/lib/library/search";

export const dynamic = "force-dynamic";

export const metadata = { title: "收藏庫 · Personal Feed" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, user } = await requireAuthenticatedUser();
  const search = parseLibrarySearch(await searchParams);
  const items = await loadLibrary(supabase);
  const matches = searchLibrary(items, search);
  const readMatches = readLibraryMatches(items, search);

  return <LibraryView email={user.email} search={search} totalCount={items.length} matches={matches} readMatches={readMatches} />;
}
