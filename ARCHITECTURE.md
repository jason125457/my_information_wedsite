# Personal Feed — Architecture

> Status: MVP draft
> Last updated: 2026-12-04
> Product requirements: [PRODUCT.md](./PRODUCT.md)

## 1. Architecture Goals

MVP 優先考慮單人使用、低維護、低成本、容易部署、來源可擴充、AI 模型可替換，以及避免過度工程化。

```text
Internet Sources
  → Collectors
  → Normalize / Deterministic Prefilter
  → AI Classify / Rank / Deduplicate / Summarize
  → Supabase PostgreSQL
  → Next.js Web App
  → Daily Digest / Weekly Review
  → LINE Notification
```

## 2. Technology Stack

### Application

- Next.js、TypeScript、App Router
- Tailwind CSS、shadcn/ui
- Server Actions 優先處理 UI mutations
- Route Handlers 處理外部整合（Auth callback 等）
- 排程工作（ingestion、Daily Digest）以 `scripts/*.ts` 在 GitHub Actions 執行，不經 HTTP endpoint

MVP 不建立獨立 backend service。

### Data and Authentication

- Supabase PostgreSQL
- Supabase Auth Magic Link
- 僅允許 `ALLOWED_EMAIL`
- 禁止公開註冊
- 使用 Row Level Security（RLS）保護使用者資料

公開頁面採 anonymous read-only：Feed 與 Daily Digest 可由 anon role 讀取必要的 global content tables。Profiles、topic preferences、story state 與 job logs 不公開；Save、Read Later、History 與 Feedback 仍要求指定使用者登入。

### Hosting and Scheduling

> 2026-10-22 決策：整個專案必須維持「完全免費、不綁信用卡」。因此：
> - Web App 部署於 Cloudflare Workers（透過 `@opennextjs/cloudflare`），使用使用者在 Cloudflare 上的自有網域。不設定 R2 incremental cache，因為 R2 需要付款方式；所有頁面皆為動態渲染。
> - Session refresh 使用 edge `middleware.ts`（而非 Next 16 的 Node.js `proxy.ts`），因為 OpenNext 對 Node.js middleware 的支援仍屬實驗性。
> - 排程改由 GitHub Actions（`.github/workflows/jobs.yml`）執行，原因：Vercel Hobby 的 cron 每天只能執行一次，且 Cloudflare Workers 免費版每次請求的 CPU 時間太短，無法跑 AI pipeline。公開 repo 的 Actions 不限分鐘數，定期寫入也能避免 Supabase 免費專案因 7 天無活動被暫停。

- Cloudflare Workers 部署 Next.js
- 排程：Cloudflare Worker `personal-feed-scheduler`（`scheduler/`）以每小時一次的 Cron Trigger 呼叫 GitHub `workflow_dispatch`，實際工作在 GitHub Actions 執行。2026-10-23 決策：GitHub 自身的 `schedule` 事件實測延遲數小時或直接跳過，改由 Cloudflare 準時觸發（免費方案每帳號 5 個 cron，只用 1 個）
- Cron 一律以 UTC 設定；Asia/Taipei 22:00 對應 UTC 14:00

## 3. AI Layer

> 2026-10-22 決策：由 OpenAI 改為 Google Gemini API（Google AI Studio 免費金鑰），以維持零成本。Google Cloud 專案不得啟用 billing，額度用完時只會暫時失敗，不會產生費用。

使用 Gemini API（`@google/genai`）structured JSON output，模型名稱由環境變數提供，不在程式碼中寫死：

- `GEMINI_MODEL_FAST`：批次分類與初步評分
- `GEMINI_MODEL_QUALITY`：批次摘要、推薦原因、模糊事件去重

免費額度的每日請求數很少，因此：
- 分類一次送出最多 25 則、摘要一次 8 則（一個 batch 一次 request），結果以 `index` 對齊並逐筆 validation。
- `GeminiProvider` 將請求序列化並保持最小間隔（`GEMINI_MIN_INTERVAL_MS`），429 per-minute 依建議時間重試，per-day 額度用完立即停止該次 run 的後續 AI 呼叫。
- AI 處理失敗的 candidates 不寫入 `raw_items`，下一次 run 會重新嘗試。
- 每次 run 最多處理 150 則，以 round-robin 方式在各來源間分配，避免單一來源佔滿額度。
- 2026-10-23 決策（程式化評分）：實測時 AI 給分偏高（門檻 70 仍有約 2/3 通過），且前 120 則中 AI 主題佔 64 則。改為：
  - **程式計算**：`content_type`（來源設定）、`fact_status`（來源可靠度）、`freshness`（發布時間衰減）、`discussion_popularity`（Hacker News 分數／留言，無資料為中性 3）。見 `lib/pipeline/signals.ts`。
  - **AI 只判斷**：主題、`interest_relevance`、`information_value`、`importance`、`discovery_value`，並要求嚴格使用 1–5 全範圍。分類批次提高到 40 則。
  - **關鍵字預過濾**：促銷、贈獎、贊助內容在 AI 之前丟棄（`lib/pipeline/prefilter.ts`）。
  - **每輪配額**：每輪最多 10 則、每個主題最多 3 則、每個來源最多 2 則（`maxStories`／`maxPerTopic`／`maxPerSource`）；品質下限 `final_score >= 60`。超出配額的候選已評估、不再重試。（2026-11-15 已下修，見下方「每日產量與跨批次合併」。）
  - **中文標題檢查**：摘要標題不含中文字時，該則重新摘要一次；仍失敗則保留原結果。
  - **每日精選**：單一主題最多佔 25%。

### 每日產量與跨批次合併（2026-11-15 決策）

實測一天新增 91～120 則 Story（每輪上限 10 則 × 一天 12 輪），而 `final_score` 第 10／50／90 百分位為 74／88／100，`>= 60` 的門檻幾乎擋不掉任何東西：LLM 給的絕對分數沒有校準，不能拿來控制數量。另外事件去重只在同一輪內進行，同一事件會在不同輪各出一張卡。改為：

