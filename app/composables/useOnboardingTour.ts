import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { buildOnboardingTourSteps, markOnboardingTourSeen, type OnboardingTourStep } from '../utils/onboarding-tour'

/** Viewport-relative box (matches `getBoundingClientRect`) of the step's target element. */
export interface OnboardingTargetRect {
  top: number
  left: number
  width: number
  height: number
}

// The dashboard's page-turn transition takes .22s each way (leave then enter,
// since it runs in "out-in" mode) — this is how long we wait after navigating
// to a step's route before the new page's elements exist to measure.
const ROUTE_SETTLE_MS = 460

/**
 * Drives the first-time-user tour: walks a fixed list of steps, each of which
 * can navigate to a route and/or point at a real DOM element, and only moves
 * forward when the caller (the tooltip's "下一步" button) says so. `app.vue`
 * pairs this with `OnboardingTourOverlay.vue`, which renders `currentStep`
 * and `targetRect` and calls `next`/`prev`/`skip`.
 */
export function useOnboardingTour() {
  const router = useRouter()
  const route = useRoute()

  const steps = shallowRef<OnboardingTourStep[]>([])
  const stepIndex = shallowRef(-1)
  const targetRect = shallowRef<OnboardingTargetRect | null>(null)

  const active = computed(() => stepIndex.value >= 0 && stepIndex.value < steps.value.length)
  const currentStep = computed<OnboardingTourStep | null>(() => active.value ? steps.value[stepIndex.value]! : null)
  const totalSteps = computed(() => steps.value.length)

  let settleTimer: ReturnType<typeof setTimeout> | null = null
  let resizeObserver: ResizeObserver | null = null
  let observedEl: Element | null = null

  function clearSettleTimer(): void {
    if (settleTimer !== null) {
      clearTimeout(settleTimer)
      settleTimer = null
    }
  }

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      clearSettleTimer()
      settleTimer = setTimeout(resolve, ms)
    })
  }

  function measure(): void {
    const step = currentStep.value
    const el = step?.target ? document.querySelector<HTMLElement>(step.target) : null
    observeTarget(el)
    if (!el) {
      targetRect.value = null
      return
    }
    const rect = el.getBoundingClientRect()
    targetRect.value = { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
  }

  function observeTarget(el: Element | null): void {
    if (observedEl === el) return
    if (observedEl && resizeObserver) resizeObserver.unobserve(observedEl)
    observedEl = el
    if (el) {
      resizeObserver ??= new ResizeObserver(() => measure())
      resizeObserver.observe(el)
    }
  }

  function handleViewportChange(): void {
    measure()
  }

  async function goToStep(index: number): Promise<void> {
    const step = steps.value[index]
    if (!step) return
    stepIndex.value = index
    targetRect.value = null

    if (step.route !== route.path) {
      try {
        await router.push(step.route)
      } catch {
        // A blocked/duplicate navigation just means we're already close enough — keep going.
      }
      await wait(ROUTE_SETTLE_MS)
    } else {
      await wait(0)
    }

    const el = step.target ? document.querySelector<HTMLElement>(step.target) : null
    if (el) {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
      await wait(260)
    }
    measure()
  }

  function start(customSteps?: OnboardingTourStep[]): void {
    steps.value = customSteps ?? buildOnboardingTourSteps()
    if (!steps.value.length) return
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)
    void goToStep(0)
  }

  function teardown(): void {
    window.removeEventListener('resize', handleViewportChange)
    window.removeEventListener('scroll', handleViewportChange, true)
    observeTarget(null)
    resizeObserver?.disconnect()
    resizeObserver = null
    clearSettleTimer()
    stepIndex.value = -1
    steps.value = []
    targetRect.value = null
  }

  function next(): void {
    if (!active.value) return
    if (stepIndex.value + 1 >= steps.value.length) {
      finish()
      return
    }
    void goToStep(stepIndex.value + 1)
  }

  function prev(): void {
    if (!active.value || stepIndex.value <= 0) return
    void goToStep(stepIndex.value - 1)
  }

  function finish(): void {
    markOnboardingTourSeen()
    teardown()
  }

  function skip(): void {
    markOnboardingTourSeen()
    teardown()
  }

  onBeforeUnmount(teardown)

  return {
    active,
    currentStep,
    stepIndex: computed(() => stepIndex.value),
    totalSteps,
    targetRect,
    start,
    next,
    prev,
    skip,
  }
}
