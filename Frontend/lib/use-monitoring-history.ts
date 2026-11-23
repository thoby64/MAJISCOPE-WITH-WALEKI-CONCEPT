"use client"

import { useCallback, useEffect, useRef, useState } from "react"

type HistoryState<T> = {
  scope: string
  readings: T[]
  loading: boolean
  error: string
}

export function useMonitoringHistory<T>(scope: string | null, fetchHistory: () => Promise<T[]>) {
  const [state, setState] = useState<HistoryState<T> | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    if (!scope) return
    const id = ++requestId.current
    setState((previous) => ({
      scope,
      readings: previous?.scope === scope ? previous.readings : [],
      loading: true,
      error: "",
    }))
    try {
      const readings = await fetchHistory()
      if (id === requestId.current) setState({ scope, readings, loading: false, error: "" })
    } catch (error) {
      if (id !== requestId.current) return
      setState((previous) => ({
        scope,
        readings: previous?.scope === scope ? previous.readings : [],
        loading: false,
        error: error instanceof Error ? error.message : "Could not load monitoring history.",
      }))
    }
  }, [scope, fetchHistory])

  useEffect(() => {
    void load()
    return () => { requestId.current += 1 }
  }, [load])

  const current = state?.scope === scope ? state : null
  return {
    readings: current?.readings,
    error: current?.error ?? "",
    loading: Boolean(scope && (current?.loading ?? true)),
    load,
  }
}