- **每輪上限**（`lib/pipeline/process.ts` 的 `DEFAULT_MAX_STORIES`／`DEFAULT_MAX_PER_TOPIC`／`DEFAULT_MAX_PER_SOURCE`，`ingest.ts` 明確傳入）：每輪最多 **3** 則新 Story、每個主題最多 **2** 則、每個來源最多 **1** 則。一天 12 輪的理論上限 36 則，扣掉空輪與跨批次合併，預期每天約 20～30 則。數量由這些相對上限（每輪取最好的幾則）控制；`minimumScore` 只保留為安全底線，不再當作數量控制。
- **跨批次合併**：`ingest.ts` 在呼叫 `processCandidates` 之前，載入近 72 小時建立的 Story 及其主要來源（`story_sources.is_primary = true` → `raw_items` 的原文標題、canonical URL、source／external id、發布時間）。Story 標題是中文、候選是原文，所以比對一律用主要來源的原文標題。這些 Story 以 `existingStories` 傳入，在排序後的分組迴圈中**先於本輪新群組**比對：`compareCandidates` 判定 exact／likely 就併入；ambiguous 且本輪還有名額、AI 額度未用完時，沿用 `decideDuplicate`（只有這種情況會多一次 Gemini 呼叫）。
- 既有 Story **不佔**本輪的 maxStories／maxPerTopic／maxPerSource 名額，也**不會**重新摘要或建立新 Story。併入結果以 `ProcessingResult.attachments`（`{ storyId, candidates }`）回傳，`ingest.ts` 只做兩件事：upsert `raw_items`，再 upsert `story_sources`（`is_primary = false`）。卡片上的來源數因此增加。
- 併入數量記在 job 統計：每個來源的 `attachedCount` 與 `totals.attached`，可在 `job_runs.metadata` 看到。載入既有 Story 失敗只會停用該輪的跨批次合併，不會讓 ingestion 失敗。
- 首頁（`lib/feed/front-page.ts`）改為**過去 24 小時依 `final_score` 排名的前 20 則**，單一主題最多 1/4（5 則）；24 小時內少於 12 則時，以歷來高分 Story 往後補足。

Discovery 搜尋結果必須保存 URL、Title、Source 與 citation metadata，UI 必須顯示清楚且可點擊的原始來源。

所有會影響資料庫狀態的 AI 輸出都必須使用 structured output，並通過 runtime schema validation。

## 4. Collector Contract

所有來源實作共同介面，並輸出相同的 normalized candidate：

```ts
interface Collector {
  readonly sourceType: SourceType;
  fetch(context: CollectorContext): Promise<CollectedItem[]>;
  normalize(item: CollectedItem): NormalizedCandidate | null;
}
```

每個 collector 必須可獨立測試。單一來源失敗時記錄錯誤並繼續處理，不得使整個 ingestion job 失敗。

## 5. Source Collectors

### RSS / Atom

來源由資料庫設定，不 hardcode。適用官方 Blog、科技媒體、音樂媒體、攝影 Blog 與新聞 RSS。

### Feed images

文章圖片取自來源 feed 自身提供的 `media:content`／`media:thumbnail`（含 YouTube 的 `media:group`）、圖片 `enclosure` 或內文第一張 `<img>`，存成 `stories.image_url`。只存網址，不下載或代理圖片。

### Hacker News

使用 Hacker News 官方 API，抓取 top、best、new stories，再依 AI、Technology、Security 與 Startup topic profile 預先過濾。

### Reddit

使用 Reddit 官方提供的公開 RSS feed（`/r/<sub>/<listing>/.rss`），不需 OAuth 應用程式。多個 subreddit 以 multireddit（`r/a+b+c`）合併為一次請求。實測從 GitHub Actions 每輪只有第一個 Reddit 請求會成功，之後回應 429，因此**每輪只抓一個 Reddit 來源**，依兩小時時段輪替。抓取失敗只影響該來源。MVP 保存標題、permalink、發布時間、必要短 excerpt 與 derived AI metadata，不長期保存大量全文或 comments。

> 2026-11-22：Reddit 自 2026-11-17 18:24 UTC 起不再對未登入的請求提供 RSS（CI 一律 404，家用網路也得到 403／404／429，`x-ratelimit-remaining: 0`）。依本文件不使用爬蟲繞過，也不建立 OAuth 應用程式，因此三個 Reddit 來源已以 migration `202611220001_disable_reddit_sources.sql` 停用（`is_active = false`，資料保留）。`reddit` collector 程式碼保留，Reddit 若恢復公開 feed，把來源重新啟用即可。

### YouTube

使用 YouTube 官方的頻道 uploads feed（`/feeds/videos.xml?channel_id=`），不需 YouTube Data API key。不依賴 undocumented scraping。

### News and Finance

依序偏好官方 RSS／publisher RSS、正式 API、允許存取的公開網頁抽取。MVP 不建立大型新聞爬蟲。

### 程式化探索（2026-10-23）

免費版 Gemini 額度不適合做網路搜尋，因此 Discovery 改用不需 AI 的來源，再走同一套評分流程：
- **Google 新聞搜尋 RSS**（`news.google.com/rss/search?q=...`）：以關鍵字訂閱，`when:Nd` 限定近期，`config.maxItems` 限制每輪數量。目前用於台灣攝影景點、銀河星空、季節賞景與 shoegaze／dream pop。連結為 Google 新聞轉址頁，標題含「 - 媒體名」後綴（摘要時會移除）。
- **Hacker News Show HN**（`list: showstories`）：使用者分享的新工具。
- YouTube 頻道 feed 自 2026-10 起間歇回應 404／500，KEXP 已停用，改用 Gorilla vs. Bear。

### 來源健康與 Discovery 標記（2026-11-15）

- `is_discovery` 只給「值得探索」的來源（Bandcamp Daily、Reddit 社群、Google 新聞地點搜尋、Gorilla vs. Bear、Show HN）；因為 discovery 來源會跳過 72 小時過期過濾，例行新聞 feed（Pitchfork News、Stereogum、PetaPixel、DPReview、Apple Newsroom）已改為 false。DPReview URL 改為 `https://www.dpreview.com/feed/`（舊網址 301 轉址）。2026-12-03 起 DPReview 停用：它對 GitHub Actions 的機房 IP 一律回 403（家用網路正常），不規避反爬蟲，攝影新聞由 PetaPixel 提供。
- `/settings/jobs` 的「來源健康警示」由最近 16 天 ingestion 的 `job_runs.metadata.sources` 計算（`lib/jobs/source-health.ts`，不新增資料表）：連續失敗 ≥ 3 次，或觀察滿 14 天仍無入選 story。`fetchedCount = 0` 且無 error 的執行（例如沒輪到的 Reddit 來源）視為略過，不算失敗也不算沒內容。
- 亂碼防護（`lib/pipeline/garbled.ts`）：以內建常用字表（Big5 一級字 + GB2312 一級字，約 6,700 字）計算字表外的 CJK 字元。標題（≥ 8 個中文字）出現 ≥ 1 個字表外字元，或摘要＋推薦理由字表外字元 ≥ 2 個且占 ≥ 3 %，即視為疑似亂碼，與「標題沒有中文」一起只重試一次（只重送這些 story，不增加其他 Gemini 呼叫）。重試後仍可疑就保留、`console.warn`，並把數量記在 `job_runs.metadata.suspectedGarbledCount`。
- Daily Digest 的 LINE 未設定視為略過：job 為 `succeeded`，`metadata` 記 `lineNotified: false`、`lineSkipped: "not_configured"`；LINE 已設定但推送失敗才是 `partial`。

