import { describe, expect, it } from "vitest";

import { pasteLibraryText, type PasteStore } from "@/lib/library/paste";
import {
  applyReaderContent,
  authorizeReader,
  parsePendingLimit,
  taipeiDateToIso,
  type ReaderItem,
  type ReaderPatch,
  type ReaderStore,
  type ReaderUpdateCondition,
} from "@/lib/library/reader";

const ID = "50000000-0000-4000-8000-000000000001";

type Row = ReaderItem & Omit<ReaderPatch, keyof ReaderItem> & { url: string; platform: string; created_at: string };

class MemoryReaderStore implements ReaderStore {
  writes = 0;
  constructor(public rows: Row[]) {}

  async listPending(limit: number) {
    return this.rows
      .filter((row) => row.status === "needs_render" && !row.raw_text && row.attempts < 3 && ["threads", "facebook", "instagram"].includes(row.platform))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, limit)
      .map((row) => ({ id: row.id, url: row.url }));
  }

  async getItem(id: string) {
    const row = this.rows.find((entry) => entry.id === id);
    return row ? { id: row.id, status: row.status, attempts: row.attempts, raw_text: row.raw_text, author: row.author, posted_at: row.posted_at } : null;
  }

  async updateIf(id: string, condition: ReaderUpdateCondition, patch: ReaderPatch) {
    const row = this.rows.find((entry) => entry.id === id);
    if (!row || row.status !== condition.status) return false;
    if (condition.rawTextIsNull && row.raw_text) return false;
    if (condition.attempts !== undefined && row.attempts !== condition.attempts) return false;
    Object.assign(row, patch);
    this.writes += 1;
    return true;
  }

  get(id = ID) {
    return this.rows.find((row) => row.id === id)!;
  }
}

