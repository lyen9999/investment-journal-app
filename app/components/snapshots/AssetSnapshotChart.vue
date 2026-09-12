<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { AssetSnapshot } from '../../utils/asset-snapshots'
import { convertAmount, type Currency } from '../../utils/portfolio'

const props = defineProps<{
  snapshots: AssetSnapshot[]
  displayCurrency: Currency
}>()

const showDetails = shallowRef(false)

const orderedSnapshots = computed(() =>
  [...props.snapshots].sort((left, right) => left.snapshotDate.localeCompare(right.snapshotDate)),
)

const displaySnapshots = computed(() => orderedSnapshots.value.filter((snapshot) =>
  props.displayCurrency === 'TWD' || snapshot.usdToTwd !== null,
))
const recentFirstSnapshots = computed(() => [...displaySnapshots.value].reverse())
const latestSnapshot = computed(() => displaySnapshots.value.at(-1) ?? null)
const firstSnapshot = computed(() => displaySnapshots.value[0] ?? null)
const hasHistory = computed(() => displaySnapshots.value.length >= 2)
const hasMissingHistoricalRate = computed(() =>
  props.displayCurrency === 'USD' && displaySnapshots.value.length < orderedSnapshots.value.length,
)
const change = computed(() => {
  const latest = latestSnapshot.value
  const first = firstSnapshot.value
  return hasHistory.value && latest && first
    ? snapshotAmount(latest, latest.totalValue)! - snapshotAmount(first, first.totalValue)!
    : null
})

const chartPoints = computed(() => {
  if (!hasHistory.value) return ''

  const values = displaySnapshots.value.map((snapshot) => snapshotAmount(snapshot, snapshot.totalValue)!)
  const minimum = Math.min(...values)
  const maximum = Math.max(...values)
  const spread = maximum - minimum || 1

  return values.map((value, index) => {
    const x = 12 + (index / (values.length - 1)) * 296
    const y = 128 - ((value - minimum) / spread) * 104
    return `${x},${y}`
  }).join(' ')
})

function snapshotAmount(snapshot: AssetSnapshot, value: number): number | null {
  if (props.displayCurrency === 'TWD') return value
  if (snapshot.usdToTwd === null) return null
  return convertAmount(value, 'TWD', props.displayCurrency, snapshot.usdToTwd)
}

function formatMoney(value: number): string {
  return `${props.displayCurrency === 'TWD' ? 'NT$' : 'US$'} ${Math.round(value).toLocaleString('en-US')}`
}

function formatSnapshotMoney(snapshot: AssetSnapshot, value: number): string {
  const amount = snapshotAmount(snapshot, value)
  return amount === null ? '沒有資料' : formatMoney(amount)
}

function formatSignedMoney(value: number | null): string {
  if (value === null) return '沒有資料'
  return `${value >= 0 ? '+' : '−'}${formatMoney(Math.abs(value))}`
}

function formatSnapshotSignedMoney(snapshot: AssetSnapshot, value: number | null): string {
  if (value === null) return '沒有資料'
  const amount = snapshotAmount(snapshot, value)
  return amount === null ? '沒有資料' : formatSignedMoney(amount)
}

function formatBreakdownMoney(snapshot: AssetSnapshot, value: number | null): string {
  return formatSnapshotSignedMoney(snapshot, value)
}

function transactionCountLabel(snapshot: AssetSnapshot): string {
  const count = snapshot.details?.breakdown.transactions.length ?? 0
  return count > 0 ? `${count} 筆` : '沒有'
}

function transactionLabel(transaction: NonNullable<AssetSnapshot['details']>['breakdown']['transactions'][number]): string {
  const kind = transaction.kind === 'trade'
    ? transaction.side === 'sell' ? '賣出' : '買入'
    : '現金股利'
  return `${kind}・${transaction.symbol}・${formatTransactionDate(transaction.occurredAt)}`
}

function currencyLabel(): string {
  return props.displayCurrency === 'TWD' ? '台幣' : '美元'
}

function formatDate(value: string): string {
  return value.replaceAll('-', '.')
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(new Date(value))
}

function formatTransactionDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '日期沒有記錄'
  return formatDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(date))
}
</script>

