<script setup lang="ts">
const portfolioRows = [
  { name: '台股 ETF', ticker: '0050', amount: 'NT$ 442,800', share: '34.5%' },
  { name: '台積電', ticker: '2330', amount: 'NT$ 318,400', share: '24.8%' },
  { name: '美股 ETF', ticker: 'VOO', amount: 'NT$ 267,200', share: '20.8%' },
]

const attentionItems = [
  {
    label: '持有中 · 台積電 2330',
    detail: '收盤價 NT$ 982，低於你設定的留意價格 NT$ 1,000',
    date: '2026.08.17',
    tone: 'watch',
  },
  {
    label: '資料狀態 · 美股市場',
    detail: '最後成功更新 2026.08.15，週末休市，不列為資料過期',
    date: '正常',
    tone: 'quiet',
  },
]

const marketRows = [
  { name: '台灣加權指數', value: '23,412.16', change: '+0.42%', meta: '2026.08.17 · TWSE' },
  { name: 'S&P 500', value: '6,431.37', change: '-0.18%', meta: '2026.08.15 · S&P DJI' },
  { name: '市場緊張程度', value: 'VIX 18.4', change: '中性區間', meta: '2026.08.15 · Cboe' },
  { name: '市場參與廣度', value: '上漲 54%', change: '下跌 46%', meta: '2026.08.15 · S&P 500' },
]

