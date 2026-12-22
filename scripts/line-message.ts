/**
 * Sends the message of the latest Daily Digest to LINE again, to check the LINE
 * settings without waiting for 22:00. With --print it only prints the card and
 * needs no LINE settings; never use --print in Actions, whose logs are public.
 */
import { buildDailyMessage, loadDailyMessageParts } from "@/lib/line/daily-message";
import { getLineConfiguration, sendLineMessage } from "@/lib/line/push";
import { createAdminClient } from "@/lib/supabase/admin";

async function main() {
  const printOnly = process.argv.includes("--print");
  const line = getLineConfiguration();
  if (!line && !printOnly) throw new Error("Set LINE_CHANNEL_ACCESS_TOKEN, LINE_TARGET_USER_ID and APP_URL.");

  const supabase = createAdminClient();
  const { data: digest, error } = await supabase
    .from("digests")
    .select("date,digest_stories(story_id,position)")
    .eq("type", "daily")
    .order("date", { ascending: false })
    .limit(1)
    .single();
  if (error) throw new Error(`Unable to load the latest digest: ${error.message}`);

  const links = digest.digest_stories as unknown as { story_id: string; position: number }[];
  const message = buildDailyMessage(
    await loadDailyMessageParts(supabase, {
      appUrl: process.env.APP_URL ?? "http://localhost:3000",
      date: digest.date,
      storyIds: links.sort((first, second) => first.position - second.position).map((link) => link.story_id),
    }),
  );
  if (printOnly) return console.log(JSON.stringify(message, null, 2));
  if (!message) return console.log("Nothing to send.");
  await sendLineMessage({ ...line!, message });
  console.log("LINE accepted the message.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
