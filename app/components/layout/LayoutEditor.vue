<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { maxVisibleModules, type LayoutModuleKey, type LayoutPreset, type LayoutConfig, type LayoutWidth, type SavedLayout } from '../../utils/layouts'

type LayoutOption = LayoutPreset | SavedLayout

const props = defineProps<{
  layouts: LayoutOption[]
  activeLayoutId: string
  config: LayoutConfig
  dirty: boolean
  loading: boolean
  saving: boolean
  storageLabel: string
  message: string
  error: string
}>()

const emit = defineEmits<{
  select: [id: string]
  toggle: [key: LayoutModuleKey, visible: boolean]
  move: [key: LayoutModuleKey, offset: number]
  width: [key: LayoutModuleKey, width: LayoutWidth]
  save: [name: string]
  saveCurrent: [name: string]
  duplicate: [name: string]
  rename: [name: string]
  delete: []
  restore: []
}>()

const moduleMeta: Record<LayoutModuleKey, { label: string; description: string }> = {
  summary: { label: '今日整理', description: '先看今天的中性摘要' },
  news: { label: '新聞整理', description: '閱讀與持股相關的消息' },
  portfolio: { label: '我的投資', description: '查看持股、現金與配置' },
  goals: { label: '生活目標', description: '查看正在靠近的生活目標' },
  snapshots: { label: '資產快照', description: '回看每天留下的資產位置' },
  transactions: { label: '交易紀錄', description: '查看買進、賣出與版本' },
  notes: { label: '投資筆記', description: '留下當下的觀察與想法' },
  attention: { label: '需要留意', description: '查看收盤後判定的條件' },
  market: { label: '市場背景', description: '查看主要指標與資料日期' },
}

const newName = shallowRef('')
const renameName = shallowRef('')
const selectedLayout = computed(() => props.layouts.find((layout) => layout.id === props.activeLayoutId) ?? null)
const presetLayouts = computed(() => props.layouts.filter((layout): layout is LayoutPreset => layout.kind === 'preset'))
const savedLayouts = computed(() => props.layouts.filter((layout): layout is SavedLayout => layout.kind === 'saved'))

watch(() => props.activeLayoutId, () => {
  renameName.value = selectedLayout.value?.kind === 'saved' ? selectedLayout.value.name : ''
}, { immediate: true })

function handleLayoutSelect(event: Event): void {
  const select = event.target as HTMLSelectElement
  emit('select', select.value)
}

function handleVisibilityChange(key: LayoutModuleKey, event: Event): void {
  const input = event.target as HTMLInputElement
  emit('toggle', key, input.checked)
}

/**
 * A checkbox for a module that's currently hidden gets disabled once `visible` is already at the
 * cap — otherwise the browser flips its native `checked` state on click regardless of what the app
 * does afterwards, and Vue's `:checked` binding won't force it back off when the bound value comes
 * out unchanged (false before and after), leaving a checkbox that looks ticked for a module that
 * never actually appears on the page.
 */
function isVisibilityLocked(key: LayoutModuleKey): boolean {
  return !props.config.visible.includes(key) && props.config.visible.length >= maxVisibleModules
}

function handleWidthChange(key: LayoutModuleKey, event: Event): void {
  const select = event.target as HTMLSelectElement
  if (select.value === 'full' || select.value === 'half') emit('width', key, select.value)
}

function saveAsNew(): void {
  const name = newName.value.trim()
  if (!name) return
  emit('save', name)
  newName.value = ''
}

function duplicateCurrent(): void {
  const name = newName.value.trim() || `${selectedLayout.value?.name ?? '我的版面'} 副本`
  emit('duplicate', name)
  newName.value = ''
}

function renameCurrent(): void {
  const name = renameName.value.trim()
  if (!name) return
  emit('rename', name)
}

function deleteCurrent(): void {
  if (window.confirm('刪除這個保存版面嗎？刪除後不會影響投資資料。')) emit('delete')
}
</script>

