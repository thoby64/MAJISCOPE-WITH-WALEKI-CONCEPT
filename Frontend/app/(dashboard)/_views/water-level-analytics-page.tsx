"use client"

import { useMonitoringHistory } from "@/lib/use-monitoring-history"
import { compactMonitoringTrend } from "@/lib/monitoring-trend"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { Activity, ArrowLeft, BarChart3, Calendar, Download, Droplets, Gauge, RefreshCw, Waves } from "lucide-react"
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Button } from "@/components/ui/button"
import { MonitoringMetric } from "@/components/shared/monitoring-metric"
import { PageHeader } from "@/components/shared/page-header"
import { Card, CardContent } from "@/components/ui/card"
import { formatTanzaniaDateTime, formatTanzaniaTime, normalizeNaiveIsoAsUtc } from "@/lib/date-time"
import { fillPercent, readStoredStorageFacilityLength } from "@/lib/water-level"
import { useDataStore, type StorageFacilityReading } from "@/store/data-store"

const EMPTY_READINGS: StorageFacilityReading[] = []

type Period = "24h" | "7d" | "30d" | "90d" | "all"
const PERIODS: { key: Period; label: string; ms?: number }[] = [
  { key: "24h", label: "24 hours", ms: 86_400_000 },
  { key: "7d", label: "7 days", ms: 7 * 86_400_000 },
  { key: "30d", label: "30 days", ms: 30 * 86_400_000 },
  { key: "90d", label: "90 days", ms: 90 * 86_400_000 },
  { key: "all", label: "All available" },
]

function validLevel(reading: StorageFacilityReading) {
  return Number.isFinite(reading.waterLevelM) ? Number(reading.waterLevelM) : null
}

