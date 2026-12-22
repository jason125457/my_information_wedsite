import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.hoisted(() => vi.fn());
const supabaseHolder = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/line/push", async (original) => ({ ...(await original<typeof import("@/lib/line/push")>()), sendLineMessage: pushMock }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => supabaseHolder.client }));

import { generateDailyDigest } from "@/lib/digest/generate";

/** Tiny chainable stand-in for the Supabase queries generateDailyDigest makes. */
const defaultTime = "2026-11-14T12:00:00.000Z";

function story(id: string, finalScore: number, time = defaultTime, topicId = "t1", importance = 3) {
  return {
    id,
    title: `Title ${id}`,
    summary: `Summary ${id}`,
    primary_url: `https://news.example.com/${id}`,
    final_score: finalScore,
    importance,
    information_value: 3,
    content_type: "current",
    primary_topic_id: topicId,
    published_at: time,
    created_at: time,
  };
}

function createClient(stories = [story("s1", 90)], tables: Record<string, unknown[]> = {}) {
  const jobUpdates: Array<Record<string, unknown>> = [];
  const digestLinks: Array<{ story_id: string }> = [];

  function query(table: string) {
    const result = (data: unknown) => ({ data, error: null, count: 0 });
    const builder: Record<string, unknown> = {};
    // Stories honour the date filter, score order and row limit, like the database.
    let rows = [...stories];
    const chain = () => builder;
    builder.select = chain;
    builder.eq = chain;
    builder.in = chain;
    builder.not = chain;
    builder.gte = (column: "created_at", value: string) => {
      rows = rows.filter((row) => row[column] >= value);
      return builder;
    };
    builder.order = () => {
      rows.sort((first, second) => second.final_score - first.final_score);
      return builder;
    };
    builder.limit = (count: number) => {
      rows = rows.slice(0, count);
      return builder;
    };
    builder.maybeSingle = async () => result(null);
    builder.single = async () => result(table === "job_runs" ? { id: "job-1" } : { id: "digest-1" });
    builder.insert = (payload: unknown) => {
      if (table === "digest_stories") digestLinks.push(...(payload as Array<{ story_id: string }>));
      return builder;
    };
    builder.delete = chain;
    builder.update = (payload: Record<string, unknown>) => {
      jobUpdates.push(payload);
      return { eq: async () => ({ error: null }) };
    };
    builder.then = (resolve: (value: unknown) => unknown) => {
      if (table === "stories") return resolve(result(rows));
      return resolve(result(tables[table] ?? []));
    };
    return builder;
  }

  return { client: { from: query }, jobUpdates, digestLinks };
}

