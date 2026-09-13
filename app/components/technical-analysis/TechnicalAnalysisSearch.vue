<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { parseTechnicalSymbol, type TechnicalMarket, type TechnicalSymbol } from '../../utils/technical-analysis'

export interface TechnicalSymbolOption extends TechnicalSymbol {
  name: string
}

const props = defineProps<{
  selected: readonly TechnicalSymbol[]
  suggestions: TechnicalSymbolOption[]
  disabled?: boolean
  loading?: boolean
}>()

const emit = defineEmits<{
  add: [symbol: TechnicalSymbol]
  remove: [key: string]
}>()

const market = shallowRef<TechnicalMarket>('TW')
const query = shallowRef('')
const message = shallowRef('')
const selectedKeys = computed(() => new Set(props.selected.map((item) => item.key)))

const visibleSuggestions = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return props.suggestions.filter((item) => !keyword || `${item.symbol} ${item.name}`.toLowerCase().includes(keyword))
})

function addSymbol(symbol: TechnicalSymbol): void {
  if (props.selected.some((item) => item.key === symbol.key)) {
    message.value = `${symbol.symbol} 已在比較清單裡。`
    return
  }
  if (props.selected.length >= 3) {
    message.value = '最多同時比較 3 個標的。'
    return
  }
  emit('add', symbol)
  query.value = ''
  message.value = ''
}

function submitSearch(): void {
  const symbol = parseTechnicalSymbol(market.value, query.value)
  if (!symbol) {
    message.value = '請填寫有效的標的代號。'
    return
  }
  addSymbol(symbol)
}
</script>

<template>
  <section class="technical-search" aria-labelledby="technical-search-title">
    <div class="technical-search-head">
      <div>
        <p class="technical-label">先選擇想看的標的</p>
        <h2 id="technical-search-title">搜尋標的</h2>
      </div>
      <span class="technical-count">{{ selected.length }} / 3</span>
    </div>

    <form class="technical-search-form" @submit.prevent="submitSearch">
      <label class="technical-field">
        <span>市場</span>
        <select v-model="market" :disabled="disabled" aria-label="選擇市場">
          <option value="TW">台股 TW</option>
          <option value="US">美股 US</option>
        </select>
      </label>
      <label class="technical-field technical-symbol-field">
        <span>代號</span>
        <input v-model="query" type="search" inputmode="text" autocomplete="off" placeholder="例如 2330、VOO" :disabled="disabled" aria-label="輸入標的代號">
      </label>
      <button class="technical-add-button" type="submit" :disabled="disabled || loading || selected.length >= 3">加入比較</button>
    </form>

    <div class="technical-suggestions" aria-label="常用標的">
      <button
        v-for="suggestion in visibleSuggestions"
        :key="suggestion.key"
        class="technical-suggestion"
        type="button"
        :disabled="disabled || loading || selected.length >= 3 || selectedKeys.has(suggestion.key)"
        @click="addSymbol(suggestion)"
      >
        <strong>{{ suggestion.symbol }}</strong>
        <span>{{ suggestion.name }}</span>
      </button>
    </div>

    <div class="technical-selected" aria-label="已選標的">
      <span
        v-for="item in selected"
        :key="item.key"
        class="technical-selected-chip"
      >
        <span>{{ item.market }}・{{ item.symbol }}</span>
        <button
          type="button"
          :disabled="disabled || loading || selected.length <= 1"
          :aria-label="`移除 ${item.symbol}`"
          @click="emit('remove', item.key)"
        >×</button>
      </span>
    </div>

    <p v-if="message" class="technical-search-message" role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.technical-search {
  display: grid;
  gap: 16px;
  padding: 22px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
}

.technical-search-head,
.technical-selected,
.technical-search-form {
  display: flex;
  align-items: end;
  gap: 12px;
}

.technical-search-head { justify-content: space-between; }
.technical-search-head h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.technical-label { margin: 0 0 4px; color: var(--quiet); font-size: 10px; }
.technical-count { color: var(--quiet); font-family: var(--mono); font-size: 11px; }

.technical-search-form { align-items: stretch; }
.technical-field { display: grid; min-width: 0; flex: 1; gap: 6px; color: var(--muted); font-size: 11px; }
.technical-symbol-field { flex: 2; }
.technical-field select,
.technical-field input {
  min-height: 44px;
  min-width: 0;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--paper);
  color: var(--foreground, var(--ink));
  font: inherit;
  font-size: 13px;
}

.technical-field select:focus-visible,
.technical-field input:focus-visible,
.technical-suggestion:focus-visible,
.technical-add-button:focus-visible,
.technical-selected-chip button:focus-visible {
  outline: 2px solid var(--sky);
  outline-offset: 2px;
}

.technical-add-button {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--ink);
  border-radius: 7px;
  background: var(--ink);
  color: var(--card);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.technical-add-button:disabled,
.technical-suggestion:disabled,
.technical-selected-chip button:disabled { cursor: not-allowed; opacity: 0.5; }

.technical-suggestions,
.technical-selected { flex-wrap: wrap; }
.technical-suggestions { display: flex; gap: 8px; }
.technical-suggestion {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--line-light);
  border-radius: 7px;
  background: var(--paper);
  color: var(--foreground, var(--ink));
  font: inherit;
  cursor: pointer;
  text-align: left;
}

.technical-suggestion strong { font-family: var(--mono); font-size: 11px; }
.technical-suggestion span { color: var(--muted); font-size: 10px; }
.technical-suggestion:hover { border-color: var(--sky); background: var(--sky-soft); }

.technical-selected { gap: 8px; align-items: center; }
.technical-selected-chip {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  gap: 5px;
  padding-left: 11px;
  border: 1px solid var(--sky);
  border-radius: 999px;
  background: var(--sky-soft);
  color: var(--foreground, var(--ink));
  font-family: var(--mono);
  font-size: 11px;
}

.technical-selected-chip button {
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.technical-search-message { margin: 0; color: var(--terracotta); font-size: 11px; }

@media (max-width: 720px) {
  .technical-search { padding: 18px; }
  .technical-search-form { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); }
  .technical-add-button { grid-column: 1 / -1; width: 100%; }
  .technical-suggestions {
    flex-wrap: nowrap;
    margin-right: -18px;
    padding-right: 18px;
    overflow-x: auto;
    scrollbar-width: none;
    /* 手機上這排是可以左右滑的；原生捲軸被隱藏，改用左右淡出＋陰影當提示，
       捲到底時該側的陰影會自動消失，滑到一半兩側都會出現。
       用 background 簡寫每層自帶 position/size/repeat/attachment，
       position 不能寫在 background-image 裡（那樣整個值會直接判定失效）。 */
    background:
      linear-gradient(to right, var(--card) 30%, rgba(0, 0, 0, 0)) left / 24px 100% no-repeat local,
      linear-gradient(to left, var(--card) 30%, rgba(0, 0, 0, 0)) right / 24px 100% no-repeat local,
      radial-gradient(farthest-side at 0% 50%, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0)) left / 10px 100% no-repeat scroll,
      radial-gradient(farthest-side at 100% 50%, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0)) right / 10px 100% no-repeat scroll;
  }
  .technical-suggestions::-webkit-scrollbar { display: none; }
  .technical-suggestion { flex: 0 0 auto; }
}
</style>
