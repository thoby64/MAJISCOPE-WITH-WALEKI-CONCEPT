"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowUpRight,
  Bell,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  Globe2,
  User,
  LogOut,
  MapPin,
  Shield,
  Moon,
  Sun,
  HelpCircle,
  Activity,
  Clock,
  Loader2,
  Route,
  Settings,
  Search,
  Palette,
} from "lucide-react"

import { useAuthStore } from "@/store/auth-store"
import { useDataStore, type Report } from "@/store/data-store"
import { apiClient } from "@/lib/api-client"
import { transformKeys } from "@/lib/transform-data"
import { useTheme } from "next-themes"
import { useTopbarTitle } from "@/components/layout/topbar-title-context"
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { getNotificationTag, resolveNotificationDestinationWithData } from "@/lib/notifications"
import { formatTanzaniaShortDate } from "@/lib/date-time"
import { cn } from "@/lib/utils"
import { DEFAULT_WEB_UI_PREFERENCES, loadWebUiPreferences, subscribeToWebUiPreferences } from "@/lib/user-preferences"
import { BrandWordmark } from "@/components/shared/brand-wordmark"
import { NAV_ITEMS } from "@/lib/constants"

export function TopNavbar() {
  const router = useRouter()
  const pathname = usePathname()
  const { state, isMobile } = useSidebar()
  const { currentUser, logout } = useAuthStore()
  const {
    notifications,
    fetchNotifications,
    getUnreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useDataStore()
  const { resolvedTheme, setTheme } = useTheme()
  const { title: topbarTitle } = useTopbarTitle()
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [markingAllRead, setMarkingAllRead] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [searchText, setSearchText] = useState("")
  const [routingReports, setRoutingReports] = useState<Report[]>([])
  const [routingReportCount, setRoutingReportCount] = useState(0)
  const [colorTone, setColorTone] = useState<"mist" | "blue" | "sand">("blue")
  const [uiPreferences, setUiPreferences] = useState(DEFAULT_WEB_UI_PREFERENCES)

  const unreadCount = getUnreadNotificationCount()
  const fullUserName = currentUser?.name?.trim() || "User"
  const firstUserName = fullUserName.split(/\s+/)[0] || "User"
  const dropdownUserName = fullUserName.length > 32 ? firstUserName : fullUserName
  const recentNotifications = useMemo(() => notifications.filter((notification) => !notification.read)
    .sort((a, b) => {
      const aTime = Date.parse(a.createdAt)
      const bTime = Date.parse(b.createdAt)
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0)
    })
    .slice(0, 5), [notifications])
  const isDarkMode = mounted && resolvedTheme === "dark"
  const isHydraulicWorkspace = pathname === "/dashboard/hydraulic-model/workspace"
  const canViewRoutingQueue = currentUser?.role === "admin" || currentUser?.role === "utility_manager" && Boolean(currentUser.utilityId)
  const activeNavItem = useMemo(() => {
    if (!currentUser?.role) return null

    return NAV_ITEMS
      .filter((item) => item.roles.includes(currentUser.role))
      .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
      .sort((left, right) => right.href.length - left.href.length)[0] ?? null
  }, [currentUser?.role, pathname])
  const pageTitle = topbarTitle?.title || activeNavItem?.title || "Workspace"
  const shouldOffsetForHydraulicSidebar = isHydraulicWorkspace && !isMobile && state === "expanded"
  const hydraulicSidebarOffset = "calc(var(--sidebar-width) - var(--sidebar-width-icon))"

  useEffect(() => {
    setMounted(true)
    try {
      const savedTone = localStorage.getItem("maji-tone")
      if (savedTone === "mist" || savedTone === "blue" || savedTone === "sand") setColorTone(savedTone)
    } catch {}
  }, [])

  useEffect(() => {
    if (!mounted) return
    document.documentElement.dataset.tone = colorTone
    try { localStorage.setItem("maji-tone", colorTone) } catch {}
  }, [colorTone, mounted])

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = searchText.trim()
    if (query) router.push(`/dashboard/reports?search=${encodeURIComponent(query)}`)
  }

  const nextTone = colorTone === "mist" ? "blue" : colorTone === "blue" ? "sand" : "mist"

  useEffect(() => {
    if (!mounted) return

    const syncPreferences = () => {
      setUiPreferences(loadWebUiPreferences())
    }

    syncPreferences()
    return subscribeToWebUiPreferences(syncPreferences)
  }, [mounted])

  useEffect(() => {
    if (!currentUser?.id) return

    let active = true
    const loadNotifications = async () => {
      if (!active) return
      setNotificationsLoading(true)
      try {
        await fetchNotifications(currentUser.id)
      } finally {
        if (active) {
          setNotificationsLoading(false)
        }
      }
    }

    void loadNotifications()
    const intervalId = window.setInterval(() => {
      void fetchNotifications(currentUser.id)
    }, uiPreferences.notificationRefreshSeconds * 1000)

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [currentUser?.id, fetchNotifications, uiPreferences.notificationRefreshSeconds])

  useEffect(() => {
    if (pathname !== "/dashboard" || !currentUser?.id || !canViewRoutingQueue) {
      setRoutingReports([])
      setRoutingReportCount(0)
      return
    }

    let active = true
    const loadRoutingReports = async () => {
      const params = new URLSearchParams({ needs_routing: "true", limit: "6", skip: "0" })
      if (currentUser.role === "utility_manager" && currentUser.utilityId) {
        params.set("utility_id", currentUser.utilityId)
      }

      try {
        const response = await apiClient.get<{ total?: number; items?: unknown[] }>(`/reports?${params}`, {
          skipCache: true,
        })
        if (!active) return
        if (!response.success || !response.data) {
          setRoutingReports([])
          setRoutingReportCount(0)
          return
        }

        const reports = (response.data.items || []).map(transformKeys) as Report[]
        const visibleReports = reports.filter((report) =>
          currentUser.role === "admin"
            ? !report.utilityId || !report.dmaId
            : report.utilityId === currentUser.utilityId && !report.dmaId
        )
        setRoutingReports(visibleReports)
        setRoutingReportCount(typeof response.data.total === "number" ? response.data.total : visibleReports.length)
      } catch {
        if (!active) return
        setRoutingReports([])
        setRoutingReportCount(0)
      }
    }

    void loadRoutingReports()
    const intervalId = window.setInterval(() => void loadRoutingReports(), 30_000)

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [canViewRoutingQueue, currentUser?.id, currentUser?.role, currentUser?.utilityId, pathname])

  const handleLogout = () => {
    logout()
    router.push("/login")
  }

  const handleProfile = () => {
    router.push("/dashboard/profile")
  }

  const handleSettings = () => {
    router.push("/dashboard/settings?section=preferences")
  }

  const handleHelp = () => {
    router.push("/dashboard/settings?section=help")
  }

  const handleOpenNotificationsPage = () => {
    setNotificationsOpen(false)
    router.push("/dashboard/notifications")
  }

  const handleOpenNotification = async (
    notificationId: string,
    title: string,
    type: string,
    link: string | null,
    data?: Record<string, unknown> | null
  ) => {
    await markNotificationRead(notificationId)
    setNotificationsOpen(false)

    const resolution = resolveNotificationDestinationWithData({
      id: notificationId,
      title,
      type,
      link,
      data,
    })
    router.push(resolution.destination || "/dashboard/notifications")
  }

  const handleMarkAllRead = async () => {
    setMarkingAllRead(true)
    try {
      await markAllNotificationsRead()
    } finally {
      setMarkingAllRead(false)
    }
  }

  const formatNotificationTime = (timestamp: string) => {
    const date = new Date(timestamp)
    const diffMs = Date.now() - date.getTime()
    const diffMinutes = Math.max(1, Math.floor(diffMs / 60000))

    if (diffMinutes < 60) return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`
    const diffHours = Math.floor(diffMinutes / 60)
    if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`
    const diffDays = Math.floor(diffHours / 24)
    if (diffDays < 7) return `${diffDays} day${diffDays === 1 ? "" : "s"} ago`
    return formatTanzaniaShortDate(date, "N/A")
  }

  const getRoleLabel = (role: string) => {
    switch (role) {
      case "admin":
        return "Administrator"
      case "utility_manager":
        return "Utility Manager"
      case "dma_manager":
        return "DMA Manager"
      default:
        return "User"
    }
  }

  return (
    <header
      className={cn(
        "dashboard-sample-topbar sticky top-0 z-30 w-full overflow-visible transition-[margin,width] duration-200 ease-linear",
        shouldOffsetForHydraulicSidebar ? "ml-0" : "w-full"
      )}
      style={
        shouldOffsetForHydraulicSidebar
          ? {
              marginLeft: hydraulicSidebarOffset,
              width: `calc(100% - ${hydraulicSidebarOffset})`,
            }
          : undefined
      }
    >
      {/* Water-slate command rail */}
      <div className="relative flex h-14 w-full items-center justify-between gap-3 border-b border-[#c9d7db] bg-[#f7faf9] px-3 text-[#10202f] shadow-sm dark:border-[#1d3752] dark:bg-[#0c1c30] dark:text-[#e5edf6] sm:gap-4 sm:px-6">

        <div className="relative z-10 flex min-w-0 items-center gap-3 sm:gap-4">
          {/* Sidebar Trigger with Glow */}
          {isMobile || state === "collapsed" ? (
            <div className="relative shrink-0">
              <SidebarTrigger className="-ml-1 h-10 w-10 rounded-2xl border-0 bg-transparent text-[#1f5fa8] shadow-none transition-colors hover:bg-transparent hover:text-[#174a83] focus-visible:ring-2 focus-visible:ring-[#1f5fa8]/45 dark:text-[#7fb2ee] dark:hover:bg-transparent dark:hover:text-[#a9c9f2] dark:focus-visible:ring-[#7fb2ee]/60 [&_svg]:drop-shadow-none" />
            </div>
          ) : null}

          <div className="hidden min-w-0 items-center gap-2.5 md:flex">
            {!isMobile && state === "collapsed" ? (
              <BrandWordmark
                size="sm"
                theme="light"
                originalFont
                wordClassName="leading-none"
                className="mr-1 shrink-0"
              />
            ) : null}
            {activeNavItem ? (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.055] text-[#83c9d2] shadow-none">
                <activeNavItem.icon className="h-[17px] w-[17px]" />
              </span>
            ) : null}
            <span className="truncate text-sm font-semibold leading-none tracking-[-0.01em] text-[#f0f5f7]">
              {pageTitle}
            </span>
          </div>

          {/* Styled MajiScope Name - Mobile Only */}
          <div className="flex min-w-0 items-center gap-2.5 md:hidden">
            <div className="relative shrink-0">
                <div className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#203e4c]">
                <Image
                  src="/majiscope.png"
                  alt="MajiScope Logo"
                  width={28}
                  height={28}
                  className="object-contain"
                />
              </div>
            </div>
            <BrandWordmark
              size="sm"
              theme="light"
              originalFont
              wordClassName="leading-none"
              className="shrink min-w-0"
            />
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="relative z-10 hidden min-w-0 flex-1 md:block md:max-w-[250px]">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#587186] dark:text-[#92a8bd]" />
          <input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            aria-label="Search reports"
            placeholder="Search reports, DMAs"
            className="h-9 w-full rounded-[10px] border border-[#c9d7db] bg-[#f4f7f6] pl-9 pr-3 text-xs text-[#10202f] outline-none placeholder:text-[#587186] focus:border-[#1f5fa8] dark:border-[#1d3752] dark:bg-[#132a43] dark:text-[#e5edf6] dark:placeholder:text-[#92a8bd]"
          />
        </form>

        {/* Separate circular actions and an open profile identity replace the old capsule navigation. */}
        <div className="relative z-10 ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1 sm:gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(isDarkMode ? "light" : "dark")}
                className="sample-topbar-button relative h-9 w-9 rounded-[10px] border border-[#c9d7db] bg-[#f4f7f6] text-[#587186] shadow-none transition-colors hover:border-[#1f5fa8] hover:bg-[#e8eeee] hover:text-[#1f5fa8] focus-visible:ring-2 focus-visible:ring-[#1f5fa8]/45 dark:border-[#1d3752] dark:bg-[#132a43] dark:text-[#92a8bd] dark:hover:text-[#7db2f0]"
                aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
              >
                {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="sample-topbar-button relative h-9 w-9 rounded-[10px] border border-[#c9d7db] bg-[#f4f7f6] text-[#587186] shadow-none hover:border-[#1f5fa8] hover:bg-[#e8eeee] hover:text-[#1f5fa8] dark:border-[#1d3752] dark:bg-[#132a43] dark:text-[#92a8bd] dark:hover:text-[#7db2f0]"
                aria-label={`Colour display ${colorTone}. Change to ${nextTone}.`}
                onClick={() => setColorTone(nextTone)}
              >
                <Palette className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Colour display: {colorTone}. Change to {nextTone}.</TooltipContent>
          </Tooltip>

          {pathname === "/dashboard" && canViewRoutingQueue && routingReportCount > 0 ? (
            <HoverCard openDelay={180} closeDelay={100}>
              <HoverCardTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`${routingReportCount} ${routingReportCount === 1 ? "report needs" : "reports need"} routing`}
                  className="relative h-9 shrink-0 gap-1.5 rounded-[10px] border border-[#d6aa66]/65 bg-[#fff7e8] px-2.5 text-[#78531d] shadow-none transition-colors hover:border-[#c48e3d] hover:bg-[#f6e2bb] hover:text-[#4b3210] focus-visible:ring-2 focus-visible:ring-[#c48e3d]/40 dark:border-[#7d6038] dark:bg-[#30271b] dark:text-[#e8c987] dark:hover:bg-[#40331f] dark:hover:text-[#fff0c8]"
                >
                  <Route className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden text-xs font-semibold sm:inline">Routing</span>
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d49a46] px-1 text-[10px] font-bold leading-none text-[#24180a] dark:bg-[#98733c] dark:text-[#fff1d2]">
                    {routingReportCount > 99 ? "99+" : routingReportCount}
                  </span>
                </Button>
              </HoverCardTrigger>
              <HoverCardContent align="end" side="bottom" sideOffset={8} className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border-0 bg-[#f7faf9] p-0 text-[#24394a] shadow-xl shadow-[#152c3a]/15 dark:bg-[#132338] dark:text-[#e5edf6]">
                <div className="flex items-center justify-between border-b border-[#d7e0e3] px-4 py-3 dark:border-[#2b4056]">
                  <div className="flex items-center gap-2">
                    <CircleAlert className="h-4 w-4 text-[#b77922] dark:text-[#e0b15f]" aria-hidden="true" />
                    <span className="text-sm font-semibold">Reports needing routing</span>
                  </div>
                  <span className="rounded-full bg-[#f0dfc3] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#78531d] dark:bg-[#40331f] dark:text-[#e8c987]">
                    {routingReportCount}
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto p-2">
                  {routingReports.map((report) => {
                    const needsUtility = !report.utilityId
                    return (
                      <Link
                        key={report.id}
                        href={`/dashboard/reports/${report.trackingId || report.id}`}
                        className="group flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-[#e9f0f1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27879a]/40 dark:hover:bg-[#1d334a]"
                      >
                        <span className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                          needsUtility ? "bg-[#e4effa] text-[#356e9b] dark:bg-[#1b3550] dark:text-[#8fc0e5]" : "bg-[#e7f2eb] text-[#398057] dark:bg-[#1b382f] dark:text-[#93d2ae]"
                        )}>
                          {needsUtility ? <Globe2 className="h-4 w-4" aria-hidden="true" /> : <MapPin className="h-4 w-4" aria-hidden="true" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-xs font-semibold text-[#29485c] dark:text-[#d4e3ef]">
                              {report.trackingId || report.id}
                            </span>
                            <span className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold",
                              needsUtility ? "bg-[#e4effa] text-[#356e9b] dark:bg-[#1b3550] dark:text-[#8fc0e5]" : "bg-[#e7f2eb] text-[#398057] dark:bg-[#1b382f] dark:text-[#93d2ae]"
                            )}>
                              {needsUtility ? "Needs utility" : "Needs DMA"}
                            </span>
                          </span>
                          <span className="mt-1 block truncate text-xs text-[#647b8a] dark:text-[#9fb3c5]">
                            {report.address || report.description || "Location not available"}
                          </span>
                        </span>
                        <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 text-[#8ba0ad] transition-colors group-hover:text-[#27879a] dark:text-[#70879c] dark:group-hover:text-[#75c2cf]" aria-hidden="true" />
                      </Link>
                    )
                  })}
                </div>
                <Link
                  href="/dashboard/location-routing"
                  className="flex items-center justify-between border-t border-[#d7e0e3] px-4 py-2.5 text-xs font-semibold text-[#28778a] transition-colors hover:bg-[#e9f0f1] dark:border-[#2b4056] dark:text-[#80c4d2] dark:hover:bg-[#1d334a]"
                >
                  Open routing queue
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </HoverCardContent>
            </HoverCard>
          ) : null}

          {/* Help Button */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleHelp}
                className="relative hidden h-10 w-10 rounded-full border border-white/10 bg-white/[0.045] text-[#c2d5de] shadow-none transition-colors hover:border-white/20 hover:bg-white/[0.11] hover:text-white focus-visible:ring-2 focus-visible:ring-[#62c4d0]/45 sm:flex"
                aria-label="Open help and support"
              >
                <HelpCircle className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Open help and support
            </TooltipContent>
          </Tooltip>

          {/* Notifications Dropdown */}
          <DropdownMenu open={notificationsOpen} onOpenChange={setNotificationsOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="sample-topbar-button topbar-notification-trigger relative h-9 w-9 rounded-[10px] border-0 bg-transparent text-[#587186] shadow-none transition-colors hover:border-transparent hover:bg-[#e8eeee] hover:text-[#1f5fa8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1f5fa8]/45 dark:border-0 dark:bg-transparent dark:text-[#92a8bd] dark:hover:text-[#7db2f0]"
                      aria-label="Open notifications"
                    >
                      <Bell className="h-4 w-4" />
                      {unreadCount > 0 ? (
                        <span className="absolute -right-1 -top-1 flex items-center justify-center">
                          <span className="inline-flex h-[17px] min-w-[19px] items-center justify-center rounded-[6px] bg-[#d9f0ee]/90 px-1 text-[9px] font-bold leading-none text-[#14505a] shadow-[0_1px_3px_rgba(16,54,67,0.18)] backdrop-blur-sm dark:bg-[#19515a]/90 dark:text-[#d9fbfa] dark:shadow-[0_1px_4px_rgba(0,0,0,0.3)]">
                            {unreadCount > 9 ? "9+" : unreadCount}
                          </span>
                        </span>
                      ) : null}
                    </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>
                Open notifications
              </TooltipContent>
            </Tooltip>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(e) => e.preventDefault()}
              className="topbar-notifications-dropdown z-[9999] w-[22rem] max-w-[calc(100vw-1rem)] rounded-2xl border-0 bg-[#cbd6de] p-0 shadow-lg shadow-[#1e3040]/10 dark:border-0 dark:bg-[#17222e]"
            >
              <div className="topbar-notifications-header flex items-center justify-between border-0 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Bell className="topbar-notification-bell h-4 w-4 text-[#167c95] dark:text-[#83c5d6]" />
                  <span className="font-semibold text-slate-900 dark:text-white">Notifications</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="topbar-notification-count rounded-full bg-[#c4d1da] px-2 py-0.5 text-xs font-medium text-[#246d82] dark:bg-[#264150] dark:text-[#a0d6e2]">
                    {unreadCount} unread
                  </span>
                  {unreadCount > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleMarkAllRead()}
                      disabled={markingAllRead}
                      className="topbar-notifications-mark-read h-7 rounded-lg px-2 text-xs text-[#247d94] hover:bg-[#c1ced7] hover:text-[#18384b] dark:text-[#a0d6e2] dark:hover:text-white"
                    >
                      {markingAllRead ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}
                    </Button>
                  ) : null}
                </div>
              </div>
              <div className="max-h-80 overflow-auto p-2">
                {notificationsLoading ? (
                  <div className="flex items-center justify-center gap-2 rounded-lg px-3 py-8 text-sm text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading notifications...
                  </div>
                ) : recentNotifications.length > 0 ? (
                  recentNotifications.map((notification) => (
                    <button
                      key={notification.id}
                      type="button"
                      onClick={() => void handleOpenNotification(notification.id, notification.title, notification.type, notification.link, notification.data)}
                      className={cn("topbar-notification-item flex w-full gap-3 rounded-xl p-3 text-left transition-colors", !notification.read && "is-unread")}
                    >
                      <div
                        className={cn("topbar-notification-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", !notification.read && "is-unread")}
                      >
                        {notification.read ? (
                          <Clock className="h-4 w-4 text-slate-500 dark:text-slate-300" />
                        ) : (
                          <Bell className="h-4 w-4 text-[#247d94] dark:text-[#a0d6e2]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="topbar-notification-title truncate text-sm font-medium text-slate-900 dark:text-white">{notification.title}</p>
                          {!notification.read ? (
                            <span className="topbar-notification-new rounded-full bg-[#c4d1da] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#246d82] dark:bg-[#264150] dark:text-[#a0d6e2]">
                              New
                            </span>
                          ) : null}
                        </div>
                        <p className="topbar-notification-message mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{notification.message}</p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="topbar-notification-tag rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300">
                            {getNotificationTag(notification)}
                          </span>
                          <p className="topbar-notification-time text-[10px] text-slate-500 dark:text-slate-400">{formatNotificationTime(notification.createdAt)}</p>
                        </div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="rounded-lg px-3 py-8 text-center">
                    <Bell className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500" />
                    <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">{notifications.length ? "You're all caught up" : "No notifications yet"}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{notifications.length ? "New unread alerts will appear here." : "Assignments, approvals, and alerts will appear here."}</p>
                  </div>
                )}
              </div>
              <div className="topbar-notifications-footer border-0 p-2">
                <Button
                  variant="ghost"
                  onClick={handleOpenNotificationsPage}
                  className="topbar-notifications-view-all w-full justify-center rounded-lg text-sm text-[#247d94] hover:bg-[#c1ced7] hover:text-[#18384b] dark:text-[#a0d6e2] dark:hover:text-white"
                >
                  View all notifications
                </Button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          </div>

          <div className="mx-0.5 hidden h-8 w-px bg-white/15 sm:block" />

          {/* User Profile Dropdown - Always at Right */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="relative flex h-9 items-center gap-2 rounded-full px-2 py-1.5 text-left transition-colors hover:bg-white/[0.075] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#62c4d0]/45 sm:h-auto sm:rounded-2xl sm:px-3"
              >
                <User className="h-4 w-4 text-[#c2d5de] sm:hidden" aria-hidden="true" />
                {/* User Info - Desktop */}
                <div className="hidden flex-col items-start sm:flex">
                  <span className="text-sm font-semibold text-[#10202f] dark:text-[#e5edf6]">
                    {firstUserName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.1em] text-[#a5c1cc]">
                    <Shield className="h-3 w-3 text-[#71c2ce]" />
                    {getRoleLabel(currentUser?.role || "")}
                  </span>
                </div>

                <ChevronDown className="hidden h-4 w-4 text-[#9eb6c2] transition-transform duration-200 group-data-[state=open]:rotate-180 sm:block" />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(e) => e.preventDefault()}
              className="z-[9999] w-72 rounded-xl border border-[#aebbc5] bg-[#cbd6de] p-0 shadow-lg shadow-[#1e3040]/10 dark:border-[#344555] dark:bg-[#17222e]"
            >
              {/* Profile Header */}
              <div className="relative overflow-hidden border-b border-[#cbd5dd] p-4 dark:border-[#2b3b4a]">
                <div className="relative flex items-center gap-2">
                  <div className="flex flex-col">
                    <span className="max-w-[240px] truncate font-semibold text-slate-900 dark:text-white" title={fullUserName}>
                      {dropdownUserName}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {currentUser?.email || "Email unavailable"}
                    </span>
                    <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-md border border-[#afbec9] bg-[#c7d4dd] px-2 py-0.5 text-[10px] font-medium text-[#246d82]">
                      <Shield className="h-2.5 w-2.5" />
                      {getRoleLabel(currentUser?.role || "")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Menu Items */}
              <div className="p-2">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    onClick={handleProfile}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-slate-700 transition-colors hover:bg-[#c1ced7] hover:text-slate-900 focus:bg-[#c1ced7] focus:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white dark:focus:bg-white/5 dark:focus:text-white"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c7d4dd] dark:bg-[#284757]">
                      <User className="h-4 w-4 text-[#247d94] dark:text-[#a0d6e2]" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">View Profile</span>
                      <span className="text-[10px] text-slate-500">Manage your account details</span>
                    </div>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={handleSettings}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-slate-700 transition-colors hover:bg-[#c1ced7] hover:text-slate-900 focus:bg-[#c1ced7] focus:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white dark:focus:bg-white/5 dark:focus:text-white"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c7d4dd] dark:bg-[#284757]">
                      <Settings className="h-4 w-4 text-[#247d94] dark:text-[#a0d6e2]" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">Settings</span>
                      <span className="text-[10px] text-slate-500">Update preferences and support options</span>
                    </div>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={handleOpenNotificationsPage}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-slate-700 transition-colors hover:bg-[#c1ced7] hover:text-slate-900 focus:bg-[#c1ced7] focus:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white dark:focus:bg-white/5 dark:focus:text-white"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c7d4dd] dark:bg-[#284757]">
                      <Activity className="h-4 w-4 text-[#247d94] dark:text-[#a0d6e2]" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">Notifications</span>
                      <span className="text-[10px] text-slate-500">Review your latest assignments and alerts</span>
                    </div>
                  </DropdownMenuItem>
                </DropdownMenuGroup>

                <DropdownMenuSeparator className="my-2 bg-slate-200 dark:bg-white/10" />

                <DropdownMenuItem
                  onClick={handleLogout}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-red-600 transition-colors hover:bg-red-500/10 hover:text-red-700 focus:bg-red-500/10 focus:text-red-700 dark:text-red-400 dark:hover:text-red-300 dark:focus:bg-red-500/10 dark:focus:text-red-300"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/10">
                    <LogOut className="h-4 w-4 text-red-600 dark:text-red-400" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">Sign Out</span>
                    <span className="text-[10px] text-red-600/70 dark:text-red-400/70">End your current session</span>
                  </div>
                </DropdownMenuItem>
              </div>

            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
