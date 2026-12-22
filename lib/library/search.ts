import { savedPeriods, type SavedPeriod } from "@/lib/feed/saved-search";
import {
  isLibraryFormat,
  isLibraryPlatform,
  isLibraryTopic,
  isToolStatus,
  type LibraryFormat,
  type LibraryPlatform,
  type LibraryStatus,
  type LibraryTopic,
  type ToolStatus,
} from "@/lib/library/taxonomy";

export interface LibraryItem {
  id: string;
  url: string;
  platform: LibraryPlatform;
  author: string | null;
  title: string | null;
  summary: string | null;
  keyPoints: string[];
  commentHighlights: string[];
  whySaved: string | null;
  topic: LibraryTopic | null;
  format: LibraryFormat | null;
  tags: string[];
  status: LibraryStatus;
  statusReason: string | null;
  userNote: string | null;
  postedAt: string | null;
  createdAt: string;
  readAt: string | null;
  isArchived: boolean;
  isTool: boolean;
  toolName: string | null;
  toolStatus: ToolStatus;
  toolStatusAt: string;
  /** When 今天 last asked the owner about it. */
  toolOfferedAt: string | null;
  /** Why the job closed it; null when the owner set the status. */
  toolStatusNote: string | null;
}

/** The first view is the default: what the owner has not opened yet, newest first. */
export const libraryViews = [
  { value: "unread", label: "未讀" },
  { value: "all", label: "全部" },
  { value: "pending", label: "處理中／需補內容" },
  { value: "archived", label: "已封存" },
  { value: "tools", label: "工具" },
] as const;

export type LibraryView = (typeof libraryViews)[number]["value"];

export interface LibrarySearch {
  view: LibraryView;
  query: string;
  topic: LibraryTopic | "all";
  format: LibraryFormat | "all";
  platform: LibraryPlatform | "all";
  period: SavedPeriod;
  /** Only used by the tools view. */
  toolStatus: ToolStatus | "all";
  show: number;
}

export const DEFAULT_VIEW: LibraryView = "unread";
export const PAGE_SIZE = 20;
const MAX_SHOW = 500;

type Params = Record<string, string | string[] | undefined>;

/** Reads the filter form's query string; unknown values fall back to "all". */
export function parseLibrarySearch(params: Params): LibrarySearch {
  const value = (key: string) => {
    const raw = params[key];
    return (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  };
  const view = libraryViews.some((option) => option.value === value("view")) ? (value("view") as LibraryView) : DEFAULT_VIEW;
  const period = savedPeriods.some((option) => option.value === value("period")) ? (value("period") as SavedPeriod) : "all";
  const show = Number(value("show"));
  return {
    view,
    query: value("q").slice(0, 100),
    topic: isLibraryTopic(value("topic")) ? (value("topic") as LibraryTopic) : "all",
    format: isLibraryFormat(value("format")) ? (value("format") as LibraryFormat) : "all",
    platform: isLibraryPlatform(value("platform")) ? (value("platform") as LibraryPlatform) : "all",
    period,
    toolStatus: isToolStatus(value("tool")) ? (value("tool") as ToolStatus) : "all",
    show: Number.isInteger(show) && show > 0 ? Math.min(show, MAX_SHOW) : PAGE_SIZE,
  };
}

const pendingStatuses: LibraryStatus[] = ["queued", "needs_render", "needs_content", "failed", "dead"];

/**
 * Filters the owner's items (already newest first). `unread` keeps every item
 * not opened yet, whatever its status, so a link still being read or waiting
 * for pasted text stays in sight. Every whitespace-separated keyword must appear in
 * the title, summary, key points, comment highlights, reason, tags, author,
 * note or URL (case-insensitive). Dates filter on when the link was saved.
 */
export function searchLibrary(items: LibraryItem[], search: LibrarySearch, now = new Date()): LibraryItem[] {
  const terms = search.query.toLocaleLowerCase("zh-TW").split(/\s+/).filter(Boolean);
  const days = savedPeriods.find((period) => period.value === search.period)?.days ?? null;
  const since = days === null ? null : now.valueOf() - days * 86_400_000;

  return items.filter((item) => {
    if (search.view === "archived" ? !item.isArchived : item.isArchived) return false;
    if (search.view === "unread" && item.readAt) return false;
    if (search.view === "pending" && !pendingStatuses.includes(item.status)) return false;
    if (search.view === "tools" && (!item.isTool || (search.toolStatus !== "all" && item.toolStatus !== search.toolStatus))) return false;
    if (search.topic !== "all" && item.topic !== search.topic) return false;
    if (search.format !== "all" && item.format !== search.format) return false;
    if (search.platform !== "all" && item.platform !== search.platform) return false;
    if (since !== null && new Date(item.createdAt).valueOf() < since) return false;
    if (!terms.length) return true;
    const haystack = [
      item.title,
      item.summary,
      ...item.keyPoints,
      ...item.commentHighlights,
      item.whySaved,
      ...item.tags,
      item.author,
      item.userNote,
      item.toolName,
      item.url,
    ]
      .filter(Boolean)
      .join("\n")
      .toLocaleLowerCase("zh-TW");
    return terms.every((term) => haystack.includes(term));
  });
}

/**
 * The read items that the unread view folds away: same filters, not archived,
 * already opened. Empty for every other view, which lists read items inline.
 */
export function readLibraryMatches(items: LibraryItem[], search: LibrarySearch, now = new Date()): LibraryItem[] {
  if (search.view !== "unread") return [];
  return searchLibrary(items, { ...search, view: "all" }, now).filter((item) => item.readAt);
}

/** Link for a search, leaving out defaults so links stay short. */
export function librarySearchHref(search: LibrarySearch, overrides: Partial<LibrarySearch> = {}): string {
  const merged = { ...search, ...overrides };
  const params = new URLSearchParams();
  // Tools have their own section at /tools; the other views live at /library.
  const base = merged.view === "tools" ? "/tools" : "/library";
  if (merged.view !== DEFAULT_VIEW && merged.view !== "tools") params.set("view", merged.view);
  if (merged.query) params.set("q", merged.query);
  if (merged.topic !== "all") params.set("topic", merged.topic);
  if (merged.format !== "all") params.set("format", merged.format);
  if (merged.platform !== "all") params.set("platform", merged.platform);
  if (merged.period !== "all") params.set("period", merged.period);
  if (merged.view === "tools" && merged.toolStatus !== "all") params.set("tool", merged.toolStatus);
  if (merged.show !== PAGE_SIZE) params.set("show", String(merged.show));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** No filters: the default unread view. */
export const DEFAULT_SEARCH: LibrarySearch = parseLibrarySearch({});
