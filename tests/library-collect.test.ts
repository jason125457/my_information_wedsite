import { describe, expect, it } from "vitest";

import { GeminiDailyQuotaError } from "@/lib/ai/provider";
import type { CollectionSummary, CollectionSummaryInput } from "@/lib/library/ai";
import {
  MAX_ATTEMPTS,
  runCollect,
  type CollectJobResult,
  type CollectStore,
  type ItemPatch,
  type PendingItem,
} from "@/lib/library/collect";
import type { PageFetchResult } from "@/lib/library/safe-fetch";

type Row = PendingItem & Omit<ItemPatch, "raw_text" | "raw_text_received_at"> & { raw_text_received_at?: string | null };

class MemoryCollectStore implements CollectStore {
  jobs: Array<{ id: string; result?: CollectJobResult }> = [];
  constructor(public rows: Row[]) {}

  async expireRawText(before: Date) {
    let count = 0;
    for (const row of this.rows) {
      if (row.raw_text_received_at && new Date(row.raw_text_received_at) < before) {
        row.raw_text = null;
        row.raw_text_received_at = null;
        count += 1;
      }
    }
    return count;
  }

  async failExhausted(maxAttempts: number) {
    let count = 0;
    for (const row of this.rows) {
      if (row.status === "queued" && row.attempts >= maxAttempts) {
        row.status = "failed";
        count += 1;
      }
    }
    return count;
  }

  async loadPending(limit: number, maxAttempts: number) {
    return this.rows
      .filter((row) => row.attempts < maxAttempts && (row.status === "queued" || (row.status === "needs_render" && row.raw_text)))
      .slice(0, limit)
      .map((row) => ({ ...row }));
  }

  async update(id: string, patch: ItemPatch) {
    Object.assign(this.rows.find((row) => row.id === id)!, patch);
  }

  async startJob() {
    const id = `job-${this.jobs.length + 1}`;
    this.jobs.push({ id });
    return id;
  }

  async finishJob(id: string, result: CollectJobResult) {
    this.jobs.find((job) => job.id === id)!.result = result;
  }

  get(id: string) {
    return this.rows.find((row) => row.id === id)!;
  }
}

function item(id: string, overrides: Partial<Row> = {}): Row {
  return {
    id,
    url: `https://example.com/${id}`,
    platform: "web",
    status: "queued",
    attempts: 0,
    user_note: null,
    raw_text: null,
    author: null,
    posted_at: null,
    ...overrides,
  };
}

const goodSummary: CollectionSummary = {
  title: "整理好的中文標題",
  summary: "這篇文章介紹了一個實用的工具。",
  key_points: ["重點一"],
  comment_highlights: [],
  why_saved: "之後想試用。",
  topic: "ai_productivity",
  format: "tutorial",
  tags: ["工具"],
  is_tool: false,
  tool_name: "",
};

const page = (text: string | null, title: string | null = "Page"): PageFetchResult => ({
  ok: true,
  page: { finalUrl: "https://example.com", text, title, description: null, siteName: null, author: "Author", publishedAt: null },
});

function summarizer(answer: (input: CollectionSummaryInput) => CollectionSummary | null = () => goodSummary) {
  const calls: CollectionSummaryInput[][] = [];
  return {
    calls,
    async summarizeMany(inputs: CollectionSummaryInput[]) {
      calls.push(inputs);
      return inputs.map(answer);
    },
  };
}

