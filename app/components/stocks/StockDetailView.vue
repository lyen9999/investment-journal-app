<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import TransactionList from '../transactions/TransactionList.vue'
import type { Currency, Holding, Market, TransactionRecord } from '../../utils/portfolio'
import {
  normalizeStockSelection,
  stockDetailPath,
  type JournalEntry,
  type StockQuote,
  type StockSelection,
} from '../../utils/stock-detail'

interface StockSuggestion {
  selection: StockSelection
  label: string
}

const props = defineProps<{
  selection: StockSelection | null
  invalidRoute: boolean
  suggestions: StockSuggestion[]
  name: string | null
  holding: Holding | null
  quote: StockQuote | null
  quoteLoading: boolean
  quoteError: string
  notes: JournalEntry[]
  transactions: TransactionRecord[]
  authenticated: boolean
  preview: boolean
  dataLoading: boolean
}>()

const emit = defineEmits<{
  search: [selection: StockSelection]
  refresh: []
}>()

const searchForm = reactive<{ market: Market; symbol: string }>({ market: 'TW', symbol: '' })
const searchError = ref('')

watch(() => props.selection, (selection) => {
  if (!selection) return
  searchForm.market = selection.market
  searchForm.symbol = selection.symbol
  searchError.value = ''
}, { immediate: true })

const displayCurrency = computed<Currency>(() => props.selection?.market === 'US' ? 'USD' : 'TWD')
const holdingMarketValue = computed(() => {
  if (!props.holding || !props.quote) return null
  return props.holding.quantity * props.quote.price
})
const holdingPnl = computed(() => {
  if (!props.holding || !props.quote) return null
  return props.holding.quantity * (props.quote.price - props.holding.averageCost)
})

function submitSearch(): void {
  const selection = normalizeStockSelection(searchForm.market, searchForm.symbol)
  if (!selection) {
    searchError.value = '請選擇市場，並輸入 1–20 碼的股票／ETF 代號。'
    return
  }
  searchError.value = ''
  emit('search', selection)
}

function chooseSuggestion(selection: StockSelection): void {
  searchForm.market = selection.market
  searchForm.symbol = selection.symbol
  searchError.value = ''
  emit('search', selection)
}

function marketLabel(market: Market): string {
  return market === 'TW' ? '台股' : '美股'
}

