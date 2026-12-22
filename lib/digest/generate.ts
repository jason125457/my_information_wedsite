import "server-only";

import { selectDailyDigest, type DigestCandidate } from "@/lib/digest/select";
import { buildDailyMessage, loadDailyMessageParts } from "@/lib/line/daily-message";
import { getLineConfiguration, sendLineMessage } from "@/lib/line/push";
import { createAdminClient } from "@/lib/supabase/admin";

export interface DailyDigestResult {
  digestId: string;
  date: string;
  itemCount: number;
  status: "created" | "already_exists";
  lineNotified: boolean;
  /** Set when LINE is not configured; this is a skip, not a failure. */
  lineSkipped?: "not_configured";
  warning?: string;
}

export async function generateDailyDigest(now = new Date()): Promise<DailyDigestResult> {
  const supabase = createAdminClient();
  const date = taipeiDate(now);
  const { data: existing } = await supabase
    .from("digests")
    .select("id")
    .eq("type", "daily")
    .eq("date", date)
    .maybeSingle();
  if (existing) {
    const { count } = await supabase
      .from("digest_stories")
      .select("story_id", { count: "exact", head: true })
      .eq("digest_id", existing.id);
    return {
      digestId: existing.id,
      date,
      itemCount: count ?? 0,
      status: "already_exists",
      lineNotified: false,
    };
  }

  const { data: job, error: jobError } = await supabase
    .from("job_runs")
    .insert({ job_type: "daily_digest", status: "running", metadata: { date } })
    .select("id")
    .single();
  if (jobError) throw new Error(`Unable to start digest job: ${jobError.message}`);

  try {
    const selection = await selectCandidates(supabase, now);
    const { data: digest, error: digestError } = await supabase
      .from("digests")
      .insert({
        type: "daily",
        date,
        title: `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8, 10))} 日精選`,
        summary: selection.length
          ? `${selection.length} 則真正值得看的內容。`
          : "今天沒有內容通過品質門檻。",
      })
      .select("id")
      .single();

    if (digestError) {
      if (digestError.code === "23505") {
        const { data: raced } = await supabase
          .from("digests")
          .select("id")
          .eq("type", "daily")
          .eq("date", date)
          .single();
        await finishJob(supabase, job.id, "succeeded", selection.length, { raced: true });
        return {
          digestId: raced!.id,
          date,
          itemCount: selection.length,
          status: "already_exists",
          lineNotified: false,
        };
      }
      throw new Error(`Unable to create digest: ${digestError.message}`);
    }

    if (selection.length) {
      const { error: linkError } = await supabase.from("digest_stories").insert(
        selection.map((story, position) => ({
          digest_id: digest.id,
          story_id: story.id,
          position: position + 1,
        })),
      );
      if (linkError) {
        await supabase.from("digests").delete().eq("id", digest.id);
        throw new Error(`Unable to attach digest stories: ${linkError.message}`);
      }
    }

    let lineNotified = false;
    let lineNote: string | undefined;
    let warning: string | undefined;
    let lineSkipped: "not_configured" | undefined;
    const line = getLineConfiguration();
    if (line) {
      try {
        const parts = await loadDailyMessageParts(supabase, {
          appUrl: line.appUrl,
          date,
          storyIds: selection.map((story) => story.id),
        });
        const message = buildDailyMessage(parts);
        if (message) {
          await sendLineMessage({ ...line, message, retryKey: digest.id });
          lineNotified = true;
          lineNote = parts.note?.slug;
        }
      } catch (error) {
        warning = error instanceof Error ? error.message : "LINE notification failed.";
      }
    } else {
      // LINE is optional: without credentials the digest is complete as is.
      lineSkipped = "not_configured";
    }

    await finishJob(supabase, job.id, warning ? "partial" : "succeeded", selection.length, {
      digestId: digest.id,
      lineNotified,
      // Which note went out, so the next message does not repeat it.
      ...(lineNote ? { lineNote } : {}),
      ...(lineSkipped ? { lineSkipped } : {}),
      warning: warning ?? null,
    });
    return {
      digestId: digest.id,
      date,
      itemCount: selection.length,
      status: "created",
      lineNotified,
      ...(lineSkipped ? { lineSkipped } : {}),
      warning,
    };
  } catch (error) {
    await finishJob(supabase, job.id, "failed", 0, {
      error: error instanceof Error ? error.message : "Unknown digest error.",
    });
    throw error;
  }
}

type AdminClient = ReturnType<typeof createAdminClient>;

async function selectCandidates(supabase: AdminClient, now: Date): Promise<DigestCandidate[]> {
  const currentCutoff = now.valueOf() - 48 * 60 * 60 * 1000;
  const discoveryCutoff = now.valueOf() - 24 * 60 * 60 * 1000;
  const [storyResult, stateResult, digestResult] = await Promise.all([
    supabase
      .from("stories")
      .select("id,final_score,content_type,primary_topic_id,published_at,created_at")
      // Limit to recent rows before ranking: the all-time top 200 would crowd
      // out new stories. A story is created after it is published, so this
      // window covers both cutoffs applied below.
      .gte("created_at", new Date(currentCutoff).toISOString())
      .order("final_score", { ascending: false })
      .limit(200),
    supabase.from("story_state").select("story_id").eq("is_not_interested", true),
    supabase.from("digests").select("id").eq("type", "daily").order("date", { ascending: false }).limit(30),
  ]);
  if (storyResult.error) throw new Error(`Unable to load digest candidates: ${storyResult.error.message}`);
  if (stateResult.error) throw new Error(`Unable to load feedback: ${stateResult.error.message}`);
  if (digestResult.error) throw new Error(`Unable to load digest history: ${digestResult.error.message}`);

  const priorDigestIds = digestResult.data.map((digest) => digest.id);
  const priorLinks = priorDigestIds.length
    ? await supabase.from("digest_stories").select("story_id").in("digest_id", priorDigestIds)
    : { data: [], error: null };
  if (priorLinks.error) throw new Error(`Unable to load digest history: ${priorLinks.error.message}`);

  const hidden = new Set(stateResult.data.map((state) => state.story_id));
  const previouslyUsed = new Set(priorLinks.data.map((link) => link.story_id));
  const candidates = storyResult.data
    .filter((story) => !hidden.has(story.id) && !previouslyUsed.has(story.id))
    .filter((story) => {
      const relevantDate = story.content_type === "current" ? story.published_at : story.created_at;
      const cutoff = story.content_type === "current" ? currentCutoff : discoveryCutoff;
      return relevantDate ? new Date(relevantDate).valueOf() >= cutoff : false;
    })
    .map((story) => ({
      id: story.id,
      finalScore: Number(story.final_score),
      contentType: story.content_type,
      primaryTopicId: story.primary_topic_id,
    }));

  return selectDailyDigest(candidates);
}

async function finishJob(
  supabase: AdminClient,
  jobId: string,
  status: "succeeded" | "partial" | "failed",
  itemsProcessed: number,
  metadata: Record<string, string | number | boolean | null>,
) {
  await supabase
    .from("job_runs")
    .update({
      status,
      items_processed: itemsProcessed,
      finished_at: new Date().toISOString(),
      error_message:
        status === "failed"
          ? String(metadata.error ?? "Daily digest job failed.")
          : status === "partial"
            ? String(metadata.warning ?? "Daily digest completed partially.")
            : null,
      metadata,
    })
    .eq("id", jobId);
}

export function taipeiDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
