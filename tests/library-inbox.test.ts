import { describe, expect, it } from "vitest";

import {
  addToInbox,
  bearerToken,
  dailyLimitFrom,
  startOfTaipeiDay,
  tokensMatch,
  type InboxItem,
  type InboxStore,
  type NewInboxItem,
} from "@/lib/library/inbox";
import { isBlockedHostname, isPublicIp } from "@/lib/library/net";
import { fetchPublicPage, readPage } from "@/lib/library/safe-fetch";
import { canonicalizeUrl, detectPlatform, initialStatus, parseSharedUrl } from "@/lib/library/url";

describe("library: shared URL parsing", () => {
  it("removes share-sheet tracking parameters", () => {
    const result = parseSharedUrl("https://www.threads.net/@someone/post/ABC123?xmt=AQG&slof=1&utm_source=ig");
    expect(result).toMatchObject({ ok: true, url: "https://www.threads.net/@someone/post/ABC123", platform: "threads" });
  });

  it("canonicalizes the same page shared from different hosts", () => {
    expect(canonicalizeUrl("https://www.threads.net/@a/post/X?xmt=1")).toBe("https://threads.com/@a/post/X");
    expect(canonicalizeUrl("http://threads.com/@a/post/X/")).toBe("https://threads.com/@a/post/X");
    expect(canonicalizeUrl("https://youtu.be/abc123?si=xyz")).toBe("https://youtube.com/watch?v=abc123");
    expect(canonicalizeUrl("https://m.youtube.com/shorts/abc123")).toBe("https://youtube.com/watch?v=abc123");
    expect(canonicalizeUrl("https://example.com/a?b=2&a=1#top")).toBe("https://example.com/a?a=1&b=2");
  });

  it("finds a link inside shared text", () => {
    expect(parseSharedUrl("看這篇 https://example.com/post?fbclid=1 很棒")).toMatchObject({
      ok: true,
      url: "https://example.com/post",
    });
  });

  it("rejects non-web, local and private targets", () => {
    for (const input of [
      "ftp://example.com/file",
      "javascript:alert(1)",
      "http://localhost:3000/",
      "http://127.0.0.1/",
      "http://2130706433/",
      "http://10.0.0.5/",
      "http://192.168.1.1/admin",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "http://[fd00::1]/",
      "http://printer.local/",
      "http://intranet/",
      "https://example.com:8443/",
      "https://user:pass@example.com/",
    ]) {
      expect(parseSharedUrl(input).ok, input).toBe(false);
    }
    expect(parseSharedUrl(`https://example.com/${"a".repeat(2_100)}`)).toEqual({ ok: false, reason: "too_long" });
    expect(parseSharedUrl("   ")).toEqual({ ok: false, reason: "missing" });
  });

  it("detects platforms and their starting status", () => {
    expect(detectPlatform("www.instagram.com")).toBe("instagram");
    expect(detectPlatform("github.com")).toBe("github");
    expect(detectPlatform("blog.example.com")).toBe("web");
    expect(initialStatus("threads")).toBe("needs_render");
    expect(initialStatus("youtube")).toBe("needs_content");
    expect(initialStatus("x")).toBe("queued");
    expect(initialStatus("xhs")).toBe("needs_content");
    expect(initialStatus("web")).toBe("queued");
    expect(initialStatus("github")).toBe("queued");
  });
});

describe("library: SSRF address checks", () => {
  it("classifies IPv4 and IPv6 addresses", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("2606:4700::1111")).toBe(true);
    for (const ip of ["0.0.0.0", "10.1.2.3", "100.64.0.1", "172.16.0.1", "172.31.255.255", "192.168.0.1", "127.0.0.1", "169.254.169.254", "168.63.129.16", "::ffff:168.63.129.16", "224.0.0.1", "::", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:7f00:1"]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
    expect(isPublicIp("172.32.0.1")).toBe(true);
  });

  it("blocks local-only host names", () => {
    expect(isBlockedHostname("app.localhost")).toBe(true);
    expect(isBlockedHostname("nas.home.arpa")).toBe(true);
    expect(isBlockedHostname("example.com")).toBe(false);
  });
});

describe("library: safe page fetch", () => {
  const publicResolver = async () => ["93.184.216.34"];
  const html = `<html><head><title>Fallback</title><meta property="og:title" content="A &amp; B"><meta name="description" content="Short blurb"></head><body><article>${Array.from({ length: 8 }, (_, index) => `<p>Readable paragraph ${index} with enough words to count as article text for the extractor.</p>`).join("")}</article></body></html>`;

  it("returns readable text and page metadata", async () => {
    const result = await fetchPublicPage("https://example.com/post", {
      resolve: publicResolver,
      fetchImplementation: async () => new Response(html, { headers: { "content-type": "text/html" } }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.page.title).toBe("A & B");
    expect(result.page.description).toBe("Short blurb");
    expect(result.page.text).toContain("Readable paragraph");
  });

  it("refuses a redirect to a private address", async () => {
    const requested: string[] = [];
    const result = await fetchPublicPage("https://example.com/go", {
      resolve: publicResolver,
      fetchImplementation: async (input) => {
        requested.push(String(input));
        return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } });
      },
    });
    expect(result).toEqual({ ok: false, reason: "blocked_host" });
    expect(requested).toEqual(["https://example.com/go"]);
  });

  it("refuses a public name that resolves to a private address", async () => {
    let fetched = false;
    const result = await fetchPublicPage("https://rebind.example.com/", {
      resolve: async () => ["10.0.0.8"],
      fetchImplementation: async () => {
        fetched = true;
        return new Response(html);
      },
    });
    expect(result).toEqual({ ok: false, reason: "blocked_host" });
    expect(fetched).toBe(false);
  });

  it("refuses the Azure WireServer address, literal or resolved", async () => {
    expect(parseSharedUrl("http://168.63.129.16/machine?comp=goalstate").ok).toBe(false);
    let fetched = false;
    const result = await fetchPublicPage("https://wire.example.com/", {
      resolve: async () => ["168.63.129.16"],
      fetchImplementation: async () => {
        fetched = true;
        return new Response(html);
      },
    });
    expect(result).toEqual({ ok: false, reason: "blocked_host" });
    expect(fetched).toBe(false);
  });

  it("reports missing pages and stops redirect loops", async () => {
    expect(await fetchPublicPage("https://example.com/gone", {
      resolve: publicResolver,
      fetchImplementation: async () => new Response("", { status: 404 }),
    })).toEqual({ ok: false, reason: "not_found" });

    expect(await fetchPublicPage("https://example.com/loop", {
      resolve: publicResolver,
      maxRedirects: 2,
      fetchImplementation: async () => new Response(null, { status: 301, headers: { location: "/loop" } }),
    })).toEqual({ ok: false, reason: "too_many_redirects" });
  });

  it("falls back to the title tag when there is no Open Graph title", () => {
    expect(readPage("<html><head><title>Only title</title></head><body></body></html>")).toMatchObject({
      title: "Only title",
      text: null,
    });
  });
});

