import { describe, expect, it, vi } from "vitest";

import { selectDailyDigest } from "@/lib/digest/select";
import { buildDailyMessage, pickOfTheDay, shorten } from "@/lib/line/daily-message";
import { sendLineMessage, type FlexMessage } from "@/lib/line/push";
import { buildRichMenu, publishRichMenu } from "@/lib/line/rich-menu";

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
  const message: FlexMessage = { type: "flex", altText: "hi", contents: {} };

  it("pushes the message to the owner", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    const retryKey = "40000000-0000-4000-8000-000000000001";
    await sendLineMessage({ accessToken: "line-token", targetUserId: "U123", message, retryKey }, fetchMock);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.line.me/v2/bot/message/push");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer line-token");
    expect(new Headers(init?.headers).get("X-Line-Retry-Key")).toBe(retryKey);
    expect(JSON.parse(String(init?.body))).toEqual({ to: "U123", messages: [message] });
  });

  it("does not expose response bodies when LINE rejects a push", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("sensitive upstream details", { status: 401 }));
    await expect(sendLineMessage({ accessToken: "bad-token", targetUserId: "U123", message }, fetchMock)).rejects.toThrow(
      "LINE push failed with HTTP 401.",
    );
  });
});

describe("LINE push retries", () => {
  const push = { accessToken: "t", targetUserId: "U123", message: { type: "flex", altText: "hi", contents: {} } as FlexMessage };
  const answers = (...results: (number | Error)[]) => {
    const mock = vi.fn<typeof fetch>();
    for (const result of results) {
      if (result instanceof Error) mock.mockRejectedValueOnce(result);
      else mock.mockResolvedValueOnce(new Response(null, { status: result }));
    }
    return mock;
  };

  it("tries again with the same key until LINE has the message", async () => {
    // 409: the second try did arrive although it answered 500.
    const mock = answers(new TypeError("fetch failed"), 500, 409);
    await sendLineMessage(push, mock, [0, 0]);
    const keys = mock.mock.calls.map(([, init]) => new Headers(init?.headers).get("X-Line-Retry-Key"));
    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(keys).size).toBe(1);
  });

  it("gives up after the last try", async () => {
    const mock = answers(new TypeError("fetch failed"), new TypeError("fetch failed"));
    await expect(sendLineMessage(push, mock, [0])).rejects.toThrow("LINE push failed: could not reach LINE.");
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a request LINE refused", async () => {
    const mock = answers(400);
    await expect(sendLineMessage(push, mock, [0, 0])).rejects.toThrow("HTTP 400");
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

describe("daily LINE message", () => {
  const base = { appUrl: "https://feed.example.com", date: "2026-12-05", storyCount: 0, news: [] };

  it("carries the news, a tool verdict and a note, each with its link", () => {
    const message = buildDailyMessage({
      ...base,
      storyCount: 5,
      news: [{ title: "新聞標題", summary: "一句話。", url: "https://news.example.com/新聞" }],
      tool: { id: "tool-1", name: "walle", verdict: "不適合" },
      note: { slug: "podcasts/ep1", title: "第一集", oneLiner: "重點" },
    })!;
    expect(message.altText).toBe("12/5 晚報：新聞標題");
    const card = JSON.stringify(message.contents);
    for (const value of ["12/5 晚報", "新聞標題 ›", "一句話。", "還有 4 則 ›", "要不要試：walle", "不適合", "第一集", "重點"]) {
      expect(card).toContain(`"${value}"`);
    }
    expect(card.match(/"uri":"[^"]+"/g)).toEqual([
      `"uri":"https://news.example.com/${encodeURIComponent("新聞")}"`,
      '"uri":"https://feed.example.com/digest?openExternalBrowser=1"',
      '"uri":"https://feed.example.com/tools/tool-1?openExternalBrowser=1"',
      '"uri":"https://feed.example.com/notes/podcasts/ep1?openExternalBrowser=1"',
    ]);
  });

  it("leaves out an empty summary, which LINE would reject", () => {
    const message = buildDailyMessage({ ...base, storyCount: 1, news: [{ title: "標題", summary: " ", url: "https://a.example.com" }] });
    expect(JSON.stringify(message)).not.toMatch(/"text":"\s*"/);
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

describe("LINE menu", () => {
  const menu = buildRichMenu({ appUrl: "https://feed.example.com", chordsUrl: "https://chords.example.com/a" });

  it("covers the whole picture without gaps or overlaps", () => {
    const area = menu.areas.reduce((sum, { bounds }) => sum + bounds.width * bounds.height, 0);
    expect(area).toBe(menu.size.width * menu.size.height);
    expect(menu.areas.map(({ action }) => action.uri)).toEqual([
      "https://feed.example.com/?openExternalBrowser=1",
      "https://feed.example.com/library?openExternalBrowser=1",
      "https://feed.example.com/tools?openExternalBrowser=1",
      "https://feed.example.com/notes?openExternalBrowser=1",
      "https://feed.example.com/news?openExternalBrowser=1",
      "https://chords.example.com/a?openExternalBrowser=1",
    ]);
  });

  const line = (failOn?: string) =>
    vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (failOn && url.includes(failOn)) return new Response("private details", { status: 400 });
      if (url.endsWith("/list")) {
        return Response.json({ richmenus: [{ richMenuId: "old", name: "personal-feed" }, { richMenuId: "other", name: "someone else" }] });
      }
      return Response.json(init?.method === "POST" && url.endsWith("/richmenu") ? { richMenuId: "new" } : {});
    });
  const calls = (mock: ReturnType<typeof line>) => mock.mock.calls.map(([url, init]) => `${init?.method} ${String(url).split("/v2/bot")[1]}`);
  const publish = (mock: typeof fetch) => publishRichMenu({ accessToken: "t", menu, image: new Uint8Array([1]) }, mock);

  it("replaces only its own menu, after the new one is in place", async () => {
    const mock = line();
    expect(await publish(mock)).toEqual({ removed: 1 });
    expect(calls(mock)).toEqual([
      "GET /richmenu/list",
      "POST /richmenu",
      "POST /richmenu/new/content",
      "POST /user/all/richmenu/new",
      "DELETE /richmenu/old",
    ]);
  });

  it("keeps the old menu when the picture is rejected", async () => {
    const mock = line("/content");
    await expect(publish(mock)).rejects.toThrow("LINE menu: image upload failed with HTTP 400.");
    expect(calls(mock).some((call) => call.startsWith("DELETE"))).toBe(false);
  });
});
