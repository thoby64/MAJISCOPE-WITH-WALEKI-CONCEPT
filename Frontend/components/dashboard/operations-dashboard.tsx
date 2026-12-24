"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { CSSProperties } from "react"
import Link from "next/link"
import { formatElapsedWait, formatTanzaniaDateTime } from "@/lib/date-time"
import { PriorityBadge } from "@/components/shared/status-badge"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ChartNoAxesCombined,
  ChevronDown,
  CheckCircle2,
  Clock3,
  FileText,
  Loader2,
} from "lucide-react"
import { UtilityOversight } from "@/components/dashboard/utility-oversight"
import { REPORT_QUEUE_LABELS } from "@/lib/report-workflow"
import { RankedCountBars } from "@/components/shared/ranked-count-bars"
import { SummaryMetricCard } from "@/components/shared/summary-metric-card"
import { useAuthStore } from "@/store/auth-store"
import { EMPTY_MAP_OVERVIEW, useDataStore } from "@/store/data-store"
import { getUtilityInfrastructureAsset } from "@/store/data-store"
import { OperationsMap } from "@/components/maps/operations-map"
import type {
  OperationsMapAggregateMarker,
  OperationsMapBoundaryOverlay,
  OperationsMapViewState,
} from "@/components/maps/operations-map"
import { useTopbarTitle } from "@/components/layout/topbar-title-context"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { PALETTE } from "@/lib/palette"
import {
  loadWebUiPreferences,
  saveWebUiPreferences,
  shouldOpenDashboardSummaryForSession,
} from "@/lib/user-preferences"
import {
  computeLeakKpis,
  computeLeakageTypeDistribution,
  hasUsableCoordinates,
} from "@/lib/report-metrics"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

type ComparisonBarRow = {
  label: string
  reported: number
  resolved: number
}

type DashboardHierarchyLevel = "national" | "utility" | "dma" | "detail"

const CHART_AXIS_TICK = { fill: "var(--chart-axis-text)", fontSize: 10 }
const CHART_GRID = "var(--dashboard-chart-grid)"
const CHART_AXIS_LINE = "var(--dashboard-chart-axis)"
const CHART_TOOLTIP_BG = "var(--dashboard-chart-surface)"
const CHART_TOOLTIP_BORDER = "var(--dashboard-chart-border)"
const CHART_TEXT = "var(--dashboard-chart-text)"
const CHART_LEGEND_TEXT = "var(--dashboard-chart-legend)"
const TANZANIA_BOUNDS: [[number, number], [number, number]] = [
  [-11.9, 28.8],
  [-0.95, 41.25],
]
const BOUNDARY_COLOR = PALETTE.map.boundary.color

function isOperationsMapBoundaryOverlay(
  overlay: OperationsMapBoundaryOverlay | null
): overlay is OperationsMapBoundaryOverlay {
  return Boolean(overlay)
}

function isOperationsMapAggregateMarker(
  marker: OperationsMapAggregateMarker | null
): marker is OperationsMapAggregateMarker {
  return Boolean(marker)
}

function isResolvedStatus(status: string) {
  return status === "approved" || status === "closed"
}

function isPointInRing(point: [number, number], ring: number[][]) {
  const [latitude, longitude] = point
  let inside = false

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const current = ring[i]
    const previous = ring[j]
    if (!current || !previous || current.length < 2 || previous.length < 2) continue

    const currentLng = Number(current[0])
    const currentLat = Number(current[1])
    const previousLng = Number(previous[0])
    const previousLat = Number(previous[1])

    const intersects =
      currentLat > latitude !== previousLat > latitude &&
      longitude < ((previousLng - currentLng) * (latitude - currentLat)) / (previousLat - currentLat || Number.EPSILON) + currentLng

    if (intersects) inside = !inside
  }

  return inside
}

function isPointInPolygon(point: [number, number], polygon: number[][][]) {
  if (!polygon.length || !isPointInRing(point, polygon[0])) return false
  return !polygon.slice(1).some((hole) => isPointInRing(point, hole))
}

function isPointInBoundary(point: [number, number], boundary: unknown) {
  if (!boundary || typeof boundary !== "object") return false
  const geometry = boundary as { type?: string; coordinates?: unknown }

  if (geometry.type === "Polygon" && Array.isArray(geometry.coordinates)) {
    return isPointInPolygon(point, geometry.coordinates as number[][][])
  }

  if (geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)) {
    return (geometry.coordinates as number[][][][]).some((polygon) => isPointInPolygon(point, polygon))
  }

  return false
}

