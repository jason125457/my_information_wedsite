import { LibraryView } from "@/components/library/library-view";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadLibrary } from "@/lib/library/load";
import { parseLibrarySearch, searchLibrary } from "@/lib/library/search";

export const dynamic = "force-dynamic";

export const metadata = { title: "工具 · Personal Feed" };

/** Library cards the AI marked as tools, with their try / install status. */
export default async function ToolsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, user } = await requireAuthenticatedUser();
  const search = parseLibrarySearch({ ...(await searchParams), view: "tools" });
  const items = await loadLibrary(supabase);

  return <LibraryView email={user.email} search={search} totalCount={items.length} matches={searchLibrary(items, search)} />;
}