### Gemini Google Search grounding（未來選項）

用於 Discovery，包括新 AI 工具、樂團、攝影景點、文章與潛在優質來源。

## 6. Article Extraction and Storage

RSS 只有摘要時，可對允許公開存取的文章頁面做 readable-content extraction，但不得繞過 paywall、登入、anti-bot 或網站限制。

完整文章只供暫時分析，預設不長期保存。資料庫主要保存 URL、metadata、短 excerpt、AI summary、citation metadata 與 ranking signals。

## 7. Feed Processing Pipeline

```text
Fetch
  → Normalize
  → URL / External ID Dedup
  → Deterministic Prefilter
  → AI Classification
  → Initial Ranking
  → Event Deduplication
  → Summary Generation
  → Persist Story
```

### Deterministic Prefilter

在 AI 前依發布時間、canonical URL、external ID、內容格式、基本 topic keyword、language 與最低 engagement 規則過濾，以控制成本。

### AI Classification

Structured output 最低欄位：

```json
{
  "topics": ["ai"],
  "interest_relevance": 5,
  "information_value": 4,
  "importance": 3,
  "freshness": 5,
  "discussion_popularity": 4,
  "discovery_value": 3,
  "content_type": "current"
}
```

### Ranking

基礎訊號包括 Interest Relevance、Information Value、Importance、Freshness、Discussion Popularity、Discovery Value、Topic Weight 與 Feedback Adjustment。

不同 topic 使用不同 weighting profile，且不要求每個 topic 每天都出現。

第一版先使用可重現的 deterministic ranking：六項 AI 訊號依 topic profile 做加權平均，Topic Weight 轉為 `0.8～1.2` 倍率，再套用有上下限的 rule-based feedback adjustment，最後分數限制在 `0～100`。此公式集中在單一 ranking module，未來可依實際使用資料調整。

### Feedback Adjustment

MVP 使用 rule-based feedback 加 LLM ranking。Save 增加相似內容權重；Not Interested 依 topic、content type、technical depth、source style 與 keywords 調整。不建立客製 ML recommender。

Feedback 只統計最近 90 天的互動（`story_state.updated_at`），以一次巢狀查詢取得 story 的 AI 主題（`stories.primary_topic_id`）與來源；排名時以候選項目的 AI 主要主題查詢，而非來源設定的主題。主題權重以資料庫（`topics.default_weight`、`topic_preferences`）為唯一來源，程式內僅保留中性預設值 3。

## 8. Event Deduplication

第一層使用 canonical URL、external ID 與 normalized title similarity。第二層只將模糊候選交給 reasoning model 判斷是否為同一事件。

第一層 title similarity 同時比較斷詞集合與 Unicode 字元 bigram，以涵蓋英文及中日文標題。只有落在模糊區間的候選使用 reasoning model，明確相同或明確不同者不產生 AI 成本。

相同事件建立一個 Story，透過 `story_sources` 關聯多個來源。主來源優先順序：Official → Original Reporting → Major Media → Community。提供明顯不同分析或新資訊的內容可獨立成 Story。

## 9. Summary Generation

每個 Story 產生繁體中文 title、3～5 句 summary、3～5 條 `key_points`（數字、人名、原因、影響等細節，讓使用者不必點開原文）與 1 句 `why_recommended`。摘要不得創造來源不存在的資訊，不得把 Reddit 推測寫成已確認事實，也不得隱藏來源性質。

**原文全文（2026-11-12 決策）**：RSS excerpt 通常只有一兩句，不足以寫出重點。因此在排名與上限篩選**之後**，只針對入選的 Story（每輪最多 3 則）以 `lib/article/extract.ts` 抓取原文頁面，擷取 `<article>`／`<main>` 內的段落（上限 6,000 字元）送進摘要請求，用完即丟、不寫入資料庫。抓不到（403、需要 JavaScript、付費牆、Google News 轉址、Reddit）就退回 feed excerpt，此時 AI 會寫較少重點而不是編造。不繞過付費牆或反爬蟲機制。

## 10. Core Database Schema

所有 schema 變更必須使用 `supabase/migrations/` 下的 migration。

### `profiles`

- `id uuid primary key`，對應 auth user
- `email text unique not null`
- `line_user_id text null`
- `created_at timestamptz not null`

### `topics`

- `id uuid primary key`
- `slug text unique not null`
- `name text not null`
- `default_weight smallint not null check (default_weight between 1 and 5)`

### `topic_preferences`

- `profile_id uuid references profiles`
- `topic_id uuid references topics`
- `weight smallint not null check (weight between 1 and 5)`
- primary key: `(profile_id, topic_id)`

### `sources`

- `id uuid primary key`
- `name text not null`
- `type text not null`
- `url text not null`
- `reliability_type text not null`
- `primary_topic_id uuid null references topics`
- `is_discovery boolean not null default false`
- `is_active boolean not null default true`
- `config jsonb not null default '{}'`
- `created_at timestamptz not null`

### `raw_items`

- `id uuid primary key`
- `source_id uuid references sources`
- `external_id text null`
- `url text not null`
- `canonical_url text not null`
- `title text not null`
- `excerpt text null`
- `published_at timestamptz null`
- `fetched_at timestamptz not null`
- `raw_metadata jsonb not null default '{}'`
- unique constraints for source/external ID and canonical URL where appropriate

### `stories`

- `id uuid primary key`
- `title text not null`
- `summary text not null`
- `key_points text[] not null default '{}'`
- `why_recommended text not null`
- `primary_topic_id uuid references topics`
- `content_type text check (content_type in ('current', 'discovery'))`
- six component scores plus `final_score`
- `primary_url text not null`
- `published_at timestamptz null`
- `created_at timestamptz not null`

### `story_sources`

