# Personal Feed — Product Specification

> Status: MVP draft
> Last updated: 2026-12-09
> Product mode: Single user

## 1. Product Vision

Personal Feed 是一個個人化 AI 資訊篩選工具。核心目的不是讓使用者看到更多資訊，而是讓 AI 過濾掉大部分不重要、重複、低價值的資訊，只留下真正值得看的內容。

產品希望取代部分 Threads／Reddit 無限滑動式的資訊攝取，讓使用者仍能掌握重要資訊、探索興趣，同時降低資訊過載。

## 2. Target User

MVP 的個人化資料只服務單一使用者；Feed 與 Daily Digest 可匿名唯讀瀏覽。不考慮：

- 公開註冊
- 多使用者與團隊
- SaaS 與計費
- 社交功能

## 3. Main Topics

系統追蹤七個主要分類。

### 3.1 AI / LLM

高興趣：

- OpenAI／ChatGPT 新功能
- Claude／Anthropic
- Gemini／Google AI
- AI Agent
- Codex／AI Coding
- 新 AI 工具
- AI 實際應用案例
- AI 對工作與生活的影響

中興趣：

- Benchmark
- 模型比較
- AI 公司重大商業消息
- GPU／AI infrastructure

低興趣：

- 純學術論文
- 過度底層的模型研究

### 3.2 Cybersecurity

偏向「值得知道的資安事件」，不追求 CVE 第一時間通知。

主要內容：

- 大型駭客攻擊與重大企業入侵
- 勒索軟體與供應鏈攻擊
- 有趣的新攻擊手法
- Red Team／Blue Team 技術
- 資安產業重大變化
- 與企業資安相關的新技術

不特別追蹤：

- 每日大量 CVE
- 一般設備 Patch Alert
- 純工作用途的漏洞通知

### 3.3 Technology

主要內容：

- Apple／Google／Microsoft 等重大消息
- 新科技產品、PC／GPU
- App 與網路服務
- 新創公司與科技產業趨勢
- 值得注意的新技術

降低權重：

- 小道消息
- 無可靠來源的產品 Leak
- 每日瑣碎產品傳聞

### 3.4 Investment / Finance

主要內容：

- 台股／美股重大事件
- Federal Reserve、利率、CPI／通膨與就業數據
- AI／半導體產業
- 市場重大上漲或下跌的原因
- ETF／長期投資
- 值得理解的產業趨勢

避免：

- 明牌與短線喊單
- 「明天必漲股票」
- 無基本依據的市場預測

### 3.5 Major World Events

只留下真正重要的國際事件，例如：

- 戰爭與重大衝突
- 選舉與政權變化
- 大型自然災害
- 全球重要政策
- 重大外交事件
- 影響世界經濟的重要事件

不為了填滿分類而每天強制提供內容。

### 3.6 Shoegaze / Dream Pop / Indie Rock

此分類以探索為主：

- 新樂團、Single、專輯與小眾樂團
- Reddit 樂團推薦
- YouTube Live Session
- Bandcamp 與樂團訪談
- Shoegaze／Nu-gaze／Dream Pop 趨勢
- 台灣、日本、中國、歐美 Indie Scene

內容不受時效限制；即使發布於數年前，只要仍有探索價值即可推薦。

### 3.7 Photography

主要內容：

- 攝影作品與攝影師作品
- Street Photography、夜景、星空、城市與風景攝影
- Lightroom／後製
- 相機／鏡頭重大新品
- 拍攝觀念

特別加入 Taiwan Photography Locations，探索：

- 台灣攝影景點與特殊攝影點
- 日出、日落、火燒雲、夜景、星空、銀河與雲海
- 櫻花、芒草、楓葉及其他季節性景色

此類內容同樣不限制發布時間。

## 4. Content Model

Personal Feed 同時包含兩種內容型態。

### Current

回答「今天發生什麼」，主要涵蓋 AI、Cybersecurity、Technology、Investment 與 World Events，時間範圍以過去 24～48 小時為主。

### Discovery

