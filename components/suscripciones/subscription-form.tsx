"use client"

import type React from "react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { createSubscription, updateSubscription } from "@/lib/actions/subscriptions"
import { normalizeDateOnly } from "@/lib/date-utils"
import { logClientError } from "@/lib/server-error-utils"
import type { Subscription } from "@/lib/types"
import { Plus, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"

interface SubscriptionFormProps {
  subscription?: Subscription
  trigger?: React.ReactNode
}

export function SubscriptionForm({ subscription, trigger }: SubscriptionFormProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [isActive, setIsActive] = useState(subscription?.is_active ?? true)
  const [isTrial, setIsTrial] = useState(subscription?.is_trial ?? false)

  const renewalDateDefault = normalizeDateOnly(subscription?.renewal_date || subscription?.renewal_at || "")
  const trialDateDefault = normalizeDateOnly(subscription?.trial_end_date || subscription?.trial_end_at || "")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)

    const formData = new FormData(e.currentTarget)
    formData.set("is_active", isActive.toString())
    formData.set("is_trial", isTrial.toString())

    try {
      const result = subscription
        ? await updateSubscription(subscription.id, formData)
        : await createSubscription(formData)

      if (result.success) {
        setOpen(false)
        router.refresh()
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
        <DialogHeader>
          <DialogTitle>{subscription ? "Editar Suscripción" : "Nueva Suscripción"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="service_name">Servicio *</Label>
              <Input
                id="service_name"
                name="service_name"
                defaultValue={subscription?.service_name}
                placeholder="Netflix, Spotify, etc."
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="category">Categoría</Label>
              <Select name="category" defaultValue={subscription?.category || ""}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar categoría" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="streaming">Streaming</SelectItem>
                  <SelectItem value="storage">Storage / AI</SelectItem>
                  <SelectItem value="programming">Programación</SelectItem>
                  <SelectItem value="productivity">Productividad</SelectItem>
                  <SelectItem value="photos">Fotos</SelectItem>
                  <SelectItem value="other">Otro</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="period">Periodicidad</Label>
              <Select name="period" defaultValue={subscription?.period || "monthly"}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Mensual</SelectItem>
                  <SelectItem value="annual">Anual</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cost_usd">Costo USD</Label>
              <Input
                id="cost_usd"
                name="cost_usd"
                type="number"
                step="0.01"
                defaultValue={subscription?.cost_usd}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cost_ars">Costo ARS</Label>
              <Input
                id="cost_ars"
                name="cost_ars"
                type="number"
                step="0.01"
                defaultValue={subscription?.cost_ars}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="payment_method">Método de Pago</Label>
              <Input
                id="payment_method"
                name="payment_method"
                defaultValue={subscription?.payment_method || ""}
                placeholder="VISA-0944, AMEX-2007, etc."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="renewal_date">Fecha de Renovación</Label>
              <Input
                id="renewal_date"
                name="renewal_date"
                type="date"
                defaultValue={renewalDateDefault}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="description">Descripción</Label>
              <Textarea
                id="description"
                name="description"
                defaultValue={subscription?.description || ""}
                placeholder="Notas adicionales..."
                rows={3}
              />
            </div>

            <div className="flex items-center justify-between space-x-2">
              <Label htmlFor="is_active">Activa</Label>
              <Switch id="is_active" checked={isActive} onCheckedChange={setIsActive} />
            </div>

            <div className="flex items-center justify-between space-x-2">
              <Label htmlFor="is_trial">En Prueba</Label>
              <Switch id="is_trial" checked={isTrial} onCheckedChange={setIsTrial} />
            </div>

            {isTrial && (
              <>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="trial_end_date">Fin de Prueba</Label>
                  <Input
                    id="trial_end_date"
                    name="trial_end_date"
                    type="date"
                    defaultValue={trialDateDefault}
                  />
                </div>

              </>
            )}
          </div>

          <div className="flex gap-3">
            <Button type="submit" disabled={loading} className="flex-1">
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
