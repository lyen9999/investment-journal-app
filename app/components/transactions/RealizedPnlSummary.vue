<script setup lang="ts">
import { computed } from 'vue'
import type { Currency, RealizedPnlEntry, RealizedPnlReport, RealizedPnlTotal } from '../../utils/portfolio'

const props = defineProps<{
  report: RealizedPnlReport | null
}>()

const totals = computed(() => (Object.values(props.report?.totals ?? {}) as RealizedPnlTotal[])
  .filter((total) => total.entryCount > 0))

const entries = computed(() => props.report?.entries ?? [])

function currencyLabel(currency: Currency): string {
  return currency === 'TWD' ? '台幣' : '美元'
}

function formatMoney(value: number, currency: Currency): string {
  return `${currency === 'TWD' ? 'NT$' : 'US$'} ${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatSignedMoney(value: number, currency: Currency): string {
  if (value === 0) return formatMoney(value, currency)
  return `${value > 0 ? '+' : '-'}${formatMoney(value, currency)}`
}

function formatPercent(value: number | null): string {
  if (value === null) return '—'
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`
}

function formatQuantity(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeZone: 'Asia/Taipei',
  }).format(new Date(value))
}

function resultClass(value: number): string {
  if (value > 0) return 'is-positive'
  if (value < 0) return 'is-negative'
  return 'is-neutral'
}

function entryLabel(entry: RealizedPnlEntry): string {
  return `${entry.market === 'TW' ? '台股' : '美股'} · ${entry.symbol}`
}
</script>

<template>
  <section class="realized-pnl-summary" aria-labelledby="realized-pnl-title">
    <div class="realized-pnl-head">
      <div>
        <p class="realized-pnl-kicker">把結果看清楚</p>
        <h3 id="realized-pnl-title">已實現損益</h3>
      </div>
      <span class="tag">只計有效賣出</span>
    </div>
    <p class="realized-pnl-intro">用加權平均成本回看已完成的賣出；台幣和美元分開整理，不把不同幣別硬湊成一個數字。</p>

    <p v-if="entries.length === 0" class="transaction-empty-copy">尚無有效賣出紀錄，暫無已實現損益。</p>
    <template v-else>
      <div class="realized-pnl-total-grid" aria-label="各幣別已實現損益總覽">
        <article v-for="total in totals" :key="total.currency" class="realized-pnl-total">
          <span class="realized-pnl-label">{{ currencyLabel(total.currency) }} · {{ total.entryCount }} 筆有效賣出</span>
          <strong :class="resultClass(total.realizedPnl)">{{ formatSignedMoney(total.realizedPnl, total.currency) }}</strong>
          <span class="realized-pnl-total-meta">損益比例 {{ formatPercent(total.realizedPnlPercent) }}</span>
          <dl class="realized-pnl-total-details">
            <div><dt>賣出收入</dt><dd>{{ formatMoney(total.grossProceeds, total.currency) }}</dd></div>
            <div><dt>分攤成本</dt><dd>{{ formatMoney(total.costBasis, total.currency) }}</dd></div>
            <div><dt>手續費</dt><dd>{{ formatMoney(total.fee, total.currency) }}</dd></div>
            <div><dt>交易稅</dt><dd>{{ formatMoney(total.tax, total.currency) }}</dd></div>
          </dl>
        </article>
      </div>

      <div class="realized-pnl-entries">
        <h4>每筆賣出明細</h4>
        <article v-for="entry in entries" :key="entry.id" class="realized-pnl-entry">
          <div class="realized-pnl-entry-head">
            <strong>{{ entryLabel(entry) }}</strong>
            <time :datetime="entry.occurredAt">{{ formatDate(entry.occurredAt) }} · {{ formatQuantity(entry.quantity) }} 股</time>
          </div>
          <dl class="realized-pnl-values">
            <div><dt>賣出收入</dt><dd>{{ formatMoney(entry.grossProceeds, entry.currency) }}</dd></div>
            <div><dt>分攤成本</dt><dd>{{ formatMoney(entry.costBasis, entry.currency) }}</dd></div>
            <div><dt>賣出後收入</dt><dd>{{ formatMoney(entry.netProceeds, entry.currency) }}</dd></div>
            <div><dt>手續費</dt><dd>{{ formatMoney(entry.fee, entry.currency) }}</dd></div>
            <div><dt>交易稅</dt><dd>{{ formatMoney(entry.tax, entry.currency) }}</dd></div>
            <div><dt>已實現損益</dt><dd :class="resultClass(entry.realizedPnl)">{{ formatSignedMoney(entry.realizedPnl, entry.currency) }}</dd></div>
            <div><dt>損益比例</dt><dd :class="resultClass(entry.realizedPnl)">{{ formatPercent(entry.realizedPnlPercent) }}</dd></div>
          </dl>
        </article>
      </div>
    </template>

    <p class="footnote">比例＝已實現損益 ÷ 賣出股數分攤成本。現金股利另行記錄；股票股利、拆股／合併與除權息會影響後續成本重算。</p>
  </section>
</template>

<style scoped>
.realized-pnl-summary {
  margin-top: 26px;
  padding-top: 19px;
  border-top: 1px solid var(--line-light);
}

.realized-pnl-head,
.realized-pnl-entry-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.realized-pnl-kicker {
  margin: 0 0 4px;
  color: var(--quiet);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.realized-pnl-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}

.realized-pnl-intro {
  max-width: 58ch;
  margin: 8px 0 0;
  color: var(--quiet);
  font-size: 10px;
  line-height: 1.6;
}

.realized-pnl-total-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 10px;
  margin-top: 16px;
}

.realized-pnl-total {
  display: grid;
  gap: 6px;
  padding: 13px;
  border: 1px solid var(--line-light);
  background: var(--paper);
}

.realized-pnl-label,
.realized-pnl-total-meta,
.realized-pnl-entry-head time,
.realized-pnl-values dt,
.realized-pnl-total-details dt {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.realized-pnl-total > strong {
  font-family: var(--mono);
  font-size: 18px;
  font-weight: 600;
}

.realized-pnl-total-details,
.realized-pnl-values {
  display: grid;
  gap: 7px;
  margin: 6px 0 0;
}

.realized-pnl-total-details div,
.realized-pnl-values div {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.realized-pnl-total-details dd,
.realized-pnl-values dd {
  margin: 0;
  color: var(--ink);
  font-family: var(--mono);
  font-size: 9px;
  text-align: right;
}

.realized-pnl-entries {
  margin-top: 17px;
  border-top: 1px solid var(--line-light);
}

.realized-pnl-entries h4 {
  margin: 14px 0 0;
  font-size: 11px;
  font-weight: 650;
}

.realized-pnl-entry {
  padding: 13px 0;
  border-bottom: 1px solid var(--line-light);
}

.realized-pnl-entry-head strong {
  font-size: 11px;
  font-weight: 650;
}

.realized-pnl-values {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: 12px;
}

.realized-pnl-values div {
  display: grid;
  gap: 4px;
}

.realized-pnl-values dd {
  text-align: left;
}

.is-positive { color: var(--leaf) !important; }
.is-negative { color: var(--terracotta) !important; }
.is-neutral { color: var(--muted) !important; }

@media (max-width: 560px) {
  .realized-pnl-entry-head { flex-direction: column; gap: 4px; }
  .realized-pnl-values { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
