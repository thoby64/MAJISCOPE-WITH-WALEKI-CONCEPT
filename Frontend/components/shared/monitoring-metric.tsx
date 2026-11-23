import { ArrowDown, ArrowUp, type LucideIcon } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export function MonitoringMetric({ icon: Icon, title, value, detail, trend, alert }: {
  icon: LucideIcon
  title: string
  value: string
  detail: string
  trend?: number
  alert?: boolean
}) {
  const Direction = trend && trend > 0 ? ArrowUp : ArrowDown
  return (
    <Card className="h-full border-border bg-card shadow-sm">
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <span className={cn("rounded-lg p-2", alert
            ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
            : "bg-muted text-primary")}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-2xl font-semibold tabular-nums text-foreground">
          {trend != null && trend !== 0 && <Direction className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span>{value}</span>
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  )
}
