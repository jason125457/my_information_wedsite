import { defaultResolver, isSafeTarget, type PageFetchResult, type Resolver } from "@/lib/library/safe-fetch";

/**
 * Reads one public X (Twitter) post through X's official oEmbed endpoint:
 * no login, no cookies, no scraping of x.com itself. The endpoint returns the
 * post's text inside a <blockquote>, its author and its date; it never
 * includes replies or the rest of a thread, so a card made from it has no
 * comment highlights. The text is used transiently and never logged.
 *
 * Every hop (publish.twitter.com 301s to publish.x.com) must stay on the two
 * oEmbed hosts and pass the same public-address check as other pages.
 */

const oembedHosts = new Set(["publish.twitter.com", "publish.x.com"]);
const tweetHosts = new Set(["x.com", "twitter.com", "www.x.com", "www.twitter.com", "mobile.x.com", "mobile.twitter.com", "m.twitter.com"]);
const maxResponseBytes = 100_000;
const maxTextChars = 6_000;

export interface TweetFetchOptions {
  fetchImplementation?: typeof fetch;
  resolve?: Resolver;
  timeoutMs?: number;
  maxRedirects?: number;
}

/** `https://x.com/<user>/status/<id>` (or twitter.com, or /i/web/status/<id>) → the post URL oEmbed expects; null otherwise. */
export function tweetUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!tweetHosts.has(url.hostname.toLowerCase())) return null;
  const match = url.pathname.match(/^\/(?:([A-Za-z0-9_]{1,15})|i\/web)\/status(?:es)?\/(\d{1,25})(?:\/|$)/);
  if (!match) return null;
  return `https://twitter.com/${match[1] ?? "i"}/status/${match[2]}`;
}

export async function fetchTweet(value: string, options: TweetFetchOptions = {}): Promise<PageFetchResult> {
  const post = tweetUrl(value);
  if (!post) return { ok: false, reason: "x_unreadable" };
  const fetchImplementation = options.fetchImplementation ?? fetch;
  const resolve = options.resolve ?? defaultResolver;
  const maxRedirects = options.maxRedirects ?? 3;
  let current = new URL(`https://publish.twitter.com/oembed?url=${encodeURIComponent(post)}&omit_script=1&dnt=true`);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (current.protocol !== "https:" || !oembedHosts.has(current.hostname.toLowerCase())) return { ok: false, reason: "x_unreadable" };
    if (!(await isSafeTarget(current, resolve))) return { ok: false, reason: "x_unreadable" };

    let response: Response;
    try {
      response = await fetchImplementation(current, {
        headers: { "User-Agent": "PersonalFeed/1.0 (personal reading summarizer)", Accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      });
    } catch {
      return { ok: false, reason: "x_unreadable" };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { ok: false, reason: "x_unreadable" };
      try {
        current = new URL(location, current);
      } catch {
        return { ok: false, reason: "x_unreadable" };
      }
      continue;
    }

    // oEmbed answers 404 for a deleted or never-existing post.
    if (response.status === 404 || response.status === 410) return { ok: false, reason: "not_found" };
    if (!response.ok) return { ok: false, reason: "x_unreadable" };
    if (Number(response.headers.get("content-length")) > maxResponseBytes) return { ok: false, reason: "x_unreadable" };

    const body = await readLimited(response, maxResponseBytes);
    if (body === null) return { ok: false, reason: "x_unreadable" };
    const parsed = parseOembed(body);
    if (!parsed) return { ok: false, reason: "x_unreadable" };

    return {
      ok: true,
      page: {
        finalUrl: post,
        text: parsed.text,
        title: null,
        description: null,
        siteName: "X",
        author: parsed.author,
        publishedAt: parsed.publishedAt,
      },
    };
  }

  return { ok: false, reason: "x_unreadable" };
}

/** Reads at most `maxBytes`; null when the body is larger or unreadable. */
async function readLimited(response: Response, maxBytes: number): Promise<string | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export interface ParsedTweet {
  text: string;
  author: string | null;
  publishedAt: string | null;
}

/** The post's text, author and date from an oEmbed JSON body; null when there is no text. */
export function parseOembed(body: string): ParsedTweet | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const { html, author_name: authorName } = data as { html?: unknown; author_name?: unknown };
  if (typeof html !== "string") return null;

  const quote = html.match(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/i)?.[1];
  if (!quote) return null;
  const paragraphs = [...quote.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => htmlToText(match[1])).filter(Boolean);
  const text = paragraphs.join("\n\n").slice(0, maxTextChars).trim();
  if (!text) return null;

  // The date is the text of the last link in the quote, e.g. "December 1, 2026".
  const links = [...quote.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)];
  const dateText = links.length ? htmlToText(links[links.length - 1][1]) : "";
  const author = typeof authorName === "string" ? authorName.trim().slice(0, 120) || null : null;
  return { text, author, publishedAt: parseTweetDate(dateText) };
}

function htmlToText(fragment: string): string {
  return decodeEntities(fragment.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""))
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

const namedEntities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const point = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      return Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
    }
    return namedEntities[code.toLowerCase()] ?? entity;
  });
}

const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "December 1, 2026" → that day at 00:00 UTC; null for anything else. */
export function parseTweetDate(value: string): string | null {
  const match = value.trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (!match) return null;
  const month = months.indexOf(match[1].toLowerCase());
  const [day, year] = [Number(match[2]), Number(match[3])];
  if (month < 0) return null;
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCMonth() === month && date.getUTCDate() === day ? date.toISOString() : null;
}
