<script setup lang="ts">
import { computed } from 'vue'
import UiButton from '../ui/Button.vue'
import type { OnboardingTargetRect } from '../../composables/useOnboardingTour'
import type { OnboardingTourStep } from '../../utils/onboarding-tour'

const props = defineProps<{
  step: OnboardingTourStep | null
  stepIndex: number
  totalSteps: number
  targetRect: OnboardingTargetRect | null
}>()

const emit = defineEmits<{
  next: []
  prev: []
  skip: []
}>()

const SPOTLIGHT_PADDING = 8
const GAP = 14
const VIEWPORT_MARGIN = 12
const TOOLTIP_WIDTH = 340
// Body copy is short (1-2 lines), so this rough estimate is only used to pick
// a side that has *room* — the card's real height then reflows within it.
const TOOLTIP_HEIGHT_ESTIMATE = 190

const spotlightStyle = computed(() => {
  const rect = props.targetRect
  if (!rect) return null
  return {
    top: `${rect.top - SPOTLIGHT_PADDING}px`,
    left: `${rect.left - SPOTLIGHT_PADDING}px`,
    width: `${rect.width + SPOTLIGHT_PADDING * 2}px`,
    height: `${rect.height + SPOTLIGHT_PADDING * 2}px`,
  }
})

const tooltipStyle = computed(() => {
  const rect = props.targetRect
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(TOOLTIP_WIDTH, vw - VIEWPORT_MARGIN * 2)

  if (!rect) {
    return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: `${width}px` }
  }

  // A target that fills most of the screen (a whole page's content area)
  // leaves nowhere sensible to tuck a card beside it — dock it to the
  // bottom instead of trying to squeeze into the little space left.
  const targetIsLarge = rect.width >= vw * 0.7 || rect.height >= vh * 0.55
  const spaceBelow = vh - (rect.top + rect.height + SPOTLIGHT_PADDING)
  const spaceAbove = rect.top - SPOTLIGHT_PADDING

  const left = Math.min(
    Math.max(rect.left + rect.width / 2 - width / 2, VIEWPORT_MARGIN),
    vw - VIEWPORT_MARGIN - width,
  )

  if (!targetIsLarge && spaceBelow >= TOOLTIP_HEIGHT_ESTIMATE + GAP) {
    return { top: `${rect.top + rect.height + SPOTLIGHT_PADDING + GAP}px`, left: `${left}px`, width: `${width}px` }
  }
  if (!targetIsLarge && spaceAbove >= TOOLTIP_HEIGHT_ESTIMATE + GAP) {
    return { bottom: `${vh - (rect.top - SPOTLIGHT_PADDING) + GAP}px`, left: `${left}px`, width: `${width}px` }
  }
  // Fallback: a bottom sheet anchored to the viewport, not the target.
  return { bottom: `${VIEWPORT_MARGIN + 8}px`, left: `${left}px`, width: `${width}px` }
})

const isFirstStep = computed(() => props.stepIndex <= 0)
const isLastStep = computed(() => props.stepIndex >= props.totalSteps - 1)
</script>

<template>
  <Teleport to="body">
    <div v-if="step" class="onboarding-tour" role="dialog" aria-modal="true" :aria-label="step.title">
      <div class="onboarding-scrim" />
      <div v-if="spotlightStyle" class="onboarding-spotlight" :style="spotlightStyle" />
      <div class="onboarding-tooltip" :style="tooltipStyle">
        <div class="onboarding-tooltip-head">
          <span class="onboarding-step-count">{{ stepIndex + 1 }} / {{ totalSteps }}</span>
          <button type="button" class="onboarding-close" aria-label="關閉導覽" @click="emit('skip')">✕</button>
        </div>
        <h3 class="onboarding-title">{{ step.title }}</h3>
        <p class="onboarding-body">{{ step.body }}</p>
        <div class="onboarding-actions">
          <button type="button" class="onboarding-skip" @click="emit('skip')">略過導覽</button>
          <div class="onboarding-step-buttons">
            <UiButton v-if="!isFirstStep" variant="outline" size="sm" type="button" @click="emit('prev')">上一步</UiButton>
            <UiButton variant="default" size="sm" type="button" @click="emit('next')">{{ isLastStep ? '完成' : '下一步' }}</UiButton>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.onboarding-tour { position: fixed; inset: 0; z-index: 1000; }
.onboarding-scrim { position: absolute; inset: 0; background: rgba(20, 18, 14, .55); }
.onboarding-spotlight {
  position: fixed;
  border: 2px solid var(--green);
  border-radius: 10px;
  box-shadow: 0 0 0 9999px rgba(20, 18, 14, .55);
  transition: top .2s ease, left .2s ease, width .2s ease, height .2s ease;
  pointer-events: none;
}
.onboarding-tooltip {
  position: fixed;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 18px;
  border: .5px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 10px 30px rgba(30, 28, 22, .22);
  color: var(--ink);
}
.onboarding-tooltip-head { display: flex; align-items: center; justify-content: space-between; }
.onboarding-step-count { color: var(--muted); font-family: var(--mono); font-size: 10px; letter-spacing: .1em; }
.onboarding-close {
  display: flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; color: var(--muted); font-size: 12px;
}
.onboarding-close:hover { color: var(--ink); }
.onboarding-title { font-size: 16px; }
.onboarding-body { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.6; }
.onboarding-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 4px; }
.onboarding-skip { color: var(--muted); font-size: 12px; text-decoration: underline; text-underline-offset: 2px; }
.onboarding-skip:hover { color: var(--ink); }
.onboarding-step-buttons { display: flex; align-items: center; gap: 8px; }

@media (max-width: 480px) {
  .onboarding-tooltip { padding: 14px 16px; }
}
</style>