useHead({
  title: '今日一覽｜投資日誌',
  meta: [
    {
      name: 'description',
      content: '用日常、低壓、可理解的方式，看懂自己的投資狀態。',
    },
  ],
})
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar" aria-label="主要導覽">
      <div class="brand-lockup">
        <div class="brand-mark" aria-hidden="true">意</div>
        <div>
          <p class="brand-name">投資日誌</p>
          <p class="brand-caption">低壓看懂自己的錢</p>
        </div>
      </div>

      <div class="nav-group">
        <p class="nav-label">工作區</p>
        <a class="nav-item nav-item-active" href="/" aria-current="page">
          <span class="nav-glyph" aria-hidden="true">◒</span>
          今日一覽
        </a>
        <a class="nav-item" href="#portfolio">
          <span class="nav-glyph" aria-hidden="true">↗</span>
          我的投資
        </a>
        <a class="nav-item" href="#goals">
          <span class="nav-glyph" aria-hidden="true">⌁</span>
          生活目標
        </a>
        <a class="nav-item" href="#notes">
          <span class="nav-glyph" aria-hidden="true">▱</span>
          投資筆記
        </a>
      </div>

      <div class="sidebar-footer">
        <div class="data-status">
          <span class="status-dot" aria-hidden="true"></span>
          <div>
            <p class="data-status-title">資料已更新</p>
            <p class="data-status-detail">2026.08.17 台股收盤後</p>
          </div>
        </div>
        <p class="sidebar-note">資料整理自個人紀錄與每日收盤資料。</p>
      </div>
    </aside>

    <main class="main-content">
      <header class="page-header">
        <div>
          <p class="date-line">星期一，2026 年 8 月 18 日</p>
          <h1>今日一覽</h1>
        </div>
        <div class="header-note">
          <span class="header-note-dot" aria-hidden="true"></span>
          <span>最後更新 09:12（台北時間）</span>
        </div>
      </header>

      <div class="dashboard-stack">
        <section class="module module-summary" aria-labelledby="summary-title">
          <div class="module-heading module-heading-summary">
            <div class="heading-with-mark">
              <span class="section-mark mark-honey" aria-hidden="true">✦</span>
              <div>
                <p class="module-kicker">資料翻譯員</p>
                <h2 id="summary-title">AI 今日中性結論</h2>
              </div>
            </div>
            <span class="neutral-badge">中性整理</span>
          </div>

          <div class="summary-copy">
            <p class="summary-lead">今日投資組合較前次收盤小幅下降，主要變化來自台股持倉；現金比例與生活目標的累積投入金額沒有變化。</p>
            <p class="summary-support">市場指標目前呈現溫和分歧，尚未形成單一方向。這份摘要只整理已更新的資料，不代表買賣建議。</p>
          </div>

          <div class="summary-meta" aria-label="摘要資料來源">
            <div>
              <span>生成時間</span>
              <strong>2026.08.18 09:12</strong>
            </div>
            <div>
              <span>使用資料</span>
              <strong>2026.08.17 收盤</strong>
            </div>
            <div>
              <span>摘要狀態</span>
              <strong class="text-success">資料完整</strong>
            </div>
          </div>
        </section>

        <div class="module-grid module-grid-main">
          <section id="portfolio" class="module module-portfolio" aria-labelledby="portfolio-title">
            <div class="module-heading">
              <div class="heading-with-mark">
                <span class="section-mark mark-slate" aria-hidden="true">↗</span>
                <div>
                  <p class="module-kicker">目前持有</p>
                  <h2 id="portfolio-title">投資組合目前狀態</h2>
                </div>
              </div>
              <span class="data-date">截至 08.17</span>
            </div>

            <div class="portfolio-total">
              <div>
                <p class="metric-label">投資組合總額</p>
                <p class="metric-value">NT$ 1,284,600</p>
              </div>
              <div class="metric-change">
                <strong>−0.84%</strong>
                <span>較前次收盤</span>
              </div>
            </div>

            <div class="allocation-bar" aria-label="資產配置：股票 80.8%，現金 19.2%">
              <span class="allocation-stock"></span>
              <span class="allocation-cash"></span>
            </div>
            <div class="allocation-labels">
              <span><i class="legend-dot legend-stock" aria-hidden="true"></i>股票 <strong>80.8%</strong></span>
              <span><i class="legend-dot legend-cash" aria-hidden="true"></i>現金 <strong>19.2%</strong></span>
            </div>

            <div class="portfolio-list">
              <div v-for="row in portfolioRows" :key="row.ticker" class="portfolio-row">
                <div>
                  <strong>{{ row.name }}</strong>
                  <span>{{ row.ticker }}</span>
                </div>
                <div class="portfolio-row-value">
                  <strong>{{ row.amount }}</strong>
                  <span>{{ row.share }}</span>
                </div>
              </div>
            </div>
          </section>

          <section id="goals" class="module module-goal" aria-labelledby="goal-title">
            <div class="module-heading">
              <div class="heading-with-mark">
                <span class="section-mark mark-green" aria-hidden="true">⌁</span>
                <div>
                  <p class="module-kicker">一個正在累積的方向</p>
                  <h2 id="goal-title">生活目標</h2>
                </div>
              </div>
              <span class="data-date">台幣</span>
            </div>

            <div class="goal-title-row">
              <div>
                <p class="metric-label">六年後的自住房準備金</p>
                <p class="goal-date">預計 2032.06.30</p>
              </div>
              <strong class="goal-percent">34.6%</strong>
            </div>
            <div class="goal-progress" role="progressbar" aria-label="自住房準備金進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="34.6">
              <span></span>
            </div>
            <div class="goal-numbers">
              <div>
                <span>累積投入</span>
                <strong>NT$ 1,730,000</strong>
              </div>
              <div>
                <span>目標金額</span>
                <strong>NT$ 5,000,000</strong>
              </div>
            </div>
            <p class="goal-note">距離目標尚有 NT$ 3,270,000。此數值只呈現目前紀錄，不估算達成機率。</p>
          </section>
        </div>

        <div class="module-grid module-grid-secondary">
          <section class="module module-attention" aria-labelledby="attention-title">
            <div class="module-heading">
              <div class="heading-with-mark">
                <span class="section-mark mark-amber" aria-hidden="true">!</span>
                <div>
                  <p class="module-kicker">條件與資料狀態</p>
                  <h2 id="attention-title">需要留意</h2>
                </div>
              </div>
              <span class="data-date">2 筆</span>
            </div>

            <div class="attention-list">
              <div v-for="item in attentionItems" :key="item.label" class="attention-row">
                <span class="attention-indicator" :class="`indicator-${item.tone}`" aria-hidden="true"></span>
                <div class="attention-copy">
                  <strong>{{ item.label }}</strong>
                  <p>{{ item.detail }}</p>
                </div>
                <span class="attention-date" :class="`date-${item.tone}`">{{ item.date }}</span>
              </div>
            </div>
            <p class="module-footnote">需要留意只表示條件成立或資料狀態，不代表風險判斷。</p>
          </section>

          <section class="module module-market" aria-labelledby="market-title">
            <div class="module-heading">
              <div class="heading-with-mark">
                <span class="section-mark mark-blue" aria-hidden="true">≋</span>
                <div>
                  <p class="module-kicker">原始指標</p>
                  <h2 id="market-title">市場背景</h2>
                </div>
              </div>
              <span class="data-date">台股／美股</span>
            </div>

            <div class="market-list">
              <div v-for="row in marketRows" :key="row.name" class="market-row">
                <div class="market-name">
                  <strong>{{ row.name }}</strong>
                  <span>{{ row.meta }}</span>
                </div>
                <div class="market-value">
                  <strong>{{ row.value }}</strong>
                  <span>{{ row.change }}</span>
                </div>
              </div>
            </div>
            <p class="module-footnote">市場背景提供指標與日期，不合併成單一市場分數。</p>
          </section>
        </div>
      </div>

      <footer class="page-footer">
        <span>僅整理個人紀錄與市場資料，不構成投資建議。</span>
        <span id="notes">資料日期與來源均以各模組標示為準。</span>
      </footer>
    </main>
  </div>
