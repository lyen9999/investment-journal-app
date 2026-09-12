<script setup lang="ts">
import { reactive, watch } from 'vue'
import type { Goal, GoalDraft } from '../../utils/goals'

const props = withDefaults(defineProps<{
  goal: Goal | null
  saving: boolean
  error: string
}>(), {
  goal: null,
  saving: false,
  error: '',
})

const emit = defineEmits<{
  save: [draft: GoalDraft]
  cancel: []
}>()

const form = reactive({
  name: '',
  targetAmount: '',
  currentAmount: '0',
  targetDate: '',
})

function resetForm(goal: Goal | null): void {
  form.name = goal?.name ?? ''
  form.targetAmount = goal ? String(goal.targetAmount) : ''
  form.currentAmount = goal ? String(goal.currentAmount) : '0'
  form.targetDate = goal?.targetDate ?? ''
}

function submit(): void {
  emit('save', {
    name: form.name,
    targetAmount: Number(form.targetAmount),
    currentAmount: Number(form.currentAmount),
    targetDate: form.targetDate,
  })
}

watch(() => props.goal, resetForm, { immediate: true })
</script>

<template>
  <form class="goal-form" @submit.prevent="submit">
    <div class="goal-form-field goal-form-name">
      <label for="goal-name">想完成什麼？</label>
      <input
        id="goal-name"
        v-model="form.name"
        type="text"
        maxlength="120"
        placeholder="例如：六年後的自住房準備金"
        required
      >
    </div>
    <div class="goal-form-field">
      <label for="goal-target-amount">希望準備多少（TWD）</label>
      <input
        id="goal-target-amount"
        v-model="form.targetAmount"
        type="number"
        min="0.01"
        step="0.01"
        placeholder="例如 5000000"
        required
      >
    </div>
    <div class="goal-form-field">
      <label for="goal-current-amount">目前已經有多少（TWD）</label>
      <input
        id="goal-current-amount"
        v-model="form.currentAmount"
        type="number"
        min="0"
        step="0.01"
        placeholder="例如 1730000"
        required
      >
    </div>
    <div class="goal-form-field">
      <label for="goal-target-date">希望哪天完成？</label>
      <input id="goal-target-date" v-model="form.targetDate" type="date" required>
    </div>
    <p v-if="props.error" class="goal-form-message goal-form-message-error" role="alert">{{ props.error }}</p>
    <div class="goal-form-actions">
      <button class="goal-form-submit" :class="props.goal ? 'cur-edit' : 'cur-add'" type="submit" :disabled="props.saving">
        {{ props.saving ? '儲存中…' : props.goal ? '更新目標' : '記下這個目標' }}
      </button>
      <button v-if="props.goal" class="goal-form-cancel" type="button" :disabled="props.saving" @click="emit('cancel')">取消修改</button>
    </div>
  </form>
</template>

<style scoped>
.goal-form {
  display: grid;
  grid-template-columns: 1.5fr repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 20px 0 25px;
  padding: 16px;
  border: 1px solid var(--line-light);
  background: var(--card);
}

.goal-form-field {
  display: grid;
  gap: 5px;
}

.goal-form-field label {
  color: var(--muted);
  font-size: 12px;
}

.goal-form-field input {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 9px 10px;
  color: var(--ink);
  background: var(--paper);
  font: inherit;
}

.goal-form-field input:focus {
  outline: 2px solid var(--terracotta);
  outline-offset: 1px;
}

.goal-form-message {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 13px;
}

.goal-form-message-error { color: var(--terracotta); }

.goal-form-actions {
  display: flex;
  grid-column: 1 / -1;
  gap: 8px;
}

.goal-form-submit,
.goal-form-cancel {
  border: 1px solid var(--terracotta);
  border-radius: 4px;
  padding: 8px 13px;
  cursor: pointer;
  font: inherit;
}

.goal-form-submit {
  color: var(--card);
  background: var(--terracotta);
}

.goal-form-cancel {
  color: var(--ink);
  background: transparent;
}

.goal-form-submit:disabled,
.goal-form-cancel:disabled {
  cursor: not-allowed;
  opacity: .55;
}

.goal-form-submit.cur-add:not(:disabled) { cursor: var(--cur-add, pointer); }
.goal-form-submit.cur-edit:not(:disabled) { cursor: var(--cur-edit, pointer); }

@media (max-width: 780px) {
  .goal-form { grid-template-columns: 1fr 1fr; }
  .goal-form-name { grid-column: 1 / -1; }
}

@media (max-width: 520px) {
  .goal-form { grid-template-columns: 1fr; }
  .goal-form-name { grid-column: auto; }
}
</style>
