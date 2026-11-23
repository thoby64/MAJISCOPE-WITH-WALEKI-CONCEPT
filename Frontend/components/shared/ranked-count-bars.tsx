interface RankedCountBarsProps {
  rows: ReadonlyArray<{ name: string; count: number }>
}

export function RankedCountBars({ rows }: RankedCountBarsProps) {
  const ranked = rows.filter((row) => row.count > 0).sort((a, b) => b.count - a.count)
  const largest = ranked[0]?.count
  if (!largest) return <p className="text-sm text-muted-foreground">No leakage type data available for this scope.</p>

  return (
    <ol className="space-y-3">
      {ranked.map((row) => (
        <li key={row.name}>
          <div className="flex justify-between gap-3 text-sm">
            <span>{row.name}</span>
            <span className="font-medium tabular-nums">{row.count.toLocaleString()}</span>
          </div>
          <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{ width: `${row.count / largest * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  )
}
