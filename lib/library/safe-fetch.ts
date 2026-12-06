import { lookup } from "node:dns/promises";

import { extractArticleText } from "@/lib/article/extract";
import { cleanText } from "@/lib/collectors/utils";
import { isBlockedHostname, isPublicIp } from "@/lib/library/net";

/**
 * Fetches a shared page for the collect job (GitHub Actions, Node.js only).
 * Redirects are followed by hand so every hop is checked: the host name must
 * be public and every address it resolves to must be public. This closes the
 * "public link that redirects to 169.254.169.254" hole that `redirect:
 * "follow"` leaves open. Page text is used transiently and never stored.
 */

export type Resolver = (hostname: string) => Promise<string[]>;

export interface PageFetchOptions {
  fetchImplementation?: typeof fetch;
  resolve?: Resolver;
  timeoutMs?: number;
  maxRedirects?: number;
  maxChars?: number;
}

export interface PageContent {
  finalUrl: string;
  /** Readable paragraphs, or null when the page has too little text (or needs JavaScript). */
  text: string | null;
  title: string | null;
  description: string | null;
  siteName: string | null;
  author: string | null;
  publishedAt: string | null;
}

export type PageFetchResult =
  | { ok: true; page: PageContent }
  | {
      ok: false;
      reason: "blocked_host" | "not_found" | "http_error" | "not_html" | "too_large" | "network_error" | "too_many_redirects" | "x_unreadable";
    };

const maxHtmlBytes = 2_000_000;

export const defaultResolver: Resolver = async (hostname) => {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
};

export async function fetchPublicPage(url: string, options: PageFetchOptions = {}): Promise<PageFetchResult> {
  const fetchImplementation = options.fetchImplementation ?? fetch;
  const resolve = options.resolve ?? defaultResolver;
  const maxRedirects = options.maxRedirects ?? 5;
  let current: URL;
  try {
    current = new URL(url);
  } catch {
    return { ok: false, reason: "blocked_host" };
  }

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!(await isSafeTarget(current, resolve))) return { ok: false, reason: "blocked_host" };

    let response: Response;
    try {
      response = await fetchImplementation(current, {
        headers: {
          "User-Agent": "PersonalFeed/1.0 (personal reading summarizer)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      });
    } catch {
      return { ok: false, reason: "network_error" };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { ok: false, reason: "http_error" };
      try {
        current = new URL(location, current);
      } catch {
        return { ok: false, reason: "http_error" };
      }
      continue;
    }

    if (response.status === 404 || response.status === 410) return { ok: false, reason: "not_found" };
    if (!response.ok) return { ok: false, reason: "http_error" };
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.includes("html")) return { ok: false, reason: "not_html" };
    const declaredLength = Number(response.headers.get("content-length"));
    if (declaredLength > maxHtmlBytes) return { ok: false, reason: "too_large" };

    let html: string;
    try {
      html = await response.text();
    } catch {
      return { ok: false, reason: "network_error" };
    }
    if (html.length > maxHtmlBytes) return { ok: false, reason: "too_large" };

    return { ok: true, page: { finalUrl: current.toString(), ...readPage(html, options.maxChars ?? 6_000) } };
  }

  return { ok: false, reason: "too_many_redirects" };
}

/** Public http(s) target on a default port whose name and every resolved address are public. */
export async function isSafeTarget(url: URL, resolve: Resolver): Promise<boolean> {
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  if (isBlockedHostname(url.hostname)) return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isPublicIp(host)) return true;
  try {
    const addresses = await resolve(host);
    return addresses.length > 0 && addresses.every(isPublicIp);
  } catch {
    return false;
  }
}

/** Readable text plus the page's own metadata (Open Graph and standard meta tags). */
export function readPage(html: string, maxChars = 6_000): Omit<PageContent, "finalUrl"> {
  const head = html.slice(0, 200_000);
  return {
    text: extractArticleText(html, maxChars),
    title: cleanText(meta(head, "og:title") ?? meta(head, "twitter:title") ?? titleTag(head), 300),
    description: cleanText(meta(head, "og:description") ?? meta(head, "description") ?? meta(head, "twitter:description"), 1_000),
    siteName: cleanText(meta(head, "og:site_name"), 120),
    author: cleanText(meta(head, "author") ?? meta(head, "article:author"), 120),
    publishedAt: toIso(meta(head, "article:published_time")),
  };
}

function meta(html: string, name: string): string | null {
  const escaped = name.replace(/[.:]/g, "\\$&");
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!key || !new RegExp(`^${escaped}$`, "i").test(key)) continue;
    const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if (content?.trim()) return content;
  }
  return null;
}

function titleTag(html: string): string | null {
  return html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? null;
}

function toIso(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
