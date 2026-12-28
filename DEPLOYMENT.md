# Personal Feed Deployment

Everything runs on free tiers with **no payment method attached anywhere**. If a free quota runs out, the affected job fails for that run; nothing can be billed.

| Piece | Service | Free-tier notes |
| --- | --- | --- |
| Web App | Cloudflare Workers (via OpenNext) | ~10 ms CPU per request, 3 MiB gzipped bundle (currently ~1.6 MiB) |
| Database + Auth | Supabase Free | 500 MB; pauses after 7 idle days (scheduled jobs prevent this) |
| AI | Google AI Studio (Gemini API) | Small daily request quota; check it at aistudio.google.com/rate-limit |
| Scheduled jobs | GitHub Actions | Unlimited minutes for public repositories |
| Notification (optional) | LINE Messaging API | Free plan has a monthly message allowance; one push per day fits |

## 1. Supabase

1. Create a project at supabase.com (no card needed). Keep the project reference.
2. Link and push the migrations:

   ```powershell
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

   `202610220002_explicit_api_grants.sql` adds the table grants that projects created after 2026-05-30 no longer receive by default.
3. From **Project Settings → API**, copy the project URL, the anon/publishable key, and the service-role key. The service-role key is server-only.
4. For personal actions (Save, Read Later, History): create the one allowed user under **Authentication → Users**, disable public signups, and add `https://YOUR_DOMAIN/auth/callback` to the redirect allowlist.

## 2. Gemini API key

1. Open aistudio.google.com and create an API key. **Do not** set up billing on the Google Cloud project it creates.
2. Open aistudio.google.com/rate-limit to see this project's real free-tier limits. Each ingestion run uses roughly 5–15 requests. Quotas are per model, so use Flash Lite models (500 requests/day each on the free tier as of 2026-10) and avoid Flash models (20/day).

## 3. GitHub Actions (scheduled jobs)

In the repository: **Settings → Secrets and variables → Actions**.

Secrets:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key |
| `GEMINI_API_KEY` | Google AI Studio key |
| `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_TARGET_USER_ID` | Optional |

Variables (optional; defaults shown in `.github/workflows/jobs.yml`): `GEMINI_MODEL_FAST`, `GEMINI_MODEL_QUALITY`, `GEMINI_MIN_INTERVAL_MS`, `APP_URL`.

Then run **Actions → Scheduled jobs → Run workflow** with `ingest` once to fill the feed.

### Scheduler (Cloudflare Worker)

GitHub's own `schedule` events proved unreliable (delayed by hours or skipped), so `scheduler/` is a tiny Worker whose hourly Cron Trigger (`23 * * * *`) calls the workflow's `workflow_dispatch`: ingestion every even UTC hour, the Daily Digest at 22:23 Taipei right after that hour's ingest, and the weekly review on Sundays at 21:23.

1. Create a fine-grained GitHub token at github.com/settings/personal-access-tokens/new: only this repository, **Actions: Read and write**.
2. Deploy and store the token:

   ```powershell
   npx wrangler deploy --config scheduler/wrangler.jsonc
   npx wrangler secret put GITHUB_TOKEN --config scheduler/wrangler.jsonc
   ```

The Worker has no public route (`workers_dev: false`). The web app reaches it only through the `SCHEDULER` service binding (`wrangler.jsonc`) to start the collection library's `collect` job; its `fetch` handler refuses every other job. Redeploy the scheduler whenever `scheduler/src/` changes — `deploy.yml` only deploys the web app. Its logs (Cloudflare dashboard → Workers → personal-feed-scheduler → Logs) show each dispatch.

## 4. Cloudflare Workers (web app)

**Domain move (2026-12-12):** the main host is now `feed.shuns.fyi` (`APP_URL`, Supabase site URL, GitHub variable `APP_URL`). `feed.shuns.site` was dropped from `wrangler.jsonc` and `supabase/config.toml` on 2026-12-28, ahead of shuns.site lapsing on 2027-01-07; its Cloudflare Bulk Redirect list `shuns_site_to_fyi` can be deleted once the domain is gone. The Supabase change was pushed with `npx supabase config push` on 2026-12-12. The ai-brain markers `<!-- feed.shuns.site:start/end -->` are identifiers other agents rely on and stay as they are.

**Current production setup (2026-10-23):** Worker `personal-feed` on the custom domain `feed.shuns.fyi` (declared in `wrangler.jsonc`; the portfolio site is a separate repo, `jason125457/shuns-site`), deployed with wrangler from a local checkout. Worker secrets: `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_EMAIL`. Supabase Auth `site_url`, redirect URLs, the 6-digit `otp_length`, and the magic-link email template (`supabase/templates/magic-link.html`, link plus code) are managed in `supabase/config.toml` (`npx supabase config push`).

**Automatic deploys:** `.github/workflows/deploy.yml` runs lint, typecheck, and tests, then builds and deploys on every push to `main`. It needs the repository secret `CLOUDFLARE_API_TOKEN` (created from the "Edit Cloudflare Workers" token template, scoped to this account; it must include the `shuns.fyi` zone) and the variable `CLOUDFLARE_ACCOUNT_ID`.

To redeploy manually from a local checkout instead, build with only the public Supabase values in the environment, so no server secret from `.env.local` can be bundled:

```powershell
npx wrangler login
npm run deploy
```


