"use client"

import { useState, useSyncExternalStore, type CSSProperties } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, Edit, LayoutGrid, LayoutList, MoreHorizontal, ToggleLeft, Trash2 } from "lucide-react"
import { useTimeFormat, useTimezone } from "@/components/providers/preferences"
import { Button } from "@/components/ui/form-basics"
import { Switch } from "@/components/ui/selections"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge, Card } from "@/components/ui/display"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/floating"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/collections"
import { deleteSubscription, toggleSubscriptionActive } from "@/features/subscriptions/actions"
import {
  PendingRenewalsSection,
  PERIOD_LABELS,
  RenewalAlertBanner,
  STATUS_LABELS,
  SubscriptionForm,
} from "@/features/subscriptions/ui/subscription-form"
import {
  daysUntilDateOnly,
  daysUntilDateTime,
  formatDateOnlyCompactAR,
  formatDateTimeInTZ,
  normalizeDateOnly,
  toMonthlyCost,
} from "@/lib/date-utils"
import { logClientError, cn, getAlertBadgeStyle, getSubscriptionStatusStyle, getUserBadgeStyle } from "@/lib/utils"
import { toast } from "@/lib/toast"
import type { Subscription, SubscriptionCategory } from "@/lib/types"

const VIEW_MODE_KEY = "subs_view_mode"
type ViewMode = "compact" | "card"

function subscribeViewMode(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(VIEW_MODE_KEY, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(VIEW_MODE_KEY, onChange)
  }
}

function getViewMode(): ViewMode {
  return localStorage.getItem(VIEW_MODE_KEY) === "card" ? "card" : "compact"
}

function getServerViewMode(): ViewMode {
  return "compact"
}

interface SubscriptionsListProps {
  subscriptions: Subscription[]
  categories: SubscriptionCategory[]
  isAdmin?: boolean
  alertDays?: number
}

