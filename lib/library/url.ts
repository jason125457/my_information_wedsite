import { isBlockedHostname } from "@/lib/library/net";
import type { LibraryPlatform, LibraryStatus } from "@/lib/library/taxonomy";

export const MAX_URL_LENGTH = 2048;

/** Share-sheet and analytics parameters that never change which page a link opens. */
const trackingParameters = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "igshid",
  "igsh",
  "mibextid",
  "xmt", // Threads share links
  "slof",
  "si", // YouTube / Spotify share links
  "feature",
  "pp",
  "ref",
  "ref_src",
  "ref_url",
  "mc_cid",
  "mc_eid",
  "_ga",
  "spm",
  "share_source",
  "share_medium",
  "xsec_source",
]);

export type SharedUrlResult =
  | { ok: true; url: string; canonicalUrl: string; platform: LibraryPlatform }
  | { ok: false; reason: "missing" | "too_long" | "invalid" | "unsupported_protocol" | "blocked_host" };

/**
 * Validates a link from the share sheet. The input may be plain text that
 * contains a link ("看這篇 https://…"), as some apps share text, not a URL.
 */
export function parseSharedUrl(input: string): SharedUrlResult {
  const candidate = extractUrl(input);
  if (!candidate) return { ok: false, reason: "missing" };
  if (candidate.length > MAX_URL_LENGTH) return { ok: false, reason: "too_long" };

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return { ok: false, reason: "unsupported_protocol" };
  if (parsed.username || parsed.password) return { ok: false, reason: "invalid" };
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") return { ok: false, reason: "blocked_host" };
  if (isBlockedHostname(parsed.hostname)) return { ok: false, reason: "blocked_host" };

  const url = stripTracking(parsed).toString();
  return { ok: true, url, canonicalUrl: canonicalizeUrl(url), platform: detectPlatform(parsed.hostname) };
}

function extractUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) && !/\s/.test(trimmed)) return trimmed;
  const match = trimmed.match(/https?:\/\/[^\s<>"'「」]+/i);
  return match ? match[0].replace(/[),.。，、!！?？]+$/u, "") : trimmed;
}

function stripTracking(url: URL): URL {
  const copy = new URL(url.toString());
  copy.hash = "";
  for (const key of [...copy.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || trackingParameters.has(lower)) copy.searchParams.delete(key);
  }
  return copy;
}

/**
 * The key used to recognise the same page shared twice: no tracking, no
 * `www.`/`m.` prefix, https, sorted query, no trailing slash, and one host per
 * platform (threads.net moved to threads.com; youtu.be is youtube.com).
 */
export function canonicalizeUrl(value: string): string {
  const url = stripTracking(new URL(value));
  url.protocol = "https:";
  url.port = "";
  let host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  if (host === "threads.net") host = "threads.com";
  if (host === "youtu.be") {
    const id = url.pathname.slice(1).split("/")[0];
    host = "youtube.com";
    url.pathname = "/watch";
    if (id) url.searchParams.set("v", id);
  }
  if (host === "youtube.com" && url.pathname.startsWith("/shorts/")) {
    const id = url.pathname.split("/")[2];
    url.pathname = "/watch";
    if (id) url.searchParams.set("v", id);
  }
  if (host === "twitter.com") host = "x.com";
  url.hostname = host;
  url.searchParams.sort();
  if (url.pathname !== "/") url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString();
}

export function detectPlatform(hostname: string): LibraryPlatform {
  const host = hostname.toLowerCase();
  const is = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (is("threads.net") || is("threads.com")) return "threads";
  if (is("facebook.com") || is("fb.watch") || is("fb.com")) return "facebook";
  if (is("instagram.com")) return "instagram";
  if (is("youtube.com") || is("youtu.be")) return "youtube";
  if (is("github.com")) return "github";
  if (is("x.com") || is("twitter.com")) return "x";
  if (is("xiaohongshu.com") || is("xhslink.com")) return "xhs";
  return "web";
}

/**
 * Where a new link starts. Threads, Facebook and Instagram wait for the
 * render reader; X posts are read by the job through X's oEmbed endpoint;
 * pages that the job cannot read without a login or without understanding a
 * video wait for the owner to paste text.
 */
export function initialStatus(platform: LibraryPlatform): LibraryStatus {
  switch (platform) {
    case "threads":
    case "facebook":
    case "instagram":
      return "needs_render";
    case "youtube":
    case "xhs":
      return "needs_content";
    default:
      return "queued";
  }
}

export function initialStatusReason(platform: LibraryPlatform): string | null {
  switch (platform) {
    case "youtube":
      return "video_not_summarized";
    case "xhs":
      return "login_required";
    default:
      return null;
  }
}
