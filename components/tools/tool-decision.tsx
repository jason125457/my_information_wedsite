"use client";

import { useState, useTransition } from "react";

import { setLibraryToolStatus } from "@/app/actions/library";
import { toolStatusLabels, type ToolStatus } from "@/lib/library/taxonomy";
import { cn } from "@/lib/utils";

/**
 * The decisions that move a tool along 未看 → 想試 → 要裝 → 已安裝; the full status list stays on the /tools card.
 * 已安裝 is offered early too, for tools already installed some other way, so they leave 今天.
 */
const nextSteps: Record<ToolStatus, ToolStatus[]> = {
  unseen: ["want_to_try", "not_needed", "installed"],
  want_to_try: ["to_install", "not_needed", "installed"],
  to_install: ["installed", "not_needed"],
  installed: ["tried_bad"],
  not_needed: ["want_to_try"],
  tried_bad: ["want_to_try"],
};

const hints: Partial<Record<ToolStatus, string>> = {
  unseen: "按想試，Librarian 當晚會研究它。",
  want_to_try: "還沒研究完。Librarian 每晚研究，研究完會出現在這頁。",
  to_install: "幾分鐘後同步到 ai-brain。開 Claude Code 說「裝要裝的工具」，先掃描、你同意才裝；裝好再回來按已安裝。",
};

export function ToolDecision({ itemId, status: initial, researched }: { itemId: string; status: ToolStatus; researched: boolean }) {
  const [status, setStatus] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const hint = status === "want_to_try" && researched ? "研究完了，要裝嗎？" : hints[status];

  function choose(next: ToolStatus) {
    const previous = status;
    setStatus(next);
    setMessage(null);
    startTransition(async () => {
      const result = await setLibraryToolStatus(itemId, next);
      if (!result.ok) {
        setStatus(previous);
        setMessage(result.message ?? "無法儲存。");
      }
    });
  }

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-4 sm:px-5">
      <p className="text-sm text-[var(--muted)]">
        目前狀態：<span className="font-semibold text-[var(--ink)]">{toolStatusLabels[status]}</span>
      </p>
      {hint ? <p className="mt-1 text-[15px] text-[var(--ink-soft)]">{hint}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {nextSteps[status].map((next, index) => (
          <button
            key={next}
            type="button"
            onClick={() => choose(next)}
            disabled={isPending}
            className={cn(
              "h-11 rounded-full px-5 text-sm font-medium transition-transform active:scale-[0.97] disabled:opacity-45",
              index === 0 ? "bg-[var(--ink)] text-[var(--on-ink)]" : "border border-[var(--line-strong)] text-[var(--ink-soft)] hover:border-[var(--ink)]",
            )}
          >
            {toolStatusLabels[next]}
          </button>
        ))}
      </div>
      {message ? <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{message}</p> : null}
    </div>
  );
}