Use **Workers & Pages → Create → Import a repository** and pick this GitHub repository (Workers Builds). Settings:

- Build command: `npx opennextjs-cloudflare build`
- Deploy command: `npx opennextjs-cloudflare deploy`
- Build variables (inlined into the browser bundle at build time): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`

After the first deploy, open the Worker's **Settings → Variables and Secrets** and add the runtime values:

| Name | Type |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Text |
| `APP_URL` | Text, e.g. `https://feed.example.com` |
| `ALLOWED_EMAIL` | Text |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret |
| `INBOX_TOKEN` | Secret (collection library, see §5) |
| `READER_TOKEN` | Secret (Threads reader, see §5; not the same value as `INBOX_TOKEN`) |

Then **Settings → Domains & Routes → Add → Custom domain** with a hostname on your Cloudflare-managed domain.

To deploy from your own machine instead: `npx wrangler login`, then `npm run deploy` (needs `.env.local` with the `NEXT_PUBLIC_*` values for the build).

## Notes from ai-brain (2026-12-10)

**Before merging**, apply the migration: `npx supabase db push` (adds `brain_notes`). Otherwise `/notes` and 今天 fail until it exists. Nothing else to set up: the `collect` job already checks out ai-brain with `AI_BRAIN_TOKEN`, and the scheduler already dispatches it every even hour.

## Tool research and 要裝 (2026-12-11)

**Before merging**, apply the migration: `npx supabase db push` (adds `tool_research` and the `to_install` tool status). Otherwise the tools pages and 今天 fail until it exists. The sync runs in the existing `collect` job; nothing else to set up.

## Tool batches and auto-close (2026-12-22)

**Before merging**, apply the migration: `npx supabase db push` (adds `tool_status_at`, `tool_offered_at` and `tool_status_note`). Otherwise the library, tools and 今天 pages fail until it exists. The rules run in the existing `collect` job; nothing else to set up.

## 5. Collection library (iPhone Shortcut)

One-time setup. Order matters, because `deploy.yml` deploys `main` as soon as it is merged:

1. **Before merging**, apply the migration: `npx supabase db push` (only adds `collection_items`; the current site ignores it). Otherwise `/library` fails until it exists.
2. **Before or after merging**, create a long random token on your own machine and store it as a Worker secret (wrangler prompts for the value, so it never appears in a file or chat). Until it is set, `/api/inbox` answers 503.

   ```powershell
   npx wrangler secret put INBOX_TOKEN
   ```

   Optional: `INBOX_DAILY_LIMIT` as a Text variable (default 60).
3. Merge: `deploy.yml` deploys the web app.
4. **After merging**, redeploy the scheduler from `main`: `npx wrangler deploy --config scheduler/wrangler.jsonc`. Not earlier: the new scheduler dispatches `job: collect`, which only exists in `main`'s `jobs.yml` after the merge. Until then the web app's immediate dispatch gets a 404 from the old scheduler and the link simply waits.

The Shortcut (Shortcuts app on iPhone):

1. New shortcut named 「存到收藏庫」. In its details, turn on **Show in Share Sheet** and accept **URLs** and **Text**.
2. Add **Get Contents of URL**: URL `https://feed.shuns.fyi/api/inbox`, Method **POST**, Header `Authorization` = `Bearer ` followed by your token, Request Body **JSON** with key `url` = **Shortcut Input**. (Text input works too: the server finds the link inside it.)
3. Add **Get Dictionary Value** `message` from the result, then **Show Notification** with it (「已存到收藏庫」 or 「已經收藏過了」).
4. Test: share a blog post from Safari. `/library` shows it as 整理中 right away and as a card about 3–4 minutes later (the `collect` run waits ~90 s to batch shares). Share it again: no duplicate. A Threads link stays 等待讀取 until the reader exists.

Rotating the token: run `wrangler secret put INBOX_TOKEN` again and paste the new value into the Shortcut.

### Threads render reader (P2)

Since 2026-12-15 the reader is Muse (a cloud agent, every two hours); the Debian `threads-reader` is retired. How it runs, how to stop it and how to go back are in the private ai-brain repo, `projects/feed-reader-brief.md`. It only calls out to `GET /api/inbox/pending` and `POST /api/inbox/:id/content`.

1. Create another long random token, **different from `INBOX_TOKEN`** (the endpoints answer 503 when they match or when it is missing), and store it yourself:

   ```powershell
   npx wrangler secret put READER_TOKEN
   ```

2. Put the same value in Muse's secure connection for the reader yourself. Never paste it into a chat or a file.
3. Check: a Threads link shared from the phone becomes a card with comment highlights a few minutes after the reader's next run.

## 6. Verify

1. `/` opens without signing in and shows stories after the first ingestion run.
2. `/digest` opens without signing in.
3. `/saved` redirects anonymous visitors to `/login`.
4. A Magic Link for `ALLOWED_EMAIL` unlocks Save, Read Later, History, and Not Interested.
5. The Actions run log shows per-source counts; failed sources are listed without failing the whole run.

LINE is optional. Without it the digest is still created and the job succeeds with `lineSkipped: "not_configured"`.
To check the secrets without waiting for 22:00, run the `Scheduled jobs` workflow with job `line`: it resends the latest digest's message.
Job `line-menu` puts the picture menu in the chat; run it once, and again after changing `assets/line/menu.png`. `LINE_CHORDS_URL` (optional) is where its 和弦 button goes.