回答「今天 AI 幫你挖到什麼」，例如新樂團、值得聽的歌、台灣攝影點、Reddit 討論、YouTube 影片、AI 工具與優質文章。Discovery 不限制內容發布時間。

## 5. Daily Feed Volume

MVP 採 Loose Filtering Mode，每天目標為 15～20 則，但不為達到數量而塞入低品質內容。若當天只有 13 則值得看，就只顯示 13 則。

數量以相對上限控制，而不是 AI 給的絕對分數門檻（分數未校準，幾乎所有內容都超過門檻）：每次更新（約每 2 小時一次）最多新增 3 則 Story，每個主題最多 2 則、每個來源最多 1 則，預期每天新增約 20～30 則。首頁只顯示過去 24 小時分數最高的 20 則，Daily Digest 再從中精選。

稍後的更新若抓到已有卡片的同一事件（近 72 小時內），只會把新來源加到既有 Story（卡片上的來源數增加），不會再出一張新卡，也不佔該次更新的名額。

不同分類沒有固定配額，內容依實際品質分配。

## 6. Content Sources

MVP 支援：

- RSS／Atom 與官方 Blog
- Reddit 官方公開 RSS（2026-11-22 起停用：Reddit 不再對未登入請求提供 RSS）
- Hacker News 官方 API
- YouTube 官方頻道 RSS
- 主流新聞與財經媒體的官方 RSS／API
- Bandcamp／音樂媒體
- 台灣攝影 Blog／網站
- Gemini Google Search grounding（Discovery）

第一版暫不處理 Threads、Instagram、TikTok 與 X。

## 7. Source Strategy

每日結果以約 80% Known Sources、20% Discovery Sources 為方向，不是硬性配額。

Known Sources 包括官方 Blog、已知 Reddit communities、Hacker News、已知 YouTube Channels 與主流新聞來源。

Discovery Sources 由 AI 主動探索新網站、Reddit 討論、YouTube 頻道、樂團、攝影文章、AI 工具與 Blog。優質的新來源未來可增加推薦權重。

## 8. Source Reliability

系統必須記錄來源類型，例如 Official、Original Reporting、Major Media、Known Blog、Community、Reddit 與 Unknown Source。

AI 摘要必須區分「官方確認」與「網路社群正在討論」，不能將兩者視為相同可信度。

## 9. AI Ranking

每則內容由 AI 評估：

- Interest Relevance
- Information Value
- Importance
- Freshness
- Discussion Popularity
- Discovery Value

不同分類使用不同權重。例如：

- World News：Importance 與 Freshness 優先
- Music：Interest 與 Discovery 高於 Freshness
- Photography Locations：Discovery 遠高於 Freshness

## 10. Topic Weight

使用者可以手動設定每個分類的 1～5 權重。初始值：

| Topic | Weight |
| --- | ---: |
| AI / LLM | 5 |
| Cybersecurity | 2 |
| Technology | 4 |
| Investment / Finance | 3 |
| World Events | 4 |
| Music | 5 |
| Photography | 4 |

Topic Weight 影響推薦排序，不代表固定文章配額。

## 11. Home Page

> 2026-12-09 改版：網站改成以收藏和自己的筆記為主的個人書架，新聞降為一個分頁（完整規格在 ai-brain `archive/projects/feed-redesign.md`）。

導覽五個入口：**今天／收藏／工具／筆記／新聞**，設定放在角落。手機用底部分頁列，平板和電腦放在頂端。未登入只看得到新聞。

- **今天**（登入後的首頁）：待處理（只放研究完、等你決定的工具，一次 3 個；3 個都決定了才推下一批，2026-12-22 改；點一個到工具頁）、最新 3 篇筆記、一行「未讀收藏 N 張」入口、一行「今日新聞」入口。都處理完時顯示「沒有待處理」。未讀文章不放待處理：它們沒有要決定的事，放進來只會清不完（2026-12-10 決定）。
- **收藏**：只指從手機捷徑丟進來的卡片（§26）。
- **工具**：收藏裡 AI 判定為工具的卡片，獨立一個入口。
- **筆記**：Podcast 與讀書筆記，從 ai-brain 同步（約每 2 小時），只能看不能改。列表有標題、來源標籤（Podcast／書）、一句話、日期、有沒有回顧，可依來源篩選；筆記頁依原文的節顯示。逐字稿不上網站。
- **新聞**：原本的首頁精選、每日精選、每週回顧都在這裡；從新聞存下的（原「收藏」，改叫「已儲存」）、有空再看、已讀變成新聞分頁裡的篩選。功能與排程不變。

