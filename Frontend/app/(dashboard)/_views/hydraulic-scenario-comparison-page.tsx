"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  GitCompareArrows,
  LoaderCircle,
} from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"

import { apiClient } from "@/lib/api-client"
import { useAuthStore } from "@/store/auth-store"
import { useDataStore } from "@/store/data-store"
import { PALETTE } from "@/lib/palette"
import { usePageAccess } from "@/hooks/use-page-access"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

type ScenarioListItem = {
  id: string
  report_reference?: string | null
  scenario_name?: string | null
  utility_id?: string | null
  utility_name?: string | null
  dma_id?: string | null
  dma_name?: string | null
  created_by_name?: string | null
  completed_at?: string | null
  pressure_min_m?: number | null
  pressure_avg_m?: number | null
  nrw_pct?: number | null
}

type ScenarioPage = { total: number; items: ScenarioListItem[] }
type NumberMap = Record<string, number | null | undefined>
type PressurePoint = {
  hour: number
  pressure_min_m?: number | null
  pressure_avg_m?: number | null
  pressure_max_m?: number | null
  low_pressure_nodes?: number | null
  critical_pressure_nodes?: number | null
}
type DetailedTimePoint = {
  hour: number
  water_age_avg_hrs?: number | null
  water_age_max_hrs?: number | null
  total_demand_m3h?: number | null
  flow_avg_abs_m3s?: number | null
  flow_max_abs_m3s?: number | null
  velocity_max_abs_mps?: number | null
}
type ComparisonScenario = {
  id: string
  report_reference?: string | null
  scenario_name?: string | null
  utility_name?: string | null
  dma_name?: string | null
  created_by_name?: string | null
  completed_at?: string | null
  snapshot_version: number
  inputs: Record<string, unknown>
  pressure: NumberMap
  pressure_zones: Array<{ zone?: string; count?: number; pct?: number }>
  pressure_time_series: PressurePoint[]
  detailed_time_series: DetailedTimePoint[]
  report_available: boolean
  water_balance: NumberMap
  risk_distribution: Record<string, number>
}
type ComparisonResponse = {
  baseline_snapshot_id: string
  utility_name?: string | null
  dma_name?: string | null
  scenarios: ComparisonScenario[]
}

const TOOLTIP_SURFACE = {
  backgroundColor: "var(--dashboard-chart-surface)",
  borderColor: "var(--dashboard-chart-border)",
  color: "var(--dashboard-chart-text)",
  borderRadius: "0.5rem",
}

const COLORS = PALETTE.chartSeries
const pressureMetricLabels = {
  pressure_min_m: "Minimum pressure",
  pressure_avg_m: "Average pressure",
  pressure_max_m: "Maximum pressure",
} as const
type PressureSeriesMetric = keyof typeof pressureMetricLabels
const detailedMetricLabels = {
  water_age_avg_hrs: "Average water age",
  water_age_max_hrs: "Maximum water age",
  total_demand_m3h: "Total demand",
  flow_avg_abs_m3s: "Mean absolute pipe flow",
  flow_max_abs_m3s: "Maximum absolute pipe flow",
  velocity_max_abs_mps: "Maximum pipe velocity",
} as const
type DetailedSeriesMetric = keyof typeof detailedMetricLabels
const detailedMetricUnits: Record<DetailedSeriesMetric, string> = {
  water_age_avg_hrs: " h",
  water_age_max_hrs: " h",
  total_demand_m3h: " m³/h",
  flow_avg_abs_m3s: " m³/s",
  flow_max_abs_m3s: " m³/s",
  velocity_max_abs_mps: " m/s",
}

const number = (value: unknown, digits = 1) =>
  typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "N/A"

const chartNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null

const scenarioLabel = (scenario: Pick<ComparisonScenario, "report_reference" | "scenario_name">) =>
  scenario.scenario_name || scenario.report_reference || "Hydraulic scenario"