function formatMoney(value: number, currency: Currency): string {
  return `${currency === 'TWD' ? 'NT$' : 'US$'} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatSignedMoney(value: number, currency: Currency): string {
  return `${value >= 0 ? '+' : '-'}${formatMoney(Math.abs(value), currency)}`
}

function formatQuantity(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

function formatDate(value: string): string {
  return value ? value.replaceAll('-', '.') : '尚未取得'
}

function formatDateTime(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '尚未取得'
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(date)
}
</script>

<template>
  <section class="stock-detail-page" aria-labelledby="stock-detail-title">
    <div class="stock-detail-intro">
      <div>
        <p class="page-kicker">查一檔標的</p>
        <h2 id="stock-detail-title">找一檔標的</h2>
        <p class="stock-detail-copy">輸入市場和代號，集中查看價格、持倉、筆記與交易紀錄。</p>
      </div>
      <NuxtLink class="back-link" to="/portfolio">返回我的投資</NuxtLink>
    </div>

    <form class="stock-search" aria-label="搜尋股票或 ETF" @submit.prevent="submitSearch">
      <div class="stock-search-field">
        <label for="stock-market">市場</label>
        <select id="stock-market" v-model="searchForm.market">
          <option value="TW">台股 TW</option>
          <option value="US">美股 US</option>
        </select>
      </div>
      <div class="stock-search-field stock-search-symbol">
        <label for="stock-symbol">股票／ETF 代號</label>
        <input
          id="stock-symbol"
          v-model="searchForm.symbol"
          type="text"
          inputmode="text"
          maxlength="20"
          autocomplete="off"
          spellcheck="false"
          placeholder="例如 2330 或 VOO"
          :aria-invalid="Boolean(searchError)"
          aria-describedby="stock-search-help stock-search-error"
          @input="searchError = ''"
        >
      </div>
      <button class="stock-search-button" type="submit">查看詳情</button>
      <p id="stock-search-help" class="stock-search-help">目前以市場和代號查詢；代號沒有行情時，頁面會清楚標示目前無法取得。</p>
      <p v-if="searchError" id="stock-search-error" class="form-message form-message-error" role="alert">{{ searchError }}</p>
    </form>

    <div v-if="suggestions.length > 0" class="stock-suggestions" aria-label="目前持股捷徑">
      <span>從目前持股查看</span>
      <button v-for="suggestion in suggestions" :key="stockDetailPath(suggestion.selection)" type="button" @click="chooseSuggestion(suggestion.selection)">
        {{ suggestion.label }}
      </button>
    </div>

    <template v-if="selection">
      <section class="stock-panel stock-overview" aria-labelledby="stock-overview-title">
        <div class="stock-panel-head">
          <div>
            <p class="section-label">{{ marketLabel(selection.market) }} {{ selection.market }}</p>
            <h3 id="stock-overview-title">{{ selection.symbol }}<span v-if="name" class="stock-name">{{ name }}</span></h3>
          </div>
          <span class="stock-badge">{{ preview ? '示範資料' : '你的資料' }}</span>
        </div>

        <div v-if="quoteLoading" class="stock-state" role="status">正在取得這檔標的的行情…</div>
        <div v-else-if="quoteError" class="stock-state stock-state-error" role="alert">
          <p>{{ quoteError }}</p>
          <button class="text-link" type="button" @click="emit('refresh')">再試一次</button>
        </div>
        <div v-else-if="quote" class="stock-quote">
          <strong class="stock-price">{{ formatMoney(quote.price, displayCurrency) }}</strong>
          <dl class="stock-quote-meta">
            <div><dt>資料日期</dt><dd>{{ formatDate(quote.dataDate) }}</dd></div>
            <div><dt>來源</dt><dd>{{ quote.source }}</dd></div>
            <div><dt>查詢時間</dt><dd>{{ formatDateTime(quote.fetchedAt) }}</dd></div>
          </dl>
        </div>
        <div v-else class="stock-state">這檔標的目前沒有可用行情。</div>
        <p class="footnote">目前只顯示可取得的價格；沒有歷史價格時，不畫出推測的走勢。</p>
      </section>

      <section class="stock-panel" aria-labelledby="stock-holding-title">
        <div class="stock-panel-head">
          <div>
            <p class="section-label">我的投資</p>
            <h3 id="stock-holding-title">持倉</h3>
          </div>
        </div>
        <p v-if="authenticated && dataLoading" class="stock-empty-copy" role="status">正在載入你的持倉…</p>
        <template v-else-if="holding">
          <div class="stock-metrics">
            <div><span>持有股數</span><strong>{{ formatQuantity(holding.quantity) }} 股</strong></div>
            <div><span>平均成本</span><strong>{{ formatMoney(holding.averageCost, holding.currency) }}</strong></div>
            <div><span>目前市值</span><strong>{{ holdingMarketValue === null ? '尚未取得' : formatMoney(holdingMarketValue, holding.currency) }}</strong></div>
            <div><span>未實現損益</span><strong :class="holdingPnl !== null && holdingPnl >= 0 ? 'positive' : 'negative'">{{ holdingPnl === null ? '尚未取得' : formatSignedMoney(holdingPnl, holding.currency) }}</strong></div>
          </div>
        </template>
        <p v-else class="stock-empty-copy">目前沒有持有這檔標的。這裡仍會保留行情，以及你已關聯的紀錄。</p>
      </section>

      <section class="stock-panel" aria-labelledby="stock-notes-title">
        <div class="stock-panel-head">
          <div>
            <p class="section-label">留給自己的話</p>
            <h3 id="stock-notes-title">關聯筆記</h3>
          </div>
          <NuxtLink v-if="authenticated" class="text-link" to="/notes">到投資筆記</NuxtLink>
        </div>
        <p v-if="!authenticated" class="stock-empty-copy">登入後才能查看自己的筆記；未指定標的的筆記仍在投資筆記頁。</p>
        <p v-else-if="dataLoading" class="stock-empty-copy" role="status">正在載入你的筆記…</p>
        <div v-else-if="notes.length > 0" class="stock-note-list">
          <article v-for="note in notes" :key="note.id" class="stock-note">
            <time :datetime="note.entryDate">{{ formatDate(note.entryDate) }}</time>
            <p>{{ note.content }}</p>
            <div v-if="note.aiSummary" class="journal-ai-summary">
              <span>AI 幫你抓一句重點</span>
              <p>{{ note.aiSummary }}</p>
            </div>
          </article>
        </div>
        <p v-else class="stock-empty-copy">目前沒有關聯到這檔標的的筆記；可以到投資筆記新增一則。</p>
      </section>

      <section class="stock-panel" aria-labelledby="stock-transactions-title">
        <div class="stock-panel-head">
          <div>
            <p class="section-label">留下做過的事</p>
            <h3 id="stock-transactions-title">交易紀錄</h3>
          </div>
          <NuxtLink v-if="authenticated" class="text-link" to="/transactions">到交易紀錄</NuxtLink>
        </div>
        <p v-if="!authenticated" class="stock-empty-copy">登入後才能查看自己的交易紀錄。</p>
        <p v-else-if="dataLoading" class="stock-empty-copy" role="status">正在載入你的交易紀錄…</p>
        <TransactionList
          v-else-if="transactions.length > 0"
          :transactions="transactions"
          :processing-id="null"
          :editable="false"
        />
        <p v-else class="stock-empty-copy">目前沒有這檔標的的交易紀錄。</p>
      </section>

      <p class="stock-disclaimer">這頁是你的資料整理入口，不構成買賣建議。價格、日期和來源會隨資料供應狀態變化。</p>
    </template>

    <div v-else class="stock-empty-state">
      <p class="section-label">開始查詢</p>
      <h3>{{ invalidRoute ? '這個標的網址無法辨識。' : '輸入一個股票或 ETF 代號。' }}</h3>
      <p>{{ invalidRoute ? '請重新選擇市場並輸入有效代號。' : '例如台股 2330，或美股 VOO。查詢後會在這裡集中整理可取得的資料。' }}</p>
    </div>
  </section>
</template>

<style scoped>
.stock-detail-page { display: flex; flex-direction: column; gap: 20px; }
.stock-detail-intro { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
.stock-detail-intro h2 { margin: 4px 0 6px; font-size: 24px; }
.stock-detail-copy { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.7; }
.stock-detail-intro .back-link { flex: 0 0 auto; }
.stock-search { display: grid; grid-template-columns: 150px minmax(180px, 1fr) auto; gap: 12px; align-items: end; padding: 18px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--canvas); }
.stock-search-field { display: flex; flex-direction: column; gap: 6px; color: var(--muted); font-size: 12px; }
.stock-search-field input, .stock-search-field select { min-height: 42px; padding: 9px 10px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--ink); font-size: 13px; }
.stock-search-button { min-height: 42px; padding: 9px 16px; border: .5px solid var(--green); border-radius: var(--radius); background: var(--green); color: var(--surface); font-size: 12px; cursor: var(--cur-add); }
.stock-search-help, .stock-search .form-message { grid-column: 1 / -1; margin: 0; }
.stock-search-help { color: var(--muted); font-size: 11px; line-height: 1.6; }
.stock-suggestions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; color: var(--muted); font-size: 11px; }
.stock-suggestions button { min-height: 34px; padding: 6px 10px; border: .5px solid var(--line); border-radius: 999px; color: var(--green); font-size: 11px; }
.stock-suggestions button:hover { border-color: var(--green); background: var(--green-soft); }
.stock-panel { padding: 22px 24px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.stock-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.stock-panel h3 { margin: 4px 0 0; font-size: 18px; }
.stock-name { margin-left: 10px; color: var(--muted); font-size: 14px; font-weight: 400; }
.stock-badge { display: inline-flex; align-items: center; min-height: 24px; padding: 3px 10px; border: .5px solid var(--line); border-radius: 999px; color: var(--muted); font-family: var(--mono); font-size: 10px; }
.stock-quote { display: flex; align-items: baseline; flex-wrap: wrap; gap: 18px; margin-top: 20px; padding-top: 18px; border-top: .5px solid var(--line); }
.stock-price { font-family: var(--mono); font-size: 32px; font-weight: 450; letter-spacing: -.02em; }
.stock-quote-meta { display: flex; flex-wrap: wrap; gap: 12px 20px; margin: 0; color: var(--muted); font-family: var(--mono); font-size: 10px; }
.stock-quote-meta div { display: flex; gap: 6px; }
.stock-quote-meta dt { color: var(--muted); }
.stock-quote-meta dd { margin: 0; color: var(--ink); }
.stock-state { margin-top: 18px; padding: 14px; border-top: .5px solid var(--line); color: var(--muted); font-size: 13px; }
.stock-state p { margin: 0; }
.stock-state-error { border-left: 2px solid var(--terracotta); background: var(--terracotta-soft); color: var(--ink); }
.stock-state-error .text-link { margin-top: 8px; }
.stock-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 18px; padding-top: 18px; border-top: .5px solid var(--line); }
.stock-metrics div { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.stock-metrics span { color: var(--muted); font-size: 11px; }
.stock-metrics strong { font-family: var(--mono); font-size: 13px; font-weight: 500; }
.stock-empty-copy { margin: 18px 0 0; color: var(--muted); font-size: 13px; line-height: 1.7; }
.stock-note-list { margin-top: 12px; }
.stock-note { padding: 16px 0; border-top: .5px solid var(--line); }
.stock-note:first-child { border-top: 0; }
.stock-note time { color: var(--muted); font-family: var(--mono); font-size: 10px; }
.stock-note > p { margin: 8px 0 0; font-family: var(--serif); font-size: 14px; line-height: 1.9; }
.stock-disclaimer { margin: 0; color: var(--muted); font-size: 11px; line-height: 1.7; }
.stock-empty-state { padding: 34px 24px; border: .5px dashed var(--line); border-radius: var(--radius); background: var(--surface); }
.stock-empty-state h3 { margin: 4px 0 8px; font-size: 18px; }
.stock-empty-state p:last-child { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.8; }

@media (max-width: 720px) {
  .stock-detail-intro { flex-direction: column; }
  .stock-search { grid-template-columns: 1fr; }
  .stock-search-button { width: 100%; }
  .stock-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stock-panel { padding: 18px; }
}
</style>
