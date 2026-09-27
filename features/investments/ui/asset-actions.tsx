"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  MoreHorizontal,
  Loader2,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Trash2,
  ArrowLeftRight,
  ArrowRightLeft,
  Search,
  CreditCard,
  Gift,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/text-fields"
import { Label } from "@/components/ui/choice-controls"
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
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { toast } from "@/lib/toast"
import { sellAsset, revalueAsset, deleteAsset, createAsset, registerAssetExpense, registerAssetIncome } from "@/features/investments/actions/assets"
import { swapAsset, moveAssetBetweenAccounts } from "@/features/investments/actions/mobility"
import { QUANTITY_ASSET_TYPES, fmtArs, fmtUsd, todayDateOnly } from "./constants"
import type { Account, AssetView, Category } from "@/lib/types"

type CoinResult = { id: string; symbol: string; name: string }

function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
}

export function AssetActions({
  asset,
  isViewer,
  canMutate,
  canDeleteDirectly,
  investmentAccounts,
  accountCash,
  expenseCategories,
  incomeCategories,
}: {
  asset: AssetView
  isViewer: boolean
  canMutate: boolean
  canDeleteDirectly: boolean
  investmentAccounts: Account[]
  accountCash?: { ars: number; usd: number }
  expenseCategories: Category[]
  incomeCategories: Category[]
}) {
  const router = useRouter()
  const [sellOpen, setSellOpen] = useState(false)
  const [revalueOpen, setRevalueOpen] = useState(false)
  const [swapOpen, setSwapOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [buyMoreOpen, setBuyMoreOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [incomeOpen, setIncomeOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const hasQuantity = QUANTITY_ASSET_TYPES.includes(asset.type) && asset.quantity != null
  const isStated = asset.type === "real_estate" || asset.type === "hard_asset"
  const otherCarteras = investmentAccounts.filter((a) => a.id !== asset.account_id)

  // Vender
  const [qtySold, setQtySold] = useState(asset.quantity != null ? String(asset.quantity) : "")
  const [proceedsCurrency, setProceedsCurrency] = useState<"ARS" | "USD">("USD")
  const [proceeds, setProceeds] = useState("")
  const [sellDate, setSellDate] = useState(todayDateOnly())

  // Revaluar
  const [unitPriceCurrency, setUnitPriceCurrency] = useState<"ARS" | "USD">("ARS")
  const [unitPrice, setUnitPrice] = useState("")
  const [statedUsd, setStatedUsd] = useState(asset.stated_value_usd != null ? String(asset.stated_value_usd) : "")
  const [statedArs, setStatedArs] = useState(asset.stated_value_ars != null ? String(asset.stated_value_ars) : "")

  // Swap
  const [swapQtyFrom, setSwapQtyFrom] = useState("")
  const [swapQtyTo, setSwapQtyTo] = useState("")
  const [swapToName, setSwapToName] = useState("")
  const [swapCoin, setSwapCoin] = useState<CoinResult | null>(null)
  const [swapQuery, setSwapQuery] = useState("")
  const [swapResults, setSwapResults] = useState<CoinResult[]>([])
  const [searching, setSearching] = useState(false)

  // Mover
  const [moveQty, setMoveQty] = useState("")
  const [moveFee, setMoveFee] = useState("")
  const [moveTarget, setMoveTarget] = useState(otherCarteras[0]?.id ?? "")
  const [moveDate, setMoveDate] = useState(todayDateOnly())
  const moveReceived = Math.max(0, (Number.parseFloat(moveQty) || 0) - (Number.parseFloat(moveFee) || 0))

  // Comprar más
  const [buyQty, setBuyQty] = useState("")
  const [buyCostCurrency, setBuyCostCurrency] = useState<"ARS" | "USD">("USD")
  const [buyCostAmount, setBuyCostAmount] = useState("")
  const [buyFunding, setBuyFunding] = useState<"cash" | "external">("cash")
  const [buyDate, setBuyDate] = useState(todayDateOnly())
  const buyAvailableCash = buyCostCurrency === "ARS" ? accountCash?.ars : accountCash?.usd
  const buyCostAmountNum = Number.parseFloat(buyCostAmount) || 0
  const buyOverBudget =
    buyFunding === "cash" && buyAvailableCash != null && buyCostAmountNum > buyAvailableCash + 1e-6

  // Precio unitario vigente del activo. Si existe, el monto fiat se deriva de
  // la cantidad y los campos de monto quedan detrás de un override opcional.
  const livePrice = asset.live_unit_price
  const priceCurrency = livePrice?.currency ?? "USD"

  // Gasto (tarjeta virtual)
  const [expenseQty, setExpenseQty] = useState("")
  const [expenseOverride, setExpenseOverride] = useState(false)
  const [expenseCurrency, setExpenseCurrency] = useState<"ARS" | "USD">(priceCurrency)
  const [expenseAmount, setExpenseAmount] = useState("")
  const [expenseCategoryId, setExpenseCategoryId] = useState(expenseCategories[0]?.id ?? "")
  const [expenseDate, setExpenseDate] = useState(todayDateOnly())
  const [expenseNotes, setExpenseNotes] = useState("")

  // Ingreso (cashback tarjeta virtual)
  const [incomeQty, setIncomeQty] = useState("")
  const [incomeOverride, setIncomeOverride] = useState(false)
  const [incomeCurrency, setIncomeCurrency] = useState<"ARS" | "USD">(priceCurrency)
  const [incomeAmount, setIncomeAmount] = useState("")
  const [incomeCategoryId, setIncomeCategoryId] = useState(incomeCategories[0]?.id ?? "")
  const [incomeDate, setIncomeDate] = useState(todayDateOnly())
  const [incomeNotes, setIncomeNotes] = useState("")

  // Sin precio en vivo el monto es obligatorio: no hay de dónde derivarlo.
  const expenseNeedsAmount = livePrice == null || expenseOverride
  const incomeNeedsAmount = livePrice == null || incomeOverride
  const expenseDerived = livePrice != null ? (Number.parseFloat(expenseQty) || 0) * livePrice.price : null
  const incomeDerived = livePrice != null ? (Number.parseFloat(incomeQty) || 0) * livePrice.price : null

  // Los diálogos se abren siempre en limpio. Sin esto el override quedaría
  // activado entre aperturas y el gasto siguiente reutilizaría en silencio el
  // monto manual del anterior en vez de derivarlo de la cantidad.
  function openExpense() {
    setExpenseQty("")
    setExpenseAmount("")
    setExpenseOverride(false)
    setExpenseCurrency(priceCurrency)
    setExpenseDate(todayDateOnly())
    setExpenseNotes("")
    setExpenseOpen(true)
  }

  function openIncome() {
    setIncomeQty("")
    setIncomeAmount("")
    setIncomeOverride(false)
    setIncomeCurrency(priceCurrency)
    setIncomeDate(todayDateOnly())
    setIncomeNotes("")
    setIncomeOpen(true)
  }

  async function searchCoin() {
    if (swapQuery.trim().length < 2) return
    setSearching(true)
    try {
      const res = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(swapQuery.trim())}`)
      const json = await res.json()
      setSwapResults(json.success ? (json.data as CoinResult[]) : [])
    } catch {
      setSwapResults([])
    } finally {
      setSearching(false)
    }
  }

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

  async function handleSwap(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await swapAsset({
        fromAssetId: asset.id,
        quantityFrom: Number.parseFloat(swapQtyFrom) || 0,
        toType: "crypto",
        toName: swapToName.trim() || (swapCoin ? `${swapCoin.symbol} en spot` : ""),
        toTicker: swapCoin?.symbol ?? null,
        toCoinId: swapCoin?.id ?? null,
        toCoinSymbol: swapCoin?.symbol ?? null,
        toCoinName: swapCoin?.name ?? null,
        quantityTo: Number.parseFloat(swapQtyTo) || 0,
        date: todayDateOnly(),
        notes: null,
      })
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      setSwapOpen(false); router.refresh(); toast({ title: "Swap registrado" })
    } finally { setBusy(false) }
  }

  async function handleMove(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await moveAssetBetweenAccounts({
        fromAssetId: asset.id,
        quantity: Number.parseFloat(moveQty) || 0,
        toAccountId: moveTarget,
        networkFee: Number.parseFloat(moveFee) || 0,
        date: moveDate,
        notes: null,
      })
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      setMoveOpen(false); router.refresh(); toast({ title: "Activo movido" })
    } finally { setBusy(false) }
  }

  async function handleBuyMore(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await createAsset({
        accountId: asset.account_id,
        type: asset.type,
        name: asset.name,
        ticker: asset.ticker,
        coinId: asset.coin_id,
        coinSymbol: null,
        coinName: null,
        quantity: Number.parseFloat(buyQty) || 0,
        costCurrency: buyCostCurrency,
        costAmount: Number.parseFloat(buyCostAmount) || 0,
        currentUnitPriceArs: null,
        currentUnitPriceUsd: null,
        statedValueArs: null,
        statedValueUsd: null,
        cedearRatio: asset.cedear_ratio,
        notes: null,
        openedAt: buyDate,
        funding: buyFunding,
      })
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      setBuyMoreOpen(false); router.refresh(); toast({ title: "Compra registrada" })
    } finally { setBusy(false) }
  }

  async function handleExpense(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await registerAssetExpense({
        assetId: asset.id,
        quantitySpent: Number.parseFloat(expenseQty) || 0,
        spendCurrency: expenseNeedsAmount ? expenseCurrency : null,
        spendAmount: expenseNeedsAmount ? Number.parseFloat(expenseAmount) || 0 : null,
        categoryId: expenseCategoryId,
        date: expenseDate,
        notes: expenseNotes.trim() || null,
      })
      if (!result.success) {
        // El servidor no pudo derivar el monto: revelar los campos en vez de
        // pedir un valor que no está a la vista.
        if (result.needsManualAmount) setExpenseOverride(true)
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setExpenseOpen(false); router.refresh()
      toast({
        title: "Gasto registrado",
        // El monto llega del servidor: si se derivó del precio en vivo puede
        // diferir del estimado que mostraba el diálogo.
        description: result.amount
          ? `${fmtByCurrency(result.amount.currency, result.amount.amount)} · ${expenseQty} ${asset.ticker ?? "unidades"}`
          : undefined,
      })
    } finally { setBusy(false) }
  }

  async function handleIncome(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await registerAssetIncome({
        assetId: asset.id,
        quantityReceived: Number.parseFloat(incomeQty) || 0,
        valueCurrency: incomeNeedsAmount ? incomeCurrency : null,
        valueAmount: incomeNeedsAmount ? Number.parseFloat(incomeAmount) || 0 : null,
        categoryId: incomeCategoryId,
        date: incomeDate,
        notes: incomeNotes.trim() || null,
      })
      if (!result.success) {
        // Ver la nota en handleExpense.
        if (result.needsManualAmount) setIncomeOverride(true)
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setIncomeOpen(false); router.refresh()
      toast({
        title: "Ingreso registrado",
        description: result.amount
          ? `${fmtByCurrency(result.amount.currency, result.amount.amount)} · ${incomeQty} ${asset.ticker ?? "unidades"}`
          : undefined,
      })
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
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Acciones del activo"><MoreHorizontal className="h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          {canMutate && (
            <>
              {hasQuantity && (
                <DropdownMenuItem onSelect={() => setBuyMoreOpen(true)}><TrendingUp className="mr-2 h-4 w-4" /> Comprar más</DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setSellOpen(true)}><TrendingDown className="mr-2 h-4 w-4" /> Vender</DropdownMenuItem>
              {asset.type === "crypto" && hasQuantity && (
                <DropdownMenuItem onSelect={() => setSwapOpen(true)}><ArrowLeftRight className="mr-2 h-4 w-4" /> Swap a otra cripto</DropdownMenuItem>
              )}
              {hasQuantity && otherCarteras.length > 0 && (
                <DropdownMenuItem onSelect={() => setMoveOpen(true)}><ArrowRightLeft className="mr-2 h-4 w-4" /> Mover a otra cartera</DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setRevalueOpen(true)}><RefreshCw className="mr-2 h-4 w-4" /> Revaluar</DropdownMenuItem>
              {hasQuantity && expenseCategories.length > 0 && (
                <DropdownMenuItem onSelect={openExpense}><CreditCard className="mr-2 h-4 w-4" /> Gasto</DropdownMenuItem>
              )}
              {hasQuantity && incomeCategories.length > 0 && (
                <DropdownMenuItem onSelect={openIncome}><Gift className="mr-2 h-4 w-4" /> Ingreso</DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
            </>
          )}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={(e) => e.preventDefault()}>
                <Trash2 className="mr-2 h-4 w-4" /> {canDeleteDirectly ? "Eliminar" : "Solicitar eliminación"}
              </DropdownMenuItem>
            </AlertDialogTrigger>
            <AlertDialogContent onClick={(e) => e.stopPropagation()}>
              <AlertDialogHeader>
                <AlertDialogTitle>{canDeleteDirectly ? "¿Eliminar activo?" : "¿Solicitar eliminación?"}</AlertDialogTitle>
                <AlertDialogDescription>
                  {canDeleteDirectly ? `Se eliminará "${asset.name}" y sus movimientos asociados.` : "Se enviará una solicitud al administrador."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} disabled={busy} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                  {canDeleteDirectly ? "Eliminar" : "Enviar solicitud"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Vender */}
      <Dialog open={sellOpen} onOpenChange={setSellOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Vender {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleSell} className="space-y-4">
            {hasQuantity && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Cantidad a vender (de {asset.quantity})</Label>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => setQtySold(String(asset.quantity))}
                  >
                    Vender todo
                  </button>
                </div>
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
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={sellDate} onChange={(e) => setSellDate(e.target.value)} /></div>
            <DialogFooter><Button pending={busy} type="submit" disabled={busy} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar venta</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Swap */}
      <Dialog open={swapOpen} onOpenChange={setSwapOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Swap desde {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleSwap} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Cantidad a intercambiar (de {asset.quantity} {asset.ticker})</Label>
              <Input type="number" step="0.00000001" min="0" value={swapQtyFrom} onChange={(e) => setSwapQtyFrom(e.target.value)} required />
            </div>
            <div className="space-y-2 border p-3">
              <Label className="text-xs">Cripto destino</Label>
              <div className="flex gap-2">
                <Input value={swapQuery} onChange={(e) => setSwapQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchCoin() } }} placeholder="bitcoin, eth…" />
                <Button pending={searching} type="button" variant="outline" size="icon" aria-label="Buscar moneda" onClick={searchCoin} disabled={searching}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
              </div>
              {swapResults.length > 0 && (
                <div className="max-h-36 overflow-y-auto border">
                  {swapResults.map((c) => (
                    <button key={c.id} type="button" onClick={() => { setSwapCoin(c); setSwapToName(`${c.symbol} en spot`); setSwapResults([]); setSwapQuery("") }}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-muted">
                      <span>{c.name}</span><span className="font-mono text-xs text-muted-foreground">{c.symbol}</span>
                    </button>
                  ))}
                </div>
              )}
              {swapCoin && <p className="text-xs text-muted-foreground">Destino: <span className="font-medium text-foreground">{swapCoin.name} ({swapCoin.symbol})</span></p>}
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Cantidad recibida</Label>
              <Input type="number" step="0.00000001" min="0" value={swapQtyTo} onChange={(e) => setSwapQtyTo(e.target.value)} required />
            </div>
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || !swapCoin} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar swap</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Mover */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Mover {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleMove} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Cantidad a mover (de {asset.quantity})</Label>
              <Input type="number" step="0.00000001" min="0" value={moveQty} onChange={(e) => setMoveQty(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Comisión de red (opcional)</Label>
              <Input type="number" step="0.00000001" min="0" value={moveFee} onChange={(e) => setMoveFee(e.target.value)} placeholder="0" />
              {moveFee && Number.parseFloat(moveFee) > 0 && (
                <p className="text-xs text-muted-foreground">La cartera destino recibirá {moveReceived} {asset.ticker}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Cartera de destino</Label>
              <Select value={moveTarget} onValueChange={setMoveTarget}>
                <SelectTrigger><SelectValue placeholder="Cartera" /></SelectTrigger>
                <SelectContent>{otherCarteras.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} /></div>
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || !moveTarget} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Mover activo</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Revaluar */}
      <Dialog open={revalueOpen} onOpenChange={setRevalueOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Revaluar {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleRevalue} className="space-y-4">
            {isStated ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2"><Label className="text-xs">Valor USD</Label><Input type="number" step="0.01" min="0" value={statedUsd} onChange={(e) => setStatedUsd(e.target.value)} /></div>
                <div className="space-y-2"><Label className="text-xs">Valor ARS</Label><Input type="number" step="0.01" min="0" value={statedArs} onChange={(e) => setStatedArs(e.target.value)} /></div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2"><Label className="text-xs">Precio actual por unidad</Label><Input type="number" step="0.00000001" min="0" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} /></div>
                <div className="space-y-2">
                  <Label className="text-xs">Moneda</Label>
                  <Select value={unitPriceCurrency} onValueChange={(v) => setUnitPriceCurrency(v as "ARS" | "USD")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <DialogFooter><Button pending={busy} type="submit" disabled={busy} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar valuación</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Comprar más */}
      <Dialog open={buyMoreOpen} onOpenChange={setBuyMoreOpen}>
        <DialogContent className="app-privacy-scope max-w-md">
          <DialogHeader><DialogTitle className="font-display">Comprar más {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleBuyMore} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Cantidad a comprar</Label>
              <Input type="number" step="0.00000001" min="0" value={buyQty} onChange={(e) => setBuyQty(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs">Costo pagado</Label>
                <Input type="number" step="0.01" min="0" value={buyCostAmount} onChange={(e) => setBuyCostAmount(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Moneda del costo</Label>
                <Select value={buyCostCurrency} onValueChange={(v) => setBuyCostCurrency(v as "ARS" | "USD")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Financiación</Label>
              <Select value={buyFunding} onValueChange={(v) => setBuyFunding(v as "cash" | "external")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Comprado con efectivo de la cartera</SelectItem>
                  <SelectItem value="external">Ya lo tenía / externo (no descuenta efectivo)</SelectItem>
                </SelectContent>
              </Select>
              {buyFunding === "cash" && (
                <p className={`privacy-sensitive text-[11px] ${buyOverBudget ? "text-destructive" : "text-muted-foreground"}`}>
                  {buyAvailableCash != null
                    ? `Efectivo disponible en la cartera: ${buyCostCurrency === "ARS" ? fmtArs(buyAvailableCash) : fmtUsd(buyAvailableCash)}`
                    : "Efectivo disponible: no disponible"}
                  {buyOverBudget && " · supera el efectivo disponible"}
                </p>
              )}
            </div>
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={buyDate} onChange={(e) => setBuyDate(e.target.value)} /></div>
            <DialogFooter>
              <Button pending={busy} type="submit" disabled={busy || buyOverBudget} className="gap-2">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar compra
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Gasto */}
      <Dialog open={expenseOpen} onOpenChange={setExpenseOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Gasto con {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleExpense} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Cantidad gastada (de {asset.quantity}{asset.ticker ? ` ${asset.ticker}` : ""})</Label>
              <Input type="number" step="0.00000001" min="0" value={expenseQty} onChange={(e) => setExpenseQty(e.target.value)} required />
              {livePrice != null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    Valor estimado: {fmtByCurrency(livePrice.currency, expenseDerived ?? 0)}
                    <span className="hidden sm:inline"> · {fmtByCurrency(livePrice.currency, livePrice.price)} por unidad</span>
                  </p>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => {
                      // Al abrir el override, partir del valor estimado: normalmente
                      // se ajusta, no se recalcula desde cero.
                      if (!expenseOverride && !expenseAmount && expenseDerived) {
                        setExpenseAmount(expenseDerived.toFixed(2))
                        setExpenseCurrency(livePrice.currency)
                      }
                      setExpenseOverride((v) => !v)
                    }}
                  >
                    {expenseOverride ? "Usar el precio actual" : "Especificar el valor real"}
                  </button>
                </div>
              )}
            </div>
            {expenseNeedsAmount && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Moneda del gasto</Label>
                  <Select value={expenseCurrency} onValueChange={(v) => setExpenseCurrency(v as "ARS" | "USD")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Monto gastado</Label>
                  <Input type="number" step="0.01" min="0" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} required />
                </div>
                {livePrice == null && (
                  <p className="col-span-2 text-[11px] text-muted-foreground">
                    Sin cotización sincronizada para este activo: ingresá el monto a mano.
                  </p>
                )}
              </div>
            )}
            <div className="space-y-2">
              <Label className="text-xs">Categoría</Label>
              <Select value={expenseCategoryId} onValueChange={setExpenseCategoryId}>
                <SelectTrigger><SelectValue placeholder="Categoría" /></SelectTrigger>
                <SelectContent>{expenseCategories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} /></div>
            <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={expenseNotes} onChange={(e) => setExpenseNotes(e.target.value)} maxLength={2000} placeholder="Opcional" /></div>
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || !expenseCategoryId} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar gasto</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Ingreso */}
      <Dialog open={incomeOpen} onOpenChange={setIncomeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Ingreso en {asset.name}</DialogTitle></DialogHeader>
          <form onSubmit={handleIncome} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Cantidad recibida</Label>
              <Input type="number" step="0.00000001" min="0" value={incomeQty} onChange={(e) => setIncomeQty(e.target.value)} required />
              {livePrice != null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    Valor estimado: {fmtByCurrency(livePrice.currency, incomeDerived ?? 0)}
                    <span className="hidden sm:inline"> · {fmtByCurrency(livePrice.currency, livePrice.price)} por unidad</span>
                  </p>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => {
                      // Al abrir el override, partir del valor estimado: normalmente
                      // se ajusta, no se recalcula desde cero.
                      if (!incomeOverride && !incomeAmount && incomeDerived) {
                        setIncomeAmount(incomeDerived.toFixed(2))
                        setIncomeCurrency(livePrice.currency)
                      }
                      setIncomeOverride((v) => !v)
                    }}
                  >
                    {incomeOverride ? "Usar el precio actual" : "Especificar el valor real"}
                  </button>
                </div>
              )}
            </div>
            {incomeNeedsAmount && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Moneda del valor</Label>
                  <Select value={incomeCurrency} onValueChange={(v) => setIncomeCurrency(v as "ARS" | "USD")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Valor recibido</Label>
                  <Input type="number" step="0.01" min="0" value={incomeAmount} onChange={(e) => setIncomeAmount(e.target.value)} required />
                </div>
                {livePrice == null && (
                  <p className="col-span-2 text-[11px] text-muted-foreground">
                    Sin cotización sincronizada para este activo: ingresá el valor a mano.
                  </p>
                )}
              </div>
            )}
            <div className="space-y-2">
              <Label className="text-xs">Categoría</Label>
              <Select value={incomeCategoryId} onValueChange={setIncomeCategoryId}>
                <SelectTrigger><SelectValue placeholder="Categoría" /></SelectTrigger>
                <SelectContent>{incomeCategories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={incomeDate} onChange={(e) => setIncomeDate(e.target.value)} /></div>
            <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={incomeNotes} onChange={(e) => setIncomeNotes(e.target.value)} maxLength={2000} placeholder="Opcional" /></div>
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || !incomeCategoryId} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar ingreso</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
