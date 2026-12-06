import { describe, expect, it } from "vitest";

import { decodeEntities, fetchTweet, parseOembed, parseTweetDate, tweetUrl } from "@/lib/library/x-oembed";

const publicResolver = async () => ["104.244.42.1"];

const oembedHtml =
  '<blockquote class="twitter-tweet"><p lang="zh" dir="ltr">用 Gemini 算熱量 &amp; 記錄 &lt;三餐&gt;<br>第二行 &#127822; &#x1F34E; &quot;好用&quot; <a href="https://t.co/abc">pic.twitter.com/abc</a></p>&mdash; Someone (@someone) <a href="https://twitter.com/someone/status/123?ref_src=twsrc">December 1, 2026</a></blockquote>\n';

function oembedBody(html = oembedHtml) {
  return JSON.stringify({ url: "https://twitter.com/someone/status/123", author_name: "Someone", author_url: "https://twitter.com/someone", html });
}

/** Answers the oEmbed request the way publish.twitter.com does: 301 to publish.x.com, then JSON. */
function fakeFetch(final: () => Response) {
  const calls: string[] = [];
  const implementation = (async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    calls.push(url.hostname);
    if (url.hostname === "publish.twitter.com") {
      return new Response(null, { status: 301, headers: { location: `https://publish.x.com${url.pathname}${url.search}` } });
    }
    return final();
  }) as typeof fetch;
  return { calls, implementation };
}

describe("X oEmbed reader", () => {
  it("accepts only single-post links on x.com and twitter.com", () => {
    expect(tweetUrl("https://x.com/someone/status/123?s=20")).toBe("https://twitter.com/someone/status/123");
    expect(tweetUrl("https://mobile.twitter.com/someone/status/123/photo/1")).toBe("https://twitter.com/someone/status/123");
    expect(tweetUrl("https://x.com/i/web/status/123")).toBe("https://twitter.com/i/status/123");
    expect(tweetUrl("https://x.com/someone")).toBeNull();
    expect(tweetUrl("https://x.com/home")).toBeNull();
    expect(tweetUrl("https://evil.example/someone/status/123")).toBeNull();
    expect(tweetUrl("https://x.com.evil.example/someone/status/123")).toBeNull();
  });

  it("follows the redirect to publish.x.com and reads text, author and date", async () => {
    const { calls, implementation } = fakeFetch(() => new Response(oembedBody(), { headers: { "content-type": "application/json" } }));
    const result = await fetchTweet("https://x.com/someone/status/123", { fetchImplementation: implementation, resolve: publicResolver });

    expect(calls).toEqual(["publish.twitter.com", "publish.x.com"]);
    expect(result).toEqual({
      ok: true,
      page: {
        finalUrl: "https://twitter.com/someone/status/123",
        text: '用 Gemini 算熱量 & 記錄 <三餐>\n第二行 🍎 🍎 "好用" pic.twitter.com/abc',
        title: null,
        description: null,
        siteName: "X",
        author: "Someone",
        publishedAt: "2026-12-01T00:00:00.000Z",
      },
    });
  });

  it("marks a deleted post as not found", async () => {
    const { implementation } = fakeFetch(() => new Response("", { status: 404 }));
    expect(await fetchTweet("https://x.com/someone/status/9", { fetchImplementation: implementation, resolve: publicResolver })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("does not call the network for a link that is not a single post", async () => {
    const { calls, implementation } = fakeFetch(() => new Response(oembedBody()));
    expect(await fetchTweet("https://x.com/someone", { fetchImplementation: implementation, resolve: publicResolver })).toEqual({
      ok: false,
      reason: "x_unreadable",
    });
    expect(calls).toEqual([]);
  });

  it("rejects a redirect away from the oEmbed hosts", async () => {
    const implementation = (async () =>
      new Response(null, { status: 301, headers: { location: "http://169.254.169.254/latest" } })) as typeof fetch;
    expect(await fetchTweet("https://x.com/someone/status/1", { fetchImplementation: implementation, resolve: publicResolver })).toEqual({
      ok: false,
      reason: "x_unreadable",
    });
  });

  it("refuses an oversized response, declared or streamed", async () => {
    const huge = "a".repeat(200_000);
    const declared = fakeFetch(() => new Response(huge, { headers: { "content-length": String(huge.length) } }));
    const streamed = fakeFetch(() => new Response(huge));
    for (const { implementation } of [declared, streamed]) {
      expect(await fetchTweet("https://x.com/someone/status/1", { fetchImplementation: implementation, resolve: publicResolver })).toEqual({
        ok: false,
        reason: "x_unreadable",
      });
    }
  });

  it("treats a post with no text or a broken body as unreadable", () => {
    expect(parseOembed(oembedBody('<blockquote><p lang="und" dir="ltr"><a href="https://t.co/x">pic.twitter.com/x</a></p></blockquote>'))?.text).toBe(
      "pic.twitter.com/x",
    );
    expect(parseOembed(oembedBody('<blockquote><p dir="ltr"> </p></blockquote>'))).toBeNull();
    expect(parseOembed("not json")).toBeNull();
    expect(parseOembed(JSON.stringify({ html: 42 }))).toBeNull();
  });

  it("decodes entities and leaves unknown ones alone", () => {
    expect(decodeEntities("A &amp; B &#39;x&#39; &#x4E2D; &unknown; &#0;")).toBe("A & B 'x' 中 &unknown; &#0;");
  });

  it("parses the embed's date and gives null for anything else", () => {
    expect(parseTweetDate("March 9, 2025")).toBe("2025-03-09T00:00:00.000Z");
    expect(parseTweetDate("February 30, 2025")).toBeNull();
    expect(parseTweetDate("2025年3月9日")).toBeNull();
    expect(parseTweetDate("")).toBeNull();
  });
});