class MemoryStore implements InboxStore {
  items: Array<NewInboxItem & InboxItem & { created_at: Date }> = [];
  conflictOnNextInsert = false;

  async findByCanonicalUrl(profileId: string, canonicalUrl: string) {
    const item = this.items.find((row) => row.profile_id === profileId && row.canonical_url === canonicalUrl);
    return item ? { id: item.id, status: item.status } : null;
  }

  async countCreatedSince(profileId: string, since: Date) {
    return this.items.filter((row) => row.profile_id === profileId && row.created_at >= since).length;
  }

  async insert(item: NewInboxItem) {
    if (this.conflictOnNextInsert) {
      this.conflictOnNextInsert = false;
      this.items.push({ ...item, id: "raced", created_at: new Date() });
      return null;
    }
    const row = { ...item, id: `item-${this.items.length + 1}`, created_at: new Date() };
    this.items.push(row);
    return { id: row.id, status: row.status };
  }
}

describe("library: inbox", () => {
  const profileId = "owner";

  it("creates an item once and returns the same item for repeated shares", async () => {
    const store = new MemoryStore();
    const context = { store, profileId, dailyLimit: 60 };
    const first = await addToInbox({ url: "https://example.com/post?utm_source=x" }, context);
    const second = await addToInbox({ url: "https://www.example.com/post/" }, context);
    expect(first).toMatchObject({ kind: "created", item: { status: "queued" } });
    expect(second).toEqual({ kind: "duplicate", item: first.kind === "created" ? first.item : null });
    expect(store.items).toHaveLength(1);
  });

  it("stores the platform-specific starting status and the note", async () => {
    const store = new MemoryStore();
    await addToInbox({ url: "https://www.threads.com/@a/post/1", note: "想試試" }, { store, profileId, dailyLimit: 60 });
    expect(store.items[0]).toMatchObject({ platform: "threads", status: "needs_render", user_note: "想試試", source: "shortcut" });
  });

  it("enforces the daily limit but still answers duplicates", async () => {
    const store = new MemoryStore();
    const context = { store, profileId, dailyLimit: 2 };
    await addToInbox({ url: "https://example.com/1" }, context);
    await addToInbox({ url: "https://example.com/2" }, context);
    expect(await addToInbox({ url: "https://example.com/3" }, context)).toEqual({ kind: "limit" });
    expect((await addToInbox({ url: "https://example.com/1" }, context)).kind).toBe("duplicate");
  });

  it("rejects invalid bodies and blocked hosts", async () => {
    const store = new MemoryStore();
    const context = { store, profileId, dailyLimit: 60 };
    expect(await addToInbox({}, context)).toEqual({ kind: "invalid", reason: "body" });
    expect(await addToInbox({ url: "http://127.0.0.1/" }, context)).toEqual({ kind: "invalid", reason: "blocked_host" });
    expect(store.items).toHaveLength(0);
  });

  it("treats a lost insert race as a duplicate", async () => {
    const store = new MemoryStore();
    store.conflictOnNextInsert = true;
    expect(await addToInbox({ url: "https://example.com/race" }, { store, profileId, dailyLimit: 60 })).toEqual({
      kind: "duplicate",
      item: { id: "raced", status: "queued" },
    });
  });

  it("counts the daily limit from midnight Taipei", () => {
    expect(startOfTaipeiDay(new Date("2026-12-04T15:59:00Z")).toISOString()).toBe("2026-12-03T16:00:00.000Z");
    expect(startOfTaipeiDay(new Date("2026-12-04T16:00:00Z")).toISOString()).toBe("2026-12-04T16:00:00.000Z");
  });

  it("parses the daily limit setting", () => {
    expect(dailyLimitFrom(undefined)).toBe(60);
    expect(dailyLimitFrom("20")).toBe(20);
    expect(dailyLimitFrom("-1")).toBe(60);
  });
});

describe("library: bearer token", () => {
  it("accepts only the exact token", async () => {
    expect(bearerToken("Bearer abc.DEF-123")).toBe("abc.DEF-123");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken(null)).toBeNull();
    expect(await tokensMatch("secret-token", "secret-token")).toBe(true);
    expect(await tokensMatch("secret-tokeN", "secret-token")).toBe(false);
    expect(await tokensMatch("secret", "secret-token")).toBe(false);
    expect(await tokensMatch(null, "secret-token")).toBe(false);
    expect(await tokensMatch("anything", undefined)).toBe(false);
    expect(await tokensMatch("", "")).toBe(false);
  });
});
