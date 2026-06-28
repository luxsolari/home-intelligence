"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { MoreHorizontal, Loader2, TrendingDown, RefreshCw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
} from "@/components/ui/alert-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { sellAsset, revalueAsset, deleteAsset } from "@/lib/actions/investments"
import { QUANTITY_ASSET_TYPES, todayDateOnly } from "./constants"
import type { AssetView } from "@/lib/types"

export function AssetActions({ asset, isAdmin, isViewer }: { asset: AssetView; isAdmin: boolean; isViewer: boolean }) {
  const router = useRouter()
  const { toast } = useToast()
  const [sellOpen, setSellOpen] = useState(false)
  const [revalueOpen, setRevalueOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // Vender
  const [qtySold, setQtySold] = useState(asset.quantity != null ? String(asset.quantity) : "")
  const [proceedsCurrency, setProceedsCurrency] = useState<"ARS" | "USD">("USD")
  const [proceeds, setProceeds] = useState("")
  const [sellDate, setSellDate] = useState(todayDateOnly())

  // Revaluar
  const isStated = asset.type === "real_estate" || asset.type === "hard_asset"
  const [unitPriceCurrency, setUnitPriceCurrency] = useState<"ARS" | "USD">("ARS")
  const [unitPrice, setUnitPrice] = useState("")
  const [statedUsd, setStatedUsd] = useState(asset.stated_value_usd != null ? String(asset.stated_value_usd) : "")
  const [statedArs, setStatedArs] = useState(asset.stated_value_ars != null ? String(asset.stated_value_ars) : "")

  const hasQuantity = QUANTITY_ASSET_TYPES.includes(asset.type) && asset.quantity != null

  async function handleSell(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await sellAsset({
        assetId: asset.id,
        quantitySold: hasQuantity ? Number.parseFloat(qtySold) || 0 : null,
        proceedsCurrency,
        proceedsAmount: Number.parseFloat(proceeds) || 0,
        date: sellDate,
        notes: null,
      })
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      setSellOpen(false); router.refresh(); toast({ title: "Venta registrada" })
    } finally { setBusy(false) }
  }

  async function handleRevalue(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await revalueAsset({
        assetId: asset.id,
        currentUnitPriceArs: !isStated && unitPriceCurrency === "ARS" && unitPrice ? Number.parseFloat(unitPrice) : null,
        currentUnitPriceUsd: !isStated && unitPriceCurrency === "USD" && unitPrice ? Number.parseFloat(unitPrice) : null,
        statedValueArs: isStated && statedArs ? Number.parseFloat(statedArs) : null,
        statedValueUsd: isStated && statedUsd ? Number.parseFloat(statedUsd) : null,
      })
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      setRevalueOpen(false); router.refresh(); toast({ title: "Valuación actualizada" })
    } finally { setBusy(false) }
  }

  async function handleDelete() {
    setBusy(true)
    try {
      const result = await deleteAsset(asset.id)
      if (result.success && result.pending) { toast({ title: "Solicitud enviada", description: "Pendiente de aprobación." }) }
      else if (result.success) { toast({ title: "Activo eliminado" }) }
      else { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      router.refresh()
    } finally { setBusy(false) }
  }

  if (isViewer) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="icon" className="h-7 w-7">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuItem onSelect={() => setSellOpen(true)}>
            <TrendingDown className="mr-2 h-4 w-4" /> Vender
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setRevalueOpen(true)}>
            <RefreshCw className="mr-2 h-4 w-4" /> Revaluar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={(e) => e.preventDefault()}>
                <Trash2 className="mr-2 h-4 w-4" /> {isAdmin ? "Eliminar" : "Solicitar eliminación"}
              </DropdownMenuItem>
            </AlertDialogTrigger>
            <AlertDialogContent onClick={(e) => e.stopPropagation()}>
              <AlertDialogHeader>
                <AlertDialogTitle>{isAdmin ? "¿Eliminar activo?" : "¿Solicitar eliminación?"}</AlertDialogTitle>
                <AlertDialogDescription>
                  {isAdmin
                    ? `Se eliminará "${asset.name}" y sus movimientos asociados.`
                    : "Se enviará una solicitud de eliminación al administrador."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} disabled={busy} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                  {isAdmin ? "Eliminar" : "Enviar solicitud"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Vender */}
      <Dialog open={sellOpen} onOpenChange={setSellOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-serif">Vender {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleSell} className="space-y-4">
            {hasQuantity && (
              <div className="space-y-2">
                <Label className="text-xs">Cantidad a vender (de {asset.quantity})</Label>
                <Input type="number" step="0.00000001" min="0" value={qtySold} onChange={(e) => setQtySold(e.target.value)} required />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs">Moneda recibida</Label>
                <Select value={proceedsCurrency} onValueChange={(v) => setProceedsCurrency(v as "ARS" | "USD")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Monto recibido</Label>
                <Input type="number" step="0.01" min="0" value={proceeds} onChange={(e) => setProceeds(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Fecha</Label>
              <Input type="date" value={sellDate} onChange={(e) => setSellDate(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy} className="gap-2">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar venta
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Revaluar */}
      <Dialog open={revalueOpen} onOpenChange={setRevalueOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-serif">Revaluar {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleRevalue} className="space-y-4">
            {isStated ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Valor USD</Label>
                  <Input type="number" step="0.01" min="0" value={statedUsd} onChange={(e) => setStatedUsd(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Valor ARS</Label>
                  <Input type="number" step="0.01" min="0" value={statedArs} onChange={(e) => setStatedArs(e.target.value)} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Precio actual por unidad</Label>
                  <Input type="number" step="0.00000001" min="0" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Moneda</Label>
                  <Select value={unitPriceCurrency} onValueChange={(v) => setUnitPriceCurrency(v as "ARS" | "USD")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <DialogFooter>
              <Button type="submit" disabled={busy} className="gap-2">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar valuación
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
