import { describe, expect, it } from "vitest";

import { INDEX_END, INDEX_START, renderCard, renderFeedFiles, renderIndexBlock, replaceIndexBlock, syncedCards } from "@/lib/library/brain";
import type { LibraryItem } from "@/lib/library/search";

const card = (id: string, overrides: Partial<LibraryItem> = {}): LibraryItem => ({
  id,
  url: `https://example.com/${id}`,
  platform: "threads",
  author: "someone",
  title: `卡片 ${id}`,
  summary: "摘要。",
  keyPoints: ["重點一"],
  commentHighlights: [],
  whySaved: "之後想試。",
  topic: "ai_productivity",
  format: "tutorial",
  tags: ["AI"],
  status: "ready",
  statusReason: null,
  userNote: null,
  postedAt: null,
  createdAt: "2026-12-06T17:00:00.000Z",
  readAt: null,
  isArchived: false,
  isTool: false,
  toolName: null,
  toolStatus: "unseen",
  ...overrides,
});

describe("ai-brain sync", () => {
  it("syncs only summarized, unarchived cards", () => {
    const cards = syncedCards([card("a"), card("b", { isArchived: true }), card("c", { status: "queued" })]);
    expect(cards.map((item) => item.id)).toEqual(["a"]);
    expect([...renderFeedFiles(cards).keys()]).toEqual(["library/feed/a.md"]);
  });

  it("writes the link, Taipei save date, tags and tool status into the card", () => {
    const text = renderCard(card("t", { isTool: true, toolName: "Tailscale", toolStatus: "want_to_try" }));
    expect(text).toContain("- 連結：https://example.com/t");
    expect(text).toContain("- 收藏：2026-12-07");
    expect(text).toContain("- 標籤：AI");
    expect(text).toContain("- 工具：Tailscale（想試）");
    expect(text).not.toContain("## 留言補充");
  });

  it("lists tools first in the INDEX block and replaces only that block", () => {
    const block = renderIndexBlock([card("a"), card("t", { isTool: true, toolName: "Tailscale", toolStatus: "installed" })]);
    expect(block).toContain("- Tailscale（已安裝）｜工具｜[library/feed/t.md](library/feed/t.md)｜卡片 t");
    expect(block).toContain("共 2 張卡片，其中工具 1 個");

    const first = replaceIndexBlock("# INDEX\n手寫內容\n", block);
    expect(first).toBe(`# INDEX\n手寫內容\n\n${block}\n`);
    const again = replaceIndexBlock(`${first}後面的手寫內容\n`, `${INDEX_START}\nnew\n${INDEX_END}`);
    expect(again).toBe(`# INDEX\n手寫內容\n\n${INDEX_START}\nnew\n${INDEX_END}\n後面的手寫內容\n`);
  });
});
