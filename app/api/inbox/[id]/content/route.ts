import { NextResponse } from "next/server";

import { requestCollectInBackground } from "@/lib/library/dispatch";
import { MAX_CONTENT_BODY_BYTES, applyReaderContent, authorizeReader } from "@/lib/library/reader";
import { createReaderStore } from "@/lib/library/reader-store";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Render reader: the visible text of one page, or why it could not be read.
 * The text is never logged; it is stored transiently in raw_text until the
 * collect job summarizes it (or 24 hours pass).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeReader(request.headers.get("authorization"), {
    READER_TOKEN: process.env.READER_TOKEN,
    INBOX_TOKEN: process.env.INBOX_TOKEN,
  });
  if (auth === "not_configured") return json({ error: "reader not configured" }, 503);
  if (auth === "unauthorized") return json({ error: "unauthorized" }, 401);

  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_CONTENT_BODY_BYTES) return json({ error: "too large" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  try {
    const { id } = await params;
    const result = await applyReaderContent(createReaderStore(createAdminClient()), id, body);
    if (result.kind === "invalid") return json({ error: `invalid ${result.reason}` }, 400);
    if (result.kind === "ignored") return json({ ignored: true }, 200);
    if (result.queuedForSummary) requestCollectInBackground();
    return json({ ok: true, outcome: result.outcome }, 200);
  } catch (error) {
    console.error("Reader content failed", { error: error instanceof Error ? error.message : String(error) });
    return json({ error: "unavailable" }, 500);
  }
}

function json(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
