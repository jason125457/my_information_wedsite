"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Archive, ArrowRight, ArchiveRestore, ArrowUpRight, ChevronDown, ClipboardPaste } from "lucide-react";

import { markLibraryItemRead, setLibraryItemArchived, setLibraryToolStatus, submitLibraryText, unmarkLibraryTool } from "@/app/actions/library";
import { buttonVariants } from "@/components/ui/button";
import type { LibraryItem } from "@/lib/library/search";
import { formatLabels, platformLabels, statusLabels, toolStatusLabels, toolStatuses, topicLabels, type ToolStatus } from "@/lib/library/taxonomy";
import { cn } from "@/lib/utils";

const reasonLabels: Record<string, string> = {
  metadata_only: "只讀到頁面簡介，摘要可能不完整。",
  video_not_summarized: "影片內容不做摘要，之後可補上文字。",
  login_required: "這個平台要登入才看得到，之後可補上文字。",
  x_unreadable: "讀不到這則 X 貼文（可能是不公開、帳號停用或不是單則貼文），之後可補上文字。",
  not_found: "原文已不存在。",
  blocked_host: "這個網址無法讀取。",
  no_readable_text: "頁面沒有可讀的文字，之後可補上文字。",
  http_error: "網站拒絕讀取，之後可補上文字。",
  not_html: "不是網頁（可能是檔案），之後可補上文字。",
  network_error: "連線失敗，之後可補上文字。",
  max_attempts: "多次整理失敗。",
  login_wall: "Threads 要求登入才看得到，請貼上內容。",
  render_failed: "讀取器多次讀取失敗，請貼上內容。",
  render_error: "讀取器暫時讀不到，稍後會再試。",
  pasted_text: "已收到你貼的內容，幾分鐘內會整理好。",
  pasted_text_expired: "貼上的內容逾 24 小時未整理，請再貼一次。",
};

const MAX_PASTE_CHARS = 20_000;

const dateFormat = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric" });

