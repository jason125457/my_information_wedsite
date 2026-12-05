/**
 * personal-feed-scheduler: a tiny Cloudflare Worker whose hourly Cron Trigger
 * starts the GitHub Actions jobs on time. GitHub's own `schedule` events were
 * delayed by hours or skipped; Cloudflare cron fires reliably on the free plan.
 * The work itself still runs in GitHub Actions (.github/workflows/jobs.yml).
 */
import { dispatchJob, jobsFor, requestableJobs, type Job } from "./schedule";

interface Env {
  /** Fine-grained GitHub token: this repository only, Actions read & write. */
  GITHUB_TOKEN: string;
  GITHUB_REPOSITORY: string;
}

interface ScheduledController {
  scheduledTime: number;
  cron: string;
}

function targetFor(env: Env) {
  return { token: env.GITHUB_TOKEN, repository: env.GITHUB_REPOSITORY, workflow: "jobs.yml", ref: "main" };
}

const scheduler = {
  async scheduled(controller: ScheduledController, env: Env) {
    const jobs = jobsFor(new Date(controller.scheduledTime));
    const target = targetFor(env);
    const failures: string[] = [];
    for (const job of jobs) {
      // Sequential, so ingest is queued before the digest that depends on it.
      // One failed dispatch (for example `collect`) must not stop the others.
      try {
        await dispatchJob(target, job);
        console.log(`Dispatched ${job}`);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (failures.length > 0) throw new Error(failures.join("; "));
  },

  /**
   * Reached only through the web app's SCHEDULER service binding: this Worker
   * has no route and workers_dev is off, so it has no public URL. Even so it
   * starts nothing but the jobs in `requestableJobs`.
   */
  async fetch(request: Request, env: Env) {
    return handleDispatchRequest(request, (job) => dispatchJob(targetFor(env), job));
  },
};

export default scheduler;

export async function handleDispatchRequest(request: Request, dispatch: (job: Job) => Promise<void>) {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/dispatch") {
    return new Response("Not found", { status: 404 });
  }
  let job: unknown;
  try {
    job = ((await request.json()) as { job?: unknown }).job;
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (typeof job !== "string" || !requestableJobs.includes(job as Job)) {
    return new Response("Forbidden job", { status: 403 });
  }
  try {
    await dispatch(job as Job);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return new Response("Dispatch failed", { status: 502 });
  }
  console.log(`Dispatched ${job} on request`);
  return new Response(null, { status: 202 });
}
