<script setup lang="ts">
import type { Goal } from '../../utils/goals'
import { calculateGoalProgress, calculateGoalRemaining } from '../../utils/goals'

defineProps<{
  goals: Goal[]
  deletingId: string | null
  editable: boolean
}>()

const emit = defineEmits<{
  edit: [goal: Goal]
  delete: [goal: Goal]
}>()

function formatMoney(value: number): string {
  return `NT$ ${Math.round(value).toLocaleString('en-US')}`
}

function formatDate(value: string): string {
  return value.replaceAll('-', '.')
}

function progressPercent(goal: Goal): number {
  return calculateGoalProgress(goal) * 100
}
</script>

<template>
  <div v-if="goals.length > 0" class="goal-list">
    <article v-for="goal in goals" :key="goal.id" class="goal-card">
      <div class="goal-card-head">
        <div>
          <strong class="goal-card-name">{{ goal.name }}</strong>
          <time class="goal-card-date" :datetime="goal.targetDate">希望在 {{ formatDate(goal.targetDate) }} 前完成</time>
        </div>
        <strong class="goal-card-percent">{{ progressPercent(goal).toFixed(1) }}%</strong>
      </div>
      <div
        class="goal-progress"
        role="progressbar"
        :aria-label="`${goal.name} 進度 ${progressPercent(goal).toFixed(1)}%`"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progressPercent(goal)"
      >
        <span :style="{ width: `${progressPercent(goal)}%` }"></span>
      </div>
      <div class="goal-card-values">
        <div><span>目前已有</span><strong>{{ formatMoney(goal.currentAmount) }}</strong></div>
        <div><span>希望準備</span><strong>{{ formatMoney(goal.targetAmount) }}</strong></div>
        <div><span>還差</span><strong>{{ formatMoney(calculateGoalRemaining(goal)) }}</strong></div>
      </div>
      <div v-if="editable" class="goal-card-actions">
        <button class="goal-edit-button" type="button" @click="emit('edit', goal)">編輯</button>
        <div class="goal-danger-zone">
          <span>Danger Zone</span>
          <button
            class="goal-delete-button"
            type="button"
            :disabled="deletingId === goal.id"
            @click="emit('delete', goal)"
          >
            {{ deletingId === goal.id ? '刪除中…' : '刪除' }}
          </button>
        </div>
      </div>
    </article>
  </div>
  <p v-else class="goal-empty-copy">還沒有生活目標，可以先記下一件想慢慢靠近的事。</p>
</template>

<style scoped>
.goal-list {
  display: grid;
  gap: 14px;
}

.goal-card {
  padding: 15px 0 17px;
  border-top: 1px solid var(--line-light);
}

.goal-card-head,
.goal-card-values,
.goal-card-actions {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.goal-card-head { align-items: flex-start; }

.goal-card-name,
.goal-card-date,
.goal-card-values div {
  display: block;
}

.goal-card-name { font-size: 17px; }

.goal-card-date,
.goal-card-values span {
  color: var(--muted);
  font-size: 12px;
}

.goal-card-percent {
  color: var(--leaf);
  font-size: 18px;
}

.goal-progress {
  height: 8px;
  margin: 13px 0 13px;
  overflow: hidden;
  border-radius: 99px;
  background: var(--line-light);
}

.goal-progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--leaf);
}

.goal-card-values {
  align-items: end;
}

.goal-card-values div:last-child { text-align: right; }

.goal-card-values strong {
  display: block;
  margin-top: 2px;
  font-size: 14px;
}

.goal-card-actions {
  align-items: center;
  margin-top: 15px;
}

.goal-edit-button,
.goal-delete-button {
  border: 0;
  padding: 5px 0;
  cursor: pointer;
  font: inherit;
}

.goal-edit-button {
  color: var(--ink);
  background: transparent;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: var(--cur-edit, pointer);
}

.goal-danger-zone {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--terracotta);
  font-size: 11px;
}

.goal-delete-button {
  color: var(--terracotta);
  background: transparent;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: var(--cur-delete, pointer);
}

.goal-edit-button:focus-visible,
.goal-delete-button:focus-visible {
  outline: 2px solid var(--terracotta);
  outline-offset: 3px;
}

.goal-delete-button:disabled {
  cursor: not-allowed;
  opacity: .55;
}

.goal-empty-copy {
  margin: 22px 0 0;
  color: var(--muted);
}

@media (max-width: 520px) {
  .goal-card-values { flex-wrap: wrap; }
  .goal-card-values div:last-child { width: 100%; text-align: left; }
}
</style>