</template>

<style>
:root {
  --bg: oklch(1 0 0);
  --surface: oklch(0.977 0.008 68);
  --surface-soft: oklch(0.958 0.014 68);
  --ink: oklch(0.22 0.025 58);
  --muted: oklch(0.48 0.025 58);
  --quiet: oklch(0.62 0.018 58);
  --line: oklch(0.88 0.018 68);
  --line-strong: oklch(0.81 0.026 68);
  --honey: oklch(0.58 0.15 68);
  --honey-soft: oklch(0.92 0.065 84);
  --slate: oklch(0.35 0.06 225);
  --slate-soft: oklch(0.94 0.022 225);
  --green: oklch(0.48 0.11 155);
  --green-soft: oklch(0.93 0.04 155);
  --blue: oklch(0.5 0.1 255);
  --blue-soft: oklch(0.94 0.028 255);
  --shadow: 0 2px 12px oklch(0.35 0.025 58 / 0.06);
  font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: var(--ink);
  background: var(--bg);
  font-synthesis: none;
}

* {
  box-sizing: border-box;
}

html {
  background: var(--bg);
}

body {
  margin: 0;
  min-width: 320px;
  background: var(--bg);
}

a {
  color: inherit;
  text-decoration: none;
}

a {
  -webkit-tap-highlight-color: transparent;
}

.app-shell {
  display: flex;
  min-height: 100vh;
  background: var(--bg);
}

.sidebar {
  display: flex;
  flex: 0 0 248px;
  flex-direction: column;
  padding: 34px 18px 24px;
  border-right: 1px solid var(--line);
  background: var(--surface);
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 12px;
}

.brand-mark {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 10px;
  background: var(--honey);
  color: oklch(0.99 0 0);
  font-size: 17px;
  font-weight: 700;
}

.brand-name,
.brand-caption,
.nav-label,
.data-status-title,
.data-status-detail,
.sidebar-note,
.date-line,
.module-kicker,
.summary-lead,
.summary-support,
.metric-label,
.goal-date,
.goal-note,
.module-footnote,
.page-footer {
  margin: 0;
}

.brand-name {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.brand-caption {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}

.nav-group {
  margin-top: 58px;
}

.nav-label {
  padding: 0 12px 10px;
  color: var(--quiet);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  margin: 2px 0;
  padding: 0 12px;
  border-radius: 10px;
  color: var(--muted);
  font-size: 13px;
  transition: background-color 180ms ease-out, color 180ms ease-out;
}

.nav-item:hover,
.nav-item:focus-visible {
  background: var(--surface-soft);
  color: var(--ink);
  outline: none;
}

.nav-item-active {
  background: var(--honey-soft);
  color: var(--ink);
  font-weight: 700;
}

.nav-glyph {
  display: inline-grid;
  width: 18px;
  place-items: center;
  color: var(--quiet);
  font-size: 16px;
}

.nav-item-active .nav-glyph {
  color: var(--honey);
}

.sidebar-footer {
  margin-top: auto;
  padding: 0 12px;
}

.data-status {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg);
}

.status-dot,
.header-note-dot {
  display: inline-block;
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin-top: 4px;
  border-radius: 50%;
  background: var(--green);
}

.data-status-title {
  font-size: 12px;
  font-weight: 700;
}

.data-status-detail {
  margin-top: 3px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.45;
}

.sidebar-note {
  margin-top: 14px;
  color: var(--quiet);
  font-size: 10px;
  line-height: 1.55;
}

.main-content {
  width: min(100%, 1180px);
  margin: 0 auto;
  padding: 58px 54px 32px;
}