export function SubscriptionsList({ subscriptions, categories, isAdmin = false, alertDays = 7 }: SubscriptionsListProps) {
  const router = useRouter()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [detailSubscription, setDetailSubscription] = useState<Subscription | null>(null)
  const viewMode = useSyncExternalStore(subscribeViewMode, getViewMode, getServerViewMode)

  const handleViewMode = (mode: ViewMode) => {
    localStorage.setItem(VIEW_MODE_KEY, mode)
    window.dispatchEvent(new Event(VIEW_MODE_KEY))
  }

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      const result = await deleteSubscription(id)
      if (result.success && !result.pending) {
        router.refresh()
      } else if (result.pending) {
        toast({ title: "Solicitud enviada", description: "Tu pedido de eliminación fue enviado al administrador" })
      } else {
        toast({ title: "Error al eliminar", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deleting subscription:", error)
    } finally {
      setDeletingId(null)
    }
  }

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      await toggleSubscriptionActive(id, !isActive)
      router.refresh()
    } catch (error) {
      logClientError("Error toggling subscription:", error)
    }
  }

  const formatCurrency = (valueUsd: number, valueArs: number) => {
    if (valueUsd > 0 && valueArs > 0) return `$${valueUsd.toFixed(2)} USD / $${valueArs.toFixed(2)} ARS`
    if (valueUsd > 0) return `$${valueUsd.toFixed(2)} USD`
    if (valueArs > 0) return `$${valueArs.toFixed(2)} ARS`
    return "-"
  }

  const getDaysUntilRenewal = (renewalValue: string | null | undefined) => {
    if (!renewalValue) return null
    if (renewalValue.includes("T")) return daysUntilDateTime(renewalValue)
    return daysUntilDateOnly(normalizeDateOnly(renewalValue))
  }

  const getTrialDaysRemaining = (trialValue: string | null | undefined) => {
    if (!trialValue) return null
    if (trialValue.includes("T")) return daysUntilDateTime(trialValue)
    return daysUntilDateOnly(normalizeDateOnly(trialValue))
  }

  // Suscripciones vencidas: activas con renewal_at y days <= 0
  const overdueSubscriptions = subscriptions.filter((s) => {
    if (s.status !== "activo") return false
    const renewalValue = s.renewal_at || s.renewal_date
    if (!renewalValue) return false
    const days = getDaysUntilRenewal(renewalValue)
    return days !== null && days <= 0
  })

  const overdueIds = new Set(overdueSubscriptions.map((s) => s.id))

  // Overdue subscriptions appear in PendingRenewals, not the active list.
  const activeSubscriptions = subscriptions.filter((s) => s.status !== "inactivo" && !overdueIds.has(s.id))
  const inactiveSubscriptions = subscriptions.filter((s) => s.status === "inactivo")

  const renderCardView = (subs: Subscription[], inactive = false) => (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {subs.map((subscription) => {
        const renewalValue = subscription.renewal_at || subscription.renewal_date
        const trialValue = subscription.trial_end_at || subscription.trial_end_date
        const daysUntilRenewal = getDaysUntilRenewal(renewalValue)
        const trialDaysRemaining = getTrialDaysRemaining(trialValue)
        const isRenewalSoon = daysUntilRenewal !== null && daysUntilRenewal <= 7
        const isTrialEnding = trialDaysRemaining !== null && trialDaysRemaining <= 3
        const showMonthly = subscription.period !== "monthly" && subscription.period !== "free"
        const monthlyCostUsd = subscription.cost_usd > 0 ? toMonthlyCost(subscription.cost_usd, subscription.period) : null
        const monthlyCostArs = subscription.cost_ars > 0 ? toMonthlyCost(subscription.cost_ars, subscription.period) : null

        return (
          <Card
            key={subscription.id}
            className={cn("cursor-pointer p-4 transition-colors", inactive && "opacity-60")}
            onClick={() => setDetailSubscription(subscription)}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <h4 className="privacy-sensitive font-semibold truncate">{subscription.service_name}</h4>
                  <div className="mt-1 flex flex-wrap gap-1 [&>[data-slot=badge]]:max-w-full [&>[data-slot=badge]]:wrap-anywhere">
                    <Badge className={cn("text-[10px]", getSubscriptionStatusStyle(subscription.status))}>
                      {STATUS_LABELS[subscription.status] ?? subscription.status}
                    </Badge>
                    {subscription.category && (
                      <Badge variant="outline" className="text-xs">
                        {subscription.category}
                      </Badge>
                    )}
                    {subscription.is_shared && (
                      <Badge variant="outline" className="text-xs">
                        Compartida
                      </Badge>
                    )}
                    {subscription.creator && (
                      <Badge
                        variant="outline"
                        className="privacy-sensitive min-h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                        style={getUserBadgeStyle(subscription.creator.avatar_color) as CSSProperties}
                      >
                        {subscription.creator.full_name}
                      </Badge>
                    )}
                  </div>
                </div>
                <Switch
                  checked={subscription.status !== "inactivo"}
                  onCheckedChange={() => handleToggleActive(subscription.id, subscription.status !== "inactivo")}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>

              {subscription.status === "en_prueba" && (
                <Badge
                  className={cn(
                    "flex items-center gap-2 text-xs",
                    isTrialEnding ? getAlertBadgeStyle("danger") : getAlertBadgeStyle("info"),
                  )}
                >
                  <AlertCircle className="h-3 w-3" />
                  <span>
                    Prueba
                    {trialDaysRemaining !== null &&
                      ` (${trialDaysRemaining} ${trialDaysRemaining === 1 ? "día" : "días"})`}
                  </span>
                </Badge>
              )}

              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Costo:</span>
                  <div className="text-right">
                    <span className="privacy-sensitive font-mono font-medium">
                      {formatCurrency(subscription.cost_usd, subscription.cost_ars)}
                    </span>
                    {showMonthly && (
                      <div className="text-xs text-muted-foreground font-mono privacy-sensitive">
                        {monthlyCostUsd !== null && monthlyCostUsd > 0 && `~$${monthlyCostUsd.toFixed(2)}/mo USD`}
                        {monthlyCostArs !== null && monthlyCostArs > 0 && ` ~$${monthlyCostArs.toFixed(2)}/mo ARS`}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Período:</span>
                  <span>{PERIOD_LABELS[subscription.period] ?? subscription.period}</span>
                </div>
                {subscription.payment_method && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Pago:</span>
                    <span className="privacy-sensitive font-mono text-xs">{subscription.payment_method}</span>
                  </div>
                )}
                {renewalValue && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Renueva:</span>
                    <span className={isRenewalSoon ? "font-medium text-primary" : ""}>
                      {formatDateOnlyCompactAR(normalizeDateOnly(renewalValue))}
                      {daysUntilRenewal !== null && ` (${daysUntilRenewal}d)`}
                    </span>
                  </div>
                )}
              </div>

              {subscription.description && (
                <p className="privacy-sensitive text-xs text-muted-foreground">{subscription.description}</p>
              )}

              <div className="flex gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
                <SubscriptionForm
                  subscription={subscription}
                  categories={categories}
                  isAdmin={isAdmin}
                  trigger={
                    <Button variant="outline" size="sm" className="flex-1 bg-transparent">
                      <Edit className="mr-2 h-3 w-3" />
                      Editar
                    </Button>
                  }
                />
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button pending={deletingId === subscription.id} variant="outline" size="sm" disabled={deletingId === subscription.id}>
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>¿Eliminar suscripción?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Esta acción no se puede deshacer. Se eliminará permanentemente la suscripción a{" "}
                        <strong>{subscription.service_name}</strong>.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDelete(subscription.id)}>Eliminar</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )

  const renderCompactView = (subs: Subscription[]) => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[110px]">Estado</TableHead>
          <TableHead>Servicio</TableHead>
          <TableHead className="hidden sm:table-cell">Período</TableHead>
          <TableHead className="hidden md:table-cell">Costo</TableHead>
          <TableHead className="hidden lg:table-cell">~Mensual</TableHead>
          <TableHead className="hidden sm:table-cell">Renovación</TableHead>
          <TableHead className="w-10" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {subs.map((subscription) => (
          <SubscriptionsCompactRow
            key={subscription.id}
            subscription={subscription}
            categories={categories}
            isAdmin={isAdmin}
            deletingId={deletingId}
            onDelete={handleDelete}
            onToggleActive={handleToggleActive}
            onOpenDetail={setDetailSubscription}
          />
        ))}
      </TableBody>
    </Table>
  )

  return (
    <div className="space-y-6">
      {/* Renewal alert banner */}
      <RenewalAlertBanner subscriptions={subscriptions} alertDays={alertDays} />

      {/* Renovaciones pendientes */}
      <PendingRenewalsSection overdueSubscriptions={overdueSubscriptions} />

      {/* Secciones principales */}
      {subscriptions.length === 0 ? (
        <Card className="p-12">
          <div className="text-center text-muted-foreground">
            <p>No hay suscripciones registradas</p>
            <p className="text-sm">Comienza agregando tu primera suscripción</p>
          </div>
        </Card>
      ) : (
        <>
          {/* Toggle de vista */}
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">
              Suscripciones ({activeSubscriptions.length + (overdueSubscriptions.length > 0 ? overdueSubscriptions.length : 0)})
            </h3>
            <div className="flex items-center gap-1 border p-0.5">
              <Button
                variant={viewMode === "compact" ? "secondary" : "ghost"}
                size="icon"
                aria-pressed={viewMode === "compact"}
                className="h-7 w-7"
                onClick={() => handleViewMode("compact")}
                aria-label="Vista compacta"
              >
                <LayoutList className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === "card" ? "secondary" : "ghost"}
                size="icon"
                aria-pressed={viewMode === "card"}
                className="h-7 w-7"
                onClick={() => handleViewMode("card")}
                aria-label="Vista tarjetas"
              >
                <LayoutGrid className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Activas */}
          {activeSubscriptions.length > 0 && (
            <div>
              <h4 className="mb-3 text-sm font-medium text-muted-foreground">
                Activas ({activeSubscriptions.length})
              </h4>
              {viewMode === "compact"
                ? renderCompactView(activeSubscriptions)
                : renderCardView(activeSubscriptions)}
            </div>
          )}

          {/* Inactivas */}
          {inactiveSubscriptions.length > 0 && (
            <div>
              <h4 className="mb-3 text-sm font-medium text-muted-foreground">
                Inactivas ({inactiveSubscriptions.length})
              </h4>
              {viewMode === "compact"
                ? renderCompactView(inactiveSubscriptions)
                : renderCardView(inactiveSubscriptions, true)}
            </div>
          )}
        </>
      )}

      <SubscriptionDetailsModal
        subscription={detailSubscription}
        open={detailSubscription !== null}
        onOpenChange={(open) => { if (!open) setDetailSubscription(null) }}
      />
    </div>
  )
}

