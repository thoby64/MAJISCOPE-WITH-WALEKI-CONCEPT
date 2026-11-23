"use client"

import { useEffect, useMemo, useState } from "react"
import { PageHeader } from "@/components/shared/page-header"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { MeasuredCondition, ReadingFreshness } from "@/components/water-level/reading-status"
import { WaterStatusPill } from "@/components/water-level/status-pill"
import { Input } from "@/components/ui/input"
import { useDataStore } from "@/store/data-store"

export default function SensorsPage() {
  const {
    sensors,
    storageFacilities,
    waterSources,
    utilities,
    dmas,
    fetchSensors,
    fetchStorageFacilities,
    fetchWaterSources,
    fetchUtilities,
    fetchDMAs,
  } = useDataStore()

  const [assetFilter, setAssetFilter] = useState<"all" | "water_source" | "storage_facility">("all")
  const [categoryFilter, setCategoryFilter] = useState<"all" | "water_level" | "water_quality">("all")
  const [deviceIdFilter, setDeviceIdFilter] = useState("")
  const [assetNameFilter, setAssetNameFilter] = useState("")
  const [utilityFilter, setUtilityFilter] = useState("")
  const [dmaFilter, setDmaFilter] = useState("")

  useEffect(() => {
    void fetchSensors()
    void fetchStorageFacilities()
    void fetchWaterSources()
    void fetchUtilities()
    void fetchDMAs()
  }, [fetchSensors, fetchStorageFacilities, fetchWaterSources, fetchUtilities, fetchDMAs])

  const utilityNameById = useMemo(() => new Map(utilities.map((u) => [u.id, u.name])), [utilities])
  const dmaNameById = useMemo(() => new Map(dmas.map((d) => [d.id, d.name])), [dmas])
  const visibleSensors = useMemo(
    () => sensors.filter((sensor) => {
      if (assetFilter !== "all" && sensor.assetType !== assetFilter) return false
      if (categoryFilter !== "all" && sensor.category !== categoryFilter) return false
      if (utilityFilter && sensor.utilityId !== utilityFilter) return false
      if (dmaFilter === "unassigned" ? Boolean(sensor.dmaId) : dmaFilter && sensor.dmaId !== dmaFilter) return false
      const deviceQuery = deviceIdFilter.trim().toLocaleLowerCase()
      if (deviceQuery && !sensor.deviceId.toLocaleLowerCase().includes(deviceQuery)) return false
      const nameQuery = assetNameFilter.trim().toLocaleLowerCase()
      if (nameQuery) {
        const parentName = sensor.assetType === "water_source"
          ? waterSources.find((source) => source.id === sensor.waterSourceId)?.name || sensor.waterSourceName || sensor.parentAssetName
          : storageFacilities.find((facility) => facility.id === sensor.storageFacilityId)?.name || sensor.storageFacilityName || sensor.parentAssetName
        if (!parentName?.toLocaleLowerCase().includes(nameQuery)) return false
      }
      return true
    }),
    [assetFilter, assetNameFilter, categoryFilter, deviceIdFilter, dmaFilter, sensors, storageFacilities, utilityFilter, waterSources]
  )

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Sensor Management"
        description="View live readings from sensors linked to water sources and storage facilities."
      />

      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{visibleSensors.length} sensor{visibleSensors.length === 1 ? "" : "s"}</p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
          <Input
            value={deviceIdFilter}
            onChange={(event) => setDeviceIdFilter(event.target.value)}
            placeholder="Filter by device ID"
            aria-label="Filter sensors by device ID"
            className="h-10 bg-background"
          />
          <Input
            value={assetNameFilter}
            onChange={(event) => setAssetNameFilter(event.target.value)}
            placeholder="Filter by asset name"
            aria-label="Filter sensors by parent asset name"
            className="h-10 bg-background"
          />
          <Select value={utilityFilter || "__all_utilities__"} onValueChange={(value) => { setUtilityFilter(value === "__all_utilities__" ? "" : value); setDmaFilter("") }}>
            <SelectTrigger aria-label="Filter sensors by utility" className="h-10 rounded-xl px-3 text-sm"><SelectValue placeholder="All utilities" /></SelectTrigger>
            <SelectContent><SelectItem value="__all_utilities__">All utilities</SelectItem>{utilities.map((utility) => <SelectItem key={utility.id} value={utility.id}>{utility.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={dmaFilter || "__all_dmas__"} onValueChange={(value) => setDmaFilter(value === "__all_dmas__" ? "" : value)}>
            <SelectTrigger aria-label="Filter sensors by DMA" className="h-10 rounded-xl px-3 text-sm"><SelectValue placeholder="All DMAs" /></SelectTrigger>
            <SelectContent><SelectItem value="__all_dmas__">All DMAs</SelectItem><SelectItem value="unassigned">Unassigned DMA</SelectItem>{dmas.filter((dma) => !utilityFilter || dma.utilityId === utilityFilter).map((dma) => <SelectItem key={dma.id} value={dma.id}>{dma.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={assetFilter} onValueChange={(value) => setAssetFilter(value as typeof assetFilter)}>
            <SelectTrigger aria-label="Filter sensors by parent asset type" className="h-10 rounded-xl px-3 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All parent types</SelectItem><SelectItem value="water_source">Water-source sensors</SelectItem><SelectItem value="storage_facility">Storage-facility sensors</SelectItem></SelectContent>
          </Select>
          <Select value={categoryFilter} onValueChange={(value) => setCategoryFilter(value as typeof categoryFilter)}>
            <SelectTrigger aria-label="Filter sensors by category" className="h-10 rounded-xl px-3 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All categories</SelectItem><SelectItem value="water_level">Water-level sensors</SelectItem><SelectItem value="water_quality">Water-quality sensors</SelectItem></SelectContent>
          </Select>
        </div>
      </div>

      <Card className="overflow-hidden border-border bg-card shadow-sm">
        <CardContent className="p-0">
          <Table className="reports-data-table sensor-management-table">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[11%] whitespace-normal">Device ID</TableHead>
                <TableHead className="w-[10%] whitespace-normal">Category</TableHead>
                <TableHead className="w-[10%] whitespace-normal">Parent type</TableHead>
                <TableHead className="w-[14%] whitespace-normal">Attached to</TableHead>
                <TableHead className="w-[8%] whitespace-normal">Utility</TableHead>
                <TableHead className="w-[10%] whitespace-normal">DMA</TableHead>
                <TableHead className="w-[11%] whitespace-normal">Last measured condition</TableHead>
                <TableHead className="w-[17%] whitespace-normal">Reading freshness</TableHead>
                <TableHead className="w-[9%] whitespace-normal">Activation</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleSensors.length === 0 ? (
                <TableRow className="reports-empty-row">
                  <TableCell colSpan={9} className="px-6 py-16 text-center text-sm text-muted-foreground">
                    {sensors.length === 0 ? "No linked sensors are available yet." : "No sensors match the selected filters."}
                  </TableCell>
                </TableRow>
              ) : (
                visibleSensors.map((sensor) => {
                  const storageFacility = storageFacilities.find((t) => t.id === sensor.storageFacilityId)
                  const waterSource = waterSources.find((source) => source.id === sensor.waterSourceId)
                  return (
                    <TableRow key={sensor.id}>
                      <TableCell data-label="Device ID" className="px-6 py-4">
                        <span className="flex items-center gap-2 font-medium text-foreground">
                          {sensor.deviceId}
                        </span>
                      </TableCell>
                      <TableCell data-label="Category" className="px-6 py-4">
                        <span className={`sensor-category-badge inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                          sensor.category === "water_quality"
                            ? "bg-cyan-50 text-cyan-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}>
                          {sensor.category === "water_quality" ? "Quality" : "Level"}
                        </span>
                      </TableCell>
                      <TableCell data-label="Parent type" className="px-6 py-4 text-sm text-muted-foreground">
                        {sensor.assetType === "water_source" ? "Water source" : "Storage facility"}
                      </TableCell>
                      <TableCell data-label="Attached to" className="px-6 py-4 text-sm text-muted-foreground">
                        {sensor.assetType === "water_source"
                          ? waterSource?.name || waterSource?.sourceKey || sensor.waterSourceName || sensor.waterSourceId
                          : storageFacility?.name || storageFacility?.sourceKey || sensor.storageFacilityName || sensor.storageFacilityId}
                      </TableCell>
                      <TableCell data-label="Utility" className="px-6 py-4 text-sm text-muted-foreground">
                        {utilityNameById.get(sensor.utilityId) || "—"}
                      </TableCell>
                      <TableCell data-label="DMA" className="px-6 py-4 text-sm text-muted-foreground">
                        {sensor.dmaId ? dmaNameById.get(sensor.dmaId) || "—" : "Unassigned"}
                      </TableCell>
                      <TableCell data-label="Last measured condition" className="px-6 py-4">
                        <MeasuredCondition status={sensor.lastReading?.status} showIcon={false} />
                      </TableCell>
                      <TableCell data-label="Reading freshness" className="px-6 py-4">
                        <ReadingFreshness sensor={sensor} compact />
                      </TableCell>
                      <TableCell data-label="Activation" className="px-6 py-4">
                        <WaterStatusPill status={sensor.activated ? "active" : "inactive"} showIcon={false} className="w-fit whitespace-nowrap" />
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

    </div>
  )
}