- `story_id uuid references stories`
- `raw_item_id uuid references raw_items`
- `is_primary boolean not null default false`
- primary key: `(story_id, raw_item_id)`

### `story_state`

- `profile_id uuid references profiles`
- `story_id uuid references stories`
- `is_read`, `is_saved`, `is_read_later`, `is_not_interested` booleans
- `feedback_reason text null`
- `read_at`, `saved_at`, `updated_at` timestamptz
- primary key: `(profile_id, story_id)`

### Tags

- `tags(id, name)`
- `story_tags(story_id, tag_id)`

### Digests

- `digests(id, type, date, title, summary, created_at)` where type is `daily` or `weekly`
- `digest_stories(digest_id, story_id, position)`
- unique constraint on `(type, date)` for idempotency

### `collection_items`（私人收藏庫，2026-12-04）

見 §21。欄位：`profile_id`、`url`、`canonical_url`（`unique (profile_id, canonical_url)`）、`platform`、`author`、`title`、`summary`、`key_points text[]`、`comment_highlights text[]`、`why_saved`、`topic`／`format`（check constraint，slug 見 `lib/library/taxonomy.ts`）、`tags text[]`、`status`（`queued / needs_render / needs_content / ready / dead / failed`）、`status_reason`、`attempts`、`user_note`、`raw_text`＋`raw_text_received_at`（暫存，摘要後或 24 小時後清空）、`source`、`posted_at`、`like_count`、`created_at`、`processed_at`、`read_at`、`is_archived`；工具另有 `is_tool`、`tool_name`、`tool_status`，以及 `tool_status_at`（狀態上次改變的時間，trigger 寫入；等於 `created_at` 代表沒人碰過）、`tool_offered_at`（上次放上今天頁的時間）、`tool_status_note`（job 收起它的理由，使用者自己改狀態時清空）（2026-12-22）。

### `brain_notes`（筆記，2026-12-10）

Podcast 與讀書筆記，正本在私人 ai-brain repo（`library/podcasts/`、`library/books/`），這裡是唯讀副本。欄位：`slug`（主鍵，`podcasts/<檔名>`）、`kind`（`podcast`／`book`）、`title`、`one_liner`、`note_date`（取自檔名）、`sections jsonb`（依序的 `## 節`：`[{heading, body}]`）、`has_review`（「回顧」節有 `- YYYY-MM-DD：` 開頭的紀錄）、`synced_at`。RLS：只有 `is_current_profile()` 的登入者能讀，anon 沒有權限，只有 service_role 能寫。逐字稿（`.transcript.md`）不進資料庫。

### `tool_research`（工具研究，2026-12-11）

Librarian 的研究筆記，正本在 ai-brain `library/research/`，這裡是唯讀副本，一張工具卡最多一篇。欄位：`item_id`（主鍵，外鍵到 `collection_items`，卡片刪掉就跟著刪）、`slug`（檔名）、`title`、`verdict`（「適不適合 Shun」那一行，顯示在卡片上）、`sections jsonb`（筆記最上層的每個 `- 欄位：值` 和它的子項目）、`synced_at`。對應哪張卡片：先看筆記裡的 `library/feed/<id>.md` 連結（Librarian 會寫）；沒有的話（例如 Muse 寫的研究），用筆記裡的網址正規化後比對卡片的 `canonical_url`，所以那則貼文分享進收藏後就會自動對上。都對不到的筆記略過。RLS 同 `brain_notes`。

### `job_runs`

- `id uuid primary key`
- `job_type text not null`
- `started_at`, `finished_at` timestamptz
- `status text not null`
- `items_processed integer not null default 0`
- `error_message text null`
- `metadata jsonb not null default '{}'`

Ingestion 的 `status` 只看來源結果，不看新增幾則（某輪沒有內容通過門檻是正常情況）：沒有來源失敗為 `succeeded`；部分來源失敗為 `partial`；本輪嘗試的來源全部失敗（或發生例外）才是 `failed`，此時 GitHub Actions 該次執行會標為失敗。`partial`／`failed` 的 `error_message` 會寫出失敗來源，例如 `1/27 sources failed: The Verge (fetch failed)`。見 `ingestionStatus()`（`lib/pipeline/ingest.ts`）。

## 11. Application Routes

| Route | Purpose |
| --- | --- |
| `/` | 今天（登入才可看；未登入轉到 `/news`）：待處理（研究完、等決定的工具，一批 3 個）、最新筆記、未讀收藏與今日新聞入口 |
| `/library` | 收藏：捷徑丟進來的卡片（登入才可看）；舊的 `?view=tools` 轉到 `/tools` |
| `/tools` | 工具：收藏裡 AI 判定為工具的卡片與狀態，研究過的附研究結論（登入才可看） |
| `/tools/[id]` | 工具頁：研究全文（沒研究就顯示卡片內容）與下一步的狀態按鈕 |
| `/notes` | 筆記：Podcast／讀書筆記列表，`?kind=podcast`／`book` 篩選（登入才可看） |
| `/notes/[podcasts\|books]/[name]` | 單篇筆記（唯讀，在 ai-brain 編輯） |
| `/news` | 新聞：AI 精選 For You；`?view=digest` 每日精選與每週回顧列表；`?view=saved`／`read-later`／`history` 為個人篩選 |
| `/digest/[date]` | 當日 Digest（LINE 通知連到這裡） |
| `/weekly/[date]` | Weekly Review |
| `/digest`、`/saved`、`/read-later`、`/history` | 舊網址，轉到 `/news` 對應的分頁 |
| `/settings` | Topic、通知、來源與 Digest 設定 |
| `/settings/jobs` | 最近 jobs、處理數與錯誤、來源健康警示 |
| `POST /api/inbox` | iPhone 捷徑送入連結（Bearer `INBOX_TOKEN`） |

Feed 不使用 infinite scroll，採 Load More 或分頁。

### UI 設計系統「書房」（2026-12-09 改版）