<template>
  <section class="layout-editor" aria-labelledby="layout-editor-title">
    <div class="layout-editor-head">
      <div>
        <p class="layout-editor-kicker">版面偏好</p>
        <h2 id="layout-editor-title">整理你想先看的內容</h2>
      </div>
      <span class="layout-editor-storage">{{ storageLabel }}</span>
    </div>
    <p class="layout-editor-intro">先選一個預設，再自由調整顯示、順序與寬度。版面只影響閱讀方式，不會改變投資資料。</p>

    <div class="layout-picker">
      <label for="layout-picker-select">目前版面</label>
      <select id="layout-picker-select" :value="activeLayoutId" :disabled="loading || saving" @change="handleLayoutSelect">
        <optgroup label="預設版面">
          <option v-for="layout in presetLayouts" :key="layout.id" :value="layout.id">{{ layout.name }}｜{{ layout.description }}</option>
        </optgroup>
        <optgroup v-if="savedLayouts.length" label="我的保存版面">
          <option v-for="layout in savedLayouts" :key="layout.id" :value="layout.id">{{ layout.name }}</option>
        </optgroup>
      </select>
    </div>

    <div class="layout-presets" aria-label="預設版面">
      <button
        v-for="layout in presetLayouts"
        :key="layout.id"
        type="button"
        class="layout-preset-button"
        :class="{ 'layout-preset-active': layout.id === activeLayoutId }"
        :aria-pressed="layout.id === activeLayoutId"
        :disabled="loading || saving"
        @click="emit('select', layout.id)"
      >
        <strong>{{ layout.name }}</strong>
        <span>{{ layout.description }}</span>
      </button>
    </div>

    <fieldset class="layout-module-fieldset" :disabled="loading || saving">
      <legend>顯示與順序</legend>
      <p class="layout-module-note">
        已顯示 {{ config.visible.length }}／{{ maxVisibleModules }} 個區塊；用上移／下移按鈕也能完成鍵盤操作。
        <template v-if="config.visible.length >= maxVisibleModules">已達上限，剩下的項目要先取消勾選其他項目才能再勾選。</template>
      </p>
      <div class="layout-module-list">
        <div v-for="(key, index) in config.order" :key="key" class="layout-module-row" :data-visible="config.visible.includes(key) || undefined">
          <div class="layout-module-main">
            <input
              :id="`layout-visible-${key}`"
              type="checkbox"
              :checked="config.visible.includes(key)"
              :disabled="isVisibilityLocked(key)"
              :title="isVisibilityLocked(key) ? '已達顯示上限，請先取消勾選其他項目' : undefined"
              @change="handleVisibilityChange(key, $event)"
            >
            <label :for="`layout-visible-${key}`">
              <strong>{{ moduleMeta[key].label }}</strong>
              <span>{{ moduleMeta[key].description }}</span>
            </label>
          </div>
          <div class="layout-module-controls">
            <label class="layout-width-control" :for="`layout-width-${key}`">
              <span>寬度</span>
              <select :id="`layout-width-${key}`" :value="config.widths[key]" @change="handleWidthChange(key, $event)">
                <option value="full">整列</option>
                <option value="half">半列</option>
              </select>
            </label>
            <div class="layout-order-controls" aria-label="調整區塊順序">
              <button type="button" :aria-label="`${moduleMeta[key].label}上移`" :disabled="index === 0" @click="emit('move', key, -1)">↑</button>
              <button type="button" :aria-label="`${moduleMeta[key].label}下移`" :disabled="index === config.order.length - 1" @click="emit('move', key, 1)">↓</button>
            </div>
          </div>
        </div>
      </div>
    </fieldset>

    <div class="layout-actions">
      <form class="layout-save-form" @submit.prevent="saveAsNew">
        <label for="layout-new-name">保存成新版面</label>
        <div>
          <input id="layout-new-name" v-model="newName" maxlength="60" placeholder="例如：週末回看">
          <button type="submit" :disabled="loading || saving || !newName.trim()">保存</button>
        </div>
      </form>
      <button type="button" class="layout-secondary-button cur-add" :disabled="loading || saving" @click="duplicateCurrent">複製目前版面</button>
      <button v-if="dirty && selectedLayout?.kind === 'saved'" type="button" class="layout-secondary-button cur-edit" :disabled="loading || saving" @click="emit('saveCurrent', selectedLayout.name)">保存目前調整</button>
    </div>

    <div v-if="selectedLayout?.kind === 'saved'" class="layout-saved-actions">
      <form class="layout-rename-form" @submit.prevent="renameCurrent">
        <label for="layout-rename">重新命名</label>
        <div>
          <input id="layout-rename" v-model="renameName" maxlength="60">
          <button type="submit" :disabled="loading || saving || !renameName.trim()">更新名稱</button>
        </div>
      </form>
      <div class="layout-danger-zone">
        <span>DANGER ZONE</span>
        <button type="button" :disabled="loading || saving" @click="deleteCurrent">刪除這個版面</button>
      </div>
    </div>

    <div class="layout-footer-actions">
      <button type="button" class="layout-secondary-button" :disabled="loading || saving" @click="emit('restore')">回復概覽預設</button>
      <span v-if="dirty" class="layout-dirty-note">有尚未保存的調整</span>
    </div>
    <p v-if="loading" class="layout-message" role="status">正在讀取版面偏好…</p>
    <p v-if="saving" class="layout-message" role="status">正在保存版面…</p>
    <p v-if="message" class="layout-message layout-message-success" role="status">{{ message }}</p>
    <p v-if="error" class="layout-message layout-message-error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.layout-editor { grid-column: 1 / -1; padding: 20px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.layout-editor-head, .layout-saved-actions, .layout-footer-actions { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.layout-editor-kicker { margin: 0 0 5px; color: var(--quiet); font-size: 10px; letter-spacing: .08em; }