// Compact row owned by the list
interface SubscriptionsCompactRowProps {
  subscription: Subscription
  categories: SubscriptionCategory[]
  isAdmin: boolean
  deletingId: string | null
  onDelete: (id: string) => void
  onToggleActive: (id: string, isActive: boolean) => void
  onOpenDetail: (s: Subscription) => void
}

function SubscriptionsCompactRow({
  subscription: s,
  categories,
  isAdmin,
  deletingId,
  onDelete,
  onToggleActive,
  onOpenDetail,
}: SubscriptionsCompactRowProps) {
  const renewalValue = s.renewal_at || s.renewal_date
  const days = renewalValue
    ? renewalValue.includes("T")
      ? daysUntilDateTime(renewalValue)
      : daysUntilDateOnly(normalizeDateOnly(renewalValue))
    : null
  const isRenewalSoon = days !== null && days <= 7

  const monthlyCostUsd = s.cost_usd > 0 ? toMonthlyCost(s.cost_usd, s.period) : null
  const monthlyCostArs = s.cost_ars > 0 ? toMonthlyCost(s.cost_ars, s.period) : null
  const showMonthly = s.period !== "monthly" && s.period !== "free"

  const isInactive = s.status === "inactivo"
  const [deleteOpen, setDeleteOpen] = useState(false)

  return (
    <>
      {/* Confirm delete dialog — rendered outside DropdownMenu to avoid Radix nesting issue */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar suscripción?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente la suscripción a{" "}
              <strong>{s.service_name}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => onDelete(s.id)}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Desktop row */}
      <TableRow
        className={cn(
          "cursor-pointer hover:bg-muted/50",
          isInactive && "opacity-60",
        )}
        onClick={() => onOpenDetail(s)}
      >
        {/* Status badge */}
        <TableCell className="w-[110px]">
          <Badge className={cn("text-[10px]", getSubscriptionStatusStyle(s.status))}>
            {STATUS_LABELS[s.status] ?? s.status}
          </Badge>
        </TableCell>

        {/* Name + category + badges */}
        <TableCell>
          <div className="min-w-0">
            <span className="privacy-sensitive block truncate max-w-[220px] font-medium leading-snug">{s.service_name}</span>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {s.category && (
                <Badge variant="outline" className="text-[10px] px-1 py-0">
                  {s.category}
                </Badge>
              )}
              {s.is_shared && (
                <Badge variant="outline" className="text-[10px] px-1 py-0">
                  Compartida
                </Badge>
              )}
              {s.creator && (
                <Badge
                  variant="outline"
                  className="privacy-sensitive h-4 text-[10px] px-1 py-0 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                  style={getUserBadgeStyle(s.creator.avatar_color) as CSSProperties}
                >
                  {s.creator.full_name}
                </Badge>
              )}
            </div>
          </div>
        </TableCell>

        {/* Period */}
        <TableCell className="hidden sm:table-cell">
          <span className="text-sm">{PERIOD_LABELS[s.period] ?? s.period}</span>
        </TableCell>

        {/* Cost */}
        <TableCell className="hidden md:table-cell">
          <div className="font-mono text-sm privacy-sensitive">
            {s.cost_usd > 0 && <div>${s.cost_usd.toFixed(2)} USD</div>}
            {s.cost_ars > 0 && <div>${s.cost_ars.toFixed(2)} ARS</div>}
            {s.cost_usd === 0 && s.cost_ars === 0 && <span className="text-muted-foreground">—</span>}
          </div>
        </TableCell>

        {/* Monthly equiv */}
        <TableCell className="hidden lg:table-cell">
          {showMonthly && (
            <div className="text-xs text-muted-foreground font-mono privacy-sensitive">
              {monthlyCostUsd !== null && monthlyCostUsd > 0 && (
                <div>~${monthlyCostUsd.toFixed(2)}/mo USD</div>
              )}
              {monthlyCostArs !== null && monthlyCostArs > 0 && (
                <div>~${monthlyCostArs.toFixed(2)}/mo ARS</div>
              )}
            </div>
          )}
        </TableCell>

        {/* Renewal date */}
        <TableCell className="hidden sm:table-cell">
          {renewalValue ? (
            <span className={cn("text-sm", isRenewalSoon && "font-medium text-primary")}>
              {formatDateOnlyCompactAR(normalizeDateOnly(renewalValue))}
              {days !== null && (
                <span className="ml-1 text-xs text-muted-foreground">({days}d)</span>
              )}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>

        {/* Actions */}
        <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Acciones de la suscripción">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <SubscriptionForm
                subscription={s}
                categories={categories}
                isAdmin={isAdmin}
                trigger={
                  <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                    <Edit className="mr-2 h-4 w-4" />
                    Editar
                  </DropdownMenuItem>
                }
              />
              <DropdownMenuItem onClick={() => onToggleActive(s.id, s.status !== "inactivo")}>
                <ToggleLeft className="mr-2 h-4 w-4" />
                {s.status !== "inactivo" ? "Desactivar" : "Activar"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                disabled={deletingId === s.id}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
    </>
  )
}

interface SubscriptionDetailsModalProps {
  subscription: Subscription | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SubscriptionDetailsModal({ subscription, open, onOpenChange }: SubscriptionDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!subscription) return null

  const formatCurrency = (usd: number, ars: number) => {
    const parts: string[] = []
    if (usd > 0) parts.push(`$${usd.toFixed(2)} USD`)
    if (ars > 0) parts.push(`$${ars.toFixed(2)} ARS`)
    return parts.length > 0 ? parts.join(" / ") : "-"
  }

  const renewalValue = subscription.renewal_at || subscription.renewal_date
  const trialValue = subscription.trial_end_at || subscription.trial_end_date

  const getDaysUntil = (value: string | null | undefined) => {
    if (!value) return null
    if (value.includes("T")) return daysUntilDateTime(value)
    return daysUntilDateOnly(normalizeDateOnly(value))
  }

  const daysUntilRenewal = getDaysUntil(renewalValue)
  const daysUntilTrial = getDaysUntil(trialValue)
  const isRenewalSoon = daysUntilRenewal !== null && daysUntilRenewal <= 7
  const isTrialEnding = daysUntilTrial !== null && daysUntilTrial <= 3

  const periodLabel = PERIOD_LABELS[subscription.period] ?? subscription.period
  const showMonthly = subscription.period !== "monthly" && subscription.period !== "free"
  const monthlyCostUsd = subscription.cost_usd > 0 ? toMonthlyCost(subscription.cost_usd, subscription.period) : null
  const monthlyCostArs = subscription.cost_ars > 0 ? toMonthlyCost(subscription.cost_ars, subscription.period) : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-display text-lg">{subscription.service_name}</DialogTitle>
          <DialogDescription>Resumen de costos, estado, renovación y metadatos de la suscripción.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Status + Category */}
          <div className="flex flex-wrap gap-2">
            <Badge className={cn("text-xs", getSubscriptionStatusStyle(subscription.status))}>
              {STATUS_LABELS[subscription.status] ?? subscription.status}
            </Badge>
            {subscription.status === "en_prueba" && daysUntilTrial !== null && (
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  isTrialEnding
                    ? "border-destructive bg-destructive text-destructive-foreground"
                    : "",
                )}
              >
                Prueba · {daysUntilTrial}d
              </Badge>
            )}
            {subscription.is_shared && (
              <Badge variant="outline">
                Compartida
              </Badge>
            )}
            {subscription.category && (
              <Badge variant="outline" className="privacy-sensitive">
                {subscription.category}
              </Badge>
            )}
          </div>

          {/* Cost */}
          <div className="border-t pt-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Costo</p>
            <div className="flex items-baseline justify-between">
              <span className="privacy-sensitive font-mono text-xl font-bold">
                {formatCurrency(subscription.cost_usd, subscription.cost_ars)}
              </span>
              <span className="text-sm text-muted-foreground">{periodLabel}</span>
            </div>
            {showMonthly && (
              <div className="mt-1 text-xs text-muted-foreground font-mono privacy-sensitive">
                {monthlyCostUsd !== null && monthlyCostUsd > 0 && (
                  <span>~${monthlyCostUsd.toFixed(2)}/mo USD</span>
                )}
                {monthlyCostArs !== null && monthlyCostArs > 0 && (
                  <span className="ml-2">~${monthlyCostArs.toFixed(2)}/mo ARS</span>
                )}
              </div>
            )}
          </div>

          {/* Details grid */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Detalles</p>
            <div className="space-y-2 text-sm">
              {subscription.payment_method && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Método de pago</span>
                  <span className="privacy-sensitive font-mono">{subscription.payment_method}</span>
                </div>
              )}
              {renewalValue && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Renovación</span>
                  <span className={cn("privacy-sensitive", isRenewalSoon && "font-semibold text-primary")}>
                    {formatDateTimeInTZ(renewalValue, timezone, { timeFormat })}
                    {daysUntilRenewal !== null && (
                      <span className="ml-1 text-xs text-muted-foreground">({daysUntilRenewal}d)</span>
                    )}
                  </span>
                </div>
              )}
              {subscription.status === "en_prueba" && trialValue && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Fin de prueba</span>
                  <span className={cn("privacy-sensitive", isTrialEnding && "font-semibold text-destructive")}>
                    {formatDateTimeInTZ(trialValue, timezone, { timeFormat })}
                    {daysUntilTrial !== null && (
                      <span className="ml-1 text-xs text-muted-foreground">({daysUntilTrial}d)</span>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Description */}
          {subscription.description && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Descripción</p>
              <p className="privacy-sensitive text-sm text-muted-foreground">{subscription.description}</p>
            </div>
          )}

          {/* System metadata */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Creado:</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">{formatDateTimeInTZ(subscription.created_at, timezone, { timeFormat })}</span>
                  {subscription.creator && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(subscription.creator.avatar_color) as CSSProperties}
                    >
                      {subscription.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Última modificación:</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">{formatDateTimeInTZ(subscription.updated_at, timezone, { timeFormat })}</span>
                  {subscription.updater && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(subscription.updater.avatar_color) as CSSProperties}
                    >
                      {subscription.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="privacy-sensitive flex justify-between font-mono text-[10px] break-all">
                <span className="mr-2">ID:</span>
                <span>{subscription.id}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