describe("library collect job", () => {
  it("does nothing and records no job when the queue is empty", async () => {
    const store = new MemoryCollectStore([item("a", { status: "ready" })]);
    const ai = summarizer();
    expect(await runCollect({ store, summarizer: ai, fetchPage: async () => page("text") })).toEqual({ idle: true });
    expect(store.jobs).toHaveLength(0);
    expect(ai.calls).toHaveLength(0);
  });

  it("summarizes queued links in one batch and marks them ready", async () => {
    const store = new MemoryCollectStore([item("a"), item("b", { user_note: "想試" })]);
    const ai = summarizer();
    const outcome = await runCollect({ store, summarizer: ai, fetchPage: async () => page("Readable text") });

    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0][1]).toMatchObject({ userNote: "想試", text: "Readable text" });
    expect(store.get("a")).toMatchObject({ status: "ready", title: "整理好的中文標題", topic: "ai_productivity", author: "Author", status_reason: null });
    expect(outcome).toMatchObject({ idle: false, status: "succeeded", ready: 2 });
    expect(store.jobs[0].result?.ready).toBe(2);
  });

  it("stores the tool judgment, and only a named tool counts as a tool", async () => {
    const store = new MemoryCollectStore([item("tool"), item("article"), item("nameless")]);
    const answers: Record<string, CollectionSummary> = {
      tool: { ...goodSummary, is_tool: true, tool_name: " Tailscale " },
      article: { ...goodSummary, is_tool: false, tool_name: "ignored" },
      nameless: { ...goodSummary, is_tool: true, tool_name: "" },
    };
    const ai = summarizer((input) => answers[input.url.split("/").pop() ?? ""]);
    await runCollect({ store, summarizer: ai, fetchPage: async () => page("text") });

    expect(store.get("tool")).toMatchObject({ is_tool: true, tool_name: "Tailscale" });
    expect(store.get("article")).toMatchObject({ is_tool: false, tool_name: null });
    expect(store.get("nameless")).toMatchObject({ is_tool: false, tool_name: null });
  });

  it("is idempotent: a second run does not summarize ready items again", async () => {
    const store = new MemoryCollectStore([item("a")]);
    const ai = summarizer();
    await runCollect({ store, summarizer: ai, fetchPage: async () => page("text") });
    expect(await runCollect({ store, summarizer: ai, fetchPage: async () => page("text") })).toEqual({ idle: true });
    expect(ai.calls).toHaveLength(1);
  });

  it("sorts unreadable, missing and metadata-only pages", async () => {
    const store = new MemoryCollectStore([item("gone"), item("blocked"), item("forbidden"), item("empty"), item("meta")]);
    const results: Record<string, PageFetchResult> = {
      "https://example.com/gone": { ok: false, reason: "not_found" },
      "https://example.com/blocked": { ok: false, reason: "blocked_host" },
      "https://example.com/forbidden": { ok: false, reason: "http_error" },
      "https://example.com/empty": page(null, null),
      "https://example.com/meta": page(null, "Only a title"),
    };
    const ai = summarizer();
    await runCollect({ store, summarizer: ai, fetchPage: async (url) => results[url] });

    expect(store.get("gone")).toMatchObject({ status: "dead", status_reason: "not_found" });
    expect(store.get("blocked")).toMatchObject({ status: "dead", status_reason: "blocked_host" });
    expect(store.get("forbidden")).toMatchObject({ status: "needs_content", status_reason: "http_error" });
    expect(store.get("empty")).toMatchObject({ status: "needs_content", status_reason: "no_readable_text" });
    expect(store.get("meta")).toMatchObject({ status: "ready", status_reason: "metadata_only" });
    expect(ai.calls[0]).toHaveLength(1);
  });

  it("retries invalid summaries and fails an item after the attempt limit", async () => {
    const store = new MemoryCollectStore([item("a")]);
    const ai = summarizer(() => ({ ...goodSummary, title: "English only title" }));
    for (let run = 0; run < MAX_ATTEMPTS; run += 1) {
      await runCollect({ store, summarizer: ai, fetchPage: async () => page("text") });
    }
    expect(store.get("a")).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
    expect(store.jobs[0].result?.status).toBe("partial");
  });

  it("sends a whole batch back once when one card is garbled, then judges each card alone", async () => {
    // Real garbled output (2026-12-15): only one of the two cards has rare characters.
    const garbled = { ...goodSummary, title: "第一集吉他合弦進行", summary: "這殿短片改造了一段儒日的吉他合弦進行教學。畫面以近景展猺左手揎案與右手擎弦。同時在畫面上显示合弦名稱與圖表。", why_saved: "用於學習和建纂儀爹的吉他合弦進行。" };
    const store = new MemoryCollectStore([item("a"), item("b")]);
    const ai = summarizer((input) => (input.url.endsWith("/a") ? garbled : goodSummary));
    const deps = { store, summarizer: ai, fetchPage: async () => page("text") };

    await runCollect(deps);
    expect([store.get("a"), store.get("b")].map((row) => [row.status, row.attempts])).toEqual([["queued", 1], ["queued", 1]]);

    await runCollect(deps);
    expect([store.get("a").status, store.get("b").status]).toEqual(["ready", "ready"]);
  });

  it("counts an AI error against every item in the batch", async () => {
    const store = new MemoryCollectStore([item("a"), item("b")]);
    const outcome = await runCollect({
      store,
      summarizer: { summarizeMany: async () => { throw new Error("schema mismatch"); } },
      fetchPage: async () => page("text"),
    });
    expect(outcome).toMatchObject({ status: "failed", error: "schema mismatch", retried: 2 });
    expect(store.get("a")).toMatchObject({ status: "queued", attempts: 1 });
  });

  it("keeps items queued without spending an attempt when the daily quota is gone", async () => {
    const store = new MemoryCollectStore([item("a")]);
    const outcome = await runCollect({
      store,
      summarizer: { summarizeMany: async () => { throw new GeminiDailyQuotaError("PerDay"); } },
      fetchPage: async () => page("text"),
    });
    expect(outcome).toMatchObject({ status: "partial" });
    expect(store.get("a")).toMatchObject({ status: "queued", attempts: 0 });
  });

  it("summarizes render-reader text and clears it afterwards", async () => {
    const store = new MemoryCollectStore([
      item("t", { platform: "threads", status: "needs_render", raw_text: "貼文內容", raw_text_received_at: new Date().toISOString() }),
      item("waiting", { platform: "threads", status: "needs_render" }),
    ]);
    const ai = summarizer();
    let fetched = 0;
    await runCollect({ store, summarizer: ai, fetchPage: async () => { fetched += 1; return page("x"); } });

    expect(fetched).toBe(0);
    expect(ai.calls[0][0]).toMatchObject({ text: "貼文內容", platform: "threads" });
    expect(store.get("t")).toMatchObject({ status: "ready", raw_text: null });
    expect(store.get("waiting")).toMatchObject({ status: "needs_render" });
  });

  it("keeps the author and post date the render reader stored", async () => {
    const store = new MemoryCollectStore([
      item("t", {
        platform: "threads",
        status: "needs_render",
        raw_text: "貼文內容",
        raw_text_received_at: new Date().toISOString(),
        author: "someone",
        posted_at: "2026-09-13T16:00:00.000Z",
      }),
    ]);
    await runCollect({ store, summarizer: summarizer(), fetchPage: async () => page("x") });
    expect(store.get("t")).toMatchObject({ status: "ready", author: "someone", posted_at: "2026-09-13T16:00:00.000Z" });
  });

  it("drops transient page text older than 24 hours", async () => {
    const now = new Date("2026-12-05T12:00:00Z");
    const store = new MemoryCollectStore([
      item("old", { status: "needs_content", raw_text: "old text", raw_text_received_at: "2026-12-04T11:00:00Z" }),
    ]);
    const outcome = await runCollect({ store, summarizer: summarizer(), fetchPage: async () => page("x"), now });
    expect(store.get("old").raw_text).toBeNull();
    expect(outcome).toMatchObject({ idle: false, expiredRawText: 1 });
  });

  it("passes the platform to the reader and drops invented highlights for X posts", async () => {
    const store = new MemoryCollectStore([
      item("x1", { platform: "x", url: "https://x.com/a/status/1" }),
      item("x2", { platform: "x", url: "https://x.com/a/status/2" }),
    ]);
    const platforms: string[] = [];
    const fetchPage = async (url: string, platform: string): Promise<PageFetchResult> => {
      platforms.push(platform);
      return url.endsWith("/2") ? { ok: false, reason: "x_unreadable" } : page("One post");
    };
    await runCollect({ store, summarizer: summarizer(() => ({ ...goodSummary, comment_highlights: ["有人留言說好用"] })), fetchPage });

    expect(platforms).toEqual(["x", "x"]);
    expect(store.get("x1")).toMatchObject({ status: "ready", comment_highlights: [] });
    expect(store.get("x2")).toMatchObject({ status: "needs_content", status_reason: "x_unreadable" });
  });
});
