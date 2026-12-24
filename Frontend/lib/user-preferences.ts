export type NotificationRefreshSeconds = 30 | 60 | 120

export interface WebUiPreferences {
  showHeaderStats: boolean
  notificationRefreshSeconds: NotificationRefreshSeconds
  /** Manual open/closed choices per sidebar group id (e.g. "people"). */
  sidebarOpenGroups: Record<string, boolean>
  /** Whether the dashboard map's summary panel is expanded. */
  dashboardSummaryOpen: boolean
}

const STORAGE_KEY = "majiscope_web_ui_preferences_v1"
const CHANGE_EVENT = "majiscope:web-ui-preferences-changed"
const DASHBOARD_SUMMARY_SESSION_KEY = "majiscope_dashboard_summary_login_session_v1"

export const DEFAULT_WEB_UI_PREFERENCES: WebUiPreferences = {
  showHeaderStats: true,
  notificationRefreshSeconds: 60,
  sidebarOpenGroups: {},
  dashboardSummaryOpen: true,
}

function normalizeRefreshSeconds(value: unknown): NotificationRefreshSeconds {
  if (value === 30 || value === 60 || value === 120) {
    return value
  }

  if (value === "30" || value === "60" || value === "120") {
    return Number(value) as NotificationRefreshSeconds
  }

  return DEFAULT_WEB_UI_PREFERENCES.notificationRefreshSeconds
}

function normalizeSidebarOpenGroups(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {}
  }

  const normalized: Record<string, boolean> = {}
  for (const [groupId, isOpen] of Object.entries(value)) {
    if (typeof isOpen === "boolean") {
      normalized[groupId] = isOpen
    }
  }
  return normalized
}

export function loadWebUiPreferences(): WebUiPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_WEB_UI_PREFERENCES
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return DEFAULT_WEB_UI_PREFERENCES
    }

    const parsed = JSON.parse(raw) as Partial<WebUiPreferences>
    return {
      showHeaderStats: parsed.showHeaderStats ?? DEFAULT_WEB_UI_PREFERENCES.showHeaderStats,
      notificationRefreshSeconds: normalizeRefreshSeconds(parsed.notificationRefreshSeconds),
      sidebarOpenGroups: normalizeSidebarOpenGroups(parsed.sidebarOpenGroups),
      dashboardSummaryOpen:
        typeof parsed.dashboardSummaryOpen === "boolean"
          ? parsed.dashboardSummaryOpen
          : DEFAULT_WEB_UI_PREFERENCES.dashboardSummaryOpen,
    }
  } catch {
    return DEFAULT_WEB_UI_PREFERENCES
  }
}

export function saveWebUiPreferences(nextPreferences: Partial<WebUiPreferences>): WebUiPreferences {
  const merged = {
    ...loadWebUiPreferences(),
    ...nextPreferences,
  }

  const normalized: WebUiPreferences = {
    showHeaderStats: Boolean(merged.showHeaderStats),
    notificationRefreshSeconds: normalizeRefreshSeconds(merged.notificationRefreshSeconds),
    sidebarOpenGroups: normalizeSidebarOpenGroups(merged.sidebarOpenGroups),
    dashboardSummaryOpen: Boolean(merged.dashboardSummaryOpen),
  }

  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }

  return normalized
}

export function resetWebUiPreferences(): WebUiPreferences {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_WEB_UI_PREFERENCES))
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }

  return DEFAULT_WEB_UI_PREFERENCES
}

export function subscribeToWebUiPreferences(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined
  }

  const handleStorage = (event: StorageEvent) => {
    if (!event.key || event.key === STORAGE_KEY) {
      onChange()
    }
  }

  window.addEventListener("storage", handleStorage)
  window.addEventListener(CHANGE_EVENT, onChange)

  return () => {
    window.removeEventListener("storage", handleStorage)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

/** Returns true once per authenticated session, so wide-map Summary can open on login. */
export function shouldOpenDashboardSummaryForSession(userId: string): boolean {
  if (typeof window === "undefined") return false

  try {
    if (window.sessionStorage.getItem(DASHBOARD_SUMMARY_SESSION_KEY) === userId) return false
    window.sessionStorage.setItem(DASHBOARD_SUMMARY_SESSION_KEY, userId)
    return true
  } catch {
    return false
  }
}

export function resetDashboardSummarySession(): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.removeItem(DASHBOARD_SUMMARY_SESSION_KEY)
  } catch {
    // Session storage can be unavailable in restricted browser contexts.
  }
}