function row(overrides: Partial<Row> = {}): Row {
  return {
    id: ID,
    url: "https://www.threads.com/@a/post/1",
    platform: "threads",
    status: "needs_render",
    attempts: 0,
    raw_text: null,
    author: null,
    posted_at: null,
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("reader: authorization", () => {
  const environment = { READER_TOKEN: "reader-secret", INBOX_TOKEN: "inbox-secret" };

  it("accepts only READER_TOKEN", async () => {
    expect(await authorizeReader("Bearer reader-secret", environment)).toBe("ok");
    expect(await authorizeReader("Bearer inbox-secret", environment)).toBe("unauthorized");
    expect(await authorizeReader("Bearer wrong", environment)).toBe("unauthorized");
    expect(await authorizeReader(null, environment)).toBe("unauthorized");
  });

  it("is unavailable when the token is missing or reuses INBOX_TOKEN", async () => {
    expect(await authorizeReader("Bearer x", { INBOX_TOKEN: "x" })).toBe("not_configured");
    expect(await authorizeReader("Bearer same", { READER_TOKEN: "same", INBOX_TOKEN: "same" })).toBe("not_configured");
  });
});

describe("reader: pending", () => {
  it("lists only render-platform items without text and below the attempt limit, oldest first, id and url only", async () => {
    const store = new MemoryReaderStore([
      row({ id: "b", created_at: "2026-12-02T00:00:00Z" }),
      row({ id: "a", created_at: "2026-12-01T00:00:00Z" }),
      row({ id: "has-text", raw_text: "x" }),
      row({ id: "exhausted", attempts: 3 }),
      row({ id: "ready", status: "ready" }),
      row({ id: "web", platform: "web" }),
    ]);
    expect(await store.listPending(5)).toEqual([
      { id: "a", url: "https://www.threads.com/@a/post/1" },
      { id: "b", url: "https://www.threads.com/@a/post/1" },
    ]);
  });

  it("clamps the limit", () => {
    expect(parsePendingLimit(null)).toBe(5);
    expect(parsePendingLimit("3")).toBe(3);
    expect(parsePendingLimit("50")).toBe(10);
    expect(parsePendingLimit("-1")).toBe(5);
    expect(parsePendingLimit("abc")).toBe(5);
  });
});

describe("reader: content", () => {
  const now = new Date("2026-12-05T00:00:00Z");

  it("stores text, author and post date, and asks for a summary", async () => {
    const store = new MemoryReaderStore([row()]);
    const result = await applyReaderContent(store, ID, { outcome: "ok", text: " 貼文與留言 ", author: "someone", posted_at: "2026-09-14" }, now);
    expect(result).toEqual({ kind: "updated", outcome: "ok", queuedForSummary: true });
    expect(store.get()).toMatchObject({
      status: "needs_render",
      raw_text: "貼文與留言",
      raw_text_received_at: now.toISOString(),
      author: "someone",
      posted_at: "2026-09-13T16:00:00.000Z",
    });
  });

  it("does not overwrite an existing author or post date", async () => {
    const store = new MemoryReaderStore([row({ author: "kept", posted_at: "2026-01-01T00:00:00.000Z" })]);
    await applyReaderContent(store, ID, { outcome: "ok", text: "t", author: "new", posted_at: "2026-09-14" }, now);
    expect(store.get()).toMatchObject({ author: "kept", posted_at: "2026-01-01T00:00:00.000Z" });
  });

  it("treats a resent result as a no-op", async () => {
    const store = new MemoryReaderStore([row()]);
    await applyReaderContent(store, ID, { outcome: "ok", text: "first" }, now);
    expect(await applyReaderContent(store, ID, { outcome: "ok", text: "second" }, now)).toEqual({ kind: "ignored" });
    expect(store.get().raw_text).toBe("first");

    const dead = new MemoryReaderStore([row()]);
    await applyReaderContent(dead, ID, { outcome: "not_found" }, now);
    expect(await applyReaderContent(dead, ID, { outcome: "not_found" }, now)).toEqual({ kind: "ignored" });
    expect(dead.writes).toBe(1);
  });

  it("marks missing pages dead and login walls as needing content", async () => {
    const gone = new MemoryReaderStore([row()]);
    await applyReaderContent(gone, ID, { outcome: "not_found" }, now);
    expect(gone.get()).toMatchObject({ status: "dead", status_reason: "not_found", processed_at: now.toISOString() });

    const wall = new MemoryReaderStore([row()]);
    await applyReaderContent(wall, ID, { outcome: "login_wall" }, now);
    expect(wall.get()).toMatchObject({ status: "needs_content", status_reason: "login_wall" });
  });

  it("counts errors and gives up after three", async () => {
    const store = new MemoryReaderStore([row()]);
    await applyReaderContent(store, ID, { outcome: "error", reason: "timeout" }, now);
    expect(store.get()).toMatchObject({ status: "needs_render", attempts: 1, status_reason: "timeout" });
    await applyReaderContent(store, ID, { outcome: "error" }, now);
    expect(store.get()).toMatchObject({ attempts: 2, status_reason: "render_error" });
    await applyReaderContent(store, ID, { outcome: "error" }, now);
    expect(store.get()).toMatchObject({ status: "needs_content", attempts: 3, status_reason: "render_failed" });
  });

  it("never changes items that are no longer waiting for the reader", async () => {
    const store = new MemoryReaderStore([row({ status: "ready", raw_text: null })]);
    expect(await applyReaderContent(store, ID, { outcome: "ok", text: "x" }, now)).toEqual({ kind: "ignored" });
    expect(await applyReaderContent(store, ID, { outcome: "not_found" }, now)).toEqual({ kind: "ignored" });
    expect(await applyReaderContent(store, "50000000-0000-4000-8000-000000000999", { outcome: "ok", text: "x" }, now)).toEqual({ kind: "ignored" });
    expect(store.writes).toBe(0);
  });

  it("rejects invalid input without writing", async () => {
    const store = new MemoryReaderStore([row()]);
    expect(await applyReaderContent(store, "not-a-uuid", { outcome: "ok", text: "x" })).toEqual({ kind: "invalid", reason: "id" });
    expect(await applyReaderContent(store, ID, { outcome: "great" })).toEqual({ kind: "invalid", reason: "body" });
    expect(await applyReaderContent(store, ID, { outcome: "ok" })).toEqual({ kind: "invalid", reason: "text" });
    expect(await applyReaderContent(store, ID, { outcome: "ok", text: 5 })).toEqual({ kind: "invalid", reason: "body" });
    expect(await applyReaderContent(store, ID, { outcome: "ok", text: "x".repeat(20_001) })).toEqual({ kind: "invalid", reason: "body" });
    expect(await applyReaderContent(store, ID, { outcome: "error", reason: "Bad Reason!" })).toEqual({ kind: "invalid", reason: "body" });
    expect(await applyReaderContent(store, ID, { outcome: "ok", text: "x", posted_at: "14/09/2026" })).toEqual({ kind: "invalid", reason: "body" });
    expect(store.writes).toBe(0);
  });

  it("converts post dates to midnight Taipei and rejects impossible dates", () => {
    expect(taipeiDateToIso("2026-09-14")).toBe("2026-09-13T16:00:00.000Z");
    expect(taipeiDateToIso("2026-02-30")).toBeNull();
    expect(taipeiDateToIso(null)).toBeNull();
  });
});

describe("library: paste text", () => {
  class MemoryPasteStore implements PasteStore {
    saved: Array<{ itemId: string; text: string }> = [];
    constructor(private readonly allowed: boolean) {}
    async savePastedText(itemId: string, _profileId: string, text: string) {
      if (!this.allowed) return false;
      this.saved.push({ itemId, text });
      return true;
    }
  }

  it("saves trimmed text for a pasteable item", async () => {
    const store = new MemoryPasteStore(true);
    expect(await pasteLibraryText(store, { itemId: ID, text: "  內文  ", profileId: "owner" })).toEqual({ ok: true });
    expect(store.saved).toEqual([{ itemId: ID, text: "內文" }]);
  });

  it("rejects bad ids, empty or oversized text, and items that cannot take text", async () => {
    const store = new MemoryPasteStore(true);
    expect((await pasteLibraryText(store, { itemId: "x", text: "a", profileId: "o" })).ok).toBe(false);
    expect((await pasteLibraryText(store, { itemId: ID, text: "   ", profileId: "o" })).ok).toBe(false);
    expect((await pasteLibraryText(store, { itemId: ID, text: "a".repeat(20_001), profileId: "o" })).ok).toBe(false);
    expect(store.saved).toHaveLength(0);
    expect((await pasteLibraryText(new MemoryPasteStore(false), { itemId: ID, text: "a", profileId: "o" })).ok).toBe(false);
  });
});
