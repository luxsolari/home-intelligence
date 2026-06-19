"use client"

import { useState, useMemo } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AmountInput } from "@/components/ui/amount-input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Plus, Loader2, RefreshCw } from "lucide-react"
import { createAsset, updateAsset } from "@/lib/actions/assets"
import { logClientError } from "@/lib/server-error-utils"
import type { Asset, Account, CryptoPrice } from "@/lib/types"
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
  defaultAccountId?: string
  cryptoPrices?: CryptoPrice[]
}

export function AssetForm({
  asset,
  trigger,
  investmentAccounts = [],
  defaultAccountId,
  cryptoPrices = [],
}: AssetFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [assetType, setAssetType] = useState<string>(asset?.asset_type ?? "")
  const [selectedTicker, setSelectedTicker] = useState<string>(asset?.ticker ?? "")
  const [quantity, setQuantity] = useState<string>(asset?.quantity != null ? String(asset.quantity) : "")

  const selectableAccounts = investmentAccounts.filter(
    (account) => account.is_active || account.id === asset?.account_id,
  )

  const priceMap = useMemo(() => {
    const m = new Map<string, CryptoPrice>()
    for (const p of cryptoPrices) m.set(p.symbol.toUpperCase(), p)
    return m
  }, [cryptoPrices])

  const currentPrice = selectedTicker ? priceMap.get(selectedTicker.toUpperCase()) : null
  const qty = parseFloat(quantity) || 0
  const computedUsd = currentPrice && qty > 0 ? qty * currentPrice.price_usd : null
  const computedArs = currentPrice && qty > 0 ? qty * currentPrice.price_ars : null
  const hasAutoPrice = computedUsd !== null && computedArs !== null

  const isCrypto = assetType === "crypto"

  function handleOpen(next: boolean) {
    if (next) {
      setAssetType(asset?.asset_type ?? "")
      setSelectedTicker(asset?.ticker ?? "")
      setQuantity(asset?.quantity != null ? String(asset.quantity) : "")
    }
    setOpen(next)
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsSubmitting(true)

    const formData = new FormData(e.currentTarget)
    const rawAccountId = formData.get("account_id") as string | null
    const accountId = rawAccountId === "none" ? null : rawAccountId
    const rawAssetType = formData.get("asset_type") as string | null
    const resolvedAssetType = rawAssetType as "crypto" | "stocks" | "savings" | "other" | null

    const ticker = isCrypto && selectedTicker ? selectedTicker.toUpperCase() : null
    const quantityVal = isCrypto && quantity ? parseFloat(quantity) : null

    const data = {
      name: formData.get("name") as string,
      amount_usd: hasAutoPrice ? computedUsd! : parseFloat(formData.get("amount_usd") as string) || 0,
      amount_ars: hasAutoPrice ? computedArs! : parseFloat(formData.get("amount_ars") as string) || 0,
      asset_type: resolvedAssetType || null,
      platform: (formData.get("platform") as string) || null,
      notes: (formData.get("notes") as string) || null,
      account_id: accountId || null,
      ticker,
      quantity: quantityVal,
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
    <Dialog open={open} onOpenChange={handleOpen}>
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

          <div className="space-y-2">
            <Label htmlFor="asset_type" className="block mb-1">Tipo</Label>
            <Select
              name="asset_type"
              value={assetType}
              onValueChange={(v) => {
                setAssetType(v)
                if (v !== "crypto") {
                  setSelectedTicker("")
                  setQuantity("")
                }
              }}
            >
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

          {/* Crypto: ticker + quantity → auto-calculated amounts */}
          {isCrypto && cryptoPrices.length > 0 && (
            <div className="space-y-3 rounded-md border p-3">
              <div className="space-y-2">
                <Label className="block mb-1">Moneda</Label>
                <Select
                  value={selectedTicker}
                  onValueChange={setSelectedTicker}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar moneda" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Sin precio automático</SelectItem>
                    {cryptoPrices.map((p) => (
                      <SelectItem key={p.symbol} value={p.symbol.toUpperCase()}>
                        {p.symbol.toUpperCase()} — {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedTicker && (
                <div className="space-y-2">
                  <Label htmlFor="quantity" className="block mb-1">Cantidad</Label>
                  <Input
                    id="quantity"
                    name="quantity"
                    type="number"
                    step="any"
                    min="0"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="0.00"
                    className="max-w-full"
                  />
                </div>
              )}

              {hasAutoPrice && currentPrice && (
                <div className="rounded-md bg-muted/50 p-2 text-xs space-y-1">
                  <div className="flex items-center gap-1 text-muted-foreground">
                    <RefreshCw className="h-3 w-3" />
                    <span>Valor calculado automáticamente</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono">
                    <span className="text-muted-foreground">USD</span>
                    <span className="privacy-sensitive text-right">${computedUsd!.toFixed(2)}</span>
                    <span className="text-muted-foreground">ARS</span>
                    <span className="privacy-sensitive text-right">${computedArs!.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</span>
                    <span className="text-muted-foreground col-span-2 text-[10px] pt-0.5">
                      Precio: US${currentPrice.price_usd.toLocaleString("es-AR", { minimumFractionDigits: 2 })} por {currentPrice.symbol}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Manual amount inputs — shown when no auto-price */}
          {!hasAutoPrice && (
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
          )}

          {selectableAccounts.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="account_id" className="block mb-1">Cuenta de inversión</Label>
              <Select name="account_id" defaultValue={asset?.account_id || defaultAccountId || "none"}>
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