function ScenarioTimeline<T extends { hour: number }>({
  scenarios, labels, readings, valueOf, unit,
}: {
  scenarios: ComparisonScenario[]
  labels: Record<string, string>
  readings: (scenario: ComparisonScenario) => T[]
  valueOf: (point: T) => unknown
  unit: string
}) {
  const lines = scenarios.map((scenario, index) => ({
    id: scenario.id,
    color: COLORS[index],
    points: readings(scenario)
      .filter((point) => Number.isFinite(point.hour))
      .map((point) => ({ hour: point.hour, value: chartNumber(valueOf(point)) }))
      .sort((a, b) => a.hour - b.hour),
  }))
  const available = lines.filter((line) => line.points.some((point) => point.value !== null))
  const missing = lines.filter((line) => !available.includes(line))
  const maxHour = Math.max(1, ...available.map((line) => line.points.at(-1)?.hour ?? 0))

  return (
    <>
      {missing.length > 0 && (
        <p className="mb-3 text-sm text-muted-foreground">
          No values for this measurement in {missing.map((line) => labels[line.id]).join(", ")}.
        </p>
      )}
      {available.length > 0 && (
        <div className="h-72 min-w-0 sm:h-96">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--dashboard-chart-grid)" />
              <XAxis dataKey="hour" type="number" domain={[0, maxHour]} unit=" h" allowDataOverflow />
              <YAxis unit={unit} />
              <RechartsTooltip contentStyle={TOOLTIP_SURFACE} labelFormatter={(hour) => `${hour} h`} formatter={(value) => `${number(value)}${unit}`} />
              <Legend />
              {available.map((line) => (
                <Line key={line.id} data={line.points} dataKey="value" name={labels[line.id]}
                  stroke={line.color} strokeWidth={2.5} connectNulls={false} isAnimationActive={false}
                  dot={line.points.filter((point) => point.value !== null).length === 1} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  )
}

function ChartSection({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card text-card-foreground">
      <div className="border-b border-border px-5 py-4">
        <h2 className="font-semibold text-card-foreground">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="p-5">{children}</div>
    </section>
  )
}

export default function HydraulicScenarioComparisonPage() {
  usePageAccess()
  const { currentUser } = useAuthStore()
  const { utilities, dmas } = useDataStore()
  const [utilityId, setUtilityId] = useState(currentUser?.utilityId || "")
  const [dmaId, setDmaId] = useState(currentUser?.role === "dma_manager" ? currentUser.dmaId || "" : "")
  const [available, setAvailable] = useState<ScenarioListItem[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [baselineId, setBaselineId] = useState("")
  const [loadingScenarios, setLoadingScenarios] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ComparisonResponse | null>(null)
  const [pressureSeriesMetric, setPressureSeriesMetric] = useState<PressureSeriesMetric>("pressure_avg_m")
  const [detailedSeriesMetric, setDetailedSeriesMetric] = useState<DetailedSeriesMetric>("water_age_avg_hrs")

  const visibleUtilities = useMemo(
    () => currentUser?.role === "admin" ? utilities : utilities.filter((utility) => utility.id === currentUser?.utilityId),
    [currentUser, utilities]
  )
  const visibleDmas = useMemo(() => {
    if (currentUser?.role === "dma_manager") return dmas.filter((dma) => dma.id === currentUser.dmaId)
    return dmas.filter((dma) => !utilityId || dma.utilityId === utilityId)
  }, [currentUser, dmas, utilityId])

  useEffect(() => {
    if (!currentUser) return
    if (currentUser.role !== "admin" && currentUser.utilityId) setUtilityId(currentUser.utilityId)
    if (currentUser.role === "dma_manager" && currentUser.dmaId) setDmaId(currentUser.dmaId)
  }, [currentUser])

  useEffect(() => {
    setSelectedIds([])
    setBaselineId("")
    setResult(null)
    setAvailable([])
    if (!dmaId) return

    let cancelled = false
    setLoadingScenarios(true)
    setError(null)
    const params = new URLSearchParams({ page: "1", page_size: "100", scenario_status: "DONE", dma_id: dmaId })
    if (utilityId) params.set("utility_id", utilityId)
    apiClient.get<ScenarioPage>(`/hydraulic-model/snapshots?${params}`, { timeout: 20_000, retries: 0 }).then((response) => {
      if (cancelled) return
      if (response.success && response.data) setAvailable(response.data.items)
      else setError(response.error || "Completed scenarios could not be loaded.")
      setLoadingScenarios(false)
    })
    return () => { cancelled = true }
  }, [dmaId, utilityId])

  const toggleScenario = (id: string) => {
    setResult(null)
    setError(null)
    setSelectedIds((current) => {
      if (current.includes(id)) {
        const next = current.filter((value) => value !== id)
        if (baselineId === id) setBaselineId(next[0] || "")
        return next
      }
      if (current.length >= 5) {
        setError("A comparison can include at most five scenarios.")
        return current
      }
      const next = [...current, id]
      if (!baselineId) setBaselineId(id)
      return next
    })
  }

  const compare = async () => {
    if (selectedIds.length < 2 || selectedIds.length > 5 || !baselineId) return
    setComparing(true)
    setError(null)
    const response = await apiClient.post<ComparisonResponse>("/hydraulic-model/snapshots/compare", {
      snapshot_ids: selectedIds,
      baseline_snapshot_id: baselineId,
    }, { timeout: 25_000, retries: 0 })
    if (response.success && response.data) setResult(response.data)
    else setError(response.error || "The selected scenarios could not be compared.")
    setComparing(false)
  }

  const chartNames = useMemo(() => {
    const names: Record<string, string> = {}
    result?.scenarios.forEach((scenario, index) => {
      const reference = scenario.report_reference?.slice(-6)
      names[scenario.id] = `${index + 1}. ${scenarioLabel(scenario)}${reference ? ` · ${reference}` : ""}`
    })
    return names
  }, [result])

  const pressureSummary = useMemo(() => {
    if (!result) return []
    return (["minimum_m", "average_m", "maximum_m"] as const).map((metric) => {
      const row: Record<string, string | number | null> = { metric: metric.replace("_m", "").replace(/^./, (letter) => letter.toUpperCase()) }
      result.scenarios.forEach((scenario) => { row[scenario.id] = chartNumber(scenario.pressure[metric]) })
      return row
    })
  }, [result])

  const pressureZones = useMemo(() => result?.scenarios.map((scenario) => {
    const row: Record<string, string | number> = { scenario: chartNames[scenario.id] }
    const totalNodes = scenario.pressure_zones.reduce((total, zone) => total + (chartNumber(zone.count) ?? 0), 0)
    scenario.pressure_zones.forEach((zone) => { row[String(zone.zone || "unknown").toLowerCase()] = chartNumber(zone.pct) ?? (totalNodes > 0 && typeof zone.count === "number" ? zone.count / totalNodes * 100 : 0) })
    return row
  }) || [], [chartNames, result])

  const riskData = useMemo(() => result?.scenarios.map((scenario) => ({
    scenario: chartNames[scenario.id],
    elevated: scenario.risk_distribution.elevated || 0,
    high: scenario.risk_distribution.high || 0,
    critical: scenario.risk_distribution.critical || 0,
  })) || [], [chartNames, result])

  const nrwData = useMemo(() => result?.scenarios.map((scenario) => ({
    scenario: chartNames[scenario.id],
    nrw: chartNumber(scenario.water_balance.nrw_pct),
  })) || [], [chartNames, result])

  const flowData = useMemo(() => result?.scenarios.map((scenario) => ({
    scenario: chartNames[scenario.id],
    inflow: chartNumber(scenario.water_balance.total_inflow_m3h ?? scenario.water_balance.system_input_m3h),
    demand: chartNumber(scenario.water_balance.consumer_demand_m3h ?? scenario.water_balance.authorised_m3h),
    losses: chartNumber(scenario.water_balance.real_loss_m3h),
  })) || [], [chartNames, result])

  const baseline = result?.scenarios.find((scenario) => scenario.id === result.baseline_snapshot_id)
  const baselinePressure = chartNumber(baseline?.pressure.average_m)
  const baselineNrw = chartNumber(baseline?.water_balance.nrw_pct)
  const changes = result?.scenarios.filter((scenario) => scenario.id !== baseline?.id).map((scenario) => {
    const pressure = chartNumber(scenario.pressure.average_m)
    const nrw = chartNumber(scenario.water_balance.nrw_pct)
    return {
      id: scenario.id,
      pressure: pressure !== null && baselinePressure !== null ? pressure - baselinePressure : null,
      nrw: nrw !== null && baselineNrw !== null ? nrw - baselineNrw : null,
    }
  }) ?? []


  return (
    <div className="hydraulic-comparison-page flex min-w-0 flex-col gap-5">
      <div><Button variant="outline" asChild><Link href="/dashboard/hydraulic-reports"><ArrowLeft className="h-4 w-4" />Back to scenarios</Link></Button></div>
      <PageHeader title="Compare Hydraulic Scenarios" description="Compare two to five completed model runs from the same DMA against one baseline." />

      <section className="grid gap-4 rounded-lg border border-border bg-card p-5 text-card-foreground lg:grid-cols-2">
        <div>
          <label className="text-sm font-semibold">Utility</label>
          {currentUser?.role === "admin" ? (
            <Select value={utilityId} onValueChange={(value) => { setUtilityId(value === "__none__" ? "" : value); setDmaId("") }}>
              <SelectTrigger className="mt-2 h-11 w-full rounded-md px-3">
                <SelectValue placeholder="Select utility" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Select utility</SelectItem>
                {visibleUtilities.map((utility) => <SelectItem key={utility.id} value={utility.id}>{utility.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : <div className="mt-2 flex h-11 items-center rounded-md border border-input px-3">{currentUser?.utilityName || "Assigned utility"}</div>}
        </div>
        <div>
          <label className="text-sm font-semibold">DMA</label>
          <Select value={dmaId} onValueChange={(value) => setDmaId(value === "__none__" ? "" : value)} disabled={!utilityId || currentUser?.role === "dma_manager"}>
            <SelectTrigger className="mt-2 h-11 w-full rounded-md px-3">
              <SelectValue placeholder="Select DMA" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Select DMA</SelectItem>
              {visibleDmas.map((dma) => <SelectItem key={dma.id} value={dma.id}>{dma.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border border-border bg-card text-card-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div><h2 className="font-semibold">Select scenarios</h2><p className="text-sm text-muted-foreground">{selectedIds.length} of 5 selected · choose one selected scenario as baseline</p></div>
          <Button disabled={selectedIds.length < 2 || !baselineId || comparing} onClick={compare}>
            {comparing ? <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" /> : <GitCompareArrows className="h-4 w-4" />}
            Compare selected
          </Button>
        </div>
        {error ? <div className="flex gap-2 border-b border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive dark:text-red-300"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div> : null}
        {!dmaId ? <div className="p-12 text-center text-muted-foreground">Select a utility and DMA to load completed scenarios.</div> : loadingScenarios ? <div className="p-12 text-center text-muted-foreground"><LoaderCircle className="mx-auto mb-2 h-6 w-6 motion-safe:animate-spin" />Loading completed scenarios...</div> : available.length === 0 ? <div className="p-12 text-center text-muted-foreground">No completed scenarios are available for this DMA.</div> : (
          <div className="max-h-[24rem] overflow-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="sticky top-0 z-10 bg-secondary text-secondary-foreground"><tr><th className="px-4 py-3">Select</th><th>Scenario</th><th>Run by</th><th>Pressure</th><th>NRW</th><th>Completed</th><th className="px-4">Baseline</th></tr></thead><tbody className="divide-y divide-border">{available.map((scenario) => {
            const selected = selectedIds.includes(scenario.id)
            return <tr key={scenario.id} className={selected ? "bg-accent/40" : ""}><td className="px-4 py-3"><button type="button" onClick={() => toggleScenario(scenario.id)} className={`flex h-6 w-6 items-center justify-center rounded border focus-visible:ring-2 focus-visible:ring-ring ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border"}`} aria-label={`${selected ? "Remove" : "Select"} scenario`}>{selected ? <Check className="h-4 w-4" /> : null}</button></td><td><p className="font-semibold">{scenario.scenario_name || scenario.report_reference}</p><p className="text-xs text-muted-foreground">{scenario.report_reference}</p></td><td>{scenario.created_by_name || "System"}</td><td>{number(scenario.pressure_min_m)} / {number(scenario.pressure_avg_m)} m</td><td>{scenario.nrw_pct == null ? "N/A" : `${number(scenario.nrw_pct)}%`}</td><td>{scenario.completed_at ? new Date(scenario.completed_at).toLocaleString() : "N/A"}</td><td className="px-4"><input type="radio" name="baseline" checked={baselineId === scenario.id} disabled={!selected} onChange={() => setBaselineId(scenario.id)} aria-label="Use as baseline" /></td></tr>
          })}</tbody></table></div>
        )}
      </section>

      {result ? (
        <>
          <section className="rounded-lg border border-border bg-secondary p-5 text-secondary-foreground">
            <p className="text-sm font-semibold uppercase text-primary dark:text-cyan-300">Comparison scope</p>
            <h2 className="mt-1 text-xl font-bold">{result.utility_name} · {result.dma_name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">Baseline: <strong>{baseline ? scenarioLabel(baseline) : "Selected scenario"}</strong></p>
          </section>

          <ChartSection title="What changed from the baseline">
            <ul className="divide-y divide-border text-sm">
              {changes.map((change) => (
                <li key={change.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                  <strong>{chartNames[change.id]}</strong>
                  <span className="text-muted-foreground">
                    {change.pressure === null ? "Average pressure unavailable" : `Average pressure ${change.pressure >= 0 ? "+" : ""}${number(change.pressure)} m`}
                    {" · "}
                    {change.nrw === null ? "Non-revenue water unavailable" : `Non-revenue water ${change.nrw >= 0 ? "+" : ""}${number(change.nrw)} percentage points`}
                  </span>
                </li>
              ))}
            </ul>
          </ChartSection>

          <div className="grid gap-5 xl:grid-cols-2">
            <ChartSection title="Pressure summary" description="Minimum, average and maximum pressure in metres."><div className="h-80"><ResponsiveContainer width="100%" height="100%"><BarChart data={pressureSummary}><CartesianGrid strokeDasharray="3 3" stroke="var(--dashboard-chart-grid)" /><XAxis dataKey="metric" /><YAxis unit=" m" /><RechartsTooltip contentStyle={TOOLTIP_SURFACE} /><Legend />{result.scenarios.map((scenario, index) => <Bar key={scenario.id} dataKey={scenario.id} name={chartNames[scenario.id]} fill={COLORS[index]} />)}</BarChart></ResponsiveContainer></div></ChartSection>
            <ChartSection title="Pressure zones" description="Percentage of model nodes in each pressure condition."><div className="h-80"><ResponsiveContainer width="100%" height="100%"><BarChart data={pressureZones} layout="vertical"><CartesianGrid strokeDasharray="3 3" stroke="var(--dashboard-chart-grid)" /><XAxis type="number" domain={[0, 100]} unit="%" /><YAxis type="category" dataKey="scenario" width={130} /><RechartsTooltip contentStyle={TOOLTIP_SURFACE} /><Legend /><Bar dataKey="low" stackId="zones" fill={PALETTE.chart.chart4} name="Low" /><Bar dataKey="normal" stackId="zones" fill={PALETTE.chart.chart2} name="Normal" /><Bar dataKey="high" stackId="zones" fill={PALETTE.chart.chart1} name="High" /></BarChart></ResponsiveContainer></div></ChartSection>
          </div>

          <ChartSection title="Pressure over time" description="Compare water pressure at the same point in simulated time.">
            <div className="mb-4 flex flex-wrap gap-2">
              {Object.entries(pressureMetricLabels).map(([key, label]) => (
                <Button key={key} size="sm" aria-pressed={pressureSeriesMetric === key} variant={pressureSeriesMetric === key ? "default" : "outline"} onClick={() => setPressureSeriesMetric(key as PressureSeriesMetric)}>{label}</Button>
              ))}
            </div>
            <ScenarioTimeline scenarios={result.scenarios} labels={chartNames} readings={(scenario) => scenario.pressure_time_series} valueOf={(point) => point[pressureSeriesMetric]} unit=" m" />
          </ChartSection>

          <ChartSection title="Water age, demand, flow and velocity over time">
            <div className="mb-4 flex flex-wrap gap-2">
              {Object.entries(detailedMetricLabels).map(([key, label]) => (
                <Button key={key} size="sm" aria-pressed={detailedSeriesMetric === key} variant={detailedSeriesMetric === key ? "default" : "outline"} onClick={() => setDetailedSeriesMetric(key as DetailedSeriesMetric)}>{label}</Button>
              ))}
            </div>
            <ScenarioTimeline scenarios={result.scenarios} labels={chartNames} readings={(scenario) => scenario.detailed_time_series} valueOf={(point) => point[detailedSeriesMetric]} unit={detailedMetricUnits[detailedSeriesMetric]} />
          </ChartSection>

          <div className="grid gap-5 xl:grid-cols-2">
            <ChartSection title="Leakage risk" description="Recorded elevated, high and critical risk locations."><div className="h-80"><ResponsiveContainer width="100%" height="100%"><BarChart data={riskData} layout="vertical"><CartesianGrid strokeDasharray="3 3" stroke="var(--dashboard-chart-grid)" /><XAxis type="number" allowDecimals={false} /><YAxis type="category" dataKey="scenario" width={130} /><RechartsTooltip contentStyle={TOOLTIP_SURFACE} /><Legend /><Bar dataKey="elevated" stackId="risk" fill={PALETTE.chart.chart1} name="Elevated" /><Bar dataKey="high" stackId="risk" fill={PALETTE.chart.chart3} name="High" /><Bar dataKey="critical" stackId="risk" fill={PALETTE.chart.chart4} name="Critical" /></BarChart></ResponsiveContainer></div></ChartSection>
            <ChartSection title="Non-revenue water" description="NRW percentage for each scenario."><div className="h-80"><ResponsiveContainer width="100%" height="100%"><BarChart data={nrwData}><CartesianGrid strokeDasharray="3 3" stroke="var(--dashboard-chart-grid)" /><XAxis dataKey="scenario" /><YAxis unit="%" /><RechartsTooltip contentStyle={TOOLTIP_SURFACE} /><Bar dataKey="nrw" name="NRW" fill={PALETTE.chart.chart4} /></BarChart></ResponsiveContainer></div></ChartSection>
          </div>

          <ChartSection title="Water balance" description="Hourly flow quantities in cubic metres per hour."><div className="h-80"><ResponsiveContainer width="100%" height="100%"><BarChart data={flowData}><CartesianGrid strokeDasharray="3 3" stroke="var(--dashboard-chart-grid)" /><XAxis dataKey="scenario" /><YAxis unit=" m³/h" /><RechartsTooltip contentStyle={TOOLTIP_SURFACE} /><Legend /><Bar dataKey="inflow" fill={PALETTE.chart.chart1} name="Inflow" /><Bar dataKey="demand" fill={PALETTE.chart.chart2} name="Demand" /><Bar dataKey="losses" fill={PALETTE.chart.chart4} name="Real losses" /></BarChart></ResponsiveContainer></div></ChartSection>

          <ChartSection title="Exact values and baseline differences" description="Positive and negative changes are calculated against the selected baseline."><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-sm"><thead><tr className="border-b border-border text-left text-muted-foreground"><th className="py-3">Scenario</th><th>Min pressure</th><th>Average pressure</th><th>Low-pressure nodes</th><th>NRW</th><th>Detailed report</th><th>Change from baseline</th></tr></thead><tbody>{result.scenarios.map((scenario) => {
            const avg = scenario.pressure.average_m
            const baseAvg = baseline?.pressure.average_m
            const nrw = scenario.water_balance.nrw_pct
            const baseNrw = baseline?.water_balance.nrw_pct
            return <tr key={scenario.id} className="border-b border-border"><td className="py-3"><p className="font-semibold">{scenarioLabel(scenario)}</p>{scenario.id === result.baseline_snapshot_id ? <span className="text-xs font-medium text-primary dark:text-cyan-300">Baseline</span> : null}</td><td>{number(scenario.pressure.minimum_m)} m</td><td>{number(avg)} m</td><td>{number(scenario.pressure.low_pressure_nodes, 0)}</td><td>{number(nrw)}%</td><td><Link className="font-medium text-sky-700 underline dark:text-sky-300" href={`/dashboard/hydraulic-reports/${scenario.report_reference || scenario.id}`}>{scenario.report_available ? "Full report" : "View scenario"}</Link></td><td>{scenario.id === result.baseline_snapshot_id ? "Baseline" : `Avg pressure ${typeof avg === "number" && typeof baseAvg === "number" ? `${avg - baseAvg >= 0 ? "+" : ""}${(avg - baseAvg).toFixed(1)} m` : "N/A"}; NRW ${typeof nrw === "number" && typeof baseNrw === "number" ? `${nrw - baseNrw >= 0 ? "+" : ""}${(nrw - baseNrw).toFixed(1)} percentage points` : "N/A"}`}</td></tr>
          })}</tbody></table></div></ChartSection>

          <ChartSection title="Simulation inputs" description="Parameters used to reproduce each selected model run."><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-sm"><thead><tr className="border-b border-border text-left text-muted-foreground"><th className="py-3">Scenario</th><th>Base demand</th><th>Leakage fraction</th><th>Duration</th><th>Timestep</th></tr></thead><tbody>{result.scenarios.map((scenario) => <tr key={scenario.id} className="border-b border-border"><td className="py-3 font-semibold">{scenarioLabel(scenario)}</td><td>{number(scenario.inputs.base_demand, 3)} m³/h</td><td>{number(scenario.inputs.leakage_frac, 2)}</td><td>{number(scenario.inputs.duration_hrs, 0)} hours</td><td>{number(scenario.inputs.time_step_min, 0)} min</td></tr>)}</tbody></table></div></ChartSection>
        </>
      ) : null}
    </div>
  )
}