/** `verdict`: the research conclusion for a researched tool (tool_research), linking to its research page. */
export function LibraryCard({ item, verdict }: { item: LibraryItem; verdict?: string }) {
  const [readAt, setReadAt] = useState(item.readAt);
  const [archived, setArchived] = useState(item.isArchived);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState(item.status);
  const [statusReason, setStatusReason] = useState(item.statusReason);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [isTool, setIsTool] = useState(item.isTool);
  const [toolStatus, setToolStatus] = useState(item.toolStatus);
  const isReady = status === "ready";
  const reason = statusReason ? reasonLabels[statusReason] : null;
  const canPaste = (status === "needs_content" || status === "needs_render") && statusReason !== "pasted_text";
  const hasDetails = item.keyPoints.length > 0 || item.commentHighlights.length > 0;

  /** Opening the original or the key points both count as reading the card. */
  function markRead() {
    if (readAt) return;
    setReadAt(new Date().toISOString());
    startTransition(async () => {
      const result = await markLibraryItemRead(item.id);
      if (!result.ok) setMessage(result.message ?? "無法標記已讀。");
    });
  }

  function onSubmitPaste() {
    const text = pasteText.trim();
    if (!text) return;
    setMessage(null);
    startTransition(async () => {
      const result = await submitLibraryText(item.id, text);
      if (!result.ok) {
        setMessage(result.message ?? "無法儲存。");
        return;
      }
      setStatus("needs_render");
      setStatusReason("pasted_text");
      setPasteOpen(false);
      setPasteText("");
    });
  }

  function onToolStatus(next: ToolStatus) {
    if (next === toolStatus) return;
    const previous = toolStatus;
    setToolStatus(next);
    startTransition(async () => {
      const result = await setLibraryToolStatus(item.id, next);
      if (!result.ok) {
        setToolStatus(previous);
        setMessage(result.message ?? "無法儲存。");
      }
    });
  }

  function onUnmarkTool() {
    setIsTool(false);
    startTransition(async () => {
      const result = await unmarkLibraryTool(item.id);
      if (!result.ok) {
        setIsTool(true);
        setMessage(result.message ?? "無法儲存。");
      }
    });
  }

  function onToggleArchive() {
    const next = !archived;
    setArchived(next);
    startTransition(async () => {
      const result = await setLibraryItemArchived(item.id, next);
      if (!result.ok) {
        setArchived(!next);
        setMessage(result.message ?? "無法儲存。");
      }
    });
  }

  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-2xl border bg-[var(--surface)] px-4 pt-4 pb-2 [overflow-wrap:anywhere] sm:px-5 sm:pb-3",
        "border-[var(--line)]",
        // Not dimmed while its key points are open: they are being read.
        (readAt && !expanded) || archived ? "opacity-70" : null,
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
        {item.topic ? (
          <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[var(--accent)]">{topicLabels[item.topic]}</span>
        ) : null}
        {item.format ? (
          <span className="rounded-full border border-[var(--line)] px-2.5 py-1 text-[var(--muted)]">{formatLabels[item.format]}</span>
        ) : null}
        {!isReady ? (
          <span className="rounded-full border border-[var(--line-strong)] px-2.5 py-1 text-[var(--ink-soft)]">{statusLabels[status]}</span>
        ) : null}
      </div>

      <h3 className="font-serif text-[19px] leading-[1.42] font-bold text-[var(--ink)]">
        <a href={item.url} target="_blank" rel="noreferrer" onClick={markRead} className="decoration-[var(--line-strong)] underline-offset-4 hover:underline">
          {item.title ?? item.url}
        </a>
      </h3>

      {item.whySaved ? <p className="text-[15px] leading-[1.6] font-medium text-[var(--ink)]">{item.whySaved}</p> : null}
      {item.summary ? <p className="text-[15px] leading-[1.7] text-[var(--ink-soft)]">{item.summary}</p> : null}
      {reason ? <p className="text-[13px] text-[var(--muted)]">{reason}</p> : null}
      {isTool ? (
        <div className="rounded-xl border border-[var(--line)] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-[var(--ink)]">工具：{item.toolName}</p>
            <button
              type="button"
              onClick={onUnmarkTool}
              disabled={isPending}
              className="inline-flex min-h-11 items-center px-1 text-[13px] text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-45"
            >
              不是工具
            </button>
          </div>
          {verdict ? (
            <p className="mt-1 text-[14px] leading-[1.6] text-[var(--ink-soft)]">
              <span className="font-semibold text-[var(--ink)]">研究結論：</span>
              {verdict}
            </p>
          ) : null}
          <Link
            href={`/tools/${item.id}`}
            className="-ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-[var(--accent)] hover:underline"
          >
            {verdict ? "看研究全文" : "工具頁"}
            <ArrowRight aria-hidden="true" size={15} />
          </Link>
          <div role="group" aria-label="工具狀態" className="mt-1 flex flex-wrap gap-1.5">
            {toolStatuses.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={toolStatus === status}
                onClick={() => onToolStatus(status)}
                disabled={isPending}
                className={cn(
                  "min-h-11 rounded-full border px-3 text-[13px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] disabled:opacity-45",
                  toolStatus === status
                    ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--on-ink)]"
                    : "border-[var(--line-strong)] text-[var(--ink-soft)] hover:border-[var(--ink)]",
                )}
              >
                {toolStatusLabels[status]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {item.userNote ? <p className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-[14px] leading-[1.6] text-[var(--ink-soft)]">我的筆記：{item.userNote}</p> : null}

      {canPaste ? (
        <div>
          <button
            type="button"
            aria-expanded={pasteOpen}
            onClick={() => setPasteOpen((value) => !value)}
            className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-[var(--accent)]"
          >
            <ClipboardPaste aria-hidden="true" size={15} />
            {pasteOpen ? "取消" : "貼上內容"}
          </button>
          {pasteOpen ? (
            <div className="mt-1 space-y-2">
              <label className="block text-[13px] font-medium text-[var(--ink-soft)]">
                把原文（或你想留下的段落、留言）貼在這裡，AI 會用它整理卡片。
                <textarea
                  value={pasteText}
                  onChange={(event) => setPasteText(event.target.value)}
                  maxLength={MAX_PASTE_CHARS}
                  rows={6}
                  className="mt-1.5 block min-h-32 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 text-base leading-[1.6] font-normal text-[var(--ink)] sm:text-[15px]"
                />
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onSubmitPaste}
                  disabled={isPending || !pasteText.trim()}
                  className="h-11 rounded-full bg-[var(--ink)] px-5 text-sm font-medium text-[var(--on-ink)] disabled:opacity-45"
                >
                  送出整理
                </button>
                <span className="text-xs text-[var(--muted)] tabular-nums">
                  {pasteText.length.toLocaleString("en-US")} / {MAX_PASTE_CHARS.toLocaleString("en-US")}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {hasDetails ? (
        <div>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
              setExpanded(!expanded);
              if (!expanded) markRead();
            }}
            className="-ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-[var(--accent)]"
          >
            {expanded ? "收合重點" : "看重點"}
            <ChevronDown aria-hidden="true" size={15} className={cn("transition-transform", expanded && "rotate-180")} />
          </button>
          {expanded ? (
            <div className="mt-1 space-y-4 text-[15px] leading-[1.7] text-[var(--ink-soft)]">
              {item.keyPoints.length > 0 ? (
                <div>
                  <p className="text-xs font-semibold tracking-[0.08em] text-[var(--muted)]">重點</p>
                  <ul className="mt-1 list-disc space-y-1.5 pl-5">
                    {item.keyPoints.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                </div>
              ) : null}
              {item.commentHighlights.length > 0 ? (
                <div className="border-l-2 border-[var(--line-strong)] pl-3">
                  <p className="text-xs font-semibold tracking-[0.08em] text-[var(--muted)]">留言精華</p>
                  <ul className="mt-1 list-disc space-y-1.5 pl-5">
                    {item.commentHighlights.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="text-[13px] text-[var(--muted)]">
        {[platformLabels[item.platform], item.author, item.postedAt ? `發文 ${dateFormat.format(new Date(item.postedAt))}` : null, `收藏 ${dateFormat.format(new Date(item.createdAt))}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {item.tags.length > 0 ? (
        <ul aria-label="標籤" className="flex flex-wrap gap-1.5">
          {item.tags.map((tag) => (
            <li key={tag} className="max-w-full rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 text-[12px] text-[var(--ink-soft)]">#{tag}</li>
          ))}
        </ul>
      ) : null}

      <div className="mt-auto flex items-center gap-1 border-t border-[var(--line)] pt-3">
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          onClick={markRead}
          className={cn(buttonVariants({ variant: "primary", size: "sm" }), "mr-auto h-11 px-5")}
        >
          查看原文
          <ArrowUpRight aria-hidden="true" size={15} />
        </a>
        <button
          type="button"
          onClick={onToggleArchive}
          disabled={isPending}
          aria-label={archived ? "移出封存" : "封存"}
          title={archived ? "移出封存" : "封存"}
          className="grid size-11 place-items-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] disabled:opacity-45"
        >
          {archived ? <ArchiveRestore aria-hidden="true" size={18} /> : <Archive aria-hidden="true" size={18} />}
        </button>
      </div>
      {message ? <p role="status" className="text-[13px] text-[var(--danger)]">{message}</p> : null}
    </article>
  );
}