export default function WaterLevelAnalyticsPage() {
  const router = useRouter()
  const params = useParams<{ storageFacilityId: string }>()
  const storageFacilityId = Array.isArray(params?.storageFacilityId) ? params.storageFacilityId[0] : params?.storageFacilityId
  const sensorId = useSearchParams().get("sensor")
  const { sensors, storageFacilities, fetchSensors, fetchStorageFacilities, fetchSensorReadings } = useDataStore()
  const [period, setPeriod] = useState<Period>("7d")
  const [lengthOverride, setLengthOverride] = useState<number | null>(null)

  useEffect(() => {
    void fetchSensors()
    void fetchStorageFacilities()
    if (storageFacilityId) setLengthOverride(readStoredStorageFacilityLength(storageFacilityId))
  }, [fetchSensors, fetchStorageFacilities, storageFacilityId])

  const sensor = sensors.find((item) => item.id === sensorId && item.storageFacilityId === storageFacilityId)
  const storageFacility = storageFacilities.find((item) => item.id === storageFacilityId)
  const storageFacilityName = storageFacility?.name || sensor?.storageFacilityName || "Water storage facility"
  const configuredLengthValue = sensor?.config?.h1M ?? sensor?.config?.h1_m
  const configuredStorageFacilityLength = lengthOverride ?? (typeof configuredLengthValue === "number" && configuredLengthValue > 0 ? configuredLengthValue : null)
  const fetchHistory = useCallback(async () => {
    if (!storageFacilityId || !sensorId) return []
    const periodSpec = PERIODS.find((item) => item.key === period)
    const startAt = periodSpec?.ms ? new Date(Date.now() - periodSpec.ms).toISOString().replace(/Z$/, "") : undefined
    const rows = await fetchSensorReadings(storageFacilityId, sensorId, { limit: 5000, startAt })
    return rows.filter((reading) => reading.sensorId === sensorId)
      .sort((a, b) => Date.parse(normalizeNaiveIsoAsUtc(a.occurredAt)) - Date.parse(normalizeNaiveIsoAsUtc(b.occurredAt)))
  }, [fetchSensorReadings, period, sensorId, storageFacilityId])

  const scope = storageFacilityId && sensorId ? JSON.stringify([storageFacilityId, sensorId, period]) : null
  const { readings: history, error, loading, load } = useMonitoringHistory(scope, fetchHistory)
  const readings = history ?? EMPTY_READINGS

  const values = useMemo(() => readings.map(validLevel).filter((value): value is number => value !== null), [readings])
  const latest = readings.at(-1)
  const first = readings[0]
  const stats = useMemo(() => ({
    average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
    minimum: values.length ? Math.min(...values) : 0,
    maximum: values.length ? Math.max(...values) : 0,
    change: first && latest ? (latest.waterLevelM ?? 0) - (first.waterLevelM ?? 0) : 0,
  }), [values, first, latest])

  const chartData = useMemo(() => compactMonitoringTrend(readings.map((reading) => ({
    time: Date.parse(normalizeNaiveIsoAsUtc(reading.occurredAt)),
    value: validLevel(reading),
  })).filter((point) => Number.isFinite(point.time)), (point) => point.value), [readings])

  const insight = useMemo(() => {
    if (readings.length < 2) return "More readings are needed to identify a level trend."
    const delta = stats.change
    if (Math.abs(delta) < 0.05) return "Water level has remained broadly steady over this period."
    return `Water level ${delta > 0 ? "rose" : "fell"} by ${Math.abs(delta).toFixed(2)} m across the selected period.`
  }, [readings.length, stats.change])

  function exportCsv() {
    const rows = [["Timestamp", "Water level (m)", "Water level (ft)", "Sensor depth (m)", "Status"], ...readings.map((reading) => [reading.occurredAt, reading.waterLevelM ?? "", ((reading.waterLevelM ?? 0) * 3.28084).toFixed(2), reading.depthM ?? "", reading.status])]
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `water-level-${sensor?.deviceId ?? sensorId}-${period}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (!sensorId) return <Card><CardContent className="p-8 text-sm text-muted-foreground">Select a sensor to view analytics.</CardContent></Card>

  return (
    <div className="sensor-analytics-page flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Button variant="ghost" onClick={() => router.push(`/dashboard/sensor-data/${storageFacilityId}?sensor=${sensorId}`)} className="mb-2 -ml-2 h-8 rounded-lg px-2 text-sm text-muted-foreground">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to sensor details
          </Button>
          <div className="flex items-center gap-2 text-cyan-700"><BarChart3 className="h-5 w-5" /><span className="text-sm font-semibold">Water level analytics</span></div>
          <PageHeader title={storageFacilityName} />
          <p className="mt-1 text-sm text-muted-foreground">Sensor {sensor?.deviceId ?? sensorId} · Water level sensor</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map(({ key, label }) => <Button key={key} size="sm" variant={period === key ? "default" : "outline"} onClick={() => setPeriod(key)} className="rounded-lg">{label}</Button>)}
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading} className="rounded-lg"><RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "motion-safe:animate-spin" : ""}`} />Refresh</Button>
        </div>
      </div>

      {loading && readings.length > 0 && <p role="status" className="text-sm text-muted-foreground">Refreshing readings…</p>}
      {error && <Card className="border-destructive/30 bg-destructive/5"><CardContent className="p-4 text-sm text-destructive">{error}{readings.length > 0 && " Showing the last loaded readings."}</CardContent></Card>}
      {loading && !readings.length ? <Card><CardContent className="p-12 text-center text-sm text-muted-foreground">Loading sensor history…</CardContent></Card> : <>
        <div className="sensor-analytics-kpis grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MonitoringMetric icon={Droplets} title="Current water level" value={latest?.waterLevelM != null ? `${latest.waterLevelM.toFixed(2)} m` : "—"} detail={latest ? formatTanzaniaDateTime(latest.occurredAt) : "No readings yet"} />
          <MonitoringMetric icon={Activity} title="Change in period" value={`${stats.change > 0 ? "+" : ""}${stats.change.toFixed(2)} m`} detail={insight} trend={stats.change} />
          <MonitoringMetric icon={Waves} title="Average level" value={`${stats.average.toFixed(2)} m`} detail={`${readings.length.toLocaleString()} readings`} />
          <MonitoringMetric icon={Gauge} title="Range" value={`${stats.minimum.toFixed(2)}–${stats.maximum.toFixed(2)} m`} detail={configuredStorageFacilityLength && latest?.waterLevelM != null ? `${fillPercent(latest.waterLevelM, configuredStorageFacilityLength).toFixed(0)}% of configured storage facility length` : "Storage facility length not configured"} />
        </div>

        <Card className="border-border shadow-sm">
          <CardContent className="p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-semibold text-foreground">Water level over time</h2><p className="text-xs text-muted-foreground">Measured water height in metres</p></div>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Calendar className="h-3.5 w-3.5" />{readings.length} readings</span>
            </div>
            {values.length < 2 ? <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">At least two readings are needed to draw a trend.</div> : <ResponsiveContainer width="100%" height={320}>
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs><linearGradient id="levelFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0891b2" stopOpacity={0.28} /><stop offset="100%" stopColor="#0891b2" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" className="[&_line]:stroke-border" />
                <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(value) => formatTanzaniaTime(new Date(value))} minTickGap={36} tick={{ fontSize: 11, fill: "currentColor" }} />
                <YAxis domain={["auto", "auto"]} unit=" m" width={62} tick={{ fontSize: 11, fill: "currentColor" }} />
                <Tooltip labelFormatter={(label) => formatTanzaniaDateTime(new Date(label))} formatter={(value) => [`${Number(value).toFixed(2)} m`, "Water level"]} />
                {configuredStorageFacilityLength && <ReferenceLine y={configuredStorageFacilityLength} stroke="#f59e0b" strokeDasharray="5 5" label={{ value: "Storage facility length", fill: "#b45309", fontSize: 11 }} />}
                <Area type="monotone" dataKey="value" name="Water level" stroke="#0891b2" strokeWidth={2.5} fill="url(#levelFill)" connectNulls={false} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>}
          </CardContent>
        </Card>

        <Card className="border-cyan-100 bg-cyan-50/60 shadow-sm"><CardContent className="flex items-start gap-3 p-5"><div className="rounded-xl bg-card p-2 text-cyan-700"><Activity className="h-4 w-4" /></div><div><p className="text-sm font-semibold text-foreground">Period insight</p><p className="mt-1 text-sm text-muted-foreground">{insight}</p></div></CardContent></Card>

        <Card className="border-border shadow-sm">
          <CardContent className="p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-foreground">Readings</h2><p className="text-xs text-muted-foreground">Newest readings first · up to 5,000 fetched per period</p></div><Button variant="outline" size="sm" onClick={exportCsv} disabled={!readings.length} className="rounded-lg"><Download className="mr-1.5 h-4 w-4" />Export CSV</Button></div>
            {readings.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No readings are available for this period.</p> : <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[620px] text-sm"><thead><tr className="border-b bg-muted text-left text-xs text-muted-foreground"><th className="px-4 py-3 font-medium">Time</th><th className="px-4 py-3 font-medium">Water level</th><th className="px-4 py-3 font-medium">Level (ft)</th><th className="px-4 py-3 font-medium">Sensor depth</th><th className="px-4 py-3 font-medium">Status</th></tr></thead><tbody>{[...readings].reverse().slice(0, 100).map((reading) => <tr key={reading.readingId} className="border-b last:border-0 hover:bg-muted/70"><td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatTanzaniaDateTime(reading.occurredAt)}</td><td className="px-4 py-3 font-medium text-foreground">{(reading.waterLevelM ?? 0).toFixed(2)} m</td><td className="px-4 py-3 text-muted-foreground">{((reading.waterLevelM ?? 0) * 3.28084).toFixed(2)} ft</td><td className="px-4 py-3 text-muted-foreground">{(reading.depthM ?? 0).toFixed(2)} m</td><td className="px-4 py-3 capitalize text-muted-foreground">{reading.status}</td></tr>)}</tbody></table></div>}
          </CardContent>
        </Card>
      </>}
    </div>
  )
}

