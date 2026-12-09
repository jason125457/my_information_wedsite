import { redirect } from "next/navigation";

import { TodayView } from "@/components/today/today-view";
import { getOptionalAuthenticatedUser } from "@/lib/auth/require-user";
import { loadFeed } from "@/lib/feed/load-feed";
import { loadLibrary } from "@/lib/library/load";
import { DEFAULT_SEARCH, searchLibrary } from "@/lib/library/search";

export const dynamic = "force-dynamic";

/**
 * 今天, the signed-in home page: what is waiting on the owner (unread library
 * cards; researched tools join in a later phase), the latest notes, and a
 * one-line way into the news. Signed out, the news section is the home page.
 */
export default async function TodayPage() {
  const { supabase, user } = await getOptionalAuthenticatedUser();
  if (!user) redirect("/news");

  const [items, stories] = await Promise.all([loadLibrary(supabase), loadFeed(supabase, user.id)]);
  const unread = searchLibrary(items, DEFAULT_SEARCH);

  return <TodayView email={user.email} unread={unread} newsCount={stories.length} />;
}
