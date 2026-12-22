import { redirect } from "next/navigation";

import { TodayView } from "@/components/today/today-view";
import { getOptionalAuthenticatedUser } from "@/lib/auth/require-user";
import { loadFeed } from "@/lib/feed/load-feed";
import { loadLibrary, loadResearchVerdicts } from "@/lib/library/load";
import { DEFAULT_SEARCH, searchLibrary } from "@/lib/library/search";
import { loadNotes } from "@/lib/notes/load";

export const dynamic = "force-dynamic";

/**
 * 今天, the signed-in home page: tools waiting on a decision (想試 ones to
 * install or not, unseen ones to try or not, with the research conclusion), the three latest notes, and
 * one-line ways into unread library cards and the news. Signed out, the news section is the home page.
 */
export default async function TodayPage() {
  const { supabase, user } = await getOptionalAuthenticatedUser();
  if (!user) redirect("/news");

  const [items, verdicts, notes, stories] = await Promise.all([
    loadLibrary(supabase),
    loadResearchVerdicts(supabase),
    loadNotes(supabase, { limit: 3 }),
    loadFeed(supabase, user.id),
  ]);
  const tools = items.filter((item) => item.isTool && !item.isArchived);
  // 想試 with research first, then 未看 with research, then the rest; each list stays newest first.
  const unseen = tools.filter((item) => item.toolStatus === "unseen").map((item) => ({ item, verdict: verdicts[item.id] }));
  const pending = [
    ...tools.filter((item) => item.toolStatus === "want_to_try" && verdicts[item.id]).map((item) => ({ item, verdict: verdicts[item.id] })),
    ...unseen.filter(({ verdict }) => verdict),
    ...unseen.filter(({ verdict }) => !verdict),
  ];
  const unreadCount = searchLibrary(items, DEFAULT_SEARCH).length;

  return <TodayView email={user.email} tools={pending} unreadCount={unreadCount} notes={notes} newsCount={stories.length} />;
}
