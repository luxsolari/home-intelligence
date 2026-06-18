"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AmountInput } from "@/components/ui/amount-input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Plus, Loader2 } from "lucide-react"
import { createAsset, updateAsset } from "@/lib/actions/assets"
import { logClientError } from "@/lib/server-error-utils"
import type { Asset, Account } from "@/lib/types"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"

export const ASSET_TYPE_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

interface AssetFormProps {
  asset?: Asset
  trigger?: React.ReactNode
  investmentAccounts?: Account[]
}

export function AssetForm({ asset, trigger, investmentAccounts = [] }: AssetFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const selectableAccounts = investmentAccounts.filter(
    (account) => account.is_active || account.id === asset?.account_id,
  )

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsSubmitting(true)

    const formData = new FormData(e.currentTarget)
    const rawAccountId = formData.get("account_id") as string | null
    const accountId = rawAccountId === "none" ? null : rawAccountId
    const assetType = formData.get("asset_type") as "crypto" | "stocks" | "savings" | "other" | null
    const data = {
      name: formData.get("name") as string,
      amount_usd: parseFloat(formData.get("amount_usd") as string) || 0,
      amount_ars: parseFloat(formData.get("amount_ars") as string) || 0,
      asset_type: assetType || null,
      platform: (formData.get("platform") as string) || null,
      notes: (formData.get("notes") as string) || null,
      account_id: accountId || null,
    }

    try {
      const result = asset ? await updateAsset(asset.id, data) : await createAsset(data)

      if (result.success) {
        setOpen(false)
        router.refresh()
        toast({
          title: asset ? "Activo actualizado" : "Activo creado",
          description: asset ? "El activo se actualizó correctamente" : "El activo se creó correctamente",
        })
      } else {
        toast({
          title: "Error",
          description: result.error,
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error submitting asset:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Nuevo Activo
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{asset ? "Editar Activo" : "Nuevo Activo"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name" className="block mb-1">Nombre</Label>
            <Input id="name" name="name" defaultValue={asset?.name} placeholder="Activos en Binance" required className="max-w-full" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="amount_usd" className="block mb-1">Monto USD</Label>
              <AmountInput
                id="amount_usd"
                name="amount_usd"
                defaultValue={asset?.amount_usd}
                placeholder="0.00"
                className="max-w-full"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="amount_ars" className="block mb-1">Monto ARS</Label>
              <AmountInput
                id="amount_ars"
                name="amount_ars"
                defaultValue={asset?.amount_ars}
                placeholder="0.00"
                className="max-w-full"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="asset_type" className="block mb-1">Tipo</Label>
            <Select name="asset_type" defaultValue={asset?.asset_type || ""}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="crypto">Crypto</SelectItem>
                <SelectItem value="stocks">Acciones</SelectItem>
                <SelectItem value="savings">Ahorros</SelectItem>
                <SelectItem value="other">Otro</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {selectableAccounts.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="account_id" className="block mb-1">Cuenta de inversión</Label>
              <Select name="account_id" defaultValue={asset?.account_id || "none"}>
                <SelectTrigger>
                  <SelectValue placeholder="Sin cuenta asociada" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin cuenta asociada</SelectItem>
                  {selectableAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      <span className="flex items-center gap-2">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: acc.color }}
                        />
                        {acc.name}{!acc.is_active ? " (inactiva)" : ""}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="platform" className="block mb-1">Plataforma</Label>
            <Input id="platform" name="platform" defaultValue={asset?.platform || ""} placeholder="Binance, IOL, etc." className="max-w-full" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes" className="block mb-1">Notas</Label>
            <Textarea id="notes" name="notes" defaultValue={asset?.notes || ""} placeholder="Notas adicionales..." className="max-w-full" />
          </div>

          <div className="flex gap-3">
            <Button type="submit" disabled={isSubmitting} className="flex-1">
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {asset ? "Actualizar" : "Crear"} Activo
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