<template>
  <div v-if="latestSnapshot" class="snapshot-chart">
    <button
      class="snapshot-chart-trigger"
      type="button"
      aria-controls="asset-snapshot-details"
      :aria-expanded="showDetails"
      @click="showDetails = !showDetails"
    >
      <span class="snapshot-toggle-title">看看每日資產明細（{{ currencyLabel() }}）</span>
      <span class="snapshot-toggle-hint">點圖表或按 Enter 展開</span>
      <span class="snapshot-summary">
        <span class="snapshot-summary-item">
          <span>最近一筆總資產</span>
          <strong>{{ formatSnapshotMoney(latestSnapshot, latestSnapshot.totalValue) }}</strong>
        </span>
        <span class="snapshot-summary-item">
          <span>最近一筆未實現損益</span>
          <strong :class="{ positive: (latestSnapshot.unrealizedPnl ?? 0) > 0, negative: (latestSnapshot.unrealizedPnl ?? 0) < 0 }">
            {{ formatSnapshotSignedMoney(latestSnapshot, latestSnapshot.unrealizedPnl) }}
          </strong>
        </span>
        <span class="snapshot-summary-item">
          <span>這段期間變化</span>
          <strong :class="{ positive: (change ?? 0) > 0, negative: (change ?? 0) < 0 }">
            {{ change === null ? '—' : `${change >= 0 ? '+' : '−'}${formatMoney(Math.abs(change))}` }}
          </strong>
        </span>
      </span>
      <span v-if="!hasHistory" class="snapshot-empty">目前只有 1 筆資料，再多一個日期才看得到趨勢線。</span>
      <span v-if="hasMissingHistoricalRate" class="snapshot-warning">有些舊快照沒有儲存匯率，切換美元時只顯示能換算的日期。</span>
      <svg
        v-if="hasHistory"
        class="snapshot-line"
        viewBox="0 0 320 140"
        role="img"
        :aria-label="`${firstSnapshot?.snapshotDate} 至 ${latestSnapshot.snapshotDate}，共 ${displaySnapshots.length} 筆總資產紀錄`"
      >
        <line x1="12" y1="128" x2="308" y2="128" class="snapshot-axis"></line>
        <polyline :points="chartPoints" class="snapshot-path"></polyline>
      </svg>
      <span v-if="hasHistory" class="snapshot-dates">
        <span>{{ formatDate(firstSnapshot?.snapshotDate ?? '') }}</span>
        <span>{{ formatDate(latestSnapshot.snapshotDate) }}</span>
      </span>
    </button>

    <div v-if="showDetails" id="asset-snapshot-details" class="snapshot-detail-list">
      <article v-for="snapshot in recentFirstSnapshots" :key="snapshot.id" class="snapshot-detail">
        <div class="snapshot-detail-head">
          <time :datetime="snapshot.snapshotDate">資料日期 {{ formatDate(snapshot.snapshotDate) }}</time>
          <span>更新時間 {{ formatDateTime(snapshot.createdAt) }}</span>
        </div>
        <dl class="snapshot-detail-values">
          <div>
            <dt>總資產</dt>
            <dd>{{ formatSnapshotMoney(snapshot, snapshot.totalValue) }}</dd>
          </div>
          <div>
            <dt>未實現損益</dt>
            <dd :class="{ positive: (snapshot.unrealizedPnl ?? 0) > 0, negative: (snapshot.unrealizedPnl ?? 0) < 0 }">
              {{ formatSnapshotSignedMoney(snapshot, snapshot.unrealizedPnl) }}
            </dd>
          </div>
        </dl>
        <template v-if="snapshot.details">
          <p class="snapshot-breakdown-title">和上一筆快照相比</p>
          <dl class="snapshot-breakdown-values">
            <div>
              <dt>個股價格變動</dt>
              <dd :class="{ positive: (snapshot.details.breakdown.stockPriceChange ?? 0) > 0, negative: (snapshot.details.breakdown.stockPriceChange ?? 0) < 0 }">
                {{ formatBreakdownMoney(snapshot, snapshot.details.breakdown.stockPriceChange) }}
              </dd>
            </div>
            <div>
              <dt>匯率變動</dt>
              <dd :class="{ positive: (snapshot.details.breakdown.exchangeRateChange ?? 0) > 0, negative: (snapshot.details.breakdown.exchangeRateChange ?? 0) < 0 }">
                {{ formatBreakdownMoney(snapshot, snapshot.details.breakdown.exchangeRateChange) }}
              </dd>
            </div>
            <div>
              <dt>新增交易</dt>
              <dd>{{ transactionCountLabel(snapshot) }}</dd>
            </div>
            <div>
              <dt>現金變化</dt>
              <dd :class="{ positive: (snapshot.details.breakdown.cashChange ?? 0) > 0, negative: (snapshot.details.breakdown.cashChange ?? 0) < 0 }">
                {{ formatBreakdownMoney(snapshot, snapshot.details.breakdown.cashChange) }}
              </dd>
            </div>
          </dl>
          <ul v-if="snapshot.details.breakdown.transactions.length" class="snapshot-transactions">
            <li v-for="transaction in snapshot.details.breakdown.transactions" :key="transaction.id">
              {{ transactionLabel(transaction) }}
            </li>
          </ul>
          <dl v-if="snapshot.details.breakdown.dataNotUpdated.length" class="snapshot-breakdown-status">
            <div>
              <dt>資料尚未更新</dt>
              <dd>{{ snapshot.details.breakdown.dataNotUpdated.join('；') }}</dd>
            </div>
          </dl>
          <p class="snapshot-breakdown-note">新增交易只列出期間內紀錄；現金變化已排除買賣造成的現金移動。</p>
        </template>
        <p v-else class="snapshot-breakdown-status">資料尚未更新：這筆歷史快照沒有拆解資料。</p>
        <p class="snapshot-source">資料來源：{{ snapshot.source ?? '舊快照沒有記錄' }}</p>
        <p class="snapshot-source">
          <template v-if="snapshot.usdToTwd !== null">
            匯率：1 USD = {{ snapshot.usdToTwd.toFixed(4) }} TWD（{{ snapshot.exchangeRateDate ?? '日期沒有記錄' }}；{{ snapshot.exchangeRateSource ?? '來源沒有記錄' }}）
          </template>
          <template v-else>這筆歷史快照沒有記錄匯率</template>
        </p>
      </article>
    </div>
  </div>
  <p v-else-if="snapshots.length > 0" class="snapshot-empty">
    {{ props.displayCurrency === 'USD' ? '目前的歷史快照沒有可用匯率，切回台幣就能查看。' : '目前還沒有可顯示的資產快照。' }}
  </p>
  <p v-else class="snapshot-empty">登入並更新行情後，系統每天會留下第一筆快照。</p>