新聞分頁的精選採 Hybrid Design。`For You` 將所有分類依推薦分數混合呈現，上方提供 AI、Cybersecurity、Technology、Finance、World、Music 與 Photography 快速切換。

## 12. Feed Card

首頁卡片保持簡潔，每張卡包含：

- Title：原始標題或忠於原意的合理整理
- Summary：AI 產生的 3～5 句繁體中文摘要
- Key Points：3～5 條重點（卡片上可展開，頭條直接顯示），讓使用者不必閱讀原文也能掌握內容
- Why You Might Like This：一句說明為何值得看
- Metadata：Source、Publish Time、Topic、Content Type
- Actions：View Original、Read Later、Save、Not Interested

## 13. Original Source

所有內容都必須保留可點擊的原始來源連結，包括官方網站、Reddit Thread、YouTube、Bandcamp、原始新聞與 Blog。AI 是編輯，不取代原始來源。

## 14. Read Status

文章具有 Unread 與 Read 狀態。Read 卡片以灰框或較低視覺對比顯示。使用者點擊 View Original 後，自動標記為 Read，並在新分頁開啟原始來源。

## 15. Read Later and Saved

- Read Later：現在沒時間，但之後想看。
- Saved：值得長期保留，並進入個人知識庫。

兩者必須是分離的狀態。

## 16. Saved Knowledge Base

收藏內容保存 Title、Original URL、AI Summary、Topic、Source、Saved Date 與 Tags。

MVP 支援 Keyword Search、Topic Filter、Tag Filter、Date Filter 與 Source Filter。Semantic Search、AI Q&A 與 RAG 延後至 V2。

## 17. Feedback Learning

Save 表示使用者喜歡或認為內容有價值。

Not Interested 可選原因：

- 主題沒興趣
- 太八卦／太廢
- 太技術
- 已經知道
- 來源品質差
- 不想再看到這種類型

系統應依 Save、Not Interested 與閱讀行為調整 Ranking。MVP 使用 Explicit Feedback、規則式調整與 AI Ranking，不建立複雜的機器學習推薦模型。

## 18. Deduplication

同一事件可能同時出現在官方 Blog、Reddit、Hacker News、新聞與 YouTube。系統必須進行事件去重：同一事件只顯示一張主卡，並顯示如 `+3 sources` 的其他來源入口。

主來源原則上依 Official、Original Reporting、Major Media、Community 的順序選擇。若其他內容提供明顯不同的分析或新增資訊，仍可獨立保留。

## 19. Daily Digest

系統平常持續更新 Feed，並於每日 22:00（Asia/Taipei）產生 Daily Digest。Digest 約 15～20 則，由近期重要資訊、Discovery Content 與 AI Ranking 共同決定；品質門檻優先於數量。

## 20. LINE Notification

建立獨立 LINE Official Account，使用 LINE Messaging API。每晚 22:00 Daily Digest 完成後推送一則「晚報」卡片，內容直接寫在訊息裡，不打開網站也看得完（2026-12-22 改；原本只有則數和連結）：

- Digest 裡最重要的 3 則新聞（依重要性、資訊價值排序，不用總分：很多則同為滿分 100；每個主題最多 1 則）：標題、一句話、原文連結，以及其餘則數的 Digest 連結
- 1 個研究完、等使用者決定的工具：名稱、研究結論、工具頁連結；跟今天頁同一批，每天輪流一個
- 最近 3 天內還沒推送過的最新一篇筆記：標題、一句話、筆記連結

沒有內容的段落省略；三段都沒有就不推送。