網站從「新聞精選」改成「收藏＋自己筆記」為主的個人書架（規格在 ai-brain `projects/feed-redesign.md`）。以 ui-ux-pro-max 的 Minimalism & Swiss（"Book brown + page amber" 配色）為基礎，只換色票，元件沿用：
- 暖紙色底 `#F7F3EC`、墨色文字 `#1C1917`、書皮棕強調色 `#8A4B1F`（深色模式 `#E0A46E`），`--pending` 琥珀色只用在「等你處理」的計數。
- 字體不變（下段）：skill 建議的英文書卷字體對繁中內容沒有作用。
- 導覽五個入口：今天／收藏／工具／筆記／新聞。寬度 ≥768px（平板、電腦）放在黏在頂端的頂列；手機是頂列（品牌＋設定、外觀、登出）加固定底部分頁列，底部留白寫在 `globals.css`（`body:has(#app-tabbar)`）。未登入只有「新聞」。
  - 手機頂列不黏在頂端，並用 `env(safe-area-inset-top)` 讓開狀態列：iOS 26 會把狀態列底下的內容模糊掉。底部分頁列用 `env(safe-area-inset-bottom)` 讓開 Home 指示條（`viewport-fit=cover`）。
- 新聞主題色只出現在新聞分頁。

以下是 2026-10-23 的原始設計，報刊版型仍用在新聞分頁：

以 ui-ux-pro-max 產生的 Swiss 極簡＋報刊排版為基礎，參考圖片導向的 featured-blog 版型：
- 暖紙色底、墨色文字、單一冷靜的強調色（原為 teal，2026-12 改為書皮棕）；不用「新聞紅」，避免製造焦慮。
- 字體：Newsreader＋Noto Serif TC（標題）、Noto Sans TC（內文），由 Google Fonts 以 unicode-range 分片載入。
- 每個主題固定一個顏色（`data-topic` → `--topic`），用於標籤與無圖時的漸層佔位圖。
- 首頁：報紙式刊頭、頭條大圖＋「同場加映」、三欄圖片卡片、深色「探索」帶（音樂／攝影）；「再看 N 則」取代無限捲動。
- 首頁內容為近 24 小時、依分數排序的前 20 則，單一主題最多佔 1/4；不足 12 則時以歷來高分補足。

## 12. Route Handlers and Server Actions

排程工作不經 HTTP，由 GitHub Actions 直接執行：

- `npm run job:ingest`（`scripts/ingest.ts`）
- `npm run job:digest`（`scripts/digest.ts`）
- `npm run job:weekly`（`scripts/weekly.ts`）
- `npm run job:collect`（`scripts/collect.ts`，收藏庫，見 §21）

外部 endpoint：`POST /api/inbox`（收藏庫，見 §21）、`POST /api/line/webhook`（尚未實作）。所有排程工作必須具備 idempotency。UI 的 read、save、read-later 與 feedback mutation 優先使用 Server Actions；若需要公開 API，再增加對應 Route Handler。

## 13. Scheduling

| Job | Asia/Taipei | UTC cron |
| --- | --- | --- |
| Feed refresh | 每 2 小時（偶數整點 :23） | Cloudflare `23 * * * *`，UTC 偶數小時 |
| Daily Digest | 每天 22:23（緊接在當次抓取之後） | UTC 14 時 |
| Weekly Review | 週日 21:23 | 週日 UTC 13 時 |
| 收藏庫整理 | 分享後即時＋每 2 小時補做 | 隨 Feed refresh 一起派發 |

Daily Digest 流程：先在查詢時限定近 48 小時建立的 Stories（時事看發布時間 48 小時內，探索看建立時間 24 小時內；不可先取歷來高分再過濾日期，否則舊高分會擠掉新內容）→ 移除 Not Interested → 套用 feedback → deduplicate → rank → 選出約 15～20 則 → 儲存 Digest → 推送 LINE。若只有 11 則達標，就只保存 11 則。

Known／Discovery 的 80／20 以每日結果為目標，不要求每次 refresh 精準符合。

## 14. LINE Integration

使用 LINE Messaging API。MVP 是通知系統，不是聊天 Bot。

`/api/line/webhook` 僅用於簽章驗證、LINE webhook verification 與首次取得／綁定 `userId`。目前未實作，也不需要：推送只用固定的 `LINE_TARGET_USER_ID`，它在 LINE Developers Console 的 Basic settings 就看得到。

Digest 完成後推送一則 Flex Message 卡片（`lib/line/daily-message.ts`，內容見 PRODUCT §20）。工具從今天頁那一批（`isWaiting`）用日期輪流；推送過的筆記記在該次 `job_runs.metadata.lineNote`，下次不重複。訊息含私人收藏與筆記，因此不寫進 Actions log。

圖文選單（`lib/line/rich-menu.ts`）：圖是 `assets/line/menu.png`（2500×1686，上限 1 MB；`menu.svg` 是原稿，需有 Noto Serif TC／Noto Sans TC 字型才能重新輸出）。改圖或連結後執行 `gh workflow run jobs.yml -f job=line-menu`：建立新選單、設為預設，再刪掉同名（`personal-feed`）的舊選單，可重複執行。「和弦」的網址在 secret `LINE_CHORDS_URL`，未設定時改連吉他收藏。

手動測試：`gh workflow run jobs.yml -f job=line` 會把最新一期 Digest 的訊息再送一次；本機 `npm run job:line-message -- --print` 只印出卡片 JSON、不送出。

LINE 連不上或回 5xx 時，5 秒、30 秒後各重試一次，每次用同一個 `X-Line-Retry-Key`，所以不會重複送達；4xx 不重試。最後仍失敗要寫入 job log，但不回滾已成功產生的 Digest。

## 15. Environment Variables

見 `.env.example`。

所有 secret 僅能在 server side 使用，不得傳送到 browser 或提交至 Git。

## 16. Cost Control

目標漏斗：

```text
500 fetched candidates
  → deterministic filter: ~150
  → cheap AI classification: ~40 relevant
  → dedupe
  → summarize ~20–30
  → select ~15–20 for Daily Digest
```

實際門檻應可設定並以 job metrics 校正，不能把所有 fetched items 直接送進昂貴模型。

## 17. Failure Handling and Observability

- Collector 逐來源 `try/catch`，錯誤記錄後繼續。
- Job 記錄 source、error、timestamp、job、candidate count 與 items processed。
- `/settings/jobs` 顯示最近 ingestion、digest、LINE push、處理數與錯誤。
- MVP 不引入大型監控平台。
- 重跑 cron 不得重複建立 raw items、stories 或 digests。

## 18. Repository Structure

