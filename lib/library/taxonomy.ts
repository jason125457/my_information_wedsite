/**
 * Categories of the private collection library. They follow what the owner
 * actually saves (spec §6) and are separate from the feed's seven topics.
 * The slugs match the check constraints in 202612040001_collection_library.sql.
 */

export const libraryTopics = [
  "ai_productivity",
  "investing",
  "it_certification",
  "psychology_growth",
  "books_film",
  "music_guitar",
  "travel_food",
  "shopping_life",
] as const;

export const libraryFormats = [
  "question_thread",
  "checklist",
  "tutorial",
  "recommendation_list",
  "video",
  "official_course",
  "interactive_tool",
  "other",
] as const;

export const libraryPlatforms = [
  "threads",
  "facebook",
  "instagram",
  "youtube",
  "github",
  "x",
  "xhs",
  "web",
  "other",
] as const;

export const libraryStatuses = ["queued", "needs_render", "needs_content", "ready", "dead", "failed"] as const;

export type LibraryTopic = (typeof libraryTopics)[number];
export type LibraryFormat = (typeof libraryFormats)[number];
export type LibraryPlatform = (typeof libraryPlatforms)[number];
export type LibraryStatus = (typeof libraryStatuses)[number];

export const topicLabels: Record<LibraryTopic, string> = {
  ai_productivity: "AI 與生產力",
  investing: "投資理財",
  it_certification: "資訊技術與考證",
  psychology_growth: "心理與自我成長",
  books_film: "書與電影",
  music_guitar: "音樂與吉他",
  travel_food: "旅遊與美食",
  shopping_life: "購物與生活",
};

export const formatLabels: Record<LibraryFormat, string> = {
  question_thread: "提問徵集串",
  checklist: "清單／檢查表",
  tutorial: "工具教學",
  recommendation_list: "推薦片單歌單",
  video: "影片／Reel",
  official_course: "官方文件／課程",
  interactive_tool: "互動小工具",
  other: "其他",
};

export const platformLabels: Record<LibraryPlatform, string> = {
  threads: "Threads",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  github: "GitHub",
  x: "X",
  xhs: "小紅書",
  web: "網頁",
  other: "其他",
};

/** What the owner sees; system states are grouped into these. */
export const statusLabels: Record<LibraryStatus, string> = {
  queued: "整理中",
  needs_render: "等待讀取",
  needs_content: "需補內容",
  ready: "已整理",
  dead: "失效",
  failed: "整理失敗",
};

export function isLibraryTopic(value: string | null | undefined): value is LibraryTopic {
  return (libraryTopics as readonly string[]).includes(value ?? "");
}

export function isLibraryFormat(value: string | null | undefined): value is LibraryFormat {
  return (libraryFormats as readonly string[]).includes(value ?? "");
}

export function isLibraryPlatform(value: string | null | undefined): value is LibraryPlatform {
  return (libraryPlatforms as readonly string[]).includes(value ?? "");
}

export function isLibraryStatus(value: string | null | undefined): value is LibraryStatus {
  return (libraryStatuses as readonly string[]).includes(value ?? "");
}

/**
 * Tool list states (202612070001_collection_tool_status.sql; to_install from
 * 202612110001_tool_research.sql), set by the owner on the site. 研究完 is not
 * stored: it is want_to_try with a research note in tool_research.
 */
export const toolStatuses = ["unseen", "want_to_try", "to_install", "installed", "not_needed", "tried_bad"] as const;
export type ToolStatus = (typeof toolStatuses)[number];

export const toolStatusLabels: Record<ToolStatus, string> = {
  unseen: "未看",
  want_to_try: "想試",
  to_install: "要裝",
  installed: "已安裝",
  not_needed: "不需要",
  tried_bad: "試過不好用",
};

export function isToolStatus(value: string | null | undefined): value is ToolStatus {
  return (toolStatuses as readonly string[]).includes(value ?? "");
}
