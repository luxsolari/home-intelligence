"use client"

import type React from "react"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, Check, ChevronsUpDown, Info, Loader2, Plus, PowerOff, RefreshCw, Trash2, X } from "lucide-react"
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { AmountInput } from "@/components/financial/money-inputs"
import { Button, LoadingOverlay, Label, Input, Textarea } from "@/components/ui/form-basics"
import { Switch, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/floating"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Badge, Card } from "@/components/ui/display"
import {
  addSubscriptionCategory,
  createSubscription,
  deleteSubscriptionCategory,
  renewSubscription,
  updateSubscription,
  updateSubscriptionStatus,
} from "@/features/subscriptions/actions"
import { daysUntilDateOnly, daysUntilDateTime, normalizeDateOnly, type ProjectionPoint } from "@/lib/date-utils"
import { logClientError, cn } from "@/lib/utils"
import { toast } from "@/lib/toast"
import type { Subscription, SubscriptionCategory, SubscriptionStatus } from "@/lib/types"

export const PERIOD_LABELS: Record<string, string> = {
  monthly:   "Mensual",
  bimestral: "Bimestral",
  quarterly: "Trimestral",
  biannual:  "Semestral",
  annual:    "Anual",
  bi_anual:  "Bi-Anual",
  free:      "Gratis",
  weekly:    "Semanal",
}

const PERIOD_SELECT_OPTIONS = ["weekly", "monthly", "bimestral", "quarterly", "biannual", "annual", "bi_anual", "free"] as const

export const STATUS_LABELS: Record<string, string> = {
  activo:           "Activo",
  cancelado_pagado: "Cancelado, pagado",
  inactivo:         "Inactivo",
  en_prueba:        "En prueba",
  gratis:           "Gratis",
  exploracion:      "Exploración",
}

const STATUS_OPTIONS = ["activo", "cancelado_pagado", "inactivo", "en_prueba", "gratis", "exploracion"] as const

interface SubscriptionFormProps {
  subscription?: Subscription
  trigger?: React.ReactNode
  categories: SubscriptionCategory[]
  isAdmin?: boolean
}

export function SubscriptionForm({ subscription, trigger, categories, isAdmin = false }: SubscriptionFormProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<SubscriptionStatus>(subscription?.status ?? "activo")
  const [isShared, setIsShared] = useState(subscription?.is_shared ?? false)

  // Period state (supports custom free-text)
  const knownPeriods = PERIOD_SELECT_OPTIONS as unknown as string[]
  const initialPeriod = subscription?.period ?? "monthly"
  const [selectedPeriod, setSelectedPeriod] = useState(
    knownPeriods.includes(initialPeriod) ? initialPeriod : "__custom__"
  )
  const [customPeriodText, setCustomPeriodText] = useState(
    knownPeriods.includes(initialPeriod) ? "" : initialPeriod
  )

  // Category combobox state
  const [categoryPopoverOpen, setCategoryPopoverOpen] = useState(false)
  const [categorySearch, setCategorySearch] = useState("")
  const [localCategories, setLocalCategories] = useState<SubscriptionCategory[]>(categories)
  const [selectedCategory, setSelectedCategory] = useState(subscription?.category ?? "")
  const [addingCategory, setAddingCategory] = useState(false)
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null)

  const filteredCategories = localCategories.filter((c) =>
    c.name.toLowerCase().includes(categorySearch.toLowerCase()),
  )
  const canAddNew =
    categorySearch.trim().length > 0 &&
    !localCategories.find((c) => c.name.toLowerCase() === categorySearch.trim().toLowerCase())

  const handleAddCategory = async () => {
    const name = categorySearch.trim()
    if (!name) return
    setAddingCategory(true)
    try {
      const result = await addSubscriptionCategory(name)
      if (result.success && result.category) {
        setLocalCategories((prev) =>
          [...prev, result.category!].sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name)),
        )
        setSelectedCategory(result.category.name)
        setCategorySearch("")
        setCategoryPopoverOpen(false)
      } else {
        toast({ title: "Error al agregar categoría", description: result.error, variant: "destructive" })
      }
    } finally {
      setAddingCategory(false)
    }
  }

  const handleDeleteCategory = async (cat: SubscriptionCategory, e: React.MouseEvent) => {
    e.stopPropagation()
    setDeletingCategoryId(cat.id)
    try {
      const result = await deleteSubscriptionCategory(cat.id)
      if (result.success) {
        setLocalCategories((prev) => prev.filter((c) => c.id !== cat.id))
        if (selectedCategory === cat.name) setSelectedCategory("")
      } else {
        toast({ title: "Error al eliminar categoría", description: result.error, variant: "destructive" })
      }
    } finally {
      setDeletingCategoryId(null)
    }
  }

  const renewalDateDefault = normalizeDateOnly(subscription?.renewal_date || subscription?.renewal_at || "")
  const trialDateDefault = normalizeDateOnly(subscription?.trial_end_date || subscription?.trial_end_at || "")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)

    const formData = new FormData(e.currentTarget)
    formData.set("status", status)
    formData.set("is_shared", isShared.toString())
    formData.set("category", selectedCategory)

    try {
      const result = subscription
        ? await updateSubscription(subscription.id, formData)
        : await createSubscription(formData)

      if (result.success && !("pending" in result && result.pending)) {
        setOpen(false)
        router.refresh()
      } else if ("pending" in result && result.pending) {
        toast({ title: "Solicitud enviada", description: "Tu pedido de edición fue enviado al administrador para aprobación" })
        setOpen(false)
      } else {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error submitting subscription:", error)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Nueva Suscripción
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <LoadingOverlay active={loading} label={subscription ? "Guardando…" : "Creando…"} />
        <DialogHeader>
          <DialogTitle>{subscription ? "Editar Suscripción" : "Nueva Suscripción"}</DialogTitle>
          <DialogDescription>
            {subscription
              ? "Actualizá los datos, el costo y la renovación de la suscripción."
              : "Registrá el servicio, su costo y la próxima fecha de renovación."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="service_name" className="block mb-1">Servicio *</Label>
              <Input
                id="service_name"
                name="service_name"
                defaultValue={subscription?.service_name}
                placeholder="Netflix, Spotify, etc."
                required
                className="max-w-full"
              />
            </div>

            {/* Category combobox */}
            <div className="space-y-2">
              <Label className="block mb-1">Categoría</Label>
              {/* Hidden input so FormData picks up the value */}
              <input type="hidden" name="category" value={selectedCategory} />
              <Popover open={categoryPopoverOpen} onOpenChange={setCategoryPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={categoryPopoverOpen}
                    className="w-full justify-between font-normal"
                  >
                    <span className={cn(!selectedCategory && "text-muted-foreground")}>
                      {selectedCategory || "Seleccionar categoría"}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command>
                    <CommandInput
                      placeholder="Buscar o escribir nueva..."
                      value={categorySearch}
                      onValueChange={setCategorySearch}
                    />
                    <CommandList>
                      <CommandEmpty>
                        {canAddNew ? (
                          <span className="text-muted-foreground text-sm px-2">Sin resultados</span>
                        ) : (
                          <span className="text-muted-foreground text-sm px-2">Sin categorías</span>
                        )}
                      </CommandEmpty>
                      <CommandGroup>
                        {filteredCategories.map((cat) => (
                          <CommandItem
                            key={cat.id}
                            value={cat.name}
                            onSelect={() => {
                              setSelectedCategory(cat.name)
                              setCategorySearch("")
                              setCategoryPopoverOpen(false)
                            }}
                            className="flex items-center justify-between pr-1"
                          >
                            <div className="flex items-center gap-2">
                              <Check className={cn("h-4 w-4", selectedCategory === cat.name ? "opacity-100" : "opacity-0")} />
                              {cat.name}
                            </div>
                            {isAdmin && (
                              <Button unstyled size="icon-sm" pending={deletingCategoryId === cat.id}
                                type="button"
                                onClick={(e) => handleDeleteCategory(cat, e)}
                                disabled={deletingCategoryId === cat.id}
                                className="ml-2 p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                              >
                                {deletingCategoryId === cat.id
                                  ? <Loader2 className="h-3 w-3 animate-spin" />
                                  : <Trash2 className="h-3 w-3" />
                                }
                              </Button>
                            )}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                      {isAdmin && canAddNew && (
                        <>
                          <CommandSeparator />
                          <CommandGroup>
                            <CommandItem
                              onSelect={handleAddCategory}
                              disabled={addingCategory}
                              className="text-primary"
                            >
                              {addingCategory
                                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                : <Plus className="mr-2 h-4 w-4" />
                              }
                              Agregar &ldquo;{categorySearch.trim()}&rdquo;
                            </CommandItem>
                          </CommandGroup>
                        </>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label htmlFor="period" className="block mb-1">Periodicidad</Label>
              <input type="hidden" name="period" value={selectedPeriod === "__custom__" ? customPeriodText : selectedPeriod} />
              <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PERIOD_SELECT_OPTIONS.map((value) => (
                    <SelectItem key={value} value={value}>{PERIOD_LABELS[value]}</SelectItem>
                  ))}
                  <SelectItem value="__custom__">Personalizado...</SelectItem>
                </SelectContent>
              </Select>
              {selectedPeriod === "__custom__" && (
                <Input
                  placeholder="ej. bimestral, cada 45 días..."
                  value={customPeriodText}
                  onChange={(e) => setCustomPeriodText(e.target.value)}
                  autoFocus
                  className="max-w-full"
                />
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="cost_usd" className="block mb-1">Costo USD</Label>
              <AmountInput
                id="cost_usd"
                name="cost_usd"
                defaultValue={subscription?.cost_usd}
                placeholder="0.00"
                className="max-w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cost_ars" className="block mb-1">Costo ARS</Label>
              <AmountInput
                id="cost_ars"
                name="cost_ars"
                defaultValue={subscription?.cost_ars}
                placeholder="0.00"
                className="max-w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="payment_method" className="block mb-1">Método de Pago</Label>
              <Input
                id="payment_method"
                name="payment_method"
                defaultValue={subscription?.payment_method || ""}
                placeholder="VISA-0944, AMEX-2007, etc."
                className="max-w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="renewal_date" className="block mb-1">Fecha de Renovación</Label>
              <Input
                id="renewal_date"
                name="renewal_date"
                type="date"
                defaultValue={renewalDateDefault}
                className="max-w-full"
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="description" className="block mb-1">Descripción</Label>
              <Textarea
                id="description"
                name="description"
                defaultValue={subscription?.description || ""}
                placeholder="Notas adicionales..."
                rows={3}
                className="max-w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="status" className="block mb-1">Estado</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as SubscriptionStatus)}>
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((value) => (
                    <SelectItem key={value} value={value}>{STATUS_LABELS[value]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between space-x-2">
              <div>
                <Label htmlFor="is_shared">Compartida</Label>
                <p className="text-xs text-muted-foreground">Visible para todos los miembros</p>
              </div>
              <Switch id="is_shared" checked={isShared} onCheckedChange={setIsShared} />
            </div>

            {status === "en_prueba" && (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="trial_end_date" className="block mb-1">Fin de Prueba</Label>
                <Input
                  id="trial_end_date"
                  name="trial_end_date"
                  type="date"
                  defaultValue={trialDateDefault}
                  className="max-w-full"
                />
              </div>
            )}
          </div>

          <div className="flex gap-3">
            <Button pending={loading} type="submit" disabled={loading} className="flex-1">
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {subscription ? "Actualizar" : "Crear"} Suscripción
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// Twelve-month cost view
interface SubscriptionProjectionChartProps {
  data: ProjectionPoint[]
  baseMonthlyCost: number
  unprojectedCount: number
}

export function SubscriptionProjectionChart({ data, baseMonthlyCost, unprojectedCount }: SubscriptionProjectionChartProps) {
  const hasData = data.some((d) => d.total > 0)

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Proyección de costos</p>
          <p className="text-xs text-muted-foreground">Próximos 12 meses · USD</p>
        </div>
        {unprojectedCount > 0 && (
          <div className="flex items-center gap-1.5 bg-muted px-2 py-1">
            <Info className="h-3 w-3 shrink-0 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              {unprojectedCount} {unprojectedCount === 1 ? "suscripción" : "suscripciones"} sin fecha de renovación no{" "}
              {unprojectedCount === 1 ? "incluida" : "incluidas"}
            </p>
          </div>
        )}
      </div>

      {!hasData ? (
        <p className="py-8 text-center text-xs text-muted-foreground">Sin suscripciones activas para proyectar.</p>
      ) : (
        <div className="privacy-sensitive h-[160px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barSize={18}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              />
              <YAxis hide domain={[0, "auto"]} />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const d = payload[0].payload as ProjectionPoint
                  return (
                    <div className="border border-foreground bg-background px-2.5 py-1.5 text-xs">
                      <p className="mb-1 font-medium capitalize">{label}</p>
                      <p className="privacy-sensitive font-mono font-medium">${d.total.toFixed(2)} USD</p>
                      {d.spike > 0 && (
                        <p className="privacy-sensitive text-muted-foreground">
                          incl. ${d.spike.toFixed(2)} en renovaciones
                        </p>
                      )}
                    </div>
                  )
                }}
              />
              {baseMonthlyCost > 0 && (
                <ReferenceLine
                  y={baseMonthlyCost}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 3"
                  strokeWidth={1}
                  strokeOpacity={0.6}
                />
              )}
              <Bar dataKey="base" stackId="cost" fill="var(--foreground)" fillOpacity={0.85} radius={0} isAnimationActive={false} />
              <Bar dataKey="spike" stackId="cost" fill="var(--highlight)" radius={0} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasData && (
        <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 bg-foreground opacity-85" />
            mensual
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 bg-highlight" />
            renovaciones
          </span>
        </div>
      )}
    </Card>
  )
}

// Renewal alerts and actions
const SESSION_KEY = "renewal_banner_dismissed"

interface RenewalAlertBannerProps {
  subscriptions: Subscription[]
  alertDays: number
}

interface AlertEntry {
  id: string
  name: string
  days: number
  isOverdue: boolean
}

export function RenewalAlertBanner({ subscriptions, alertDays }: RenewalAlertBannerProps) {
  // null = not yet mounted (SSR guard); false/true = actual dismissed state
  const [dismissed, setDismissed] = useState<boolean | null>(null)

  useEffect(() => {
    // Initializing from sessionStorage (external store) — legitimate setState in effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(
      typeof sessionStorage !== "undefined"
        ? sessionStorage.getItem(SESSION_KEY) === "1"
        : false,
    )
  }, [])

  const handleDismiss = () => {
    sessionStorage.setItem(SESSION_KEY, "1")
    setDismissed(true)
  }

  if (dismissed === null || dismissed) return null

  // Solo considera suscripciones activas o en prueba
  const alertable = subscriptions.filter(
    (s) => s.status === "activo" || s.status === "en_prueba",
  )

  const entries: AlertEntry[] = []

  for (const s of alertable) {
    const renewalValue = s.renewal_at || s.renewal_date
    if (!renewalValue) continue

    const days = renewalValue.includes("T")
      ? daysUntilDateTime(renewalValue)
      : daysUntilDateOnly(normalizeDateOnly(renewalValue))

    if (days === null) continue

    if (days <= 0 || days <= alertDays) {
      entries.push({
        id: s.id,
        name: s.service_name,
        days,
        isOverdue: days <= 0,
      })
    }
  }

  if (entries.length === 0) return null

  const hasOverdue = entries.some((e) => e.isOverdue)

  return (
    <div
      className={`relative flex flex-col gap-2 border p-4 md:flex-row md:items-center ${
        hasOverdue
          ? "border-l-4 border-l-destructive bg-destructive/10"
          : "border-l-4 border-l-primary/60 bg-primary/5"
      }`}
    >
      <Bell className={`mt-0.5 h-4 w-4 shrink-0 ${hasOverdue ? "text-expense" : "text-primary"}`} />
      <div className="flex-1 space-y-1 min-w-0">
        <p className={`break-words text-sm font-medium ${hasOverdue ? "text-foreground" : "text-foreground"}`}>
          {hasOverdue ? "Renovaciones vencidas" : "Renovaciones próximas"}
        </p>
        <ul className="space-y-0.5">
          {entries.map((e) => (
            <li key={e.id} className="text-xs text-muted-foreground break-words">
              <span className="font-medium privacy-sensitive">{e.name}</span>
              {e.isOverdue
                ? ` — vencida hace ${Math.abs(e.days)} ${Math.abs(e.days) === 1 ? "día" : "días"}`
                : ` — vence en ${e.days} ${e.days === 1 ? "día" : "días"}`}
            </li>
          ))}
        </ul>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0 opacity-60 hover:opacity-100"
        onClick={handleDismiss}
        aria-label="Cerrar alerta"
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  )
}

interface PendingRenewalsSectionProps {
  overdueSubscriptions: Subscription[]
}

export function PendingRenewalsSection({ overdueSubscriptions }: PendingRenewalsSectionProps) {
  const router = useRouter()
  const [loadingId, setLoadingId] = useState<string | null>(null)

  if (overdueSubscriptions.length === 0) return null

  const handleRenew = async (id: string, name: string) => {
    setLoadingId(`renew-${id}`)
    try {
      const result = await renewSubscription(id)
      if (result.success) {
        toast({ title: `${name} renovada`, description: "La fecha de renovación fue actualizada" })
        router.refresh()
      } else {
        toast({ title: "Error al renovar", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error renewing subscription:", error)
    } finally {
      setLoadingId(null)
    }
  }

  const handleDeactivate = async (id: string, name: string) => {
    setLoadingId(`deactivate-${id}`)
    try {
      const result = await updateSubscriptionStatus(id, "inactivo")
      if (result.success) {
        toast({ title: `${name} desactivada`, description: "La suscripción fue marcada como inactiva" })
        router.refresh()
      } else {
        toast({ title: "Error al desactivar", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deactivating subscription:", error)
    } finally {
      setLoadingId(null)
    }
  }

  return (
    <div className="border border-primary/30 bg-primary/5 p-4">
      <p className="mb-3 text-sm font-semibold text-foreground">
        Renovaciones pendientes ({overdueSubscriptions.length})
      </p>
      <div className="space-y-2">
        {overdueSubscriptions.map((s) => {
          const isRenewing = loadingId === `renew-${s.id}`
          const isDeactivating = loadingId === `deactivate-${s.id}`
          const isLoading = isRenewing || isDeactivating
          const renewalValue = s.renewal_at || s.renewal_date

          // Calcular días vencidos desde el valor de renovación
          let daysOverdue = 0
          if (renewalValue) {
            const renewDate = new Date(renewalValue.includes("T") ? renewalValue : `${renewalValue}T00:00:00`)
            const now = new Date()
            daysOverdue = Math.floor((now.getTime() - renewDate.getTime()) / (1000 * 60 * 60 * 24))
          }

          return (
            <div
              key={s.id}
              className="flex flex-col gap-2 border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <span className="privacy-sensitive text-sm font-medium">{s.service_name}</span>
                <Badge variant="outline" className="text-xs">
                  {PERIOD_LABELS[s.period] ?? s.period}
                </Badge>
                {daysOverdue > 0 && (
                  <span className="text-xs text-primary">
                    Vence hace {daysOverdue}d
                  </span>
                )}
              </div>
              <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                <Button pending={isLoading}
                  size="sm"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => handleRenew(s.id, s.service_name)}
                  className="gap-1.5"
                >
                  {isRenewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  Renovar
                </Button>
                <Button pending={isLoading}
                  size="sm"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => handleDeactivate(s.id, s.service_name)}
                  className="gap-1.5 text-muted-foreground"
                >
                  {isDeactivating ? <Loader2 className="h-3 w-3 animate-spin" /> : <PowerOff className="h-3 w-3" />}
                  Desactivar
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