聊天室下方有圖文選單（2026-12-22 加，「夜裡的書桌」）：今天、收藏、工具、筆記、新聞，以及和弦練習台（外部頁面）。只有連結，不是聊天機器人；LINE 電腦版不顯示圖文選單。連回網站的按鈕用手機瀏覽器開啟，沿用已登入的狀態。

MVP 不做 conversational chatbot。可保留只用於 LINE 驗證與首次綁定 userId 的最小 webhook；一般使用流程不依賴聊天互動。

## 21. Weekly Review

每週日傍晚產生 Weekly Review，內容包含：

- 本週最值得記住的 5～10 件事
- 收藏最多的主題
- 最常閱讀與常被略過的內容
- 本週發現的新樂團、攝影景點與 AI 工具
- 尚未完成的 Read Later
- 一段 AI Weekly Summary，說明本週資訊攝取集中方向

整體應能在約 5 分鐘內讀完。

## 22. Authentication

MVP 採 Single User Mode。Feed 與 Daily Digest 不強制登入；Save、Read Later、History 與 Not Interested 等個人化功能使用 Supabase Auth Magic Link，只允許 `ALLOWED_EMAIL` 指定的 email。登入信同時附上 6 位數驗證碼：iPhone 主畫面 App 和 Safari 的 Cookie 互不相通，而信裡的連結一定在 Safari 開啟，所以在 App 裡要改輸入驗證碼登入。禁止公開註冊，不建立一般帳號管理功能。

## 23. Product Philosophy

- **Less, But Better**：不為內容數量降低品質。
- **No Infinite Scroll Addiction**：使用 Load More 或分頁，不刻意延長 session。
- **Original Sources Matter**：永遠提供原始來源。
- **AI Is the Editor**：AI 負責搜尋、整理、過濾與排序，不創造不存在的資訊。
- **Discovery Matters**：主動找出使用者原本不知道但可能喜歡的內容。
- **User Feedback Matters**：依 Save、Not Interested 與閱讀行為逐漸個人化。

## 24. MVP Success Criteria

第一版成功標準不是功能數量，而是使用者是否願意每天打開 Personal Feed，而不是打開 Threads 找資訊。

若每天花 10～20 分鐘即可掌握重要資訊並探索興趣，就達到產品核心目的。

## 25. Out of Scope for MVP

- Threads、Instagram、TikTok、X 整合（指 collector 自動追蹤這些平台；使用者自己分享進收藏庫的單篇連結不在此限，見 §26）
- 多人帳號、團隊與社交功能
- AI Semantic Search、收藏內容 RAG、AI Q&A
- LINE conversational chatbot
- 自動交易與投資建議
- 即時 CVE Alert
- Native iOS／Android App

## 26. 私人收藏庫（2026-12-04 決策）

使用者在 iPhone 用分享選單把一個連結送進 Personal Feed，AI 讀過後整理成卡片，放在 `/library`。這是**使用者自己挑選的單篇連結**，不是 collector 自動抓取，因此與 §25「不整合 Threads／IG／X」不衝突：系統不追蹤這些平台的帳號或動態，只處理使用者主動分享的那一篇。

