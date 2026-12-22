import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.hoisted(() => vi.fn());
const supabaseHolder = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/line/push", () => ({ sendLineDigestNotification: pushMock }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => supabaseHolder.client }));

import { generateDailyDigest } from "@/lib/digest/generate";

/** Tiny chainable stand-in for the Supabase queries generateDailyDigest makes. */
const defaultTime = "2026-11-14T12:00:00.000Z";

function story(id: string, finalScore: number, time = defaultTime, topicId = "t1") {
  return { id, final_score: finalScore, content_type: "current", primary_topic_id: topicId, published_at: time, created_at: time };
}

function createClient(stories = [story("s1", 90)]) {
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
      if (table === "topics") return resolve(result([{ id: "t1", name: "AI" }]));
      return resolve(result([]));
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