```text
personal-feed/
├── AGENTS.md
├── PRODUCT.md
├── ARCHITECTURE.md
├── DEPLOYMENT.md
├── README.md
├── .github/workflows/        # ci.yml, deploy.yml, jobs.yml（排程）
├── app/
│   ├── api/
│   ├── digest/
│   ├── saved/
│   ├── read-later/
│   ├── history/
│   ├── library/
│   ├── settings/
│   ├── topic/
│   ├── weekly/
│   └── page.tsx
├── components/
│   ├── feed/
│   ├── digest/
│   └── ui/
├── lib/
│   ├── ai/
│   ├── article/
│   ├── auth/
│   ├── collectors/
│   ├── dedupe/
│   ├── digest/
│   ├── feed/
│   ├── jobs/
│   ├── library/
│   ├── line/
│   ├── pipeline/
│   ├── ranking/
│   ├── supabase/
│   └── weekly/
├── prompts/
├── scheduler/                # Cloudflare Worker 排程觸發
├── scripts/                  # GitHub Actions 執行的 job 腳本
├── supabase/migrations/
├── tests/
├── middleware.ts
├── next.config.ts
├── open-next.config.ts
├── wrangler.jsonc
├── package.json
└── .env.example
```

## 19. MVP Build Order

1. Foundation：Next.js、Supabase、authentication、database、basic UI
2. Ingestion：RSS、Hacker News、Reddit、YouTube
3. AI Pipeline：classify、rank、dedupe、summary
4. Personal Feed：For You、topic pages、read state、read later、saved、feedback
5. Digest：Daily Digest、LINE、cron
6. Discovery：Gemini Google Search grounding 與約 20% exploration
7. Weekly Review：reading analytics、saved analytics、weekly AI summary

## 20. Architecture Principle

若一項功能沒有直接改善 Finding、Filtering、Understanding 或 Saving information，就不應進入 MVP。

## 21. 私人收藏庫（2026-12-04 決策）

產品需求見 PRODUCT.md §26。

```text
iPhone 分享 ─▶ POST /api/inbox（Bearer INBOX_TOKEN）─▶ collection_items
                 │ 一般網頁、X → queued，並經 service binding 請 scheduler 派發 collect
                 │ Threads／FB／IG → needs_render（等讀取器，2026-12-15 起是 Muse）
                 │ 小紅書／YouTube → needs_content
                 ▼
GitHub Actions `collect`：等約 90 秒併批 → 安全抓取網頁 → Gemini 批次摘要 → ready
```

### 資料與權限

- 新表 `collection_items`，**不放進 `stories`**，也不共用 `topics`。
- RLS：只有 `profile_id = auth.uid()` 且 `is_current_profile()` 可讀；**anon 沒有任何 grant 與 policy**（migration 明確 `revoke all ... from anon`，因為 2026-10-22 的 blanket grant 只涵蓋當時的表，而 Supabase 可能加 default privileges）。
- authenticated 只有 `select` 與欄位層級的 `update (read_at, is_archived, user_note)`，以及工具清單的 `update (is_tool, tool_name, tool_status)`（2026-12-07，`tool_status` 只能是 `unseen`／`want_to_try`／`to_install`（2026-12-11）／`installed`／`not_needed`／`tried_bad`，預設 `unseen`）；新增與 AI 欄位一律由 service role（`/api/inbox`、collect job）寫入，前端無法改寫摘要或狀態。`tests/database/rls.sql` 驗證以上規則。

### `/api/inbox`

- Route Handler，`Authorization: Bearer <INBOX_TOKEN>`（Worker secret），以 SHA-256 後固定時間比對。未設定 token 回 503。
- Body `{ "url": "...", "note": "選填" }`，上限 8 KB；也接受夾在文字裡的網址。只收 http(s)、≤ 2,048 字、80／443 埠、不含帳密；拒絕 localhost、`.local`／`.internal` 等本機名稱、無點的主機名，以及私有、loopback、link-local（含 169.254.169.254）、CGNAT、multicast 等 IP。
- 移除 `utm_*`、`fbclid`、`igsh(id)`、`mibextid`、`xmt`、`si` 等追蹤參數。`canonical_url` 另外統一 `www.`／`m.`、https、`threads.net → threads.com`、`youtu.be`／shorts → `youtube.com/watch?v=`、`twitter.com → x.com`。
- 重複分享回 200 與既有項目（idempotent，含並行寫入時的 unique 衝突）；每日（台北時間）上限 `INBOX_DAILY_LIMIT`（預設 60）超過回 429。
- `profile_id` 由 `ALLOWED_EMAIL` 反查（此 endpoint 沒有登入 session）。
- `middleware.ts` 排除 `/api/inbox`，不為它刷新 Supabase session。

### 觸發摘要：重用 scheduler Worker

- `wrangler.jsonc` 新增 service binding `SCHEDULER → personal-feed-scheduler`。`/api/inbox` 存好 `queued` 項目後以 `ctx.waitUntil` 呼叫 `SCHEDULER.fetch("/dispatch", {job: "collect"})`，捷徑不必等待。工具狀態改成 `to_install`（要裝）時也觸發一次（2026-12-11），讓 ai-brain 幾分鐘內就有這筆；collect 沒有待摘要的連結時不呼叫 Gemini，所以只花 GitHub Actions 時間。
- **GitHub token 仍只放在 scheduler**，Next.js 不持有任何 GitHub token。scheduler 沒有公開網址（`workers_dev: false`、無 route），只能經 binding 呼叫；即使如此，它的 `fetch` 只接受 `collect`，不能觸發 ingest／digest。
- 派發失敗只記錄 log。scheduler 每 2 小時派發 ingest 時也一併派發 `collect`，補做漏掉的項目。

### GitHub Actions `collect`

