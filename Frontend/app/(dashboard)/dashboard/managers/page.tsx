"use client"

import { useState, useEffect } from "react"
import { useDataStore } from "@/store/data-store"
import { useAuthStore } from "@/store/auth-store"
import { usePageAccess } from "@/hooks/use-page-access"
import { CONFIG } from "@/lib/config"
import { EntityStatusBadge } from "@/components/shared/status-badge"
import { SummaryMetricCard } from "@/components/shared/summary-metric-card"
import type { EntityStatus } from "@/lib/types"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  Search,
  Plus,
  Users,
  Eye,
  EyeOff,
  Phone,
  Mail,
  MapPin,
  UserCog,
  Lock,
  CheckCircle2,
  Save,
  ArrowUpDown,
  User,
  ChevronRight,
  Layers,
  FileText,
  Activity,
  Calendar,
  Clock,
  XCircle,
  Send,
} from "lucide-react"
import { WaterUtilityIcon } from "@/components/icons/water-utility-icon"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { transformKeys } from "@/lib/transform-data"

interface Manager {
  id: string
  name: string
  email: string
  phone: string | null
  role: string
  status: string
  utilityId?: string
  onboardingStatus?: "completed" | "pending_setup" | "expired"
  inviteExpiresAt?: string | null
  setupCompletedAt?: string | null
}

