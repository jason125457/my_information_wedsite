import { NextResponse } from "next/server";

import { authorizeReader, parsePendingLimit } from "@/lib/library/reader";
import { createReaderStore } from "@/lib/library/reader-store";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Render reader: links waiting for a browser (Threads, Facebook, Instagram in
 * needs_render without text yet). Returns only id and url.
 */
export async function GET(request: Request) {
  const auth = await authorizeReader(request.headers.get("authorization"), {
    READER_TOKEN: process.env.READER_TOKEN,
    INBOX_TOKEN: process.env.INBOX_TOKEN,
  });
  if (auth === "not_configured") return json({ error: "reader not configured" }, 503);
  if (auth === "unauthorized") return json({ error: "unauthorized" }, 401);

  try {
    const limit = parsePendingLimit(new URL(request.url).searchParams.get("limit"));
    const items = await createReaderStore(createAdminClient()).listPending(limit);
    return json({ items }, 200);
  } catch (error) {
    console.error("Reader pending failed", { error: error instanceof Error ? error.message : String(error) });
    return json({ error: "unavailable" }, 500);
  }
}

function json(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
