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
  toolStatusAt: "2026-12-06T17:00:00.000Z",
  toolOfferedAt: null,
  toolStatusNote: null,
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

  it("says why the job closed a tool", () => {
    const text = renderCard(card("t", { isTool: true, toolName: "walle", toolStatus: "not_needed", toolStatusAt: "2026-12-22T17:00:00.000Z", toolStatusNote: "只有 macOS 版" }));
    expect(text).toContain("- 工具：walle（不需要）\n- 自動收起：2026-12-23｜只有 macOS 版");
  });

  it("lists only the tools still in play and counts the rest", () => {
    const block = renderIndexBlock([card("a"), card("n", { isTool: true, toolName: "walle", toolStatus: "not_needed", topic: null })]);
    expect(block).not.toContain("walle");
    expect(block).not.toContain("library/feed/a.md");
    expect(block).toContain("另有 1 個不需要或試過不好用");
    expect(block).toContain("- AI 與生產力：1 張\n- 未分類：1 張");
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