.layout-editor h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 19px; }
.layout-editor-storage { padding: 4px 8px; border: 1px solid var(--line-light); border-radius: 999px; color: var(--muted); font-size: 10px; white-space: nowrap; }
.layout-editor-intro, .layout-module-note { margin: 12px 0 0; color: var(--muted); font-size: 12px; line-height: 1.65; }
.layout-picker { display: grid; gap: 6px; margin-top: 16px; }
.layout-picker label, .layout-save-form > label, .layout-rename-form > label { color: var(--foreground, var(--ink)); font-size: 11px; font-weight: 650; }
.layout-picker select, .layout-width-control select, .layout-save-form input, .layout-rename-form input { min-height: 36px; padding: 0 9px; border: 1px solid var(--line); border-radius: 6px; background: var(--canvas); color: var(--foreground, var(--ink)); font: inherit; font-size: 11px; }
.layout-picker select:focus-visible, .layout-width-control select:focus-visible, .layout-save-form input:focus-visible, .layout-rename-form input:focus-visible { outline: 2px solid var(--accent-blue); outline-offset: 2px; }
.layout-picker select:disabled, .layout-width-control select:disabled, .layout-save-form input:disabled, .layout-rename-form input:disabled { cursor: not-allowed; opacity: .55; }
.layout-presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.layout-preset-button, .layout-secondary-button, .layout-save-form button, .layout-rename-form button, .layout-danger-zone button { min-height: 38px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--canvas); color: var(--foreground, var(--ink)); font: inherit; font-size: 11px; cursor: pointer; }
.layout-preset-button { display: grid; gap: 4px; text-align: left; }
.layout-preset-button strong { font-size: 12px; }
.layout-preset-button span { color: var(--muted); font-size: 10px; line-height: 1.45; }
.layout-secondary-button:hover, .layout-secondary-button:focus-visible, .layout-save-form button:hover, .layout-rename-form button:hover { border-color: var(--green); background: var(--green-soft); color: var(--green); }
/* 這排卡片可能同時存在「滑鼠停留／鍵盤聚焦」跟「真正已選取」兩種狀態，
   兩者視覺一定要分得開，不然使用者會看不出目前實際套用的是哪一個版面。
   停留／聚焦只給邊框提示；已選取才會有底色跟粗體綠字。 */
