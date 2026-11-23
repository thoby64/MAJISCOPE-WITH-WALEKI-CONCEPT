import type { Report } from "@/store/data-store"

export const REPORT_QUEUE_LABELS = {
  dmaRouting: "Needs DMA routing",
  teamAssignment: "Awaiting team assignment",
  repairReview: "Awaiting repair review",
}

export function getReportWorkflow(report: Pick<Report, "status" | "utilityId" | "dmaId" | "teamId">) {
  switch (report.status) {
    case "new":
      if (!report.utilityId) return { label: "Needs utility routing", next: "An administrator identifies the responsible utility." }
      if (!report.dmaId) return { label: REPORT_QUEUE_LABELS.dmaRouting, next: "The utility manager or an administrator routes the report to a DMA." }
      if (!report.teamId) return { label: REPORT_QUEUE_LABELS.teamAssignment, next: "The DMA manager assigns a field team." }
      return { label: "Report received", next: "The assigned team reviews the report." }
    case "assigned":
      return { label: "Team assigned", next: "The field team investigates the report and begins work." }
    case "in_progress":
      return { label: "Field work in progress", next: "The field team submits repair evidence when the work is ready for review." }
    case "pending_approval":
      return { label: REPORT_QUEUE_LABELS.repairReview, next: "The DMA manager reviews the submitted repair evidence." }
    case "rejected":
      return { label: "Returned for rework", next: "The assigned team addresses the review notes." }
    case "approved":
    case "closed":
      return { label: "Resolved", next: "The utility has marked the report as resolved." }
    default:
      return { label: "Status unavailable", next: "Review the activity history for the latest update." }
  }
}
