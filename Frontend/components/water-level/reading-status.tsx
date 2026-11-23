"use client"

import { Clock3, Unplug } from "lucide-react"
import { formatTanzaniaDateTime } from "@/lib/date-time"
import { WaterStatusPill } from "@/components/water-level/status-pill"
import type { SensorSnap } from "@/store/data-store"

type SensorState = Pick<SensorSnap, "lastReading" | "status">

export function MeasuredCondition({ status, showIcon }: { status?: string; showIcon?: boolean }) {
  if (!status) return <span className="text-xs text-muted-foreground">No measurement</span>
  const condition = status === "active" ? "normal" : status
  return <WaterStatusPill status={["normal", "warning", "critical"].includes(condition) ? condition : "unknown"} showIcon={showIcon} />
}

export function ReadingFreshness({ sensor, compact = false }: { sensor: SensorState; compact?: boolean }) {
  const timestamp = sensor.lastReading?.occurredAt
  const dateLabel = timestamp ? formatTanzaniaDateTime(timestamp, "") : ""
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      {sensor.status === "offline" && <span className="inline-flex items-center gap-1"><Unplug className="size-3.5" aria-hidden="true" />Offline</span>}
      <span className="inline-flex min-w-0 items-start gap-1 leading-snug">
        <Clock3 className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {dateLabel ? (
          <time dateTime={timestamp} className="tabular-nums">
            {!compact && "Last read "}{dateLabel}
          </time>
        ) : sensor.lastReading ? "Reading time unavailable" : "No readings yet"}
      </span>
    </span>
  )
}
