<script setup lang="ts">
import { shallowRef } from 'vue'
import { snapshotDateRange, type SnapshotPeriod, type SnapshotDateRange } from '../../utils/asset-snapshots'

const props = defineProps<{ range: SnapshotDateRange; disabled: boolean }>()
const emit = defineEmits<{ apply: [range: SnapshotDateRange] }>()
const presets = [30, 90, 365] as const
const period = shallowRef<SnapshotPeriod>(presets.find((days) => {
  const range = snapshotDateRange(days)
  return range.start === props.range.start && range.end === props.range.end
}) ?? 'custom')
const start = shallowRef(props.range.start)
const end = shallowRef(props.range.end)
const error = shallowRef('')

function apply() {
  try {
    const range = snapshotDateRange(period.value, start.value, end.value)
    error.value = ''
    emit('apply', range)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '請確認日期範圍'
  }
}
</script>

<template>
  <form class="range-form" @submit.prevent="apply">
    <label class="range-field">查看期間
      <select v-model="period" class="range-input" :disabled="disabled">
        <option :value="30">近 30 天</option>
        <option :value="90">近 90 天</option>
        <option :value="365">近 365 天</option>
        <option value="custom">自訂日期</option>
      </select>
    </label>
    <template v-if="period === 'custom'">
      <label class="range-field">開始日期<input v-model="start" class="range-input" type="date" required :disabled="disabled"></label>
      <label class="range-field">結束日期<input v-model="end" class="range-input" type="date" required :disabled="disabled"></label>
    </template>
    <button class="range-input range-submit" type="submit" :disabled="disabled">查看</button>
    <p v-if="error" class="range-error" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
.range-form { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; margin-top: 16px; }
.range-field { display: grid; gap: 6px; font-size: 12px; min-width: 0; }
.range-input { box-sizing: border-box; min-height: 44px; max-width: 100%; border: 1px solid var(--line-light); border-radius: 6px; background: transparent; color: inherit; font: inherit; padding: 8px 12px; }
.range-input:focus-visible { outline: 2px solid var(--sky); outline-offset: 2px; }
.range-submit { cursor: pointer; }
.range-error { flex-basis: 100%; color: var(--terracotta); font-size: 12px; }
@media (max-width: 520px) { .range-field { width: 100%; } }
</style>