describe("daily digest LINE handling", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    pushMock.mockReset();
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    delete process.env.LINE_TARGET_USER_ID;
    delete process.env.APP_URL;
  });
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("is succeeded, not partial, when LINE is not configured", async () => {
    const { client, jobUpdates } = createClient();
    supabaseHolder.client = client;

    const result = await generateDailyDigest(new Date("2026-11-14T14:00:00Z"));

    expect(result.status).toBe("created");
    expect(result.lineNotified).toBe(false);
    expect(result.lineSkipped).toBe("not_configured");
    expect(result.warning).toBeUndefined();
    expect(pushMock).not.toHaveBeenCalled();
    const final = jobUpdates.at(-1)!;
    expect(final.status).toBe("succeeded");
    expect(final.error_message).toBeNull();
    expect(final.metadata).toMatchObject({ lineNotified: false, lineSkipped: "not_configured" });
  });

  it("stays partial when LINE is configured but the push fails", async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = "token";
    process.env.LINE_TARGET_USER_ID = "U1";
    process.env.APP_URL = "https://feed.example.com";
    pushMock.mockRejectedValue(new Error("LINE push failed with HTTP 500."));
    const { client, jobUpdates } = createClient();
    supabaseHolder.client = client;

    const result = await generateDailyDigest(new Date("2026-11-14T14:00:00Z"));

    expect(result.lineNotified).toBe(false);
    expect(result.warning).toBe("LINE push failed with HTTP 500.");
    const final = jobUpdates.at(-1)!;
    expect(final.status).toBe("partial");
    expect(final.error_message).toBe("LINE push failed with HTTP 500.");
  });

  it("is succeeded with lineNotified when the push works", async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = "token";
    process.env.LINE_TARGET_USER_ID = "U1";
    process.env.APP_URL = "https://feed.example.com";
    pushMock.mockResolvedValue(undefined);
    const { client, jobUpdates } = createClient();
    supabaseHolder.client = client;

    const result = await generateDailyDigest(new Date("2026-11-14T14:00:00Z"));

    expect(result.lineNotified).toBe(true);
    expect(jobUpdates.at(-1)!.status).toBe("succeeded");
    expect(pushMock).toHaveBeenCalledWith(expect.objectContaining({ targetUserId: "U1", retryKey: "digest-1" }));
    expect(JSON.stringify(pushMock.mock.calls[0][0].message)).toContain("https://news.example.com/s1");
  });

  it("sends the newest unsent note and records it, even without news", async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = "token";
    process.env.LINE_TARGET_USER_ID = "U1";
    process.env.APP_URL = "https://feed.example.com";
    pushMock.mockResolvedValue(undefined);
    const { client, jobUpdates } = createClient([], {
      brain_notes: [
        { slug: "podcasts/sent", title: "Sent", one_liner: "old" },
        { slug: "podcasts/new", title: "New", one_liner: "fresh" },
      ],
      job_runs: [{ metadata: { lineNote: "podcasts/sent" } }, { metadata: null }],
    });
    supabaseHolder.client = client;

    const result = await generateDailyDigest(new Date("2026-11-14T14:00:00Z"));

    expect(result.lineNotified).toBe(true);
    expect(pushMock.mock.calls[0][0].message.altText).toContain("新筆記 New");
    expect(jobUpdates.at(-1)!.metadata).toMatchObject({ lineNote: "podcasts/new" });
  });

  it("leads with the most important stories, not the first of many equal scores", async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = "token";
    process.env.LINE_TARGET_USER_ID = "U1";
    process.env.APP_URL = "https://feed.example.com";
    pushMock.mockResolvedValue(undefined);
    const stories = [
      ...[3, 3, 3, 5].map((importance, index) => story(`s${index}`, 100, defaultTime, `t${index}`, importance)),
      story("same-topic", 100, defaultTime, "t3", 4),
    ];
    supabaseHolder.client = createClient(stories).client;

    await generateDailyDigest(new Date("2026-11-14T14:00:00Z"));

    const text = JSON.stringify(pushMock.mock.calls[0][0].message);
    expect(text.match(/Title s\d/g)!.slice(0, 3)).toEqual(["Title s3", "Title s3", "Title s0"]); // the alt text leads with s3 too
    expect(text).toContain("還有 2 則");
    expect(text).not.toContain("same-topic");
  });

  it("sends nothing when there is nothing to say", async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = "token";
    process.env.LINE_TARGET_USER_ID = "U1";
    process.env.APP_URL = "https://feed.example.com";
    const { client, jobUpdates } = createClient([]);
    supabaseHolder.client = client;

    expect((await generateDailyDigest(new Date("2026-11-14T14:00:00Z"))).lineNotified).toBe(false);
    expect(pushMock).not.toHaveBeenCalled();
    expect(jobUpdates.at(-1)!.status).toBe("succeeded");
  });
});

describe("daily digest candidates", () => {
  it("picks recent stories even when 200 older stories score higher", async () => {
    const old = Array.from({ length: 200 }, (_, index) => story(`old-${index}`, 95, "2026-10-01T00:00:00.000Z"));
    const recent = Array.from({ length: 6 }, (_, index) => story(`new-${index}`, 70, defaultTime, `t${index}`));
    const { client, digestLinks } = createClient([...old, ...recent]);
    supabaseHolder.client = client;

    const result = await generateDailyDigest(new Date("2026-11-14T14:00:00Z"));

    expect(result.itemCount).toBe(6);
    expect(digestLinks.map((link) => link.story_id).sort()).toEqual(recent.map((row) => row.id));
  });
});
