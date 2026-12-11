import { notFound } from "next/navigation";

import { ToolDetail } from "@/components/tools/tool-detail";
import { requireAuthenticatedUser } from "@/lib/auth/require-user";
import { loadLibraryItem, loadToolResearch } from "@/lib/library/load";

export const dynamic = "force-dynamic";

export const metadata = { title: "工具 · Personal Feed" };

/** A tool's research note (synced from ai-brain) and its 要裝／不需要 decision. */
export default async function ToolPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, user } = await requireAuthenticatedUser();
  const [item, research] = await Promise.all([loadLibraryItem(supabase, id), loadToolResearch(supabase, id)]);
  if (!item?.isTool) notFound();

  return <ToolDetail email={user.email} item={item} research={research} />;
}
