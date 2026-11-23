"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { apiClient } from "@/lib/api-client"
import { formatElapsedWait, formatTanzaniaDateTime } from "@/lib/date-time"
import { REPORT_QUEUE_LABELS } from "@/lib/report-workflow"
import { Button } from "@/components/ui/button"

type QueueSummary = {
  total: number
  oldest: { id: string; tracking_id: string; created_at: string } | null
}

const QUEUES = [
  { key: "dma_routing", title: REPORT_QUEUE_LABELS.dmaRouting, href: "/dashboard/location-routing" },
  { key: "team_assignment", title: REPORT_QUEUE_LABELS.teamAssignment, href: "/dashboard/reports?view=needs-assignment" },
  { key: "repair_review", title: REPORT_QUEUE_LABELS.repairReview, href: "/dashboard/reports?view=repair-review" },
] as const

type OversightSummary = Record<(typeof QUEUES)[number]["key"], QueueSummary>

export function UtilityOversight() {
  const [summary, setSummary] = useState<OversightSummary | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setFailed(false)
    void apiClient.get<OversightSummary>("/reports/utility-oversight", { retries: 0 }).then((response) => {
      if (cancelled) return
      if (response.success && response.data) setSummary(response.data)
      else setFailed(true)
    })
    return () => { cancelled = true }
  }, [attempt])

  return (
    <section aria-labelledby="utility-oversight-title" className="mb-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
      <h2 id="utility-oversight-title" className="text-lg font-semibold">Work across DMAs</h2>
      <p className="mt-1 text-sm text-muted-foreground">Reports needing action across your utility.</p>
      {failed && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">Queue totals are unavailable.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
        </div>
      )}
      {!summary && !failed && <p role="status" className="mt-2 text-sm text-muted-foreground">Loading queue totals…</p>}
      <ul className="mt-3 grid gap-3 lg:grid-cols-3">
        {QUEUES.map((queue) => {
          const data = summary?.[queue.key]
          const oldest = data?.oldest
          const age = oldest ? formatElapsedWait(oldest.created_at) : null
          return (
            <li key={queue.key} className="flex min-w-0 flex-col gap-2 rounded-lg border bg-background p-3">
              <h3 className="text-sm font-medium">{queue.title}</h3>
              <p className="text-2xl font-semibold tabular-nums">{data?.total.toLocaleString() ?? "—"}</p>
              {oldest && (
                <p className="text-xs text-muted-foreground">
                  {age ? `Oldest report submitted ${age.toLowerCase()} ago` : "Oldest report"}{" · "}
                  <Link href={`/dashboard/reports/${oldest.id}`} title={formatTanzaniaDateTime(oldest.created_at)} className="break-words underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring">{oldest.tracking_id}</Link>
                </p>
              )}
              {data?.total === 0 && <p className="text-xs text-muted-foreground">No reports waiting.</p>}
              <Link href={queue.href} aria-label={`Open queue: ${queue.title}`} className="mt-auto w-fit rounded pt-1 text-sm font-medium text-primary underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">Open queue</Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