- **全部私人**：只有登入的使用者看得到，Feed 與 Daily Digest 的匿名唯讀不適用。日後若要公開，另做由使用者手動挑選的「公開精選」頁，不改收藏庫的私人設定。
- **與「收藏」分開**：`/saved` 是從 Feed 精選裡存下的 Story；收藏庫是使用者自己丟進來的連結。兩者不共用資料表與主題。
- **主題（單選）**：依使用者實際收藏的內容分類——AI 與生產力、投資理財、資訊技術與考證、心理與自我成長、書與電影、音樂與吉他、旅遊與美食、購物與生活。與 Feed 的七個主題各自獨立。
- **形式（單選）**：提問徵集串、清單／檢查表、工具教學、推薦片單歌單、影片／Reel、官方文件／課程、互動小工具、其他。
- **卡片**：中文標題、一句「為什麼值得存」、3～5 句摘要、重點、留言精華、平台／作者／發文日期、主題與形式標籤、查看原文。留言精華是**改寫後的摘要**，不記暱稱、不逐字轉貼。
- **狀態**：已整理、整理中、等待讀取（Threads／Facebook／Instagram，等讀取器）、需補內容（讀不到或需登入，例如小紅書、讀不到的 X 貼文；YouTube 影片也先放這裡，不只憑標題編造摘要）。X 單則貼文由 X 官方 oEmbed 讀取後摘要，只有貼文本身、沒有留言，所以 X 卡片沒有留言精華、失效（原文已不存在）、整理失敗。
- **摘要時機**：分享後即時觸發，但等約 2 分鐘把這段時間內分享的連結合成一批；失敗由下一次排程補做。
- **篩選**：關鍵字（比對標題、摘要、重點、留言精華、標籤等）、主題、形式、平台、收藏時間；分頁籤「未讀／全部／處理中與需補內容／已封存」。預設是「未讀」：還沒打開原文、也沒展開「看重點」的卡片（含整理中與需補內容），依收藏時間由新到舊；已讀的收在下方「已讀 N 張」，點開才顯示。不做無限捲動，用「再看 N 張」。Semantic Search 與 AI 問答仍延後到 V2。
- **工具庫**（2026-12-07；2026-12-09 起是導覽上獨立的「工具」入口 `/tools`）：只列 AI 判定為工具的卡片（可安裝或試用的 skill、CLI、App、本地模型等，不限 AI），可依狀態篩選。工具卡片上有一排狀態按鈕「未看／想試／要裝／已安裝／不需要／試過不好用」，按了立即存；判錯的可按「不是工具」移出。狀態同步到 ai-brain 給其他 AI 讀（見 ai-brain 的 README）。
- **GitHub 每週 5 個**（2026-12-12）：每週日週報之後，從 GitHub 找最近一個月新建、星數長得快的 AI 工具 repo（Claude Code skill、MCP、AI agent），AI 依 Shun 已有的工具挑最多 5 個、附一句理由，存成收藏卡片，以「未看」排隊，研究完才出現在今天頁的待處理。少而精，沒有好的就不推。
- **自動收起**（2026-12-22）：不處理也不會越積越多。研究結論是「不需要」（平台不支援、用不到、跟已安裝的重複）或「不是工具」時，AI 直接收起，只限你還沒碰過的未看工具；放上今天頁 14 天沒決定的未看工具，以及 30 天沒動的想試、要裝和還沒輪到的工具，自動改成「不需要」。工具頁會寫收起的理由，按「想試」就回來。卡片存了 14 天自動標已讀，和弦影片轉成練習台的和弦後也自動標已讀；都還搜得到，不會封存或刪除。
- **工具研究與要裝**（2026-12-11）：ai-brain 的 Librarian 每晚研究想試和未看的工具，研究筆記約 2 小時內同步回網站。研究過的工具卡片多一行「研究結論」，點進工具頁 `/tools/<id>` 看研究全文（只能看，在 ai-brain 改），下面是這一步的決定按鈕：研究完的（未看或想試）→ 要裝／不需要／已安裝，一次決定完；還沒研究的未看 → 想試／不需要／已安裝（已經用別的方式裝好的工具，直接按已安裝就會離開今天頁）；要裝 → 已安裝／不需要。按「要裝」會立刻觸發一次 collect，幾分鐘內同步到 ai-brain；之後在 Claude Code 說「裝要裝的工具」，掃描、你同意才裝，裝好再回網站按「已安裝」。「研究完」不另外存：有研究筆記就是。
- **每日上限**：預設 60 筆，避免捷徑 token 外洩時被灌爆或燒光 AI 額度。
- **讀取 Threads 等平台**：2026-12-15 起由 Muse 用使用者本人的帳號唯讀讀取主文與前幾則回覆，不按讚、不留言，遇到限流或帳號警告就停（見 ARCHITECTURE §21）。
- **貼上內容**：讀不到、要登入、或等待讀取的卡片，可以直接貼上原文（或想留下的段落、留言），AI 會用它整理卡片。
- 尚未做（後續階段）：匯入舊收藏、隨手翻、YouTube 頻道。
