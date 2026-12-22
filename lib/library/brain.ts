import type { LibraryItem } from "@/lib/library/search";
import { formatLabels, libraryTopics, platformLabels, topicLabels, toolStatusLabels, type ToolStatus } from "@/lib/library/taxonomy";

/** Folder in the ai-brain repo that this sync owns and rewrites in full. */
export const FEED_DIR = "library/feed";
export const INDEX_START = "<!-- feed.shuns.site:start -->";
export const INDEX_END = "<!-- feed.shuns.site:end -->";

/** Cards that go to ai-brain: summarized and not archived (Shun, 2026-12-07). */
export function syncedCards(items: LibraryItem[]) {
  return items.filter((item) => item.status === "ready" && !item.isArchived);
}

const taipeiDate = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
const fileOf = (item: LibraryItem) => `${FEED_DIR}/${item.id}.md`;
const titleOf = (item: LibraryItem) => item.title?.trim() || item.url;
const oneLine = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
const section = (heading: string, lines: string[]) => (lines.length ? [`## ${heading}`, ...lines, ""] : []);

export function renderCard(item: LibraryItem): string {
  const meta = [
    `- 連結：${item.url}`,
    `- 平台：${platformLabels[item.platform]}${item.author ? `；作者：${item.author}` : ""}`,
    `- 收藏：${taipeiDate(item.createdAt)}${item.postedAt ? `；發文：${taipeiDate(item.postedAt)}` : ""}`,
    `- 主題：${item.topic ? topicLabels[item.topic] : "未分類"}；形式：${item.format ? formatLabels[item.format] : "未分類"}`,
    `- 標籤：${item.tags.join("、") || "無"}`,
    ...(item.isTool ? [`- 工具：${item.toolName}（${toolStatusLabels[item.toolStatus]}）`] : []),
    ...(item.toolStatusNote ? [`- 自動收起：${taipeiDate(item.toolStatusAt)}｜${oneLine(item.toolStatusNote)}`] : []),
    `- 已讀：${item.readAt ? "是" : "否"}`,
    ...(item.userNote ? [`- 我的備註：${oneLine(item.userNote)}`] : []),
  ];
  return [
    `# ${titleOf(item)}`,
    "",
    "> 由 feed.shuns.site 收藏庫自動同步，手改會被覆蓋；要改請到網站上改。",
    "",
    ...meta,
    "",
    ...section("摘要", item.summary ? [item.summary.trim()] : []),
    ...section("重點", item.keyPoints.map((point) => `- ${point}`)),
    ...section("留言補充", item.commentHighlights.map((point) => `- ${point}`)),
    ...section("為什麼存", item.whySaved ? [item.whySaved.trim()] : []),
  ].join("\n");
}

/** Decided against: counted in INDEX, not listed. */
const closedStatuses: ToolStatus[] = ["not_needed", "tried_bad"];

/**
 * The INDEX.md block for library/feed/: the tools still in play, in INDEX's own
 * line format (標題｜類型｜檔案｜一句話用途), and how many cards each topic has.
 * Articles are found with grep, so INDEX does not grow with every saved link.
 */
export function renderIndexBlock(cards: LibraryItem[]): string {
  const link = (item: LibraryItem) => `[${fileOf(item)}](${fileOf(item)})`;
  const tools = cards.filter((item) => item.isTool);
  const listed = tools.filter((item) => !closedStatuses.includes(item.toolStatus));
  const lines = [
    INDEX_START,
    "## 收藏庫（feed.shuns.site 自動同步）",
    `這一區由網站的 GitHub Actions 產生，不要手改。共 ${cards.length} 張卡片，其中工具 ${tools.length} 個。`,
    "",
    "### 工具（狀態由 Shun 在網站上按）",
    ...listed.map((item) => `- ${item.toolName}（${toolStatusLabels[item.toolStatus]}）｜工具｜${link(item)}｜${titleOf(item)}`),
    `另有 ${tools.length - listed.length} 個不需要或試過不好用，沒有列出。`,
    "",
    `### 各主題張數（要找文章用 grep 搜 ${FEED_DIR}/）`,
  ];
  for (const topic of [...libraryTopics, null]) {
    const count = cards.filter((item) => item.topic === topic).length;
    if (count) lines.push(`- ${topic ? topicLabels[topic] : "未分類"}：${count} 張`);
  }
  lines.push(INDEX_END);
  return lines.join("\n");
}

/** Replaces the feed block in INDEX.md, or appends it on the first sync. */
export function replaceIndexBlock(index: string, block: string): string {
  const start = index.indexOf(INDEX_START);
  const end = index.indexOf(INDEX_END);
  if (start === -1 || end === -1) return `${index.trimEnd()}\n\n${block}\n`;
  return index.slice(0, start) + block + index.slice(end + INDEX_END.length);
}

/** Every file the sync writes, keyed by path relative to the ai-brain root (INDEX.md excluded). */
export function renderFeedFiles(cards: LibraryItem[]): Map<string, string> {
  return new Map(cards.map((item) => [fileOf(item), `${renderCard(item)}\n`]));
}