function ComparisonBarChartView({
  rows,
  height,
  leftMargin = -10,
}: {
  rows: ComparisonBarRow[]
  height: number | string
  leftMargin?: number
}) {
  const maxValue = Math.max(...rows.flatMap((row) => [row.reported, row.resolved]), 1)
  const formatAxisLabel = (value: string) => (value.length > 18 ? `${value.slice(0, 17)}...` : value)
  const chartData = rows.map((row) => ({
    name: row.label,
    reported: row.reported,
    resolved: row.resolved,
  }))

  return (
    <div className="min-h-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 8, right: 8, left: leftMargin, bottom: 8 }}
          barCategoryGap={12}
          barGap={2}
        >
          <CartesianGrid stroke={CHART_GRID} horizontal vertical />
          <XAxis
            type="number"
            domain={[0, Math.ceil(maxValue * 1.05)]}
            tick={CHART_AXIS_TICK}
            axisLine={{ stroke: CHART_AXIS_LINE }}
            tickLine={{ stroke: CHART_AXIS_LINE }}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={108}
            tick={CHART_AXIS_TICK}
            tickFormatter={formatAxisLabel}
            axisLine={{ stroke: CHART_AXIS_LINE }}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(148, 163, 184, 0.12)" }}
            contentStyle={{
              background: CHART_TOOLTIP_BG,
              border: `1px solid ${CHART_TOOLTIP_BORDER}`,
              borderRadius: 10,
              color: CHART_TEXT,
            }}
            formatter={(value: number, name: string) => [
              value.toLocaleString(),
              name === "reported" ? "Reported" : "Resolved",
            ]}
            labelStyle={{ color: CHART_TEXT, fontWeight: 600 }}
          />
          <Legend
            iconType="circle"
            wrapperStyle={{ fontSize: 11, color: CHART_LEGEND_TEXT, paddingTop: 8 }}
            formatter={(value) => (value === "reported" ? "Reported" : "Resolved")}
          />
          <Bar dataKey="reported" fill={PALETTE.chart.chart1} radius={0} barSize={8} />
          <Bar dataKey="resolved" fill={PALETTE.chart.chart2} radius={0} barSize={8} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function ComparisonBarChartCard({
  title,
  subtitle,
  rows,
  reportsHref,
  resolvedHref,
}: {
  title: string
  subtitle: string
  rows: ComparisonBarRow[]
  reportsHref: string
  resolvedHref: string
}) {
  const [allOpen, setAllOpen] = useState(false)
  const dashboardRowLimit = 3
  const visibleRows = useMemo(() => {
    const limit = dashboardRowLimit
    if (rows.length <= limit) return rows

    const primaryRows = rows.slice(0, limit)
    const remainingRows = rows.slice(limit)
    const otherRow = remainingRows.reduce<ComparisonBarRow>(
      (total, row) => ({
        label: "Other",
        reported: total.reported + row.reported,
        resolved: total.resolved + row.resolved,
      }),
      { label: "Other", reported: 0, resolved: 0 }
    )

    return otherRow.reported || otherRow.resolved ? [...primaryRows, otherRow] : primaryRows
  }, [rows, dashboardRowLimit])
  const hasAggregatedRows = rows.length > dashboardRowLimit
  const chartHeight = 190
  const fullChartHeight = Math.max(360, Math.min(960, rows.length * 42 + 120))

  return (
    <>
      <div className="flex min-h-[275px] flex-col overflow-hidden rounded-[22px] border border-[#afbec9] bg-[#cbd6de] shadow-[0_14px_34px_-30px_rgba(20,42,60,0.5)] dark:border-[#2b3b4a] dark:bg-[#17222e]">
        <div className="flex items-start justify-between gap-3 border-b border-[#d4dde4] px-4 py-3 dark:border-[#2a3948]">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold tracking-[-0.01em] text-[#1d3040] dark:text-[#e5edf3]">{title}</p>
            <p className="mt-1 truncate text-[11px] text-[#6c7e8f] dark:text-[#9cabb9]">{subtitle}</p>
          </div>
          {hasAggregatedRows ? (
            <Button
              type="button"
              size="sm"
              className="h-7 shrink-0 rounded-lg bg-[#167c95] px-3 text-xs font-semibold text-white shadow-sm shadow-slate-900/15 transition hover:bg-[#12677d] dark:bg-[#286c82] dark:hover:bg-[#347f96]"
              onClick={() => setAllOpen(true)}
            >
              View all
            </Button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-hidden px-2 py-2">
          {visibleRows.length ? (
            <ComparisonBarChartView rows={visibleRows} height={chartHeight} />
          ) : (
            <div className="flex h-full min-h-[120px] items-center justify-center rounded-xl border border-[#afbec9] bg-[#c0ccd5] px-3 py-4 text-center text-xs text-[#52687a] dark:border-[#2a3948] dark:bg-[#121d28] dark:text-[#9cabb9]">
              No reports available for this scope yet.
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border px-4 py-2 text-sm">
          <Link href={reportsHref} className="rounded font-medium text-primary underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">View reported</Link>
          <Link href={resolvedHref} className="rounded font-medium text-primary underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">View resolved</Link>
        </div>
      </div>

      <Dialog open={allOpen} onOpenChange={setAllOpen}>
        <DialogContent className="dashboard-chart-dialog max-h-[88vh] max-w-5xl overflow-hidden rounded-2xl border border-[#b4c2cc] bg-[#cbd6de] p-0 text-[#263c4d] shadow-2xl shadow-slate-950/20 dark:border-[#344555] dark:bg-[#17232f] dark:text-[#d5e0e8]">
          <DialogHeader className="relative isolate overflow-hidden border-b border-[#b4c2cc] bg-[linear-gradient(135deg,#d7e1e7_0%,#cbd6de_100%)] px-6 py-5 text-left dark:border-[#2b3b4a] dark:bg-[linear-gradient(135deg,#1d2d3b_0%,#17232f_100%)]">
            <div className="flex items-center gap-3 pr-10">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#9bb6c5] bg-[#c1d2dc] text-[#167c95] shadow-sm dark:border-[#385366] dark:bg-[#243b4a] dark:text-[#8dc9d6]">
                <ChartNoAxesCombined className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#57788b] dark:text-[#8daab8]">Network performance</p>
                <DialogTitle className="text-lg font-semibold tracking-[-0.02em] text-[#203747] dark:text-[#e1eaf0]">{title}</DialogTitle>
                <DialogDescription className="mt-1 text-sm text-[#617787] dark:text-[#9aafbd]">{subtitle}</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="max-h-[calc(88vh-6rem)] overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
            {rows.length ? (
              <div className="rounded-2xl border border-[#b4c2cc] bg-[#c3cfd7] p-3 shadow-inner shadow-slate-900/[0.035] dark:border-[#2b3b4a] dark:bg-[#121d28] dark:shadow-black/10">
                <ComparisonBarChartView rows={rows} height={fullChartHeight} leftMargin={16} />
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                No reports available for this scope yet.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}


export function OperationsDashboard() {
  const router = useRouter()
  const { currentUser } = useAuthStore()
  const { setTitle: setTopbarTitle } = useTopbarTitle()
  const {
    utilities,
    dmas,
    mapOverviewReports,
    mapOverviewOwner,
    fetchUtilities,
    fetchDMAs,
    fetchReportsForMap,
  } = useDataStore()
  const reports = mapOverviewOwner === currentUser?.id ? mapOverviewReports : EMPTY_MAP_OVERVIEW

  const [loading, setLoading] = useState(true)
  const [selectedUtilityId, setSelectedUtilityId] = useState("all")
  const [selectedDMAId, setSelectedDMAId] = useState("all")
  const [summaryOpen, setSummaryOpen] = useState(true)
  const [basemap, setBasemap] = useState<"street" | "satellite">("street")
  const [mapZoom, setMapZoom] = useState(6)
  const [mapViewCenter, setMapViewCenter] = useState<[number, number] | null>(null)

  useEffect(() => {
    const openForNewWideMapSession = currentUser
      ? window.matchMedia("(min-width: 1301px)").matches &&
        shouldOpenDashboardSummaryForSession(currentUser.id)
      : false
    const nextOpen = openForNewWideMapSession || loadWebUiPreferences().dashboardSummaryOpen
    setSummaryOpen(nextOpen)
    if (openForNewWideMapSession) saveWebUiPreferences({ dashboardSummaryOpen: true })
  }, [currentUser?.id])

  const toggleSummary = useCallback(() => {
    const next = !summaryOpen
    setSummaryOpen(next)
    saveWebUiPreferences({ dashboardSummaryOpen: next })
  }, [summaryOpen])

  const isAdmin = currentUser?.role === "admin"
  const isUtility = currentUser?.role === "utility_manager"
  const isDMA = currentUser?.role === "dma_manager"

  useEffect(() => {
    async function loadData() {
      if (!currentUser) return

      setLoading(true)
      try {
        await fetchUtilities()
        await Promise.all([
          fetchDMAs(isUtility ? currentUser.utilityId ?? undefined : undefined),
          fetchReportsForMap(
            isDMA
              ? { dmaId: currentUser.dmaId ?? "" }
              : isUtility
                ? { utilityId: currentUser.utilityId ?? "" }
                : undefined
          ),
        ])
      } finally {
        setLoading(false)
      }
    }

    void loadData()
  }, [currentUser, fetchDMAs, fetchReportsForMap, fetchUtilities, isDMA, isUtility])

  const currentDMA = useMemo(
    () => dmas.find((dma) => dma.id === currentUser?.dmaId) ?? null,
    [currentUser?.dmaId, dmas]
  )

  useEffect(() => {
    if (isUtility && currentUser?.utilityId) {
      setSelectedUtilityId(currentUser.utilityId)
    }
  }, [currentUser?.utilityId, isUtility])

  useEffect(() => {
    if (isDMA && currentUser?.dmaId) {
      setSelectedDMAId(currentUser.dmaId)
      if (currentDMA?.utilityId) {
        setSelectedUtilityId(currentDMA.utilityId)
      }
    }
  }, [currentDMA?.utilityId, currentUser?.dmaId, isDMA])

  const visibleUtilities = useMemo(() => {
    if (isUtility && currentUser?.utilityId) {
      return utilities.filter((utility) => utility.id === currentUser.utilityId)
    }
    if (isDMA && currentDMA?.utilityId) {
      return utilities.filter((utility) => utility.id === currentDMA.utilityId)
    }
    return utilities
  }, [currentDMA?.utilityId, currentUser?.utilityId, isDMA, isUtility, utilities])

  const dashboardLevel = useMemo<DashboardHierarchyLevel>(() => {
    if (isDMA) {
      return mapZoom <= 11 ? "dma" : "detail"
    }

    if (selectedDMAId !== "all") {
      return mapZoom <= 11 ? "dma" : "detail"
    }

    if (isUtility || selectedUtilityId !== "all") {
      if (mapZoom <= 9) return "utility"
      if (mapZoom <= 12) return "dma"
      return "detail"
    }

    if (mapZoom <= 7) return "national"
    if (mapZoom <= 10) return "utility"
    if (mapZoom <= 12) return "dma"
    return "detail"
  }, [isDMA, isUtility, mapZoom, selectedDMAId, selectedUtilityId])

  const mapFocusedUtilityId = useMemo(() => {
    if (!isAdmin || selectedUtilityId !== "all" || selectedDMAId !== "all") return null
    if (dashboardLevel !== "utility" && dashboardLevel !== "dma" && dashboardLevel !== "detail") return null
    if (!mapViewCenter) return null

    return (
      visibleUtilities.find((utility) =>
        isPointInBoundary(mapViewCenter, utility.boundaryGeojson)
      )?.id ?? null
    )
  }, [dashboardLevel, isAdmin, mapViewCenter, selectedDMAId, selectedUtilityId, visibleUtilities])

  const effectiveUtilityId = useMemo(() => {
    if (selectedUtilityId !== "all") return selectedUtilityId
    if (isUtility) return currentUser?.utilityId ?? null
    if (isDMA) return currentDMA?.utilityId ?? null
    return mapFocusedUtilityId
  }, [
    currentDMA?.utilityId,
    currentUser?.utilityId,
    isDMA,
    isUtility,
    mapFocusedUtilityId,
    selectedUtilityId,
  ])

  const visibleDMAs = useMemo(() => {
    const base =
      isDMA && currentUser?.dmaId
        ? dmas.filter((dma) => dma.id === currentUser.dmaId)
        : dmas

    if (!effectiveUtilityId) return base
    return base.filter((dma) => dma.utilityId === effectiveUtilityId)
  }, [currentUser?.dmaId, dmas, effectiveUtilityId, isDMA])

  useEffect(() => {
    if (selectedDMAId !== "all" && !visibleDMAs.some((dma) => dma.id === selectedDMAId)) {
      setSelectedDMAId("all")
    }
  }, [selectedDMAId, visibleDMAs])

  useEffect(() => {
    if (isAdmin && selectedUtilityId === "all" && selectedDMAId !== "all") {
      setSelectedDMAId("all")
    }
  }, [isAdmin, selectedDMAId, selectedUtilityId])

  const scopedReports = useMemo(() => {
    if (!currentUser) return []
    if (isAdmin) return reports
    if (isUtility && currentUser.utilityId) {
      return reports.filter((report) => report.utilityId === currentUser.utilityId)
    }
    if (isDMA && currentUser.dmaId) {
      return reports.filter((report) => report.dmaId === currentUser.dmaId)
    }
    return []
  }, [currentUser, isAdmin, isDMA, isUtility, reports])

  const filteredReports = useMemo(() => {
    return scopedReports.filter((report) => {
      const matchesUtility = effectiveUtilityId ? report.utilityId === effectiveUtilityId : true
      const matchesDMA = selectedDMAId === "all" ? true : report.dmaId === selectedDMAId
      return matchesUtility && matchesDMA
    })
  }, [effectiveUtilityId, scopedReports, selectedDMAId])

  const attention = useMemo(() => {
    const priority = { critical: 3, high: 2, medium: 1, low: 0 }
    return filteredReports
      .filter((report) => report.dmaId && !report.teamId && report.status === "new")
      .sort((a, b) => (priority[b.priority] ?? 0) - (priority[a.priority] ?? 0) || a.createdAt.localeCompare(b.createdAt))
  }, [filteredReports])
  const mapReports = useMemo(
    () => filteredReports.filter(hasUsableCoordinates),
    [filteredReports]
  )

  const kpis = useMemo(() => computeLeakKpis(filteredReports), [filteredReports])
  const leakageTypeRows = useMemo(() => computeLeakageTypeDistribution(filteredReports), [filteredReports])
  const openReports = Math.max(0, kpis.total - kpis.repaired - kpis.unattended)
  const resolutionRate = kpis.total ? Math.round((kpis.repaired / kpis.total) * 100) : 0
  const leakageMax = Math.max(1, ...leakageTypeRows.map((row) => row.count))
  const donutCircumference = 2 * Math.PI * 32
  let donutOffset = 0
  const donutSegments = [
    { label: "Resolved", value: kpis.repaired, color: "#1b9660" },
    { label: "Open", value: openReports, color: "#1f5fa8" },
    { label: "Unattended", value: kpis.unattended, color: "#d4453a" },
  ].map((segment) => {
    const length = kpis.total ? (segment.value / kpis.total) * donutCircumference : 0
    const offset = donutOffset
    donutOffset += length
    return { ...segment, length, offset }
  })

  const comparisonRows = useMemo<ComparisonBarRow[]>(() => {
    if (isAdmin && dashboardLevel !== "dma" && dashboardLevel !== "detail") {
      const rows = new Map<string, ComparisonBarRow>()

      visibleUtilities.forEach((utility) => {
        rows.set(utility.id, {
          label: utility.name,
          reported: 0,
          resolved: 0,
        })
      })

      filteredReports.forEach((report) => {
        const key = report.utilityId || `utility:${report.utilityName || "Unassigned utility"}`
        const current =
          rows.get(key) ??
          {
            label: report.utilityName || "Unassigned utility",
            reported: 0,
            resolved: 0,
          }

        current.reported += 1
        if (isResolvedStatus(report.status)) current.resolved += 1
        rows.set(key, current)
      })

      return Array.from(rows.values()).sort((left, right) => right.reported - left.reported)
    }

    if ((isUtility || (isAdmin && selectedUtilityId !== "all")) && dashboardLevel === "utility") {
      const utilityLabel =
        visibleUtilities.find((utility) => utility.id === selectedUtilityId)?.name ||
        visibleUtilities[0]?.name ||
        "Current utility"

      return [
        {
          label: utilityLabel,
          reported: filteredReports.length,
          resolved: filteredReports.filter((report) => isResolvedStatus(report.status)).length,
        },
      ]
    }

    if (isAdmin || isUtility) {
      const rows = new Map<string, ComparisonBarRow>()
      const visibleDMAIds = new Set(visibleDMAs.map((dma) => dma.id))

      visibleDMAs.forEach((dma) => {
        rows.set(dma.id, {
          label: dma.name,
          reported: 0,
          resolved: 0,
        })
      })

      filteredReports.forEach((report) => {
        if (!report.dmaId || !visibleDMAIds.has(report.dmaId)) return
        const key = report.dmaId || `dma:${report.dmaName || "Unassigned DMA"}`
        const current =
          rows.get(key) ??
          {
            label: report.dmaName || "Unassigned DMA",
            reported: 0,
            resolved: 0,
          }

        current.reported += 1
        if (isResolvedStatus(report.status)) current.resolved += 1
        rows.set(key, current)
      })

      return Array.from(rows.values()).sort((left, right) => right.reported - left.reported)
    }

    if (isDMA) {
      return [
        {
          label: currentDMA?.name || "Current DMA",
          reported: filteredReports.length,
          resolved: filteredReports.filter((report) => isResolvedStatus(report.status)).length,
        },
      ]
    }

    return []
  }, [currentDMA?.name, dashboardLevel, filteredReports, isAdmin, isDMA, isUtility, selectedUtilityId, visibleDMAs, visibleUtilities])

  const comparisonMax = Math.max(1, ...comparisonRows.map((row) => row.reported))

  const comparisonScope = new URLSearchParams()
  if (effectiveUtilityId) comparisonScope.set("utility", effectiveUtilityId)
  if (selectedDMAId !== "all") comparisonScope.set("dma", selectedDMAId)
  const reportedHref = `/dashboard/reports${comparisonScope.size ? `?${comparisonScope}` : ""}`
  comparisonScope.set("view", "resolved")
  const resolvedHref = `/dashboard/reports?${comparisonScope}`

  const comparisonSubtitle =
    dashboardLevel === "national"
      ? "Reported vs resolved per utility"
      : dashboardLevel === "utility"
        ? "Reported vs resolved for the active utility scope"
        : dashboardLevel === "dma"
          ? "Reported vs resolved per DMA"
          : "Reported vs resolved in detail scope"

  const activeDMA = useMemo(
    () => dmas.find((dma) => dma.id === selectedDMAId) ?? null,
    [dmas, selectedDMAId]
  )

  const activeUtilityId = useMemo(() => {
    if (effectiveUtilityId) return effectiveUtilityId
    if (activeDMA?.utilityId) return activeDMA.utilityId
    return visibleUtilities.length === 1 ? visibleUtilities[0].id : null
  }, [
    activeDMA?.utilityId,
    effectiveUtilityId,
    visibleUtilities,
  ])

  const activeUtility = useMemo(
    () => utilities.find((utility) => utility.id === activeUtilityId) ?? null,
    [activeUtilityId, utilities]
  )

  const boundaryOverlays = useMemo<OperationsMapBoundaryOverlay[]>(() => {
    const buildUtilityOverlay = (
      utility: (typeof visibleUtilities)[number],
      index: number
    ): OperationsMapBoundaryOverlay | null => {
      if (!utility.boundaryGeojson) return null
      const utilityReports = filteredReports.filter((report) => report.utilityId === utility.id)

      return {
        id: utility.id,
        label: utility.name,
        level: "utility" as const,
        geojson: utility.boundaryGeojson,
        reported: utilityReports.length,
        resolved: utilityReports.filter((report) => isResolvedStatus(report.status)).length,
        color: BOUNDARY_COLOR,
      }
    }

    const buildDMAOverlay = (
      dma: (typeof visibleDMAs)[number],
      index: number
    ): OperationsMapBoundaryOverlay | null => {
      if (!dma.boundaryGeojson) return null
      const dmaReports = filteredReports.filter((report) => report.dmaId === dma.id)

      return {
        id: dma.id,
        label: dma.name,
        level: "dma" as const,
        geojson: dma.boundaryGeojson,
        reported: dmaReports.length,
        resolved: dmaReports.filter((report) => isResolvedStatus(report.status)).length,
        color: BOUNDARY_COLOR,
      }
    }

    if (dashboardLevel === "national") {
      return []
    }

    if (dashboardLevel === "utility") {
      const utilitiesForBoundary = activeUtility?.boundaryGeojson ? [activeUtility] : []
      return utilitiesForBoundary
        .map(buildUtilityOverlay)
        .filter(isOperationsMapBoundaryOverlay)
    }

    if (selectedDMAId !== "all") {
      const selectedOverlay = activeDMA ? buildDMAOverlay(activeDMA, 0) : null
      return selectedOverlay ? [selectedOverlay] : []
    }

    return visibleDMAs
      .map(buildDMAOverlay)
      .filter(isOperationsMapBoundaryOverlay)
  }, [activeDMA, activeUtility, dashboardLevel, filteredReports, selectedDMAId, visibleDMAs, visibleUtilities])

  const activeNetworkPreviewUrl = useMemo(() => {
    const pipeNetwork = getUtilityInfrastructureAsset(activeUtility, "pipe_network")
    if (!pipeNetwork?.previewUrl) return null
    if (isDMA || !activeDMA?.id || !activeDMA.boundaryGeojson) return pipeNetwork.previewUrl

    const separator = pipeNetwork.previewUrl.includes("?") ? "&" : "?"
    return `${pipeNetwork.previewUrl}${separator}dma_id=${encodeURIComponent(activeDMA.id)}`
  }, [activeDMA?.boundaryGeojson, activeDMA?.id, activeUtility, isDMA])

  const networkPreviewUrls = useMemo(() => {
    if (activeNetworkPreviewUrl) return [activeNetworkPreviewUrl]
    if (!isAdmin || selectedUtilityId !== "all" || selectedDMAId !== "all" || effectiveUtilityId) return []

    return visibleUtilities
      .map((utility) => getUtilityInfrastructureAsset(utility, "pipe_network")?.previewUrl)
      .filter((url): url is string => Boolean(url))
  }, [activeNetworkPreviewUrl, effectiveUtilityId, isAdmin, selectedDMAId, selectedUtilityId, visibleUtilities])

  const infrastructureLayers = useMemo(() => {
    const assetDefinitions = [
      { assetType: "valves", label: "Valves", color: PALETTE.infraDotColors.valves },
      { assetType: "water_sources", label: "Water sources", color: PALETTE.infraDotColors.water_sources },
      { assetType: "storage_facilities", label: "Storage facilities", color: PALETTE.infraDotColors.storage_facilities },
      { assetType: "bulk_meters", label: "Bulk meters", color: PALETTE.infraDotColors.bulk_meters },
    ]
    const layersByType = new Map(
      assetDefinitions.map((asset) => [
        asset.assetType,
        { ...asset, previewUrls: [] as string[] },
      ])
    )
    const utilitiesForInfrastructure = activeUtility ? [activeUtility] : visibleUtilities

    utilitiesForInfrastructure.forEach((utility) => {
      utility.infrastructureLayers?.forEach((layer) => {
        if (layer.assetType === "pipe_network" || !layer.previewUrl) return
        const existing = layersByType.get(layer.assetType)
        if (!existing) return
        existing.previewUrls.push(layer.previewUrl)
      })
    })

    return Array.from(layersByType.values())
  }, [activeUtility, visibleUtilities])

  const utilityAggregateMarkers = useMemo<OperationsMapAggregateMarker[]>(() => {
    const utilitiesForMarkers =
      selectedUtilityId !== "all" || isUtility || isDMA
        ? visibleUtilities.filter((utility) => !effectiveUtilityId || utility.id === effectiveUtilityId)
        : visibleUtilities

    return utilitiesForMarkers
      .map((utility): OperationsMapAggregateMarker | null => {
        const utilityReports = scopedReports.filter((report) => report.utilityId === utility.id)
        const utilityMapReports = utilityReports.filter(hasUsableCoordinates)
        const latitude =
          utility.centerLatitude ??
          (utilityMapReports.length
            ? utilityMapReports.reduce((sum, report) => sum + report.latitude, 0) / utilityMapReports.length
            : null)
        const longitude =
          utility.centerLongitude ??
          (utilityMapReports.length
            ? utilityMapReports.reduce((sum, report) => sum + report.longitude, 0) / utilityMapReports.length
            : null)

        if (latitude == null || longitude == null) return null

        return {
          id: utility.id,
          label: utility.name,
          latitude,
          longitude,
          reported: utilityReports.length,
          resolved: utilityReports.filter((report) => isResolvedStatus(report.status)).length,
          level: "utility" as const,
        }
      })
      .filter(isOperationsMapAggregateMarker)
  }, [effectiveUtilityId, isDMA, isUtility, scopedReports, selectedUtilityId, visibleUtilities])

  const dmaAggregateMarkers = useMemo<OperationsMapAggregateMarker[]>(() => {
    return visibleDMAs
      .map((dma): OperationsMapAggregateMarker | null => {
        const dmaReports = filteredReports.filter((report) => report.dmaId === dma.id)
        const dmaMapReports = dmaReports.filter(hasUsableCoordinates)
        const latitude =
          dma.centerLatitude ??
          (dmaMapReports.length
            ? dmaMapReports.reduce((sum, report) => sum + report.latitude, 0) / dmaMapReports.length
            : null)
        const longitude =
          dma.centerLongitude ??
          (dmaMapReports.length
            ? dmaMapReports.reduce((sum, report) => sum + report.longitude, 0) / dmaMapReports.length
            : null)

        if (latitude == null || longitude == null) return null

        return {
          id: dma.id,
          label: dma.name,
          latitude,
          longitude,
          reported: dmaReports.length,
          resolved: dmaReports.filter((report) => isResolvedStatus(report.status)).length,
          level: "dma" as const,
        }
      })
      .filter(isOperationsMapAggregateMarker)
  }, [filteredReports, visibleDMAs])

  const aggregateMarkers = useMemo(() => {
    if (dashboardLevel === "national" || dashboardLevel === "utility") return utilityAggregateMarkers
    if (dashboardLevel === "dma") return dmaAggregateMarkers
    return []
  }, [dashboardLevel, dmaAggregateMarkers, utilityAggregateMarkers])

  const displayedMapReports = useMemo(
    () => (dashboardLevel === "detail" ? mapReports : []),
    [dashboardLevel, mapReports]
  )

  const mapCenter = useMemo<[number, number] | null>(() => {
    if (activeDMA?.centerLatitude != null && activeDMA?.centerLongitude != null) {
      return [activeDMA.centerLatitude, activeDMA.centerLongitude]
    }
    if (activeUtility?.centerLatitude != null && activeUtility?.centerLongitude != null) {
      return [activeUtility.centerLatitude, activeUtility.centerLongitude]
    }
    if (aggregateMarkers.length) {
      const lat = aggregateMarkers.reduce((sum, marker) => sum + marker.latitude, 0) / aggregateMarkers.length
      const lng = aggregateMarkers.reduce((sum, marker) => sum + marker.longitude, 0) / aggregateMarkers.length
      return [lat, lng]
    }
    if (displayedMapReports.length) {
      const lat = displayedMapReports.reduce((sum, report) => sum + report.latitude, 0) / displayedMapReports.length
      const lng = displayedMapReports.reduce((sum, report) => sum + report.longitude, 0) / displayedMapReports.length
      return [lat, lng]
    }
    return null
  }, [activeDMA, activeUtility, aggregateMarkers, displayedMapReports])

  const scopeTitle = activeDMA?.name || activeUtility?.name || (isAdmin ? "National network" : "Operations network")
  const mapFitKey = useMemo(
    () =>
      [
        selectedUtilityId,
        selectedDMAId,
        activeDMA?.id ?? "none",
      ].join("|"),
    [activeDMA?.id, selectedDMAId, selectedUtilityId]
  )

  const preferTanzaniaMapView =
    selectedUtilityId === "all" && selectedDMAId === "all"

  const handleMapViewChange = useCallback((view: OperationsMapViewState) => {
    setMapZoom(view.zoom)
    setMapViewCenter(view.center)
  }, [])

  useEffect(() => {
    setTopbarTitle({
      title: "Network overview",
    })

    return () => setTopbarTitle(null)
  }, [setTopbarTitle])

  if (loading && !reports.length) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
          <div className="dashboard-loading-pill flex items-center gap-3 rounded-full border border-slate-200 bg-card px-5 py-3 text-sm font-medium text-slate-600 shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading operations dashboard...
        </div>
      </div>
    )
  }

  return (
    <div className="dashboard-command-center dashboard-map-canvas relative h-full min-h-[620px] overflow-hidden">
      <div className="dashboard-map-top-strip">
        <section className="dashboard-map-kpis" aria-label="Report status totals">
          <div className="dashboard-sample-stat" style={{ "--stat-color": "#1f5fa8" } as unknown as CSSProperties}>
            <span className="stat-icon"><FileText /></span><strong>{kpis.total.toLocaleString()}</strong><span>Total</span>
          </div>
          <div className="dashboard-sample-stat" style={{ "--stat-color": "#1b9660" } as unknown as CSSProperties}>
            <span className="stat-icon"><CheckCircle2 /></span><strong>{kpis.repaired.toLocaleString()}</strong><span>Resolved</span>
          </div>
          <div className="dashboard-sample-stat" style={{ "--stat-color": "#d0830c" } as unknown as CSSProperties}>
            <span className="stat-icon"><AlertTriangle /></span><strong>{kpis.urgent.toLocaleString()}</strong><span>Urgent</span>
          </div>
          <div className="dashboard-sample-stat" style={{ "--stat-color": "#d4453a" } as unknown as CSSProperties}>
            <span className="stat-icon"><Clock3 /></span><strong>{kpis.unattended.toLocaleString()}</strong><span>Unattended</span>
          </div>
        </section>
        <div className="dashboard-map-geography" aria-label="Geographic scope">
          <Select value={selectedUtilityId} onValueChange={(value) => { setSelectedUtilityId(value); setSelectedDMAId("all") }} disabled={!isAdmin || !visibleUtilities.length}>
            <SelectTrigger aria-label="Utility" className="dashboard-map-select"><SelectValue placeholder="All utilities" /></SelectTrigger>
            <SelectContent className="z-[5000]">
              {isAdmin ? <SelectItem value="all">All utilities</SelectItem> : null}
              {visibleUtilities.map((utility) => <SelectItem key={utility.id} value={utility.id}>{utility.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {!(isAdmin && selectedUtilityId === "all") && (
            <Select value={selectedDMAId} onValueChange={setSelectedDMAId} disabled={isDMA || !visibleDMAs.length}>
              <SelectTrigger aria-label="DMA" className="dashboard-map-select"><SelectValue placeholder="All DMAs" /></SelectTrigger>
              <SelectContent className="z-[5000]">
                {!isDMA ? <SelectItem value="all">All DMAs</SelectItem> : null}
                {visibleDMAs.map((dma) => <SelectItem key={dma.id} value={dma.id}>{dma.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>

      </div>

      {isUtility && <div className="dashboard-map-extra"><UtilityOversight key={currentUser?.id} /></div>}

      {isDMA && (
        <section aria-label="Reports needing attention" className="dashboard-map-extra rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
          <h2 className="text-lg font-semibold">{REPORT_QUEUE_LABELS.teamAssignment}</h2>
          {attention.length ? (
            <ul className="mt-2 divide-y">
              {attention.slice(0, 5).map((report) => (
                <li key={report.id}>
                  <Link href={`/dashboard/reports/${report.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded px-2 py-2 hover:bg-muted focus-visible:outline focus-visible:outline-2">
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium">{report.address || report.districtName || report.trackingId}</span>
                      <span className="text-xs text-muted-foreground" title={formatTanzaniaDateTime(report.createdAt)}>Waiting {formatElapsedWait(report.createdAt)?.toLowerCase() ?? "time unavailable"}</span>
                    </span>
                    <PriorityBadge priority={report.priority} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-muted-foreground">No reports are awaiting a team in this DMA.</p>}
          {attention.length > 0 && <Link href="/dashboard/reports?view=needs-assignment" className="mt-2 inline-block rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2">View all {attention.length} awaiting assignment</Link>}
        </section>
      )}

      <div className="dashboard-workspace dashboard-map-workspace">
        <section className="dashboard-map-surface relative">
          <OperationsMap
            reports={displayedMapReports.map((report) => ({
              id: report.id,
              trackingId: report.trackingId,
              description: report.description,
              latitude: report.latitude,
              longitude: report.longitude,
              status: report.status,
              priority: report.priority,
              dmaName: report.dmaName,
              utilityName: report.utilityName,
              regionName: report.regionName,
              districtName: report.districtName,
              address: report.address,
            }))}
            markerScope={dashboardLevel === "detail" ? { utilityId: effectiveUtilityId, dmaId: selectedDMAId === "all" ? undefined : selectedDMAId } : undefined}
            aggregateMarkers={aggregateMarkers}
            boundaryOverlays={boundaryOverlays}
            center={preferTanzaniaMapView ? [-6.425, 35.025] : mapCenter}
            boundaryGeojson={null}
            boundaryGeojsons={[]}
            networkPreviewUrl={activeNetworkPreviewUrl}
            networkPreviewUrls={networkPreviewUrls}
            infrastructureLayers={infrastructureLayers}
            networkFileName={getUtilityInfrastructureAsset(activeUtility, "pipe_network")?.fileName}
            title={scopeTitle}
            description={`${dashboardLevel} view · ${kpis.total.toLocaleString()} reports in current scope`}
            basemap={basemap}
            onBasemapChange={setBasemap}
            onZoomChange={setMapZoom}
            onViewChange={handleMapViewChange}
            chromeMode="command-center"
            boundsFitKey={`${mapFitKey}|${preferTanzaniaMapView ? "tanzania" : "scope"}`}
            initialBounds={TANZANIA_BOUNDS}
            preferInitialBounds={preferTanzaniaMapView}
            onReportSelect={(reportId) => router.push(`/dashboard/reports/${reportId}`)}
          />
          <div className="dashboard-map-legend pointer-events-none absolute bottom-4 z-[450] flex max-w-[calc(100%-2rem)] flex-wrap gap-x-3 gap-y-1.5 rounded-2xl bg-[#cbd6de]/95 px-3 py-2 text-[10px] font-medium text-[#40586a] shadow-[0_14px_32px_-22px_rgba(16,38,56,0.55)] backdrop-blur-md dark:bg-[#111d29]/90 dark:text-[#c2d0db]">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-red-600" />Open</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-violet-600" />Returned for rework</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-amber-600" />Awaiting approval</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-600" />Resolved</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-cyan-600" />Pipe network</span>
          </div>
        </section>


      </div>
        <aside className="dashboard-map-analytics" data-collapsed={!summaryOpen} aria-label="Dashboard summary">
          <div className="dashboard-summary-heading">
            <div className="dashboard-summary-title"><ChartNoAxesCombined aria-hidden="true" />Summary</div>
            <button type="button" aria-label={summaryOpen ? "Collapse summary" : "Expand summary"} aria-expanded={summaryOpen} onClick={toggleSummary}>
              <ChevronDown className={cn("transition-transform", summaryOpen && "rotate-180")} aria-hidden="true" />
            </button>
          </div>
          {summaryOpen ? <div className="dashboard-summary-body">
            <section className="dashboard-summary-block dashboard-summary-fixed">
              <h3>Resolution rate <span>{kpis.total.toLocaleString()} reports</span></h3>
              <div className="dashboard-resolution-rate">
                <div className="dashboard-resolution-ring">
                  <svg viewBox="0 0 80 80" aria-hidden="true">
                    <g transform="rotate(-90 40 40)">
                      <circle cx="40" cy="40" r="32" fill="none" stroke="var(--summary-track)" strokeWidth="9" />
                      {donutSegments.map((segment) => <circle key={segment.label} cx="40" cy="40" r="32" fill="none" stroke={segment.color} strokeWidth="9" strokeDasharray={`${Math.max(segment.length - 2, 0)} ${donutCircumference}`} strokeDashoffset={-segment.offset} />)}
                    </g>
                  </svg>
                  <strong>{resolutionRate}%</strong>
                </div>
                <div className="dashboard-summary-legend">
                  {donutSegments.map((segment) => <div key={segment.label} style={{ "--legend-color": segment.color } as unknown as CSSProperties}><span>{segment.label}</span><strong>{segment.value.toLocaleString()}</strong></div>)}
                </div>
              </div>
            </section>
            <div className="dashboard-summary-scroll">
              <section className="dashboard-summary-block">
                <h3>Reported vs resolved <span>{dashboardLevel === "national" ? "per utility" : dashboardLevel === "utility" ? "per DMA" : "selected scope"}</span></h3>
                {comparisonRows.slice(0, 5).map((row) => (
                  <div className="dashboard-summary-bar-row" key={row.label}>
                    <div><span>{row.label}</span><small>{row.reported.toLocaleString()} / {row.resolved.toLocaleString()}</small></div>
                    <div className="dashboard-summary-bar-track"><i style={{ width: `${Math.max(2, (row.reported / comparisonMax) * 100)}%` }} /><b style={{ width: `${Math.max(2, (row.resolved / comparisonMax) * 100)}%` }} /></div>
                  </div>
                ))}
              </section>
              <section className="dashboard-summary-block dashboard-summary-block-last">
                <h3>Leakage by type <span>share</span></h3>
                {leakageTypeRows.slice(0, 5).map((row) => (
                  <div className="dashboard-summary-leak-row" key={row.type}>
                    <span>{row.name}</span><strong>{row.percentage}%</strong>
                    <div><i style={{ width: `${Math.max(2, (row.count / leakageMax) * 100)}%`, background: row.fill }} /></div>
                  </div>
                ))}
                {!leakageTypeRows.length ? <p className="dashboard-summary-empty">No leakage reports in this scope.</p> : null}
              </section>
            </div>
          </div> : null}
        </aside>
    </div>
  )
}
