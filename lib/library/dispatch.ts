import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

interface ServiceBinding {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

/**
 * Asks the personal-feed-scheduler Worker (through the SCHEDULER service
 * binding, see wrangler.jsonc) to start the `collect` job. The GitHub token
 * stays in the scheduler; this app holds none. Runs after the response with
 * waitUntil, and a failure only delays the summary until the next scheduled
 * collect run.
 */
export function requestCollectInBackground() {
  let context: ReturnType<typeof getCloudflareContext>;
  try {
    context = getCloudflareContext();
  } catch {
    console.info("Collect dispatch skipped: no Cloudflare context (local development).");
    return;
  }

  const scheduler = (context.env as unknown as { SCHEDULER?: ServiceBinding }).SCHEDULER;
  if (!scheduler) {
    console.warn("Collect dispatch skipped: the SCHEDULER service binding is not configured.");
    return;
  }

  const ctx = context.ctx as { waitUntil(promise: Promise<unknown>): void };
  ctx.waitUntil(
    scheduler
      .fetch("https://scheduler.internal/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job: "collect" }),
      })
      .then((response) => {
        if (!response.ok) console.error("Collect dispatch failed", { status: response.status });
      })
      .catch((error: unknown) => {
        console.error("Collect dispatch failed", { error: error instanceof Error ? error.message : String(error) });
      }),
  );
}