- `jobs.yml` 的 concurrency group：`collect` 用 `library-collect`，其他維持 `scheduled-jobs`。GitHub 的 concurrency group 只保留一個 pending run、較新的會取消較舊的 pending run，所以 collect 若共用 group 可能把排在 ingest 後的 digest 取消；獨立 group 也讓短時間內多次分享自然合併成一次執行。
- **併批**：`npm ci` 與 `sleep 90` 同時進行，醒來才讀資料庫，約 2 分鐘內分享的連結進同一批（一次 Gemini request，最多 8 筆）。
- 抓取（`lib/library/safe-fetch.ts`）：手動跟隨轉址（最多 5 次），**每一跳**都檢查主機名稱並解析 DNS，所有位址都必須是公開 IP，堵住「公開網址轉址到內網或 metadata」的 SSRF。除私有、link-local（169.254.169.254）等網段外，另封鎖 Azure WireServer `168.63.129.16`：它屬於公網位址，但 GitHub 託管的 runner 跑在 Azure 上、可以連到它。**已知且接受的限制**：`isSafeTarget` 先解析 DNS、`fetch` 連線時再解析一次，兩者之間有 DNS rebinding 的時間差；只會抓使用者自己分享的連結，執行環境是用完即丟的 runner，風險低。抽取沿用 `extractArticleText`（上限 6,000 字），另取 og:title／og:description／author／published_time。
- 狀態機（`lib/library/collect.ts`）：讀到全文 → 摘要；只有頁面簡介 → 仍摘要，`status_reason = metadata_only`；404／410 → `dead`；其他讀不到 → `needs_content`；摘要不合格（標題無中文、疑似亂碼、缺漏）→ `attempts + 1`，滿 3 次 `failed`；一批裡只要有一張卡出現 2 個以上字表外字元（`looksDoubtful`），第一次嘗試的整批都退回重做一次，因為 Gemini 亂碼時是整批壞、多數卡片看不出來；第二次起逐張判斷；Gemini 每日額度用完 → 不扣次數，留待下次。`raw_text`（讀取器或貼上的文字）摘要後清空，逾 24 小時由 job 清空。
- 工具判定（2026-12-07）：同一次摘要也輸出 `is_tool`／`tool_name`（規則在 `prompts/collect.ts` 的 `toolRule`）；沒有名稱就不算工具。不寫 `tool_status`；狀態由使用者在網站上改，或由下面的「自動整理」收起。既有卡片用一次性的 `npm run job:backfill-tools`（`--dry-run` 只印不寫）依卡片現有欄位判斷，只寫 `is_tool`／`tool_name`，不重新摘要。
- 同步到 ai-brain（2026-12-07）：`jobs.yml` 的 collect 跑完後（失敗也跑），用 `AI_BRAIN_TOKEN`（只能寫私人 ai-brain repo 的 fine-grained token，只放 Actions secret）checkout ai-brain，`npm run job:sync-brain` 把「已整理、未封存」的卡片每張寫成 `library/feed/<id>.md`（整個資料夾重寫），並重寫 INDEX.md 裡 `<!-- feed.shuns.site:start/end -->` 之間的區塊（只列還沒收起的工具和各主題張數，文章用 grep 找，INDEX 才不會跟著收藏變大，2026-12-22），再 commit／`pull --rebase`／push。Supabase 卡片數和寫出的檔案數不同就失敗。這個 repo 是公開的，所以 log 只印數字。
- 筆記同步（2026-12-10）：同一個 collect run 在 ai-brain 同步之後，`npm run job:sync-notes` 反方向把 ai-brain 的 `library/podcasts/`、`library/books/` 寫進 `brain_notes`（`lib/notes/parse.ts` 解析），`library/research/` 寫進 `tool_research`（2026-12-11，`lib/notes/research.ts` 解析）。全部 upsert、ai-brain 已刪除的就刪掉；找不到 `library/` 就失敗，不會清空資料表）。scheduler 每個偶數小時都會派 collect，所以筆記約 2 小時內出現在網站上。獨立一個步驟，失敗不影響收藏同步；log 只印筆記與研究的寫入數、刪除數、略過數。
- 自動整理（2026-12-22）：`sync-notes` 最後用 `lib/library/tidy.ts` 的 `planTidy` 決定、再寫回三件事。(1) 收起工具（改成 `not_needed` 並寫 `tool_status_note`）：研究筆記的 `建議狀態` 是「不需要——理由」或「不是工具——理由」，而且沒人碰過這個工具；或太久沒動（放上今天頁的未看 14 天，其他未決定和要裝 30 天）。(2) 標已讀：存了 14 天的卡片，以及影片已經在 ai-brain `muse/guitar/progressions.json` 的卡片。(3) 目前這批工具都決定後，推下一批 3 個研究完的（寫 `tool_offered_at`），想試的優先。更新時比對原狀態，不會蓋掉使用者剛按的。不用封存，因為封存的卡片不會同步到 ai-brain。
- 摘要用 `GEMINI_MODEL_QUALITY`、`prompts/collect.ts`、zod schema 驗證。可能與 ingest 同時執行而共用每分鐘額度，429 由既有重試處理。沒有工作時不寫 `job_runs`；有工作時寫入 `job_type = 'library_collect'`，顯示在 `/settings/jobs`。

### GitHub 每週 5 個（2026-12-12）

- 來源：GitHub 官方 Search API（`/search/repositories`），不爬 Trending 頁。每個 topic（`claude-code`、`claude-skills`、`agent-skills`、`mcp`、`ai-agents`）各查一次：最近 30 天建立、至少 50 星、依星數排序。Actions 用內建的 `GITHUB_TOKEN`，不需要新的 secret。
- `weekly` job 在週報之後跑 `scripts/github-tools.ts`：合併去重、排除收藏裡已有的 repo，最多 40 個候選交給 Gemini（`GEMINI_MODEL_FAST`，一週一次請求），依 Shun 已有的工具和狀態挑最多 5 個、各附一句理由；結構化輸出經 zod 驗證，只接受候選清單裡的名字。
- 挑中的存成一般收藏卡：`platform = github`、`source = github`（migration `202612120001`）、`status = queued`、`user_note = 「GitHub 本週推薦：理由」`。下一次 collect（約 2 小時內）照一般連結讀頁面、摘要、判斷是不是工具，所以會以「未看」出現在工具頁，並同步到 ai-brain；研究完才排進今天頁的待處理。
- 冪等：6 天內已經存過 `source = github` 的卡片就跳過整週；同一個 repo 靠 `canonical_url` 唯一不重複。一個 topic 查詢失敗只記錄、不影響其他 topic。Log 只印數量。

### X 貼文：官方 oEmbed（2026-12-06）

- `lib/library/x-oembed.ts`：只接受 x.com／twitter.com（含 www.／mobile.／m.）的單則貼文網址（`/<帳號>/status/<id>`、`/i/web/status/<id>`），其他 X 網址不連線，直接 `needs_content / x_unreadable`。
- 呼叫 `https://publish.twitter.com/oembed?url=…&omit_script=1&dnt=true`，不登入、不帶 cookie。它會 301 轉到 `publish.x.com`；手動跟隨轉址（最多 3 次），**每一跳都只允許這兩個主機**，並走與網頁相同的公開位址檢查（`isSafeTarget`）。逾時 10 秒，回應上限 100 KB（邊讀邊計，超過即中止）。
- 解析回應 `html` 裡 `<blockquote>` 內的 `<p>` 文字（去標籤、還原 HTML entity），作者用 `author_name`，日期取 blockquote 內最後一個連結的文字（如 `December 1, 2026`），解析不到就留 null。文字只交給 Gemini，不寫進 log。
- 結果：404／410 → `dead / not_found`（貼文已刪除）；其他失敗（不公開、帳號停用、非單則貼文、空文字、回應過大、轉址到其他主機）→ `needs_content / x_unreadable`，使用者可自己貼文字。
- **限制**：oEmbed 只有單則貼文，沒有留言、也沒有討論串的其他貼文。所以 X 卡片（沒有貼上文字時）由程式把 `comment_highlights` 清空，prompt 也要求不得描述沒有給的回覆。改動前就已存在、狀態是 `needs_content / login_required` 的 X 卡片不會自動重跑，使用者可貼文字補上。

