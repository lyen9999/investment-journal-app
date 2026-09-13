/**
 * Step content for the first-time-user onboarding tour. Kept separate from
 * the tour engine (`useOnboardingTour`) so the wording can be edited without
 * touching the positioning/navigation logic, and separate from `app.vue` so
 * the already-huge file doesn't grow further.
 *
 * Each step either points at a real element via `target` (a CSS selector
 * matched against elements already in the DOM — see the `data-tour-*`
 * attributes in `app.vue`) or omits it for a centered welcome/closing card.
 * `route` is the path the tour navigates to before showing the step, so the
 * same tour can walk across pages instead of staying on one screen.
 */
export interface OnboardingTourStep {
  id: string
  route: string
  target?: string
  title: string
  body: string
}

export function buildOnboardingTourSteps(): OnboardingTourStep[] {
  return [
    {
      id: 'welcome',
      route: '/',
      title: '歡迎使用我的投資日誌 👋',
      body: '花大概一分鐘，帶你認識幾個常用的地方。隨時可以按「略過導覽」跳過，之後也能在右上角帳號選單裡重新開始。',
    },
    {
      id: 'nav',
      route: '/',
      target: '[data-tour-primary-nav]',
      title: '主要導覽',
      body: '在這裡切換「今日一覽」「我的投資」「生活目標」「投資筆記」「個股詳情」「市場背景」等頁面。',
    },
    {
      id: 'portfolio',
      route: '/portfolio',
      target: '[data-tour-dashboard]',
      title: '我的投資',
      body: '看得到持股、現金和未實現損益，先掌握投資現況。',
    },
    {
      id: 'notes',
      route: '/notes',
      target: '[data-tour-dashboard]',
      title: '投資筆記',
      body: '把當下的想法留給未來的自己；就算今天沒有交易，也可以隨手寫下觀察和感受。',
    },
    {
      id: 'more-menu',
      route: '/',
      target: '[data-tour-more-menu]',
      title: '更多功能',
      body: '新聞整理、資產快照、交易紀錄、需要留意、技術分析都收在這裡，滑鼠移過去（或點一下）就會展開。',
    },
    {
      id: 'layout-edit',
      route: '/',
      target: '[data-tour-layout-edit]',
      title: '調整版面',
      body: '在「今日一覽」可以自訂要顯示哪些模組、排列順序和寬度，排出你自己習慣的樣子。',
    },
    {
      id: 'theme-toggle',
      route: '/',
      target: '[data-tour-theme-toggle]',
      title: '深色 / 淺色模式',
      body: '點一下就能切換主題；登入後也可以在帳號頁把偏好同步到雲端。',
    },
    {
      id: 'account',
      route: '/',
      target: '[data-tour-account-menu]',
      title: '帳號與資料',
      body: '目前看到的是示範資料；用 Google 登入後，交易和筆記會存到雲端，之後在任何裝置都看得到。',
    },
    {
      id: 'finish',
      route: '/',
      title: '準備好了！',
      body: '導覽先到這裡。之後想再看一次，可以到右上角帳號選單裡找「重新開始導覽」。',
    },
  ]
}

const ONBOARDING_TOUR_STORAGE_KEY = 'investment-journal-onboarding-tour-completed'

/** Whether this browser has already finished or skipped the tour once. */
export function hasSeenOnboardingTour(): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(ONBOARDING_TOUR_STORAGE_KEY) === '1'
  } catch {
    return true
  }
}

export function markOnboardingTourSeen(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ONBOARDING_TOUR_STORAGE_KEY, '1')
  } catch {
    /* private mode / storage disabled — the tour just runs again next time */
  }
}
