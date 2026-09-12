# Nuxt Minimal Starter

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Make sure to install dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## 行情來源

投資組合行情與市場背景都由 server 端依序嘗試，不把金鑰送到瀏覽器：

- 投資組合台股：Fugle → FinMind → Yahoo Finance（yfinance）→ 臺灣證交所 OpenAPI
- 投資組合美股：Yahoo Finance（yfinance）→ Alpha Vantage → FRED
- 市場背景台灣加權指數：臺灣證交所 MI_INDEX → Yahoo Finance `^TWII`
- 市場背景 S&P 500：FRED `SP500` → Yahoo Finance `^GSPC`
- 市場背景 VIX：FRED `VIXCLS` → Yahoo Finance `^VIX`
- 市場背景 Nasdaq 100：Yahoo Finance `^NDX`
- 市場背景台股 Breadth：臺灣證交所 `twtazu_od` 整體市場的上漲／下跌／平盤家數；摘要資料過舊時，改用 TWSE `STOCK_DAY_ALL` 並嘗試合併櫃買中心每日收盤資料計算
- 市場背景 S&P 500 Breadth：公開 S&P 500 成分股清單（Wikipedia API）＋Yahoo Finance 每日收盤價計算上漲／下跌／平盤家數
- USD/TWD 匯率：Frankfurter（ECB）→ ExchangeRate-API

Yahoo Finance 與 TWSE 不需要金鑰；Fugle、Alpha Vantage、FRED 使用 `.env` 中的 API 金鑰，FinMind token 可選。市場廣度的「淨」數值為上漲家數減下跌家數，不作為買賣訊號。市場背景每日保存到 `market_daily_snapshots`，USD/TWD 每日匯率保存到 `exchange_rate_daily_snapshots`，所有訪客可讀取，只有 server-side `NUXT_SUPABASE_SERVICE_ROLE_KEY` 可寫入。

登入後可在「我的帳號」分別調整台股與美股的來源順序；行情 API 會在 server 端驗證並依序 fallback，畫面顯示每筆行情的實際來源、資料日期與不可用狀態。偏好表為 `user_quote_preferences`，尚未套用最新 `supabase/setup.sql` 時會先使用目前裝置保存。

登入後也可在「我的帳號」調整 AI 摘要開關、長度與段落／條列格式；投資組合可覆寫帳號預設，投資筆記預設不提供給 AI。只有使用者主動開啟筆記授權時，今日結論才會使用最新最多 8 則筆記；單則筆記整理仍需逐則主動觸發。偏好表為 `user_ai_preferences`，尚未套用最新 `supabase/setup.sql` 時會先使用目前裝置保存。

投資組合總額、配置、現金換算與資產快照可顯示為 TWD 或 USD；個別持股價格、平均成本與交易紀錄維持原始幣別。每日資產快照以 TWD 保存當日基準值與當天匯率，歷史趨勢不會被今天的匯率改寫。

第一次使用市場背景前，請在 Supabase SQL Editor 執行 `supabase/setup.sql`，並在 `.env` 補上只供 server 使用的 `NUXT_SUPABASE_SERVICE_ROLE_KEY`。這個 key 不可放在任何 `NUXT_PUBLIC_*` 變數中。

## 帳號與管理者

登入採 Google OAuth；新帳號預設為啟用的一般使用者。帳號停用會立即阻止投資資料讀寫，但保留資料，管理者可重新啟用；刪除則會永久刪除 Auth 帳號與個人投資資料。刪除操作需要輸入 `DELETE` 並再次確認，管理清單中的刪除按鈕標示為 Danger Zone。

第一次設定管理者時，先在正確的 Supabase 專案執行最新的 `supabase/setup.sql`，再從 SQL Editor 找到自己的使用者 ID 並手動升級一次：

```sql
select id, email from auth.users order by created_at;

update public.account_profiles
set role = 'admin', updated_at = now()
where user_id = '替換成你的 user id';
```

管理頁只顯示帳號 metadata、系統狀態與非敏感設定，不提供查看他人投資內容，也不在瀏覽器顯示 API key。`NUXT_SUPABASE_SERVICE_ROLE_KEY` 只可放在 server／部署環境；若停用帳號仍持有尚未過期的 JWT，後端與 RLS 會以目前帳號狀態再次阻擋敏感操作。

### 交易資料完整性

執行最新的 `supabase/setup.sql` 後，交易會改用版本與快照保存：

- 起算資產可以修正；每次修正都建立新的起算版本，舊資料不會被刪除。
- 按下「編輯」會建立新交易版本，舊版本保留在變更紀錄中。
- 「作廢」只會排除該交易的計算，不會刪除資料；之後可以恢復有效。
- 每次起算資產或交易狀態變更，都會保存完整的投資組合快照。
- 若手機與電腦同時修改，較舊畫面會收到提示，重新載入後再保存。
- 記錄交易時可自行輸入手續費與交易稅；買入會計入現金支出與持股平均成本，賣出會從入帳現金扣除。
- 記錄現金股利時輸入實際入帳總額；它會按入帳日期加入對應幣別現金，不自動推估每股股利、預扣稅或券商規則。
- 費用、現金股利與除權息現金都不自動推定券商或稅務規則；已實現損益依有效賣出與企業事件調整後的加權平均成本推導，按台幣／美元分開顯示。股票股利、拆股／合併與除權息會保存生效日、保留原始版本，並重算後續持股與現金。

這份 SQL 會自動將既有交易視為第 1 版有效交易；過去已永久刪除的資料無法恢復。之後不要直接在 Supabase 資料表新增或修改交易或企業事件，請從網站操作，才能保留版本與快照。

市場背景手動更新目前依 client IP 每 10 分鐘最多一次，全站外部刷新 5 分鐘最多一次；這是單一 server process 的 MVP 保護，正式多機部署前應改用共享儲存的限流機制。一般讀取會先使用當天的共享快照。

## 每日批次

`.github/workflows/daily-batch.yml` 會在台灣時間每天 08:30 呼叫 `POST /api/jobs/daily-batch`，也可以從 GitHub Actions 手動執行。批次會：

1. 建立或重跑當日 `job_runs`。
2. 讀取已設定起始資產的投資組合，取得完整行情後保存 `daily_asset_snapshots`。
3. 取得當日共享 USD/TWD 匯率，將匯率日期與來源一併寫入資產快照。
4. 保存每位使用者的 `daily_data_status`；行情不完整時標記 `partial`，不保存不完整快照或 AI 結論。
5. 依帳號與投資組合 AI 偏好生成並保存 `daily_ai_conclusions`；AI 關閉時仍保留原始資料，AI 失敗時保留快照並標記結論階段失敗。

部署 Nuxt server 後，在 GitHub repository secrets 設定 `DAILY_BATCH_URL`（例如 `https://你的部署網域`）與 `DAILY_BATCH_SECRET`；server 的 `.env` 需設定相同的 `NUXT_DAILY_BATCH_SECRET`、`NUXT_SUPABASE_SERVICE_ROLE_KEY`，以及行情／Gemini 金鑰。先在 Supabase SQL Editor 執行最新的 `supabase/setup.sql`。

同一日期已成功的批次會直接回傳既有 `JobRun`；`partial` 或 `failed` 可重新執行。這是單一 server endpoint 的 MVP 排程，後續若改用 Supabase Cron，只需讓 Cron 呼叫同一個 endpoint。

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.
