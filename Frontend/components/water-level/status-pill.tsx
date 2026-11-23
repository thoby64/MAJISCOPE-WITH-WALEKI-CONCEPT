"use client"

import { AlertTriangle, CircleCheck, CircleHelp, CircleMinus, OctagonAlert, Power, Unplug, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

type WaterStatus = "active" | "normal" | "warning" | "critical" | "inactive" | "offline" | "unknown"

const WATER_STATUS_CONFIG: Record<WaterStatus, { label: string; icon: LucideIcon; color: string; bgColor: string }> = {
  active: { label: "Active", icon: Power, color: "text-emerald-800 dark:text-emerald-300", bgColor: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/50 dark:border-emerald-800" },
  normal: { label: "Normal", icon: CircleCheck, color: "text-emerald-800 dark:text-emerald-300", bgColor: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/50 dark:border-emerald-800" },
  warning: { label: "Warning", icon: AlertTriangle, color: "text-amber-800 dark:text-amber-300", bgColor: "bg-amber-50 border-amber-200 dark:bg-amber-950/50 dark:border-amber-800" },
  critical: { label: "Critical", icon: OctagonAlert, color: "text-red-800 dark:text-red-300", bgColor: "bg-red-50 border-red-200 dark:bg-red-950/50 dark:border-red-800" },
  inactive: { label: "Inactive", icon: CircleMinus, color: "text-muted-foreground", bgColor: "bg-muted border-border" },
  offline: { label: "Offline", icon: Unplug, color: "text-muted-foreground", bgColor: "bg-muted border-border" },
  unknown: { label: "Unknown", icon: CircleHelp, color: "text-muted-foreground", bgColor: "bg-muted border-border" },
}

interface WaterStatusPillProps {
  status: string
  className?: string
  showIcon?: boolean
}

export function WaterStatusPill({ status, className, showIcon = true }: WaterStatusPillProps) {
  const config = WATER_STATUS_CONFIG[status as WaterStatus] ?? WATER_STATUS_CONFIG.unknown
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        config.color,
        config.bgColor,
        className
      )}
    >
      {showIcon && <config.icon aria-hidden="true" className="size-3 shrink-0" />}
      {config.label}
    </span>
  )
}
