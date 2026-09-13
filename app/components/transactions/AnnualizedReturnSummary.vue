<script setup lang="ts">
import { computed } from 'vue'
import type { Currency, InvestmentReturnReport } from '../../utils/portfolio'

const props = defineProps<{
  report: InvestmentReturnReport | null
}>()

function currencyLabel(currency: Currency): string {
  return currency === 'TWD' ? '台幣' : '美元'
}

function formatMoney(value: number, currency: Currency): string {
  const sign = value < 0 ? '-' : ''
  return `${sign}${currency === 'TWD' ? 'NT$' : 'US$'} ${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatPercent(value: number): string {
  return `${value > 0 ? '+' : ''}${(value * 100).toFixed(2)}%`
}

function resultClass(value: number): string {
  if (value > 0) return 'is-positive'
  if (value < 0) return 'is-negative'
  return 'is-neutral'
}

const hasFlows = computed(() => (props.report?.cashFlows.length ?? 0) > 0)
</script>

<template>
  <section class="annualized-return-summary" aria-labelledby="annualized-return-title">
    <div class="annualized-return-head">
      <div>
        <p class="annualized-return-kicker">把時間也算進去</p>
        <h3 id="annualized-return-title">XIRR・年化報酬</h3>
      </div>
      <span class="tag">已投入資金</span>
    </div>
    <p class="annualized-return-intro">用每一筆買進、賣出、股利和目前市值算出的現金流，反推投入資金的年化報酬率；帳上待用的現金不計入。</p>

    <p v-if="!report || !hasFlows" class="transaction-empty-copy">尚無足夠的交易紀錄，或缺少最新匯率，暫無法計算年化報酬。</p>
    <template v-else>
      <div class="annualized-return-metric">
        <span class="annualized-return-label">{{ currencyLabel(report.displayCurrency) }} 換算・年化報酬率（XIRR）</span>
        <strong v-if="report.xirr !== null" :class="resultClass(report.xirr)">{{ formatPercent(report.xirr) }}</strong>
        <strong v-else class="is-neutral">無法計算</strong>
      </div>

      <dl class="annualized-return-details">
        <div><dt>累積投入成本</dt><dd>{{ formatMoney(report.investedCost, report.displayCurrency) }}</dd></div>
        <div><dt>賣出收回金額</dt><dd :class="report.proceeds < 0 ? 'is-negative' : ''">{{ formatMoney(report.proceeds, report.displayCurrency) }}</dd></div>
        <div><dt>股利收入</dt><dd>{{ formatMoney(report.dividendIncome, report.displayCurrency) }}</dd></div>
        <div><dt>目前持股市值</dt><dd>{{ formatMoney(report.currentValue, report.displayCurrency) }}</dd></div>
      </dl>
    </template>

    <p class="footnote">XIRR 把每筆現金流的實際日期考慮進去，比單純的報酬率更能反映資金的時間成本；換算成單一幣別時使用目前匯率，僅供參考。</p>
  </section>
</template>

<style scoped>
.annualized-return-summary {
  margin-top: 26px;
  padding-top: 19px;
  border-top: 1px solid var(--line-light);
}

.annualized-return-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.annualized-return-kicker {
  margin: 0 0 4px;
  color: var(--quiet);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.annualized-return-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}

.annualized-return-intro {
  max-width: 58ch;
  margin: 8px 0 0;
  color: var(--quiet);
  font-size: 10px;
  line-height: 1.6;
}

.annualized-return-metric {
  display: grid;
  gap: 6px;
  margin-top: 16px;
  padding: 13px;
  border: 1px solid var(--line-light);
  background: var(--paper);
}

.annualized-return-label {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.annualized-return-metric > strong {
  font-family: var(--mono);
  font-size: 22px;
  font-weight: 600;
}

.annualized-return-details {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px 16px;
  margin: 12px 0 0;
}

.annualized-return-details div {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.annualized-return-details dt {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.annualized-return-details dd {
  margin: 0;
  color: var(--ink);
  font-family: var(--mono);
  font-size: 9px;
  text-align: right;
}

.is-positive { color: var(--leaf) !important; }
.is-negative { color: var(--terracotta) !important; }
.is-neutral { color: var(--muted) !important; }
</style>