### Threads 讀取器端點（P2，2026-12-05）

讀取器只主動連出來領工作。2026-12-15 起由 Muse（雲端代理）執行，每 2 小時一輪；之前是使用者 Debian 主機上的 `threads-reader`（另一個 repo，已退役，見下方政策界線）。Feed 這邊提供兩支端點，皆以 `Authorization: Bearer <READER_TOKEN>` 驗證（SHA-256 後固定時間比對）：

- `READER_TOKEN` 與 `INBOX_TOKEN` **是兩支不同的 secret**：讀取器 token 外洩不能塞連結，捷徑 token 外洩不能冒充讀取器。未設定 `READER_TOKEN`，或與 `INBOX_TOKEN` 相同時，兩支端點回 503。
- `GET /api/inbox/pending?limit=N`（預設 5、上限 10）：`status = needs_render`、`raw_text is null`、`attempts < 3`、平台為 Threads／Facebook／Instagram（與讀取器的允許名單一致），由舊到新。**只回 `id` 與 `url`**，讀取器看不到摘要、筆記或其他欄位。
- `POST /api/inbox/:id/content`（body ≤ 40 KB）：`{ outcome: ok | login_wall | not_found | error, reason?, text?（≤ 20,000 字）, author?, posted_at?（YYYY-MM-DD，存為台北當天 00:00）}`。只處理目前仍是 `needs_render` 的項目，其餘回 200 `{ignored: true}`。

| outcome | 動作 |
| --- | --- |
| `ok` | 只在 `raw_text` 仍為空時寫入 `raw_text`、`raw_text_received_at`；`author`／`posted_at` 原本沒有值才寫；維持 `needs_render` 並請 scheduler 派發 collect |
| `not_found` | `dead`、`not_found` |
| `login_wall` | `needs_content`、`login_wall`（請使用者貼文字） |
| `error` | `attempts + 1`、`status_reason = reason ?? render_error`；滿 3 次改 `needs_content`、`render_failed` |

- 每次寫入都用 service role，只更新上表的欄位，並以「`status = needs_render`」（`ok` 另加 `raw_text is null`，`error` 另加原本的 `attempts`）為條件，所以重送 `ok`／`not_found`／`login_wall` 是 no-op、也不會改到已 `ready` 的項目。`error` 是例外：每回報一次就計一次失敗。authenticated 的權限不變。
- `text` 不寫進任何 log。讀取器把「主文＋頁面可見的前幾則回覆」一起放在 `text`，`prompts/collect.ts` 要求留言精華只根據實際出現的回覆，沒有就留空。
- 讀取器不回傳讚數，`like_count` 欄位保留但目前不會有值。
- collect 成功時，`author`／`posted_at` 只有在頁面提供新值時才覆蓋，否則保留讀取器存的值。

### 貼文字補內容（P2）

`needs_content` 與 `needs_render` 的卡片有「貼上內容」文字框。Server action `submitLibraryText` 驗證登入與 `ALLOWED_EMAIL`、id 為 uuid、文字 1～20,000 字，再以 service role 寫入 `raw_text`、`raw_text_received_at`，狀態設為 `needs_render`、`status_reason = pasted_text`、**`attempts` 歸零**（讀取器失敗 3 次的項目 `attempts = 3`，不歸零 collect 不會撈），然後請 scheduler 派發 collect。只對 owner 自己、且狀態為上述兩種的項目生效。貼上的文字若 24 小時內沒被整理而被清掉，非 Threads／FB／IG 的項目會退回 `needs_content`（`pasted_text_expired`），不會被交給讀取器。

### 讀取器的政策界線（2026-12-15 修訂）

Threads／IG／FB 的單篇貼文登出狀態下常常讀不到或讀不完整。**2026-12-15 使用者決定**：讀取器改由 Muse 用使用者本人的帳號，透過 Muse 內建的 Threads／Instagram／Facebook connector **唯讀**讀取，取代原本「只讀登出狀態」的界線。讀取器必須遵守：

- **只讀不寫**：不按讚、不留言、不追蹤、不開私訊；只讀分享進收藏的那一則公開貼文，不讀私人帳號內容或私訊。
- **低頻率**：每 2 小時一輪、每輪最多 10 張、每張間隔數秒、每天最多 30 張。遇到 429 或平台對帳號的警告就停掉整輪、不重試，通知使用者決定。
- 只擷取主文、作者、發文日期與前幾則留言；影片另附畫面文字與內容描述。全部只放在 `raw_text` 交給摘要，摘要後清空；留言只保存改寫後的精華，不記暱稱。不回傳讚數。
- 讀取器主動對外連線領工作，不開放任何對外埠；使用與 `INBOX_TOKEN` 分開、權限最小的 `READER_TOKEN`，token 只存在 Muse 的安全連接設定，不寫進檔案或對話。
- 只處理 Threads、Facebook、Instagram 的連結（與 `/api/inbox/pending` 的平台名單一致）。
- 同一時間只能有一個讀取器在跑，兩個同時領工作會重複讀取、加重帳號負擔。
- 執行細節、出事怎麼停、怎麼改回 Debian：見私人 ai-brain 的 `projects/feed-reader-brief.md`。

**舊做法（2026-12-05～12-15，已退役）**：Debian 上的 `threads-reader`（無頭 Chromium、登出、不帶 cookie、登入牆只回報不繞過、不規避 anti-bot、兩篇間隔數十秒）。2026-12-12 起因為設定還指向舊網域，轉址丟掉 `Authorization` 而一直 401；2026-12-15 timer 已停用，檔案暫時保留。改回登出路線時，這一節也要改回登出限定的版本。

讀取器沒在跑的時候，這些連結停在 `needs_render`，使用者可以用「貼上內容」補救。
