import { describe, expect, it } from "vitest";

import { librarySearchHref, parseLibrarySearch, readLibraryMatches, searchLibrary, type LibraryItem } from "@/lib/library/search";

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
    isTool: false,
    toolName: null,
    toolStatus: "unseen",
  toolStatusAt: "2026-12-06T17:00:00.000Z",
  toolOfferedAt: null,
  toolStatusNote: null,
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
  it("shows only unread items by default, including ones still being processed", () => {
    expect(parseLibrarySearch({}).view).toBe("unread");
    expect(ids({})).toEqual(["a", "c", "e"]);
  });

  it("folds read items away in the unread view only", () => {
    const read = (search: Record<string, string>) => readLibraryMatches(items, parseLibrarySearch(search), now).map((entry) => entry.id);
    expect(read({})).toEqual(["b"]);
    expect(read({ topic: "ai_productivity" })).toEqual([]);
    expect(read({ view: "all" })).toEqual([]);
  });

  it("hides archived items unless the archive view is chosen", () => {
    expect(ids({ view: "all" })).toEqual(["a", "b", "c", "e"]);
    expect(ids({ view: "archived" })).toEqual(["d"]);
    expect(ids({ view: "pending" })).toEqual(["c"]);
  });

  it("filters by topic, format, platform and saved date", () => {
    expect(ids({ view: "all", topic: "travel_food" })).toEqual(["b"]);
    expect(ids({ view: "all", format: "recommendation_list" })).toEqual(["b"]);
    expect(ids({ platform: "threads" })).toEqual(["c"]);
    expect(ids({ view: "all", period: "30d" })).toEqual(["a", "b", "c"]);
  });

  it("matches every keyword across title, summary, key points, tags and comment highlights", () => {
    const withPoints = [...items, item("f", { keyPoints: ["先寫腳本再排程"] })];
    expect(searchLibrary(withPoints, parseLibrarySearch({ q: "腳本" }), now).map((entry) => entry.id)).toEqual(["f"]);
    expect(ids({ q: "notion 筆記" })).toEqual(["a"]);
    expect(ids({ q: "obsidian" })).toEqual(["e"]);
    expect(ids({ q: "notion obsidian" })).toEqual([]);
  });

  it("lists only tools in the tools view, filtered by tool status", () => {
    const tools = [
      ...items,
      item("t1", { isTool: true, toolName: "Tailscale", toolStatus: "want_to_try" }),
      item("t2", { isTool: true, toolName: "Firecrawl", readAt: "2026-12-02T00:00:00Z" }),
      item("t3", { isTool: true, toolName: "Hallmark", isArchived: true }),
    ];
    const toolIds = (search: Record<string, string>) => searchLibrary(tools, parseLibrarySearch(search), now).map((entry) => entry.id);
    expect(toolIds({ view: "tools" })).toEqual(["t1", "t2"]);
    expect(toolIds({ view: "tools", tool: "want_to_try" })).toEqual(["t1"]);
    expect(toolIds({ view: "tools", tool: "bogus" })).toEqual(["t1", "t2"]);
    expect(toolIds({ view: "tools", q: "firecrawl" })).toEqual(["t2"]);
    expect(librarySearchHref(parseLibrarySearch({ view: "tools", tool: "installed" }))).toBe("/tools?tool=installed");
    expect(librarySearchHref(parseLibrarySearch({ view: "all", tool: "installed" }))).toBe("/library?view=all");
  });

  it("ignores unknown filter values and caps the page size", () => {
    expect(parseLibrarySearch({ topic: "nope", view: "x", show: "99999" })).toMatchObject({ topic: "all", view: "unread", show: 500 });
  });

  it("builds short links without default values", () => {
    const search = parseLibrarySearch({ q: "notion", topic: "investing" });
    expect(librarySearchHref(search)).toBe("/library?q=notion&topic=investing");
    expect(librarySearchHref(parseLibrarySearch({}))).toBe("/library");
    expect(librarySearchHref(search, { view: "all" })).toBe("/library?view=all&q=notion&topic=investing");
  });
});