export default function UtilityManagersPage() {
  usePageAccess()  // Check if user has access to this page

  const { currentUser } = useAuthStore()
  const { utilities, dmas, dmaManagers, engineers, reports, fetchUtilities, fetchDMAs, fetchDMAManagers, fetchEngineers, fetchReports } = useDataStore()
  const [managers, setManagers] = useState<Manager[]>([])
  const [search, setSearch] = useState("")
  const [searchInputEnabled, setSearchInputEnabled] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingManager, setEditingManager] = useState<Manager | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [unassignManager, setUnassignManager] = useState<Manager | null>(null)
  const [viewingManager, setViewingManager] = useState<Manager | null>(null)
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null)

  // Form state
  const [formName, setFormName] = useState("")
  const [formEmail, setFormEmail] = useState("")
  const [formPhone, setFormPhone] = useState("")
  const [formUtilityId, setFormUtilityId] = useState("")
  const [formStatus, setFormStatus] = useState<string>("active")
  const [formPassword, setFormPassword] = useState("")
  const [formConfirmPassword, setFormConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)

  // Fetch data on mount
  useEffect(() => {
    fetchManagers()
    fetchUtilities()
  }, [])

  // Refresh utilities whenever managers are fetched
  useEffect(() => {
    if (managers.length > 0) {
      fetchUtilities()
    }
  }, [managers.length])

  async function fetchManagers() {
    try {
      const response = await fetch(`${CONFIG.backend.fullUrl}/utility-managers`, {
        headers: {
          "Authorization": `Bearer ${localStorage.getItem('access_token')}`,
          "Content-Type": "application/json"
        }
      })
      if (response.ok) {
        const data = await response.json()
        const transformed = (data.items || []).map(transformKeys)
        setManagers(transformed)
      }
    } catch (error) {
      console.error("Error fetching managers:", error)
    }
  }

  // Only admins can access this page
  const isAdmin = currentUser?.role === "admin"
  if (!isAdmin) {
    return (
      <div className="flex flex-col gap-6">
        <Card className="border-slate-200/60 shadow-lg shadow-slate-200/20">
          <CardContent className="py-16 text-center">
            <div className="flex flex-col items-center gap-4">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                <Users className="h-8 w-8 text-slate-400" />
              </div>
              <div>
                <p className="text-lg font-semibold text-slate-800">Access Restricted</p>
                <p className="text-sm text-slate-500 mt-1">Only Admins can manage Utility Managers</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const filteredManagers = managers.filter((m) => {
    const searchLower = search.toLowerCase().trim()
    if (!searchLower) return true
    
    // Get utility name for this manager
    const utility = utilities.find((u) => u.id === m.utilityId)
    
    // Search in multiple fields
    const matchesName = m.name?.toLowerCase().includes(searchLower)
    const matchesEmail = m.email?.toLowerCase().includes(searchLower)
    const matchesPhone = m.phone?.toLowerCase().includes(searchLower)
    const matchesStatus = m.status?.toLowerCase().includes(searchLower)
    const matchesUtility = utility?.name?.toLowerCase().includes(searchLower)
    
    return matchesName || matchesEmail || matchesPhone || matchesStatus || matchesUtility
  })

  // Get utilities that are not assigned to any manager
  const availableUtilities = utilities.filter((u) => {
    if (u.status !== "active") return false
    // Check if utility is already assigned to another manager
    const assignedToManager = managers.some((m) => m.utilityId === u.id)
    if (!assignedToManager) return true
    // When editing, include the utility currently assigned to this manager
    if (editingManager && editingManager.utilityId === u.id) return true
    return false
  })

  // Function to unassign a manager from their utility
  async function handleUnassign(managerId: string) {
    try {
      const manager = managers.find(m => m.id === managerId)
      if (!manager) return

      const response = await fetch(`${CONFIG.backend.fullUrl}/utility-managers/${managerId}`, {
        method: "PUT",
        headers: {
            "Authorization": `Bearer ${localStorage.getItem('access_token')}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: manager.name,
          email: manager.email,
          phone: manager.phone || null,
          status: manager.status,
          utilityId: null, // Unassign from utility
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Failed to unassign manager")
      }

      toast.success("Manager unassigned from utility successfully")
      setUnassignManager(null)
      await fetchManagers()
      await fetchUtilities()
    } catch (error) {
      console.error("Error unassigning manager:", error)
      toast.error(error instanceof Error ? error.message : "Failed to unassign manager")
    }
  }

  function openCreateDialog() {
    setEditingManager(null)
    setFormEmail("")
    setFormUtilityId("")
    setFormStatus("active")
    setFormName("")
    setFormPhone("")
    setFormPassword("")
    setFormConfirmPassword("")
    setShowPassword(false)
    setDialogOpen(true)
  }

  function openEditDialog(manager: Manager) {
    // Opening a manager email field can trigger browser credential autofill.
    // Start the list filter clean so that autofill cannot hide every row.
    setSearch("")
    setEditingManager(manager)
    setFormEmail(manager.email)
    setFormUtilityId(manager.utilityId ?? "")
    setFormStatus(manager.status ?? "active")
    setFormName(manager.name)
    setFormPhone(manager.phone ?? "")
    setFormPassword("")
    setFormConfirmPassword("")
    setShowPassword(false)
    setDialogOpen(true)
  }

  function closeEditor() {
    setDialogOpen(false)
    setEditingManager(null)
    setFormName("")
    setFormEmail("")
    setFormPhone("")
    setFormUtilityId("")
    setFormPassword("")
    setFormConfirmPassword("")
    setShowPassword(false)
    // Keep the current list intact when the editor is dismissed without saving.
  }

  async function handleSubmit() {
    if (!formEmail.trim()) {
      toast.error("Email is required")
      return
    }
    if (!formUtilityId) {
      toast.error("Please select a utility")
      return
    }

    if (editingManager) {
      if (!formName.trim()) {
        toast.error("Manager name is required")
        return
      }
      if (formPassword && formPassword.length < 6) {
        toast.error("Password must be at least 6 characters")
        return
      }
      if (formPassword && formPassword !== formConfirmPassword) {
        toast.error("Passwords do not match")
        return
      }
    }

    try {
      if (editingManager) {
        const updateData: Record<string, any> = {
          name: formName,
          email: formEmail,
          phone: formPhone,
          status: formStatus,
          utility_id: formUtilityId,
        }
        if (formPassword) {
          updateData.password = formPassword
        }
        const response = await fetch(`${CONFIG.backend.fullUrl}/utility-managers/${editingManager.id}`, {
          method: "PUT",
          headers: {
            "Authorization": `Bearer ${localStorage.getItem('access_token')}`, "Content-Type": "application/json" },
          body: JSON.stringify(updateData),
        })
        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || "Failed to update manager")
        }
        toast.success("Manager updated successfully")
      } else {
        const response = await fetch(`${CONFIG.backend.fullUrl}/utility-managers/invitations`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${localStorage.getItem('access_token')}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            email: formEmail,
            status: formStatus,
            utility_id: formUtilityId,
          }),
        })
        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.detail || data.error || "Failed to invite manager")
        }
        const data = await response.json()
        if (data.invite_url && navigator?.clipboard) {
          await navigator.clipboard.writeText(data.invite_url)
          toast.success("Manager invited and invite link copied")
        } else {
          toast.success("Manager invitation created successfully")
        }
        if (data.delivery_message) {
          toast.message(data.delivery_message)
        }
      }
      setDialogOpen(false)
      fetchManagers()
      fetchUtilities()
    } catch (error) {
      console.error("Error saving manager:", error)
      toast.error(error instanceof Error ? error.message : "Failed to save manager")
    }
  }

  async function handleResendInvite(managerId: string) {
    try {
      setResendingInviteId(managerId)
      const response = await fetch(`${CONFIG.backend.fullUrl}/utility-managers/${managerId}/resend-invite`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${localStorage.getItem('access_token')}`,
          "Content-Type": "application/json",
        },
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error((data as any).detail || (data as any).error || "Failed to resend invite")
      }
      if ((data as any).invite_url && navigator?.clipboard) {
        await navigator.clipboard.writeText((data as any).invite_url)
        toast.success("Invite resent and copied to clipboard")
      } else {
        toast.success("Invite resent successfully")
      }
      if ((data as any).delivery_message) {
        toast.message((data as any).delivery_message)
      }
      fetchManagers()
    } catch (error) {
      console.error("Error resending invite:", error)
      toast.error(error instanceof Error ? error.message : "Failed to resend invite")
    } finally {
      setResendingInviteId(null)
    }
  }

  async function handleDelete() {
    if (deleteId) {
      try {
        const response = await fetch(`${CONFIG.backend.fullUrl}/utility-managers/${deleteId}`, {
          method: "DELETE",
        })
        const data = await response.json()
        if (!response.ok) {
          toast.error(data.error || "Failed to delete manager")
          return
        }
        toast.success("Manager deleted successfully")
        setDeleteId(null)
        fetchManagers()
        fetchUtilities()
      } catch (error) {
        console.error("Error deleting manager:", error)
        toast.error("Failed to delete manager")
      }
    }
  }

  // Stats
  const totalManagers = managers.length
  const activeManagers = managers.filter(m => m.status === "active").length
  const assignedManagers = managers.filter(m => m.utilityId).length

  // Get initials for avatar
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  const renderOnboardingBadge = (status?: Manager["onboardingStatus"]) => {
    if (status === "expired") return <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100">Expired Invite</Badge>
    if (status === "pending_setup") return <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">Pending Setup</Badge>
    return <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">Ready</Badge>
  }

  return (
    <div className="manager-directory-page flex flex-col gap-6">
      {/* Modern Header with Stats */}
      <div className="flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
              <Users className="h-7 w-7 text-primary" />
              Utility Managers
            </h1>
            <p className="text-slate-500 mt-1">Create and manage Utility Managers and assign them to utilities</p>
          </div>
          <Button 
            onClick={openCreateDialog}
            className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/15 hover:shadow-cyan-500/40 transition-all duration-300 rounded-xl h-11 px-6"
          >
            <Plus className="h-4 w-4 mr-2" />
            Invite Manager
          </Button>
        </div>

        {/* Stats Cards */}
        <div className="manager-summary-strip sample-page-kpis content-metric-grid grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SummaryMetricCard label="Total Managers" value={totalManagers} icon={Users} tone="slate" />
          <SummaryMetricCard label="Active Managers" value={activeManagers} icon={CheckCircle2} tone="blue" />
          <SummaryMetricCard label="Assigned to Utilities" value={assignedManagers} icon={WaterUtilityIcon} tone="slate" />
        </div>
      </div>

      {/* Modern Search */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="relative w-full sm:w-80">
          <div className="absolute inset-0 rounded-xl bg-gradient-to-r from-cyan-400/10 to-sky-500/10 blur-lg opacity-0 focus-within:opacity-100 transition-opacity duration-300 pointer-events-none" />
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <Input
            type="search"
            name="utility-manager-list-filter"
            autoComplete="off"
            readOnly={!searchInputEnabled}
            onFocus={() => setSearchInputEnabled(true)}
            placeholder="Search by name, email, phone, utility..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-11 h-11  rounded-xl focus:border-primary/50 focus:ring-primary/15 shadow-sm"
          />
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <UserCog className="h-4 w-4" />
          <span>{filteredManagers.length} manager{filteredManagers.length !== 1 ? 's' : ''}</span>
        </div>
      </div>

      {/* Modern Table */}
      <Card className="manager-list-surface border-0 shadow-lg shadow-slate-200/20 overflow-hidden">
        <CardContent className="p-0">
          <div className="space-y-3 p-4 md:hidden">
            {filteredManagers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-10 text-center">
                <p className="text-lg font-semibold text-slate-800">No managers found</p>
                <p className="mt-1 text-sm text-slate-500">
                  {search ? "Try adjusting your search terms" : "Get started by inviting your first utility manager"}
                </p>
                {!search ? (
                  <Button
                    onClick={openCreateDialog}
                    className="mt-4 bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/15 rounded-xl"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Invite Manager
                  </Button>
                ) : null}
              </div>
            ) : filteredManagers.map((manager) => {
              const utility = utilities.find((u) => u.id === manager.utilityId)
              const isInactive = manager.status === "inactive"
              return (
                <div
                  key={manager.id}
                  className={cn(
                    "manager-record-card rounded-2xl border p-4 shadow-sm",
                    isInactive ? "border-red-200 bg-red-50/40" : "border-slate-200 bg-white"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Avatar className={cn("h-10 w-10 shadow-lg", isInactive ? "ring-2 ring-red-200" : "ring-2 ring-cyan-200")}>
                      <AvatarFallback className={cn(
                        "text-sm font-semibold",
                        isInactive ? "bg-gradient-to-br from-red-400 to-rose-500 text-white" : "bg-primary text-white"
                      )}>
                        {getInitials(manager.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-800">{manager.name}</p>
                      <p className="text-xs text-slate-500">Utility Manager</p>
                      <p className="mt-2 break-all text-sm text-slate-600">{manager.email}</p>
                      {manager.phone ? <p className="mt-1 text-sm text-slate-500">{manager.phone}</p> : null}
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 text-sm">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-slate-500">Assigned Utility</p>
                      <p className="mt-1 font-medium text-slate-700">{utility?.name || "Unassigned"}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <EntityStatusBadge status={(manager.status as EntityStatus) ?? "active"} />
                    {renderOnboardingBadge(manager.onboardingStatus)}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setViewingManager(manager)}><Eye className="mr-2 h-4 w-4" />Details</Button>
                    <Button variant="outline" size="sm" onClick={() => openEditDialog(manager)}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
                    {manager.onboardingStatus !== "completed" ? <Button variant="outline" size="sm" onClick={() => handleResendInvite(manager.id)}><Send className="mr-2 h-4 w-4" />Resend</Button> : null}
                    {manager.utilityId ? <Button variant="outline" size="sm" className="text-amber-600" onClick={() => setUnassignManager(manager)}><MapPin className="mr-2 h-4 w-4" />Unassign</Button> : null}
                    <Button variant="outline" size="sm" className="text-red-600" onClick={() => setDeleteId(manager.id)}><Trash2 className="mr-2 h-4 w-4" />Delete</Button>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="hidden md:block">
            <Table className="reports-data-table table-fixed min-w-[860px]">
              <TableHeader>
                <TableRow >
                  <TableHead className="w-[20%] py-4 px-4">
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4" />
                      Manager
                    </div>
                  </TableHead>
                  <TableHead className="w-[31%] py-4 px-4">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4" />
                      Contact
                    </div>
                  </TableHead>
                  <TableHead className="w-[23%] py-4 px-4">
                    Assigned Utility
                  </TableHead>
                  <TableHead className="w-[18%] py-4 px-4">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      Status
                    </div>
                  </TableHead>
                  <TableHead className="w-14 min-w-14 max-w-14 py-4 px-1 text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredManagers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-16 text-center">
                      <div className="flex flex-col items-center gap-4">
                        <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                          <Users className="h-8 w-8 text-slate-400" />
                        </div>
                        <div>
                          <p className="text-lg font-semibold text-slate-800">No managers found</p>
                          <p className="text-sm text-slate-500 mt-1">
                            {search ? "Try adjusting your search terms" : "Get started by inviting your first utility manager"}
                          </p>
                        </div>
                        {!search && (
                          <Button 
                            onClick={openCreateDialog}
                            className="mt-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/15 rounded-xl"
                          >
                            <Plus className="h-4 w-4 mr-2" />
                            Invite Manager
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredManagers.map((manager) => {
                    const utility = utilities.find((u) => u.id === manager.utilityId)
                    
                    return (
                      <TableRow 
                        key={manager.id} 
                        
                      >
                        {/* Manager identity */}
                        <TableCell className="py-4 px-4">
                          <div className="min-w-0">
                              <p className="font-semibold text-slate-800">{manager.name}</p>
                              <p className="text-xs text-slate-500">Utility Manager</p>
                          </div>
                        </TableCell>

                        {/* Contact Info */}
                        <TableCell className="py-4 px-4">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2 text-sm text-slate-600">
                              <Mail className="h-3.5 w-3.5 text-slate-400" />
                              <span className="min-w-0 truncate" title={manager.email}>{manager.email}</span>
                            </div>
                            {manager.phone && (
                              <div className="flex items-center gap-2 text-sm text-slate-500">
                                <Phone className="h-3.5 w-3.5 text-slate-400" />
                                <span className="truncate" title={manager.phone}>{manager.phone}</span>
                              </div>
                            )}
                          </div>
                        </TableCell>

                        {/* Assigned Utility */}
                        <TableCell className="py-4 px-4">
                          {utility ? (
                            <span className="font-medium text-slate-700">{utility.name}</span>
                          ) : (
                            <Badge variant="outline" className="text-amber-600 border-amber-200 bg-amber-50 hover:bg-amber-100">
                              Unassigned
                            </Badge>
                          )}
                        </TableCell>

                        {/* Status */}
                        <TableCell className="py-4 px-4">
                          <div className="flex flex-col items-start gap-2">
                            <EntityStatusBadge status={(manager.status as EntityStatus) ?? "active"} />
                            {renderOnboardingBadge(manager.onboardingStatus)}
                          </div>
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="w-14 min-w-14 max-w-14 py-4 px-1 text-center">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                className="h-9 w-9 rounded-lg hover:bg-slate-100 transition-colors"
                              >
                                <MoreHorizontal className="h-4 w-4 text-slate-500" />
                                <span className="sr-only">Actions</span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent 
                              align="end" 
                              className="w-48 rounded-xl border-slate-200/60"
                            >
                              <DropdownMenuItem 
                                onClick={() => setViewingManager(manager)} 
                                className="rounded-lg gap-2 cursor-pointer"
                              >
                                <Eye className="h-4 w-4 text-cyan-500" />
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem 
                                onClick={() => openEditDialog(manager)} 
                                className="rounded-lg gap-2 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4 text-cyan-500" />
                                Edit Manager
                              </DropdownMenuItem>
                              {manager.onboardingStatus !== "completed" && (
                                <DropdownMenuItem
                                  onClick={() => handleResendInvite(manager.id)}
                                  className="rounded-lg gap-2 cursor-pointer"
                                >
                                  <Send className="h-4 w-4 text-cyan-500" />
                                  {resendingInviteId === manager.id ? "Sending..." : "Resend Invite"}
                                </DropdownMenuItem>
                              )}
                              {manager.utilityId && (
                                <DropdownMenuItem
                                  onClick={() => setUnassignManager(manager)}
                                  className="text-amber-600 focus:text-amber-600 focus:bg-amber-50 rounded-lg gap-2 cursor-pointer"
                                >
                                  <MapPin className="h-4 w-4" />
                                  Unassign from Utility
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onClick={() => setDeleteId(manager.id)}
                                className="text-red-600 focus:text-red-600 focus:bg-red-50 rounded-lg gap-2 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                                Delete Manager
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Modern Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (open) setDialogOpen(true); else closeEditor() }}>
        <DialogContent className="manager-page-dialog manager-edit-dialog sm:max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle className="text-xl">{editingManager ? "Edit Utility Manager" : "Invite Utility Manager"}</DialogTitle>
            {editingManager && <p className="dashboard-modal-description text-sm">Update details, utility and access for {editingManager.name}</p>}
          </DialogHeader>
          <div className="manager-edit-fields grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 py-4 overflow-y-auto flex-1 min-h-0">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="utility-manager-email" className="text-xs font-semibold text-slate-700">Email <span className="text-rose-500">*</span></Label>
              <Input
                id="utility-manager-email"
                name="utility-manager-contact-email"
                type="email"
                autoComplete="new-password"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="e.g., john@example.com"
                className="h-11 rounded-xl border-0 focus:border-0 focus:ring-2 focus:ring-primary/20"
              />
            </div>
            {editingManager && (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="manager-name" className="text-xs font-semibold text-slate-700">Full Name <span className="text-rose-500">*</span></Label>
                  <Input
                    id="manager-name"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g., John Smith"
                    className="h-11 rounded-xl border-0 focus:border-0 focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="manager-phone" className="text-xs font-semibold text-slate-700">Phone</Label>
                  <Input
                    id="manager-phone"
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="e.g., +255 22 211 0001"
                    className="h-11 rounded-xl border-0 focus:border-0 focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </>
            )}
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs font-semibold text-slate-700">Assigned Utility</Label>
              <Select value={formUtilityId} onValueChange={setFormUtilityId}>
                <SelectTrigger className="h-11 rounded-xl border-0">
                  <SelectValue placeholder={availableUtilities.length === 0 ? "No unassigned utilities available" : "Select a utility"} />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {availableUtilities.length === 0 ? (
                    <SelectItem value="_none" disabled>
                      No unassigned utilities
                    </SelectItem>
                  ) : (
                    availableUtilities.map((u) => (
                      <SelectItem key={u.id} value={u.id} className="rounded-lg">
                        {u.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              {availableUtilities.length === 0 && !editingManager && (
                <p className="text-xs text-muted-foreground">
                  All active utilities have managers assigned. Create a new utility or unassign an existing manager first.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status</Label>
              <Select value={formStatus} onValueChange={setFormStatus}>
                <SelectTrigger className="h-11 rounded-xl border-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="active" className="rounded-lg">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Active
                    </div>
                  </SelectItem>
                  <SelectItem value="inactive" className="rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-4 rounded-full bg-slate-400" />
                      Inactive
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {editingManager ? (
              <div className="manager-password-fields col-span-full mt-1 pt-3">
                <Label className="flex items-center gap-1 mb-3 text-xs font-semibold text-slate-700">
                  Change password <span className="font-normal text-slate-500">(optional, leave blank to keep current)</span>
                </Label>
                <div className="grid grid-cols-1 gap-3">
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Enter new password (optional)"
                      className="h-11 rounded-xl border-0 focus:border-0 focus:ring-2 focus:ring-primary/20 pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Eye className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                  </div>
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={formConfirmPassword}
                    onChange={(e) => setFormConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="h-11 rounded-xl border-0 focus:border-0 focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>
            ) : (
              <div className="dashboard-modal-note col-span-full rounded-xl border-0 p-4 text-sm text-slate-600">
                The system will send this manager a secure setup link so they can finish their own profile and password.
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={closeEditor} className="rounded-xl">
              Cancel
            </Button>
            <Button 
              onClick={handleSubmit}
              className="dashboard-modal-submit bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/15 rounded-xl"
            >
              {editingManager ? (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Save Changes
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-2" />
                  Invite Manager
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        className="manager-page-dialog manager-delete-dialog"
        open={!!deleteId}
        onOpenChange={() => setDeleteId(null)}
        title="Delete utility manager?"
        description=""
        confirmLabel="Delete manager"
        cancelLabel="Keep manager"
        hideIcon
        onConfirm={handleDelete}
      >
        {(() => {
          const manager = managers.find((item) => item.id === deleteId)
          if (!manager) return null
          const setupLabel = manager.onboardingStatus === "completed" ? "Active account" : manager.onboardingStatus === "expired" ? "Setup link expired" : "Pending Setup"
          return <div className="flex flex-col gap-3">
            <div className="dashboard-modal-profile flex items-center gap-3 rounded-2xl p-4">
              <Avatar className="h-10 w-10"><AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">{getInitials(manager.name || manager.email)}</AvatarFallback></Avatar>
              <div className="min-w-0"><p className="text-sm font-semibold">{setupLabel}</p><p className="dashboard-modal-description truncate text-xs">{manager.email}</p></div>
            </div>
            <div className="manager-delete-warning rounded-2xl px-4 py-3 text-sm">This deletes the account and removes them from {utilities.find((utility) => utility.id === manager.utilityId)?.name || "their utility"}. This can’t be undone.</div>
          </div>
        })()}
      </ConfirmDialog>
      <ConfirmDialog
        className="manager-page-dialog"
        open={!!unassignManager}
        onOpenChange={(open) => { if (!open) setUnassignManager(null) }}
        title="Unassign Utility"
        description={unassignManager
          ? `Unassign ${unassignManager.name} from ${utilities.find((utility) => utility.id === unassignManager.utilityId)?.name || "their utility"}? They will no longer manage that utility.`
          : "This manager will no longer manage the assigned utility."}
        confirmLabel="Unassign Utility"
        onConfirm={() => unassignManager ? handleUnassign(unassignManager.id) : undefined}
        variant="warning"
      />

      {/* View Details Modal */}
      <Dialog open={!!viewingManager} onOpenChange={() => setViewingManager(null)}>
        <DialogContent className="manager-page-dialog manager-details-dialog sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle className="text-xl">Utility manager Details</DialogTitle>
          </DialogHeader>
          {viewingManager && (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-3 pr-1">
              {/* Manager Profile Card */}
              <Card className="dashboard-modal-panel dashboard-modal-profile">
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <Avatar className="h-14 w-14 shadow-lg">
                      <AvatarFallback className="text-lg font-bold bg-primary text-primary-foreground">
                        {getInitials(viewingManager.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <h3 className="text-lg font-bold text-slate-800">{viewingManager.name}</h3>
                      <p className="text-xs text-slate-500">Utility manager</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2">
                        <EntityStatusBadge status={(viewingManager.status as EntityStatus) ?? "active"} />
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Mail className="h-4 w-4" />
                          {viewingManager.email}
                        </div>
                        {viewingManager.phone && (
                          <div className="flex items-center gap-2 text-sm text-slate-600">
                            <Phone className="h-4 w-4" />
                            {viewingManager.phone}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Assigned Utility Section */}
              {viewingManager.utilityId && (() => {
                const utility = utilities.find(u => u.id === viewingManager.utilityId)
                if (!utility) return null
                const utilityDMAs = dmas.filter(d => d.utilityId === utility.id)
                const utilityManagers = dmaManagers.filter(m => m.utilityId === utility.id)
                const utilityEngineers = engineers.filter(e => utilityDMAs.some(d => d.id === e.dmaId))
                const utilityReports = reports.filter(r => r.utilityId === utility.id)

                return (
                  <div className="flex flex-col gap-4">
                    {/* Utility Card */}
                    <Card className="dashboard-modal-panel">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-3 mb-3">
                          <div>
                            <h4 className="font-bold text-slate-800">{utility.name}</h4>
                            <p className="text-xs text-slate-500">Assigned utility</p>
                          </div>
                          <EntityStatusBadge status={utility.status} className="ml-auto" />
                        </div>
                        {utility.description && (
                          <p className="text-xs text-slate-600 mb-3">{utility.description}</p>
                        )}
                        <div className="dashboard-modal-metrics grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden rounded-xl">
                          <div className="dashboard-modal-subpanel p-3">
                            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                              <MapPin className="h-3.5 w-3.5" />
                              DMAs
                            </div>
                            <p className="text-lg font-bold text-slate-800">{utilityDMAs.length}</p>
                          </div>
                          <div className="dashboard-modal-subpanel p-3">
                            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                              <UserCog className="h-3.5 w-3.5" />
                              DMA Managers
                            </div>
                            <p className="text-lg font-bold text-slate-800">{utilityManagers.length}</p>
                          </div>
                          <div className="dashboard-modal-subpanel p-3">
                            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                              <Users className="h-3.5 w-3.5" />
                              Engineers
                            </div>
                            <p className="text-lg font-bold text-slate-800">{utilityEngineers.length}</p>
                          </div>
                          <div className="dashboard-modal-subpanel p-3">
                            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                              <FileText className="h-3.5 w-3.5" />
                              Reports
                            </div>
                            <p className="text-lg font-bold text-slate-800">{utilityReports.length}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* DMAs under this utility */}
                    {utilityDMAs.length > 0 && (
                      <Card className="dashboard-modal-panel">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 mb-4">
                            <MapPin className="h-5 w-5 text-cyan-500" />
                            <h4 className="font-semibold text-slate-800">DMAs under {utility.name}</h4>
                          </div>
                          <div className="flex flex-col gap-2">
                            {utilityDMAs.map(dma => {
                              const dmaManager = dmaManagers.find(m => m.dmaId === dma.id)
                              const dmaEngineers = engineers.filter(e => e.dmaId === dma.id)
                              const dmaReports = reports.filter(r => r.dmaId === dma.id)
                              return (
                                <div key={dma.id} className="dashboard-modal-subpanel rounded-2xl p-3">
                                  <div className="flex items-center justify-between mb-2">
                                    <div className="flex items-center gap-2">
                                      <MapPin className="h-4 w-4 text-cyan-500" />
                                      <span className="font-medium text-slate-700">{dma.name}</span>
                                    </div>
                                    <EntityStatusBadge status={dma.status} />
                                  </div>
                                  <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                                    <div className="flex items-center gap-1">
                                      <UserCog className="h-3 w-3" />
                                      Manager: {dmaManager ? dmaManager.name : "Unassigned"}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <Users className="h-3 w-3" />
                                      Engineers: {dmaEngineers.length}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <FileText className="h-3 w-3" />
                                      Reports: {dmaReports.length}
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )
              })()}
              {!viewingManager.utilityId && (
                <div className="dashboard-modal-panel rounded-2xl p-4 text-sm text-slate-500">No utility is currently assigned to this manager.</div>
              )}
            </div>
          )}
          <DialogFooter className="manager-details-footer flex-shrink-0 gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setViewingManager(null)} className="dashboard-modal-cancel rounded-xl">Close</Button>
            {viewingManager && <Button type="button" onClick={() => { const manager = viewingManager; setViewingManager(null); openEditDialog(manager) }} className="dashboard-modal-submit rounded-xl">Edit</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
