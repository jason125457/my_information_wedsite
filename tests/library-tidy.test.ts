import { describe, expect, it } from "vitest";

import type { LibraryItem } from "@/lib/library/search";
import { isWaiting, planTidy, videoKey, type TidyInput } from "@/lib/library/tidy";

const now = new Date("2027-01-31T00:00:00.000Z");
const daysAgo = (days: number) => new Date(now.valueOf() - days * 86_400_000).toISOString();

const card = (id: string, overrides: Partial<LibraryItem> = {}): LibraryItem => ({
  id,
  url: `https://example.com/${id}`,
  platform: "web",
  author: null,
  title: id,
  summary: null,
  keyPoints: [],
  commentHighlights: [],
  whySaved: null,
  topic: null,
  format: null,
  tags: [],
  status: "ready",
  statusReason: null,
  userNote: null,
  postedAt: null,
  createdAt: daysAgo(1),
  readAt: null,
  isArchived: false,
  isTool: false,
  toolName: null,
  toolStatus: "unseen",
  toolStatusAt: overrides.createdAt ?? daysAgo(1),
  toolOfferedAt: null,
  toolStatusNote: null,
  ...overrides,
});
const tool = (id: string, overrides: Partial<LibraryItem> = {}) => card(id, { isTool: true, toolName: id, ...overrides });
const plan = (items: LibraryItem[], input: Partial<TidyInput> = {}) =>
  planTidy({ items, research: new Map(items.map((item) => [item.id, null])), chordVideos: new Set(), now, ...input });

describe("tool batches", () => {
  it("offers three researched tools, 想試 first", () => {
    const items = [tool("a"), tool("b"), tool("c"), tool("d", { toolStatus: "want_to_try", toolStatusAt: daysAgo(0.5) })];
    expect(plan(items).offer).toEqual(["d", "a", "b"]);
  });

  it("waits until the whole batch is decided", () => {
    const offered = { toolOfferedAt: daysAgo(0.4) };
    const decided = { ...offered, toolStatusAt: daysAgo(0.1) };
    const batch = [tool("a", { ...decided, toolStatus: "not_needed" }), tool("b", { ...decided, toolStatus: "to_install" }), tool("c", offered)];
    expect(batch.map(isWaiting)).toEqual([false, false, true]);
    expect(plan([...batch, tool("d")]).offer).toEqual([]);

    const done = [batch[0], batch[1], tool("c", { ...decided, toolStatus: "not_needed" })];
    expect(plan([...done, tool("d")]).offer).toEqual(["d"]);
  });

  it("does not offer a tool before it is researched", () => {
    expect(plan([tool("a")], { research: new Map() }).offer).toEqual([]);
  });
});

describe("closing tools", () => {
  const research = new Map([["a", { isTool: true, reason: "只有 macOS 版" }]]);

  it("follows the research, and does not offer what it closes", () => {
    const result = plan([tool("a")], { research });
    expect(result.close).toEqual([{ id: "a", from: "unseen", isTool: true, note: "只有 macOS 版" }]);
    expect(result.offer).toEqual([]);
  });

  it("never overrules the owner", () => {
    for (const toolStatus of ["unseen", "want_to_try", "to_install", "installed"] as const) {
      expect(plan([tool("a", { toolStatus, toolStatusAt: daysAgo(0.5) })], { research }).close).toEqual([]);
    }
  });

  it("closes an ignored offer after 14 days and anything idle after 30", () => {
    const old = { createdAt: daysAgo(60) };
    const items = [
      tool("ignored", { ...old, toolOfferedAt: daysAgo(14) }),
      tool("just-offered", { ...old, toolOfferedAt: daysAgo(13) }),
      tool("never-offered", { createdAt: daysAgo(29) }),
      tool("idle-try", { ...old, toolStatus: "want_to_try", toolStatusAt: daysAgo(30) }),
      tool("idle-install", { ...old, toolStatus: "to_install", toolStatusAt: daysAgo(31) }),
      tool("brought-back", { ...old, toolStatus: "want_to_try", toolStatusAt: daysAgo(2), toolOfferedAt: daysAgo(40) }),
      tool("installed", { ...old, toolStatus: "installed", toolStatusAt: daysAgo(50) }),
    ];
    expect(plan(items).close.map(({ id, note }) => [id, note])).toEqual([
      ["ignored", "14 天沒動"],
      ["idle-try", "30 天沒動"],
      ["idle-install", "30 天沒動"],
    ]);
  });
});

describe("marking cards read", () => {
  it("covers cards older than 14 days and videos already turned into chords", () => {
    const reel = "https://www.instagram.com/reel/AbC-1_x/";
    const items = [
      card("old", { createdAt: daysAgo(14) }),
      card("new"),
      card("chords", { url: `${reel}?evlk=random` }),
      card("needs-text", { createdAt: daysAgo(20), status: "needs_content" }),
      card("read", { createdAt: daysAgo(20), readAt: daysAgo(3) }),
    ];
    expect(plan(items, { chordVideos: new Set([videoKey(reel)]) }).read).toEqual(["old", "chords"]);
  });

  it("knows an Instagram video by its code, however it was shared", () => {
    expect(videoKey("https://www.instagram.com/someone/reel/AbC/?igsh=x")).toBe(videoKey("https://instagram.com/p/AbC"));
    expect(videoKey("https://youtu.be/xyz?si=1")).toBe(videoKey("https://www.youtube.com/watch?v=xyz"));
  });
});