</template>

<style scoped>
.snapshot-chart { margin-top: 18px; }
.snapshot-chart-trigger {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  color: inherit;
  text-align: left;
  background: transparent;
  cursor: pointer;
  font: inherit;
}
.snapshot-chart-trigger:focus-visible { outline: 2px solid var(--sky); outline-offset: 5px; }
.snapshot-toggle-title { display: inline-block; font-size: 12px; font-weight: 600; }
.snapshot-toggle-hint { margin-left: 8px; color: var(--quiet); font-size: 10px; }
.snapshot-summary { display: flex; justify-content: space-between; gap: 16px; margin-top: 12px; }
.snapshot-summary-item { display: grid; gap: 3px; }
.snapshot-summary-item:last-child { text-align: right; }
.snapshot-summary-item > span,
.snapshot-dates,
.snapshot-detail-head,
.snapshot-detail-values dt,
.snapshot-source {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}
.snapshot-summary-item strong { font-family: var(--mono); font-size: 13px; font-weight: 600; }
.positive { color: var(--leaf); }
.negative { color: var(--terracotta); }
.snapshot-line { display: block; width: 100%; height: auto; margin-top: 14px; }
.snapshot-axis { stroke: var(--line-light); stroke-width: 1; }
.snapshot-path { fill: none; stroke: var(--sky); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.snapshot-dates { display: flex; justify-content: space-between; margin-top: 2px; }
.snapshot-empty { display: block; margin: 16px 0 0; color: var(--muted); font-size: 11px; }
.snapshot-warning { display: block; margin-top: 8px; color: var(--ochre); font-size: 10px; }
.snapshot-detail-list { display: grid; gap: 12px; margin-top: 18px; }
.snapshot-detail { padding-top: 12px; border-top: 1px solid var(--line-light); }
.snapshot-detail-head { display: flex; justify-content: space-between; gap: 12px; }
.snapshot-detail-values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 12px 0 0; }
.snapshot-detail-values div { display: grid; gap: 3px; }
.snapshot-detail-values dd { margin: 0; font-family: var(--mono); font-size: 13px; font-weight: 600; }
.snapshot-breakdown-title { margin: 16px 0 0; color: var(--quiet); font-size: 10px; font-weight: 600; }
.snapshot-breakdown-values { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 10px 0 0; }
.snapshot-breakdown-values div,
.snapshot-breakdown-status div { display: grid; gap: 3px; }
.snapshot-breakdown-values dt,
.snapshot-breakdown-status dt { color: var(--quiet); font-family: var(--mono); font-size: 9px; }
.snapshot-breakdown-values dd { margin: 0; font-family: var(--mono); font-size: 12px; font-weight: 600; }
.snapshot-breakdown-status { margin: 10px 0 0; }
.snapshot-breakdown-status dd { margin: 0; color: var(--ochre); font-family: var(--mono); font-size: 9px; line-height: 1.6; }
.snapshot-breakdown-note { margin: 10px 0 0; color: var(--quiet); font-size: 9px; line-height: 1.5; }
.snapshot-transactions { display: grid; gap: 4px; margin: 10px 0 0; padding-left: 16px; color: var(--muted); font-family: var(--mono); font-size: 9px; }
.snapshot-source { margin: 10px 0 0; }

@media (max-width: 520px) {
  .snapshot-summary { align-items: end; gap: 8px; }
  .snapshot-summary-item > span { font-size: 8px; }
  .snapshot-summary-item strong { font-size: 11px; }
  .snapshot-detail-head { display: grid; gap: 4px; }
  .snapshot-breakdown-values { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
