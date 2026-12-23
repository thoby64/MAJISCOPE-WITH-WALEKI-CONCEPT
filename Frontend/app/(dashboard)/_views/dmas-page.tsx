"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useDataStore, type DMA } from "@/store/data-store"
import { useAuthStore } from "@/store/auth-store"
import { PageHeader } from "@/components/shared/page-header"
import { EntityStatusBadge } from "@/components/shared/status-badge"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { 
  Eye,
  MoreHorizontal, 
  Pencil, 
  Power,
  PowerOff,
  Trash2, 
  Search, 
  MapPin,
  Users,
  FileText,
  CheckCircle2,
  GitBranch
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { SummaryMetricCard } from "@/components/shared/summary-metric-card"

const getManagerInitials = (name?: string | null) => name?.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || ""

export default function DMAsPage() {
  const router = useRouter()
  const { currentUser } = useAuthStore()
  const { dmas, utilities, teams, fetchDMAs, fetchUtilities, fetchTeams, deleteDMA, updateDMA } = useDataStore()
  const [search, setSearch] = useState("")
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")
  const [utilityFilter, setUtilityFilter] = useState("")
  const [managerFilter, setManagerFilter] = useState("")
  const [emptyFilters, setEmptyFilters] = useState<Set<string>>(new Set())

  // Fetch data on mount
  useEffect(() => {
    fetchDMAs()
    fetchUtilities()
    fetchTeams()
  }, [fetchDMAs, fetchUtilities, fetchTeams])

  const isAdmin = currentUser?.role === "admin"
  const isUtility = currentUser?.role === "utility_manager"
  const isDMA = currentUser?.role === "dma_manager"
  
  // Only Utility Managers can create and manage DMAs
  // Admin can only view DMAs
  const canEdit = isUtility

  // DMA Managers cannot access this page
  if (isDMA) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="DMA Management"
          description="Only Utility Managers can manage DMAs"
        />
        <Card className="border-slate-200/60 shadow-lg shadow-slate-200/20">
          <CardContent className="py-16 text-center">
            <div className="flex flex-col items-center gap-4">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                <MapPin className="h-8 w-8 text-slate-400" />
              </div>
              <div>
                <p className="text-lg font-semibold text-slate-800">Access Restricted</p>
                <p className="text-sm text-slate-500 mt-1">Only Utility Managers can manage DMAs</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Get the utility info for the current utility manager
  const myUtilityId = currentUser?.utilityId || null
  const utilityFromList = myUtilityId ? utilities.find((u) => u.id === myUtilityId) : null
  const utilityByManager = isUtility ? utilities.find((u) => u.managerId === currentUser?.id) : null
  
  // Priority: currentUser.utilityName > utilities list > utilities by manager > empty
  const myUtilityName = currentUser?.utilityName || utilityFromList?.name || utilityByManager?.name || ""
  const resolvedUtilityId = myUtilityId || utilityByManager?.id || null

  // Scope dmas based on role
  const scopedDMAs = isAdmin
    ? dmas
    : isUtility
      ? dmas.filter((d) => d.utilityId === resolvedUtilityId)
      : dmas

  const utilityOptions = Array.from(new Set(scopedDMAs.map((d) => d.utilityName).filter((u): u is string => !!u))).sort()
  const managerOptions = Array.from(new Set(scopedDMAs.map((d) => d.managerName).filter((m): m is string => !!m))).sort()

  const filteredDMAs = scopedDMAs.filter((d) => {
    const searchLower = search.toLowerCase().trim()
    
    // Status filter
    if (statusFilter !== "all" && d.status !== statusFilter) return false
    
    // Utility / manager filters
    if (utilityFilter && d.utilityName !== utilityFilter) return false
    if (managerFilter && d.managerName !== managerFilter) return false
    
    // Empty-data filters
    if (emptyFilters.has("teams") && (d.teamsCount ?? 0) > 0) return false
    if (emptyFilters.has("reports") && (d.reportsCount ?? 0) > 0) return false
    if (emptyFilters.has("engineers") && (d.engineersCount ?? 0) > 0) return false
    
    // Search matches multiple fields (ignored when empty)
    if (searchLower) {
      const matchesName = d.name?.toLowerCase().includes(searchLower)
      const matchesUtility = d.utilityName?.toLowerCase().includes(searchLower)
      const matchesManager = d.managerName?.toLowerCase().includes(searchLower)
      const matchesStatus = d.status?.toLowerCase().includes(searchLower)
      
      if (!(matchesName || matchesUtility || matchesManager || matchesStatus)) return false
    }
    
    return true
  })

  const hasActiveFilters = statusFilter !== "all" || !!utilityFilter || !!managerFilter || emptyFilters.size > 0 || !!search.trim()

  function resetFilters() {
    setSearch("")
    setStatusFilter("all")
    setUtilityFilter("")
    setManagerFilter("")
    setEmptyFilters(new Set())
  }

  function toggleEmptyFilter(key: string) {
    setEmptyFilters((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function openCreatePage() {
    router.push("/dashboard/dmas/new")
  }

  function openEditPage(dma: DMA) {
    router.push(`/dashboard/dmas/${dma.slug || dma.id}/edit`)
  }

  function openViewPage(dma: DMA) {
    router.push(`/dashboard/dmas/${dma.slug || dma.id}`)
  }

  async function handleToggleStatus(dma: DMA) {
    const nextStatus = dma.status === "active" ? "inactive" : "active"
    try {
      await updateDMA(dma.id, { status: nextStatus })
      toast.success(
        nextStatus === "active"
          ? "DMA activated"
          : "DMA deactivated"
      )
      await fetchDMAs()
    } catch (error) {
      console.error("Error toggling DMA status:", error)
      toast.error("Failed to update DMA status")
    }
  }

  async function handleDelete() {
    if (deleteId) {
      try {
        await deleteDMA(deleteId)
        toast.success("DMA deleted successfully")
        setDeleteId(null)
        await fetchDMAs()
      } catch {
        toast.error("Failed to delete DMA")
      }
    }
  }

  // Stats
  const totalDMAs = scopedDMAs?.length || 0
  const activeDMAs = scopedDMAs?.filter(d => d.status === "active").length || 0
  const totalTeams = isAdmin
    ? teams?.length || 0
    : teams?.filter(t => scopedDMAs?.some(d => d.id === t.dmaId)).length || 0
  const totalReports = scopedDMAs?.reduce((acc, d) => acc + (d.reportsCount || 0), 0) || 0

  return (
    <div className="sample-directory-page sample-dma-page">
      <div className="sample-directory-heading">
        <div>
          <h1 className="sample-page-title"><MapPin aria-hidden="true" />DMA Management</h1>
          <p>{isUtility ? `Manage District Meter Areas for ${myUtilityName}` : "Manage all District Meter Areas in the system"}</p>
        </div>
        <div className="sample-heading-actions">
          <div className="sample-count-note"><MapPin aria-hidden="true" /><span><b>{filteredDMAs.length}</b> DMAs</span></div>
          {canEdit && <Button onClick={openCreatePage} className="sample-create-action"><span aria-hidden="true">+</span>Create DMA</Button>}
        </div>
      </div>

      <div className="sample-page-kpis" aria-label="DMA counts">
        <SummaryMetricCard label="Total DMAs" value={totalDMAs} icon={MapPin} tone="slate" />
        <SummaryMetricCard label="Active DMAs" value={activeDMAs} icon={CheckCircle2} tone="blue" />
        <SummaryMetricCard label="Total teams" value={totalTeams} icon={GitBranch} tone="amber" />
        <SummaryMetricCard label="Total reports" value={totalReports} icon={FileText} tone="red" />
      </div>

      <section className="sample-filter-bar" aria-label="DMA filters">
        <div className="sample-filter-search">
          <Search aria-hidden="true" />
          <Input placeholder="Search by name, utility, manager…" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search DMAs" />
        </div>
        <div className="sample-filter-chips" role="group" aria-label="Quick filters">
          {([
            ["teams", "No teams", scopedDMAs.filter((dma) => !dma.teamsCount).length],
            ["reports", "No reports", scopedDMAs.filter((dma) => !dma.reportsCount).length],
            ["engineers", "No engineers", scopedDMAs.filter((dma) => !dma.engineersCount).length],
          ] as const).map(([key, label, count]) => (
            <button key={key} type="button" className="sample-filter-chip" aria-pressed={emptyFilters.has(key)} onClick={() => toggleEmptyFilter(key)}>
              {label}<b>{count}</b>
            </button>
          ))}
        </div>
        <div className="sample-filter-grow" />
        <div className="sample-filter-tabs" role="group" aria-label="Status">
          {([["all", "All"], ["active", "Active"], ["inactive", "Inactive"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</button>
          ))}
        </div>
        <Select value={utilityFilter || "__all_utilities__"} onValueChange={(value) => setUtilityFilter(value === "__all_utilities__" ? "" : value)}>
          <SelectTrigger className="sample-filter-select"><MapPin aria-hidden="true" /><SelectValue placeholder="All utilities" /></SelectTrigger>
          <SelectContent><SelectItem value="__all_utilities__">All utilities</SelectItem>{utilityOptions.map((utility) => <SelectItem key={utility} value={utility}>{utility}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={managerFilter || "__all_managers__"} onValueChange={(value) => setManagerFilter(value === "__all_managers__" ? "" : value)}>
          <SelectTrigger className="sample-filter-select"><Users aria-hidden="true" /><SelectValue placeholder="All managers" /></SelectTrigger>
          <SelectContent><SelectItem value="__all_managers__">All managers</SelectItem>{managerOptions.map((manager) => <SelectItem key={manager} value={manager}>{manager}</SelectItem>)}</SelectContent>
        </Select>
        {hasActiveFilters && <Button onClick={resetFilters} variant="ghost" className="sample-reset-filter">Reset</Button>}
      </section>

      {/* Modern Cards Grid */}
      {filteredDMAs.length === 0 ? (
        <Card className="sample-empty-state border-slate-200/60 shadow-lg shadow-slate-200/20">
          <CardContent className="py-16 text-center">
            <div className="flex flex-col items-center gap-4">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                <MapPin className="h-8 w-8 text-slate-400" />
              </div>
              <div>
                <p className="text-lg font-semibold text-slate-800">No DMAs found</p>
                <p className="text-sm text-slate-500 mt-1">
                  {canEdit ? "Get started by creating your first DMA" : "No DMAs match your search criteria"}
                </p>
              </div>
              {canEdit && (
                <Button 
                  onClick={openCreatePage}
                  className="mt-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white shadow-lg shadow-emerald-500/25 rounded-xl"
                >
                  Create DMA
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="sample-entity-grid grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filteredDMAs.map((dma) => (
            <Card 
              key={dma.id} 
              className={cn(
                "sample-entity-card dma-directory-card group overflow-hidden rounded-[22px] transition-all duration-300 hover:-translate-y-0.5"
              )}
            >
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => openViewPage(dma)} className="min-w-0 text-left">
                    <h3 className="truncate text-[17px] font-semibold tracking-[-0.025em] text-slate-800 dark:text-slate-100">{dma.name}</h3>
                    <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{dma.utilityName || "Unassigned utility"}</p>
                    {dma.description ? <p className="mt-1 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">{dma.description}</p> : null}
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <EntityStatusBadge status={dma.status} />
                  
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        className="h-8 w-8 shrink-0 rounded-lg p-0 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">Open actions menu</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()} className="w-44 rounded-xl shadow-lg shadow-slate-200/50">
                      <DropdownMenuItem onClick={() => openViewPage(dma)} className="rounded-lg">
                        <Eye className="mr-2 h-4 w-4" />
                        View
                      </DropdownMenuItem>
                      {canEdit && (
                        <>
                          <DropdownMenuItem onClick={() => openEditPage(dma)} className="rounded-lg">
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleToggleStatus(dma)}
                            className={cn(
                              "rounded-lg",
                              dma.status === "active"
                                ? "menu-action-deactivate"
                                : "text-emerald-700 focus:text-emerald-800 focus:bg-emerald-50"
                            )}
                          >
                            {dma.status === "active" ? (
                              <PowerOff className="mr-2 h-4 w-4" />
                            ) : (
                              <Power className="mr-2 h-4 w-4" />
                            )}
                            {dma.status === "active" ? "Deactivate" : "Activate"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setDeleteId(dma.id)}
                            className="text-red-600 focus:text-red-600 focus:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="dma-card-metric"><GitBranch className="h-4 w-4 shrink-0" /><span className="dma-card-metric__value">{dma.teamsCount ?? 0}</span><span className="dma-card-metric__label">Teams</span></div>
                  <div className="dma-card-metric"><Users className="h-4 w-4 shrink-0" /><span className="dma-card-metric__value">{dma.engineersCount ?? 0}</span><span className="dma-card-metric__label">Engineers</span></div>
                  <div className="dma-card-metric"><FileText className="h-4 w-4 shrink-0" /><span className="dma-card-metric__value">{dma.reportsCount ?? 0}</span><span className="dma-card-metric__label">Reports</span></div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
                  <div className="sample-manager-block">
                    <div className={cn("sample-manager-avatar", !dma.managerName && "is-unassigned")}>
                      {dma.managerName ? getManagerInitials(dma.managerName) : <Users aria-hidden="true" />}
                    </div>
                    <div className="min-w-0">
                      <p className="sample-manager-label">DMA manager</p>
                      <p className={cn("sample-manager-name", !dma.managerName && "is-unassigned")}>{dma.managerName || "Unassigned"}</p>
                    </div>
                  </div>
                  <Button type="button" variant="outline" onClick={() => openViewPage(dma)} className="utility-directory-card-action h-9 shrink-0 rounded-xl border-slate-300/70 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Eye className="mr-1.5 h-4 w-4" /> View DMA
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={() => setDeleteId(null)}
        title="Delete DMA"
        description="Are you sure you want to delete this DMA? This will also remove all associated teams and engineers. This action cannot be undone."
        confirmLabel="Delete DMA"
        onConfirm={handleDelete}
      />
    </div>
  )
}
