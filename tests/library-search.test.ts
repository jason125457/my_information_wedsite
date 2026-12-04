import { describe, expect, it } from "vitest";

import { librarySearchHref, parseLibrarySearch, searchLibrary, type LibraryItem } from "@/lib/library/search";

function item(id: string, overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id,
    url: `https://example.com/${id}`,
    platform: "web",
    author: null,
    title: `標題 ${id}`,
    summary: null,
    keyPoints: [],
    commentHighlights: [],
    whySaved: null,
    topic: "ai_productivity",
    format: "tutorial",
    tags: [],
    status: "ready",
    statusReason: null,
    userNote: null,
    postedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
    readAt: null,
    isArchived: false,
    ...overrides,
  };
}

const items = [
  item("a", { tags: ["Notion"], summary: "筆記工具比較" }),
  item("b", { topic: "travel_food", format: "recommendation_list", readAt: "2026-12-02T00:00:00Z" }),
  item("c", { status: "needs_render", platform: "threads", title: null }),
  item("d", { isArchived: true }),
  item("e", { createdAt: "2026-01-01T00:00:00Z", commentHighlights: ["留言補充了 Obsidian"] }),
];
const now = new Date("2026-12-04T00:00:00Z");
const ids = (search: Record<string, string>) => searchLibrary(items, parseLibrarySearch(search), now).map((entry) => entry.id);

describe("library search", () => {
  it("hides archived items unless the archive view is chosen", () => {
    expect(ids({})).toEqual(["a", "b", "c", "e"]);
    expect(ids({ view: "archived" })).toEqual(["d"]);
  });

  it("separates unread cards from items still being processed", () => {
    expect(ids({ view: "unread" })).toEqual(["a", "e"]);
    expect(ids({ view: "pending" })).toEqual(["c"]);
  });

  it("filters by topic, format, platform and saved date", () => {
    expect(ids({ topic: "travel_food" })).toEqual(["b"]);
    expect(ids({ format: "recommendation_list" })).toEqual(["b"]);
    expect(ids({ platform: "threads" })).toEqual(["c"]);
    expect(ids({ period: "30d" })).toEqual(["a", "b", "c"]);
  });

  it("matches every keyword across tags, summary and comment highlights", () => {
    expect(ids({ q: "notion 筆記" })).toEqual(["a"]);
    expect(ids({ q: "obsidian" })).toEqual(["e"]);
    expect(ids({ q: "notion obsidian" })).toEqual([]);
  });

  it("ignores unknown filter values and caps the page size", () => {
    expect(parseLibrarySearch({ topic: "nope", view: "x", show: "99999" })).toMatchObject({ topic: "all", view: "all", show: 500 });
  });

  it("builds short links without default values", () => {
    const search = parseLibrarySearch({ q: "notion", topic: "investing" });
    expect(librarySearchHref(search)).toBe("/library?q=notion&topic=investing");
    expect(librarySearchHref(parseLibrarySearch({}))).toBe("/library");
  });
});