.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 29px;
}

.date-line {
  margin-bottom: 9px;
  color: var(--muted);
  font-size: 12px;
}

h1,
h2,
p {
  text-wrap: pretty;
}

h1,
h2 {
  margin: 0;
  color: var(--ink);
  font-weight: 700;
  letter-spacing: -0.025em;
  text-wrap: balance;
}

h1 {
  font-size: 30px;
  line-height: 1.12;
}

h2 {
  font-size: 16px;
  line-height: 1.3;
}

.header-note {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 3px;
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
}

.dashboard-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.module-grid {
  display: grid;
  gap: 18px;
}

.module-grid-main {
  grid-template-columns: minmax(0, 1.2fr) minmax(300px, 0.8fr);
}

.module-grid-secondary {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.module {
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.module-summary {
  padding: 27px 30px 24px;
  border-color: var(--line-strong);
  background: var(--bg);
}

.module-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.heading-with-mark {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.section-mark {
  display: inline-grid;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  place-items: center;
  border-radius: 9px;
  font-size: 15px;
  font-weight: 700;
}

.mark-honey {
  background: var(--honey-soft);
  color: var(--honey);
}

.mark-slate {
  background: var(--slate-soft);
  color: var(--slate);
}

.mark-green {
  background: var(--green-soft);
  color: var(--green);
}

.mark-amber {
  background: var(--honey-soft);
  color: var(--honey);
}

.mark-blue {
  background: var(--blue-soft);
  color: var(--blue);
}

.module-kicker {
  margin-bottom: 5px;
  color: var(--quiet);
  font-size: 10px;
  line-height: 1.2;
}

.neutral-badge,
.data-date {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  white-space: nowrap;
  font-size: 10px;
  font-weight: 700;
}

.neutral-badge {
  background: var(--slate);
  color: oklch(0.99 0 0);
}

.data-date {
  background: var(--bg);
  color: var(--muted);
  font-weight: 500;
}

.summary-copy {
  max-width: 760px;
  margin: 25px 0 24px 40px;
}

.summary-lead {
  max-width: 68ch;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.65;
  letter-spacing: -0.01em;
}

.summary-support {
  max-width: 72ch;
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.75;
}

.summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 26px;
  margin-left: 40px;
  padding-top: 17px;
  border-top: 1px solid var(--line);
}

.summary-meta div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.summary-meta span,
.summary-meta strong {
  font-size: 10px;
}

.summary-meta span {
  color: var(--quiet);
}

.summary-meta strong {
  font-weight: 600;
}

.text-success {
  color: var(--green);
}

.portfolio-total {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin: 30px 0 22px;
}

.metric-label {
  color: var(--muted);
  font-size: 11px;
}

.metric-value {
  margin: 6px 0 0;
  color: var(--ink);
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1;
}

.metric-change {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.metric-change strong {
  color: var(--slate);
  font-size: 14px;
}

.metric-change span {
  color: var(--quiet);
  font-size: 10px;
}

.allocation-bar,
.goal-progress {
  display: flex;
  overflow: hidden;
  height: 10px;
  border-radius: 999px;
  background: var(--surface-soft);
}

.allocation-stock {
  width: 80.8%;
  background: var(--slate);
}

.allocation-cash {
  width: 19.2%;
  background: var(--honey);
}

.allocation-labels {
  display: flex;
  gap: 17px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 10px;
}

.allocation-labels span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.allocation-labels strong {
  color: var(--ink);
}

.legend-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.legend-stock {
  background: var(--slate);
}

.legend-cash {
  background: var(--honey);
}

.portfolio-list,
.attention-list,
.market-list {
  margin-top: 22px;
  border-top: 1px solid var(--line);
}

.portfolio-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 13px 0;
  border-bottom: 1px solid var(--line);
}

.portfolio-row div,
.portfolio-row-value,
.market-name,
.market-value {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.portfolio-row strong,
.market-row strong {
  font-size: 12px;
  font-weight: 650;
}

.portfolio-row span,
.market-row span {
  color: var(--muted);
  font-size: 10px;
}

.portfolio-row-value {
  align-items: flex-end;
}

.portfolio-row-value span {
  color: var(--quiet);
}

.goal-title-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-top: 31px;
}

.goal-date {
  margin-top: 5px;
  color: var(--quiet);
  font-size: 10px;
}

.goal-percent {
  color: var(--green);
  font-size: 25px;
  letter-spacing: -0.03em;
}

.goal-progress {
  height: 11px;
  margin-top: 24px;
}

.goal-progress span {
  width: 34.6%;
  border-radius: inherit;
  background: var(--green);
}

.goal-numbers {
  display: flex;
  justify-content: space-between;
  gap: 15px;
  margin-top: 13px;
}

.goal-numbers div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.goal-numbers div:last-child {
  align-items: flex-end;
  text-align: right;
}

.goal-numbers span {
  color: var(--quiet);
  font-size: 10px;
}

.goal-numbers strong {
  font-size: 12px;
  font-weight: 650;
}

.goal-note {
  margin-top: 24px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 11px;
  line-height: 1.6;
}

.attention-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 11px;
  padding: 15px 0;
  border-bottom: 1px solid var(--line);
}

.attention-indicator {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-top: 4px;
  border-radius: 50%;
}

.indicator-watch {
  background: var(--honey);
}

.indicator-quiet {
  background: var(--green);
}

.attention-copy {
  min-width: 0;
}

.attention-copy strong {
  display: block;
  font-size: 12px;
  font-weight: 650;
}

.attention-copy p {
  margin: 5px 0 0;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.55;
}

.attention-date {
  padding-top: 1px;
  color: var(--quiet);
  font-size: 10px;
  white-space: nowrap;
}

.date-watch {
  color: var(--honey);
  font-weight: 700;
}

.module-footnote {
  margin-top: 15px;
  color: var(--quiet);
  font-size: 10px;
  line-height: 1.55;
}

.market-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}

