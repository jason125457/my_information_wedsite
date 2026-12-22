import { redirect } from "next/navigation";

import { TodayView } from "@/components/today/today-view";
import { getOptionalAuthenticatedUser } from "@/lib/auth/require-user";
import { loadFeed } from "@/lib/feed/load-feed";
import { loadLibrary, loadResearchVerdicts } from "@/lib/library/load";
import { DEFAULT_SEARCH, searchLibrary } from "@/lib/library/search";
import { isWaiting } from "@/lib/library/tidy";
import { loadNotes } from "@/lib/notes/load";

export const dynamic = "force-dynamic";

/**
 * 今天, the signed-in home page: the current batch of researched tools to
 * decide on (lib/library/tidy.ts picks it), the three latest notes, and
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
  const pending = tools.filter(isWaiting).map((item) => ({ item, verdict: verdicts[item.id] }));
  const hasNextBatch = tools.some((item) => (item.toolStatus === "unseen" || item.toolStatus === "want_to_try") && verdicts[item.id] && !isWaiting(item));
  const unreadCount = searchLibrary(items, DEFAULT_SEARCH).length;

  return <TodayView email={user.email} tools={pending} hasNextBatch={hasNextBatch} unreadCount={unreadCount} notes={notes} newsCount={stories.length} />;
}
