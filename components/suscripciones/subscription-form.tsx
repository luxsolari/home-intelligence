"use client"

import type React from "react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AmountInput } from "@/components/ui/amount-input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { createSubscription, updateSubscription, addSubscriptionCategory, deleteSubscriptionCategory } from "@/lib/actions/subscriptions"
import { normalizeDateOnly } from "@/lib/date-utils"
import { logClientError } from "@/lib/server-error-utils"
import type { Subscription, SubscriptionCategory, SubscriptionStatus } from "@/lib/types"
import { Check, ChevronsUpDown, Plus, Loader2, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

export const PERIOD_LABELS: Record<string, string> = {
  monthly:   "Mensual",
  bimestral: "Bimestral",
  quarterly: "Trimestral",
  biannual:  "Semestral",
  annual:    "Anual",
  bi_anual:  "Bi-Anual",
  free:      "Gratis",
  // weekly no se muestra en el select pero se mantiene para compatibilidad
  weekly:    "Semanal",
}

// Períodos disponibles en el formulario (excluye weekly)
const PERIOD_SELECT_OPTIONS = ["monthly", "bimestral", "quarterly", "biannual", "annual", "bi_anual", "free"] as const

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
  const { toast } = useToast()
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