.market-value {
  align-items: flex-end;
  text-align: right;
}

.market-value span {
  color: var(--slate);
}

.page-footer {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  padding: 25px 3px 0;
  color: var(--quiet);
  font-size: 10px;
  line-height: 1.5;
}

@media (max-width: 960px) {
  .sidebar {
    flex-basis: 214px;
  }

  .main-content {
    padding-right: 30px;
    padding-left: 30px;
  }

  .module-grid-main {
    grid-template-columns: minmax(0, 1fr) minmax(270px, 0.78fr);
  }
}

@media (max-width: 760px) {
  .app-shell {
    display: block;
  }

  .sidebar {
    display: block;
    padding: 18px 20px 13px;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }

  .brand-lockup {
    padding: 0;
  }

  .nav-group {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 20px;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .nav-group::-webkit-scrollbar {
    display: none;
  }

  .nav-label {
    display: none;
  }

  .nav-item {
    flex: 0 0 auto;
    min-height: 40px;
    padding: 0 11px;
    font-size: 12px;
  }

  .nav-glyph {
    width: auto;
    font-size: 14px;
  }

  .sidebar-footer {
    display: none;
  }

  .main-content {
    padding: 32px 20px 26px;
  }

  .page-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 22px;
  }

  .header-note {
    padding-bottom: 0;
  }

  .module-grid-main,
  .module-grid-secondary {
    grid-template-columns: 1fr;
  }

  .module-summary {
    padding: 23px 20px 20px;
  }

  .module {
    padding: 21px 20px;
  }

  .summary-copy,
  .summary-meta {
    margin-left: 0;
  }

  .summary-lead {
    font-size: 16px;
  }

  .summary-meta {
    gap: 17px 25px;
  }

  .page-footer {
    flex-direction: column;
    gap: 4px;
    padding-top: 21px;
  }
}

@media (max-width: 480px) {
  .main-content {
    padding-right: 15px;
    padding-left: 15px;
  }

  .module {
    padding-right: 16px;
    padding-left: 16px;
  }

  .module-summary {
    padding-right: 16px;
    padding-left: 16px;
  }

  .module-heading {
    gap: 8px;
  }

  .heading-with-mark {
    gap: 9px;
  }

  .section-mark {
    width: 25px;
    height: 25px;
    flex-basis: 25px;
    font-size: 13px;
  }

  h2 {
    font-size: 15px;
  }

  .neutral-badge,
  .data-date {
    padding-right: 7px;
    padding-left: 7px;
    font-size: 9px;
  }

  .metric-value {
    font-size: 24px;
  }

  .portfolio-total {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
  }

  .metric-change {
    align-items: flex-start;
  }

  .attention-row {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .attention-date {
    grid-column: 2;
    padding-top: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}
</style>
