import type { LibraryItem } from "@/lib/library/search";
import type { ToolStatus } from "@/lib/library/taxonomy";
import { canonicalizeUrl } from "@/lib/library/url";

/** Tools put on 今天 at once; the next ones come only after all of these are decided. */
export const TOOL_BATCH_SIZE = 3;

const DAY_MS = 86_400_000;
const READ_AFTER_DAYS = 14;
const UNSEEN_OFFER_DAYS = 14;
const IDLE_DAYS = 30;

type QueueFields = Pick<LibraryItem, "toolStatus" | "toolStatusAt" | "toolOfferedAt">;

const undecided: ToolStatus[] = ["unseen", "want_to_try"];

/** On 今天 now: offered, still undecided, and not touched since it was offered. */
export function isWaiting(tool: QueueFields): boolean {
  return undecided.includes(tool.toolStatus) && tool.toolOfferedAt !== null && Date.parse(tool.toolStatusAt) <= Date.parse(tool.toolOfferedAt);
}

/** What a research note advises (its 建議狀態 line). Notes that leave it to the owner have none. */
export interface ToolSuggestion {
  isTool: boolean;
  reason: string;
}

export interface TidyInput {
  items: LibraryItem[];
  /** Cards with a research note, and what the note advises. */
  research: Map<string, ToolSuggestion | null>;
  /** `videoKey` of every video already turned into chords. */
  chordVideos: Set<string>;
  now: Date;
}

export interface TidyPlan {
  /** `from` guards the write: a tool the owner has just changed is left alone. */
  close: Array<{ id: string; from: ToolStatus; isTool: boolean; note: string }>;
  read: string[];
  offer: string[];
}

/**
 * Keeps the library from piling up without the owner: closes tools the
 * research rules out or nobody decided on, marks old cards and finished chord
 * videos read, and offers the next batch of tools once the last one is
 * decided. Nothing is archived, because archived cards leave ai-brain, and
 * every closed tool can be brought back with 想試.
 */
export function planTidy({ items, research, chordVideos, now }: TidyInput): TidyPlan {
  const daysSince = (iso: string) => (now.valueOf() - Date.parse(iso)) / DAY_MS;
  const ready = items.filter((item) => item.status === "ready" && !item.isArchived);
  const close: TidyPlan["close"] = [];
  const open: LibraryItem[] = [];

  for (const tool of ready.filter((item) => item.isTool)) {
    const suggestion = research.get(tool.id);
    const untouched = tool.toolStatus === "unseen" && Date.parse(tool.toolStatusAt) === Date.parse(tool.createdAt);
    if (suggestion && untouched) {
      close.push({ id: tool.id, from: tool.toolStatus, isTool: suggestion.isTool, note: suggestion.reason });
      continue;
    }
    if (!undecided.includes(tool.toolStatus) && tool.toolStatus !== "to_install") continue;
    const limit = tool.toolStatus === "unseen" && tool.toolOfferedAt ? UNSEEN_OFFER_DAYS : IDLE_DAYS;
    const idle = Math.min(daysSince(tool.toolStatusAt), tool.toolOfferedAt ? daysSince(tool.toolOfferedAt) : Infinity);
    if (idle >= limit) close.push({ id: tool.id, from: tool.toolStatus, isTool: true, note: `${limit} 天沒動` });
    else open.push(tool);
  }

  const read = ready
    .filter((item) => !item.readAt && (daysSince(item.createdAt) >= READ_AFTER_DAYS || chordVideos.has(videoKey(item.url))))
    .map((item) => item.id);

  const offer = open.some(isWaiting)
    ? []
    : open
        .filter((tool) => undecided.includes(tool.toolStatus) && research.has(tool.id))
        .sort((first, second) => Number(second.toolStatus === "want_to_try") - Number(first.toolStatus === "want_to_try"))
        .slice(0, TOOL_BATCH_SIZE)
        .map((tool) => tool.id);

  return { close, read, offer };
}

/** Instagram adds a random parameter to every share, so its videos compare by their code. */
export function videoKey(url: string): string {
  const code = /instagram\.com\/(?:[^/]+\/)?(?:reels?|p|tv)\/([\w-]+)/.exec(url)?.[1];
  if (code) return `instagram:${code}`;
  try {
    return canonicalizeUrl(url);
  } catch {
    return url;
  }
}
