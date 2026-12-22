import { describe, expect, it, vi } from "vitest";

import { selectDailyDigest } from "@/lib/digest/select";
import { buildDailyMessage, pickOfTheDay, shorten } from "@/lib/line/daily-message";
import { sendLineMessage } from "@/lib/line/push";

describe("daily digest selection", () => {
  it("keeps the quality threshold, maximum volume, and discovery target", () => {
    const candidates = [
      ...Array.from({ length: 22 }, (_, index) => ({
        id: `current-${index}`,
        finalScore: 100 - index,
        contentType: "current" as const,
      })),
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `discovery-${index}`,
        finalScore: 70 - index,
        contentType: "discovery" as const,
      })),
      { id: "noise", finalScore: 54, contentType: "discovery" as const },
    ];

    const selected = selectDailyDigest(candidates);

    expect(selected).toHaveLength(20);
    expect(selected.filter((item) => item.contentType === "discovery")).toHaveLength(4);
    expect(selected.every((item) => item.finalScore >= 55)).toBe(true);
  });

  it("does not fill the digest with low-quality items", () => {
    expect(
      selectDailyDigest([
        { id: "worthwhile", finalScore: 80, contentType: "current" },
        { id: "noise", finalScore: 20, contentType: "current" },
      ]),
    ).toEqual([{ id: "worthwhile", finalScore: 80, contentType: "current" }]);
  });
});

describe("LINE push", () => {
  it("pushes the text to the owner", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    const retryKey = "40000000-0000-4000-8000-000000000001";
    await sendLineMessage({ accessToken: "line-token", targetUserId: "U123", text: "hi", retryKey }, fetchMock);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.line.me/v2/bot/message/push");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer line-token");
    expect(new Headers(init?.headers).get("X-Line-Retry-Key")).toBe(retryKey);
    expect(JSON.parse(String(init?.body))).toEqual({ to: "U123", messages: [{ type: "text", text: "hi" }] });
  });

  it("does not expose response bodies when LINE rejects a push", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("sensitive upstream details", { status: 401 }));
    await expect(sendLineMessage({ accessToken: "bad-token", targetUserId: "U123", text: "hi" }, fetchMock)).rejects.toThrow(
      "LINE push failed with HTTP 401.",
    );
  });
});

describe("daily LINE message", () => {
  const base = { appUrl: "https://feed.example.com", date: "2026-12-05", storyCount: 0, news: [] };

  it("carries the news, a tool verdict and a note, each with its link", () => {
    const text = buildDailyMessage({
      ...base,
      storyCount: 5,
      news: [{ title: "新聞標題", summary: "一句話。", url: "https://news.example.com/a" }],
      tool: { id: "tool-1", name: "walle", verdict: "不適合" },
      note: { slug: "podcasts/ep1", title: "第一集", oneLiner: "重點" },
    })!;
    expect(text.startsWith("12/5 晚報")).toBe(true);
    expect(text).toContain("1. 新聞標題\n一句話。\nhttps://news.example.com/a");
    expect(text).toContain("還有 4 則：https://feed.example.com/digest");
    expect(text).toContain("要不要試：walle\n不適合\nhttps://feed.example.com/tools/tool-1");
    expect(text).toContain("新筆記：第一集\n重點\nhttps://feed.example.com/notes/podcasts/ep1");
  });

  it("is null when every part is empty", () => {
    expect(buildDailyMessage(base)).toBeNull();
  });

  it("shortens at a sentence end when one fits", () => {
    expect(shorten("第一句話。第二句話很長很長", 10)).toBe("第一句話。");
    expect(shorten("沒有標點的一長串文字", 5)).toBe("沒有標點的…");
    expect(shorten("短句", 10)).toBe("短句");
  });

  it("shows waiting tools in turn, one a day", () => {
    const days = ["2026-12-05", "2026-12-06", "2026-12-07"];
    expect(new Set(days.map((day) => pickOfTheDay(["a", "b", "c"], day))).size).toBe(3);
    expect(pickOfTheDay([], "2026-12-05")).toBeUndefined();
  });
});
