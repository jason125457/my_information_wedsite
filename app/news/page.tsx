import { FeedPage } from "@/components/feed/feed-page";
import { DigestIndex } from "@/components/news/digest-index";
import { parseNewsTab } from "@/components/news/news-tabs";
import { getOptionalAuthenticatedUser, requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadDailyDigests } from "@/lib/digest/load";
import { loadFeed } from "@/lib/feed/load-feed";
import { loadWeeklyReviews } from "@/lib/weekly/load";

export const dynamic = "force-dynamic";

export const metadata = { title: "新聞 · Personal Feed" };

/** The news section: the AI front page, digests, and the owner's saved / read-later / read stories as filters. */
export default async function NewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tab = parseNewsTab((await searchParams).view);

  if (tab === "front") {
    const { supabase, user } = await getOptionalAuthenticatedUser();
    const stories = await loadFeed(supabase, user?.id ?? null);
    return <FeedPage email={user?.email} stories={stories} layout="front" canPersonalize={Boolean(user)} newsTab="front" />;
  }

  if (tab === "digest") {
    const { supabase, user } = await getOptionalAuthenticatedUser();
    const [digests, weeklies] = await Promise.all([loadDailyDigests(supabase), loadWeeklyReviews(supabase)]);
    return <DigestIndex email={user?.email} digests={digests} weeklies={weeklies} />;
  }

  const { supabase, user } = await requireAuthenticatedUser();
  const stories = await loadFeed(supabase, user.id, tab);
  const headings = {
    saved: { eyebrow: "新聞", heading: "存下來的新聞" },
    "read-later": { eyebrow: "閱讀清單", heading: "有空再看" },
    history: { eyebrow: "閱讀紀錄", heading: "已經讀過的" },
  } as const;
  return <FeedPage email={user.email} stories={stories} view={tab} newsTab={tab} {...headings[tab]} />;
}
