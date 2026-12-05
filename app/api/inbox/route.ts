import { NextResponse } from "next/server";

import { addToInbox, bearerToken, dailyLimitFrom, tokensMatch } from "@/lib/library/inbox";
import { createInboxStore, findOwnerProfileId } from "@/lib/library/inbox-store";
import { requestCollectInBackground } from "@/lib/library/dispatch";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_192;

const invalidMessages: Record<string, string> = {
  body: "請送出 JSON：{\"url\": \"https://…\"}",
  missing: "找不到網址。",
  too_long: "網址太長。",
  invalid: "網址格式不正確。",
  unsupported_protocol: "只接受 http／https 網址。",
  blocked_host: "不接受本機或內部網路的網址。",
};

/**
 * iPhone Shortcut endpoint: saves a shared link to the private collection
 * library. Authenticated with `Authorization: Bearer <INBOX_TOKEN>`; answers
 * quickly and leaves reading and summarizing to the `collect` job.
 */
export async function POST(request: Request) {
  const expectedToken = process.env.INBOX_TOKEN;
  if (!expectedToken) return json({ error: "收藏庫尚未設定。" }, 503);

  if (!(await tokensMatch(bearerToken(request.headers.get("authorization")), expectedToken))) {
    return json({ error: "未授權。" }, 401);
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "內容太大。" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: invalidMessages.body }, 400);
  }

  try {
    const admin = createAdminClient();
    const profileId = await findOwnerProfileId(admin, process.env.ALLOWED_EMAIL);
    if (!profileId) return json({ error: "找不到使用者，請先登入網站一次。" }, 503);

    const result = await addToInbox(body, {
      store: createInboxStore(admin),
      profileId,
      dailyLimit: dailyLimitFrom(process.env.INBOX_DAILY_LIMIT),
    });

    switch (result.kind) {
      case "invalid":
        return json({ error: invalidMessages[result.reason] ?? "無效的請求。" }, 400);
      case "limit":
        return json({ error: "今天已達收藏上限。" }, 429);
      case "duplicate":
        return json({ id: result.item.id, status: result.item.status, duplicate: true, message: "已經收藏過了" }, 200);
      case "created":
        if (result.item.status === "queued") requestCollectInBackground();
        return json({ id: result.item.id, status: result.item.status, duplicate: false, message: "已存到收藏庫" }, 201);
    }
  } catch (error) {
    console.error("Inbox save failed", { error: error instanceof Error ? error.message : String(error) });
    return json({ error: "暫時無法儲存，請稍後再試。" }, 500);
  }
}

function json(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
