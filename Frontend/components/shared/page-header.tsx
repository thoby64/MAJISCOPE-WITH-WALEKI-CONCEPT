import { Button } from "@/components/ui/button"
import { Plus, type LucideIcon } from "lucide-react"

interface PageHeaderProps {
  title: string
  description?: string
  actionLabel?: string
  actionIcon?: LucideIcon
  onAction?: () => void
  secondaryActionLabel?: string
  secondaryActionIcon?: LucideIcon
  onSecondaryAction?: () => void
}

export function PageHeader({
  title,
  description,
  actionLabel,
  actionIcon: ActionIcon = Plus,
  onAction,
  secondaryActionLabel,
  secondaryActionIcon: SecondaryActionIcon = Plus,
  onSecondaryAction,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-[1.7rem] font-semibold leading-tight tracking-tight sm:text-[2rem] text-foreground">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      {(actionLabel && onAction) || (secondaryActionLabel && onSecondaryAction) ? (
        <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="ghost" className="rounded-xl bg-secondary/70 hover:bg-secondary" onClick={onSecondaryAction}>
              <SecondaryActionIcon className="mr-2 h-4 w-4" />
              {secondaryActionLabel}
            </Button>
          ) : null}
          {actionLabel && onAction ? (
            <Button onClick={onAction}>
              <ActionIcon className="mr-2 h-4 w-4" />
              {actionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