.layout-preset-button:hover, .layout-preset-button:focus-visible { border-color: var(--green); }
.layout-preset-active { border-color: var(--green); background: var(--green-soft); }
.layout-preset-active strong { color: var(--green); }
.layout-preset-button:disabled, .layout-secondary-button:disabled, .layout-save-form button:disabled, .layout-rename-form button:disabled, .layout-danger-zone button:disabled { cursor: not-allowed; opacity: .55; }
.layout-save-form button:not(:disabled) { cursor: var(--cur-add, pointer); }
.layout-rename-form button:not(:disabled) { cursor: var(--cur-edit, pointer); }
.layout-secondary-button.cur-add:not(:disabled) { cursor: var(--cur-add, pointer); }
.layout-secondary-button.cur-edit:not(:disabled) { cursor: var(--cur-edit, pointer); }
.layout-module-fieldset { min-width: 0; margin: 18px 0 0; padding: 12px; border: 1px solid var(--line-light); border-radius: 7px; }
.layout-module-fieldset legend { padding: 0 5px; color: var(--foreground, var(--ink)); font-size: 12px; font-weight: 650; }
.layout-module-list { display: grid; gap: 7px; margin-top: 10px; }
.layout-module-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px; border: 1px solid transparent; border-radius: 6px; background: var(--canvas); }
.layout-module-row[data-visible] { border-color: var(--line-light); }
.layout-module-main { display: flex; min-width: 0; align-items: center; gap: 9px; }
.layout-module-main input { width: 18px; height: 18px; flex: 0 0 18px; accent-color: var(--green); }
.layout-module-main label { display: grid; min-width: 0; gap: 2px; cursor: pointer; }
.layout-module-main strong { color: var(--foreground, var(--ink)); font-size: 11px; }
.layout-module-main span { overflow: hidden; color: var(--muted); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.layout-module-controls { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
.layout-width-control { display: inline-flex; align-items: center; gap: 6px; color: var(--quiet); font-size: 10px; }
.layout-width-control select { min-height: 32px; }
.layout-order-controls { display: inline-flex; gap: 4px; }
.layout-order-controls button { width: 34px; min-height: 34px; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); color: var(--foreground, var(--ink)); font: inherit; cursor: pointer; }
.layout-order-controls button:hover, .layout-order-controls button:focus-visible { border-color: var(--green); color: var(--green); }
.layout-order-controls button:disabled { cursor: not-allowed; opacity: .4; }
.layout-actions { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
.layout-save-form, .layout-rename-form { display: grid; gap: 6px; min-width: min(100%, 330px); }
.layout-save-form > div, .layout-rename-form > div { display: flex; gap: 7px; }
.layout-save-form input, .layout-rename-form input { min-width: 0; flex: 1; }
.layout-save-form button, .layout-rename-form button { flex: 0 0 auto; border-color: var(--green); background: var(--green); color: var(--surface); }
.layout-saved-actions { align-items: flex-end; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line-light); }
.layout-danger-zone { display: inline-flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid #d4a99b; border-radius: 6px; background: #fbf0ec; }
.layout-danger-zone span { color: var(--accent-coral); font-family: var(--mono); font-size: 9px; font-weight: 700; letter-spacing: .06em; }
.layout-danger-zone button { min-height: 32px; border-color: var(--accent-coral); color: var(--accent-coral); cursor: var(--cur-delete, pointer); }
.layout-danger-zone button:hover, .layout-danger-zone button:focus-visible { background: var(--terracotta-soft); }
.layout-footer-actions { align-items: center; margin-top: 14px; }
.layout-dirty-note { color: var(--accent-coral); font-size: 10px; }
.layout-message { margin: 12px 0 0; color: var(--muted); font-size: 11px; line-height: 1.6; }
.layout-message-success { color: var(--green); }
.layout-message-error { color: var(--accent-coral); }
@media (max-width: 700px) {
  .layout-editor { padding: 16px; }
  .layout-editor-head, .layout-saved-actions, .layout-footer-actions { flex-direction: column; }
  .layout-editor-storage { align-self: flex-start; }
  .layout-presets { grid-template-columns: 1fr; }
  .layout-module-row { align-items: flex-start; flex-direction: column; }
  .layout-module-controls { width: 100%; justify-content: space-between; }
  .layout-save-form, .layout-rename-form { width: 100%; min-width: 0; }
  .layout-actions { display: grid; }
  .layout-actions > button { width: 100%; }
  .layout-danger-zone { width: 100%; justify-content: space-between; }
}
</style>
