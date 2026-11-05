"use client"

import { useInvestmentRequest } from "./operation-request"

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
import { Button, Input, Label, Textarea } from "@/components/ui/form-basics"
import { Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/floating"
import { OperationAdjustments, useOperationAdjustments } from "./operation-adjustments"
import { splitCostBasis } from "@/features/investments/rules"
import { toast } from "@/lib/toast"
import { deleteAsset } from "@/features/investments/actions/positions"

import { QUANTITY_ASSET_TYPES, fmtArs, fmtUsd, todayDateOnly, type RateKey } from "./constants"
import { AssetMovementFields, OperationRateSelect, OperationPreview, QuoteAmountHint, QuoteReference, TrackedCryptoSelect, useAssetMovementDraft, useInvestmentQuote, useQuotedAmount } from "./operation-preview"
import type { Account, AssetView, Category, InvestmentFeeTerms, InvestmentRates, LiveUnitPrice } from "@/lib/types"

type CoinResult = { id: string; symbol: string; name: string }

function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
}

function usePreservedQuote(quote: LiveUnitPrice | null, frozen: boolean) {
  const [lastQuote, setLastQuote] = useState(quote)
  if (!frozen && (lastQuote?.price !== quote?.price || lastQuote?.currency !== quote?.currency || lastQuote?.recordedAt !== quote?.recordedAt || lastQuote?.source !== quote?.source)) setLastQuote(quote)
  return frozen ? lastQuote : quote
}

export type AssetOperation = "buy" | "sell" | "swap" | "move" | "revalue" | "expense" | "income" | "delete"

export function AssetActions({ asset, isViewer, canMutate, canDeleteDirectly, investmentAccounts, expenseCategories, incomeCategories, onAction }: {
  asset: AssetView
  isViewer: boolean
  canMutate: boolean
  canDeleteDirectly: boolean
  investmentAccounts: Account[]
  expenseCategories: Category[]
  incomeCategories: Category[]
  onAction: (operation: AssetOperation) => void
}) {
  if (isViewer) return null
  const hasQuantity = QUANTITY_ASSET_TYPES.includes(asset.type) && asset.quantity != null
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild onClick={(event) => event.stopPropagation()}>
      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Acciones del activo"><MoreHorizontal className="h-4 w-4" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
      {canMutate && <>
        {hasQuantity && <DropdownMenuItem onSelect={() => onAction("buy")}><TrendingUp className="mr-2 h-4 w-4" /> Comprar más</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => onAction("sell")}><TrendingDown className="mr-2 h-4 w-4" /> Vender</DropdownMenuItem>
        {asset.type === "crypto" && hasQuantity && <DropdownMenuItem onSelect={() => onAction("swap")}><ArrowLeftRight className="mr-2 h-4 w-4" /> Swap a otra cripto</DropdownMenuItem>}
        {hasQuantity && investmentAccounts.some((account) => account.id !== asset.account_id) && <DropdownMenuItem onSelect={() => onAction("move")}><ArrowRightLeft className="mr-2 h-4 w-4" /> Mover a otra cartera</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => onAction("revalue")}><RefreshCw className="mr-2 h-4 w-4" /> Revaluar</DropdownMenuItem>
        {hasQuantity && expenseCategories.length > 0 && <DropdownMenuItem onSelect={() => onAction("expense")}><CreditCard className="mr-2 h-4 w-4" /> Gasto con este activo</DropdownMenuItem>}
        {hasQuantity && incomeCategories.length > 0 && <DropdownMenuItem onSelect={() => onAction("income")}><Gift className="mr-2 h-4 w-4" /> Ingreso en este activo</DropdownMenuItem>}
        <DropdownMenuSeparator />
      </>}
      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onAction("delete")}><Trash2 className="mr-2 h-4 w-4" /> {canDeleteDirectly ? "Eliminar" : "Solicitar eliminación"}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}

export function AssetOperationDialog({ asset, operation, onDismiss, unavailableReason, sourceChanged, canDeleteDirectly, investmentAccounts, currentUserId, feeAssets, accountCash, rates, expenseCategories, incomeCategories }: {
  asset: AssetView
  operation: AssetOperation
  onDismiss: () => void
  unavailableReason?: string
  sourceChanged: boolean
  canDeleteDirectly: boolean
  currentUserId: string | null
  feeAssets: AssetView[]
  investmentAccounts: Account[]
  rates: InvestmentRates
  accountCash?: { ars: number; usd: number }
  expenseCategories: Category[]
  incomeCategories: Category[]
}) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const sellOpen = operation === "sell"
  const revalueOpen = operation === "revalue"
  const swapOpen = operation === "swap"
  const moveOpen = operation === "move"
  const buyMoreOpen = operation === "buy"
  const expenseOpen = operation === "expense"
  const incomeOpen = operation === "income"
  const [copyFallback, setCopyFallback] = useState("")
  const [busy, setBusy] = useState(false)

  const hasQuantity = QUANTITY_ASSET_TYPES.includes(asset.type) && asset.quantity != null
  const isStated = asset.type === "real_estate" || asset.type === "hard_asset"
  const otherCarteras = investmentAccounts.filter((a) => a.id !== asset.account_id)
  const [operationRateKey, setOperationRateKey] = useState<RateKey>(asset.type === "crypto" ? "crypto" : "oficial")
  const rate = rates[operationRateKey]

  const { quote: latestPrice, isLoading: quoteLoading } = useInvestmentQuote(asset, !unavailableReason && (sellOpen || buyMoreOpen || expenseOpen || incomeOpen || swapOpen), asset.live_unit_price)

  const livePrice = usePreservedQuote(latestPrice, Boolean(unavailableReason))

  // Sell
  const [sellDate, setSellDate] = useState(todayDateOnly())
  const sale = useAssetMovementDraft(sellDate === todayDateOnly() && hasQuantity ? livePrice : null, rate, { quantity: hasQuantity ? String(asset.quantity) : "", lastEdited: "quantity", currency: "USD" })
  const { quantity: qtySold, amount: proceeds, currency: proceedsCurrency } = sale
  const soldFraction = (Number(qtySold) || 0) / (Number(asset.quantity) || 1)
  const basisQuantity = !hasQuantity || soldFraction >= 1 - 1e-9 ? Number(asset.quantity) || 1 : Number(qtySold) || 0

  // Revalue
  const [unitPriceCurrency, setUnitPriceCurrency] = useState<"ARS" | "USD">("ARS")
  const [unitPrice, setUnitPrice] = useState("")
  const [statedUsd, setStatedUsd] = useState(asset.stated_value_usd != null ? String(asset.stated_value_usd) : "")
  const [statedArs, setStatedArs] = useState(asset.stated_value_ars != null ? String(asset.stated_value_ars) : "")
  const [completeCost, setCompleteCost] = useState(false)
  const [purchaseCostArs, setPurchaseCostArs] = useState("")
  const [purchaseCostUsd, setPurchaseCostUsd] = useState("")

  // Swap
  const [swapQtyFrom, setSwapQtyFrom] = useState("")
  const [swapToName, setSwapToName] = useState("")
  const [swapCoin, setSwapCoin] = useState<CoinResult | null>(null)
  const { quote: latestSwapQuote, isLoading: swapQuoteLoading } = useInvestmentQuote({ type: "crypto", name: swapCoin?.name ?? "", ticker: swapCoin?.symbol ?? null, coin_id: swapCoin?.id ?? null, current_unit_price_ars: null, current_unit_price_usd: null }, !unavailableReason && swapOpen && swapCoin != null)
  const swapQuote = usePreservedQuote(latestSwapQuote, Boolean(unavailableReason))
  const swapAmount = useQuotedAmount(swapQtyFrom, "USD", livePrice?.currency === "USD" && swapQuote?.currency === "USD" ? { currency: "USD", price: livePrice.price / swapQuote.price } : null, undefined, 8)
  const swapQtyTo = swapAmount.value

  const [swapQuery, setSwapQuery] = useState("")
  const [swapResults, setSwapResults] = useState<CoinResult[]>([])
  const [searching, setSearching] = useState(false)

  // Move
  const [moveQty, setMoveQty] = useState("")
  const [moveFee, setMoveFee] = useState("")
  const [moveFeeCoverage, setMoveFeeCoverage] = useState<InvestmentFeeTerms["coverage"]>("paid")
  const [moveFeeCovered, setMoveFeeCovered] = useState("")
  const [moveTarget, setMoveTarget] = useState(otherCarteras[0]?.id ?? "")
  const [moveDate, setMoveDate] = useState(todayDateOnly())
  const moveFeeReported = moveFeeCoverage === "free" ? 0 : Number(moveFee) || 0
  const moveFeeSubsidy = moveFeeCoverage === "subsidized" ? Number(moveFeeCovered) || 0 : 0
  const moveFeePaid = moveFeeCoverage === "free" ? 0 : Math.max(0, Math.round((moveFeeReported - moveFeeSubsidy) * 1e8) / 1e8)
  const moveFeeInvalid = moveFeeCoverage === "subsidized" && (!(moveFeeSubsidy > 0) || moveFeeSubsidy > moveFeeReported)
  const moveFeeTerms: InvestmentFeeTerms | undefined = moveFee.trim() || moveFeeCoverage !== "paid" ? {
    coverage: moveFeePaid === 0 && moveFeeSubsidy === 0 ? "free" : moveFeeCoverage, reported: moveFeeReported, covered: moveFeeSubsidy, denomination: asset.ticker ?? "unidades", mode: "asset",
  } : undefined
  const moveReceived = Math.max(0, Math.round(((Number(moveQty) || 0) - moveFeePaid) * 1e8) / 1e8)

  // Buy more
  const [buyFunding, setBuyFunding] = useState<"cash" | "external">("cash")
  const [buyDate, setBuyDate] = useState(todayDateOnly())
  const purchase = useAssetMovementDraft(buyFunding === "external" || buyDate !== todayDateOnly() ? null : livePrice, rate, { currency: "USD" })
  const { quantity: buyQty, amount: buyCostAmount, currency: buyCostCurrency } = purchase
  const buyAvailableCash = buyCostCurrency === "ARS" ? accountCash?.ars : accountCash?.usd
  const buyCostAmountNum = Number.parseFloat(buyCostAmount) || 0
  const buyOverBudget =
    buyFunding === "cash" && buyAvailableCash != null && buyCostAmountNum > buyAvailableCash + 1e-6

  // Expense through a virtual card
  const [expenseDate, setExpenseDate] = useState(todayDateOnly())
  const expenseHistorical = expenseDate !== todayDateOnly()
  const expenseDraft = useAssetMovementDraft(expenseHistorical ? null : livePrice, rate)
  const expenseQty = expenseDraft.quantity
  const [expenseCategoryId, setExpenseCategoryId] = useState(expenseCategories[0]?.id ?? "")
  const [expenseNotes, setExpenseNotes] = useState("")

  // Virtual-card cashback
  const [incomeDate, setIncomeDate] = useState(todayDateOnly())
  const incomeHistorical = incomeDate !== todayDateOnly()
  const incomeDraft = useAssetMovementDraft(incomeHistorical ? null : livePrice, rate)
  const incomeQty = incomeDraft.quantity
  const [incomeCategoryId, setIncomeCategoryId] = useState(incomeCategories[0]?.id ?? "")
  const [incomeNotes, setIncomeNotes] = useState("")
  const operationDate = buyMoreOpen ? buyDate : sellOpen ? sellDate : expenseOpen ? expenseDate : incomeOpen ? incomeDate : moveOpen ? moveDate : todayDateOnly()
  const principalDelta = buyMoreOpen ? Number(buyQty) || 0 : sellOpen ? -(Number(qtySold) || 0) : expenseOpen ? -(Number(expenseQty) || 0) : incomeOpen ? Number(incomeQty) || 0 : moveOpen ? -(Number(moveQty) || 0) : swapOpen ? -(Number(swapQtyFrom) || 0) : 0
  const cashDelta = { ars: 0, usd: 0 }
  if (buyMoreOpen && buyFunding === "cash") cashDelta[buyCostCurrency === "ARS" ? "ars" : "usd"] = -buyCostAmountNum
  if (sellOpen) cashDelta[proceedsCurrency === "ARS" ? "ars" : "usd"] = Number(proceeds) || 0
  const adjustments = useOperationAdjustments({ accountId: asset.account_id, assets: feeAssets, accounts: investmentAccounts, cash: accountCash, cashDelta,
    rate, acquisition: buyMoreOpen || swapOpen, acquisitionCoinId: buyMoreOpen ? asset.coin_id : swapCoin?.id,
    primaryAssetId: asset.id, primaryQuantityDelta: principalDelta, receivedQuantity: buyMoreOpen ? Number(buyQty) || 0 : swapOpen ? Number(swapQtyTo) || 0 : 0,
    historical: operationDate !== todayDateOnly(), allowCashback: expenseOpen, incomeCategories })
  const primaryPaidFee = adjustments.primaryFeeUnits
  const remainingSaleQuantity = Math.max(0, Number(asset.quantity) - basisQuantity)
  const saleBasis = (amount: number) => {
    const remaining = splitCostBasis(amount, basisQuantity, Number(asset.quantity) || 1).remaining
    return remainingSaleQuantity > 0 && primaryPaidFee > 0 ? splitCostBasis(remaining, primaryPaidFee, remainingSaleQuantity).remaining : remaining
  }
  const cashbackToSource = asset.created_by === currentUserId && expenseOpen && adjustments.cashbackEnabled && adjustments.coin?.id === asset.coin_id && adjustments.destination === asset.account_id ? Number(adjustments.reward.quantity) || 0 : 0


  async function searchCoin() {
    if (swapQuery.trim().length < 2) return
    setSearching(true)
    try {
      const res = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(swapQuery.trim())}`)
      const json = await res.json()
      setSwapResults(json.success ? (json.data as CoinResult[]).filter((coin) => coin.id !== asset.coin_id) : [])
    } catch {
      setSwapResults([])
    } finally {
      setSearching(false)
    }
  }

  function notifyFailure(result: { error?: string; conflict?: boolean }) {
    if (result.conflict) router.refresh()
    toast({ title: result.conflict ? "Los saldos cambiaron" : "Error", description: result.error, variant: "destructive" })
  }

  async function handleSell(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("sellAsset", {
        assetId: asset.id,
        quantitySold: hasQuantity ? Number.parseFloat(qtySold) || 0 : null,
        proceedsCurrency,
        proceedsAmount: Number.parseFloat(proceeds) || 0,
        date: sellDate,
        notes: null,
        extras: adjustments.toInput(),
      })
      if (!result.success) { notifyFailure(result); return }
      onDismiss(); router.refresh(); toast({ title: "Venta registrada" })
    } finally { setBusy(false) }
  }

  async function handleRevalue(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("revalueAsset", {
        assetId: asset.id,
        currentUnitPriceArs: completeCost && !unitPrice ? asset.current_unit_price_ars : !isStated && unitPriceCurrency === "ARS" && unitPrice ? Number.parseFloat(unitPrice) : null,
        currentUnitPriceUsd: completeCost && !unitPrice ? asset.current_unit_price_usd : !isStated && unitPriceCurrency === "USD" && unitPrice ? Number.parseFloat(unitPrice) : null,
        statedValueArs: isStated && statedArs ? Number.parseFloat(statedArs) : null,
        statedValueUsd: isStated && statedUsd ? Number.parseFloat(statedUsd) : null,
        ...(completeCost ? { purchaseCost: { ars: Number(purchaseCostArs), usd: Number(purchaseCostUsd), expectedPositionVersion: asset.position_version } } : {}),
      })
      if (!result.success) { notifyFailure(result); return }
      onDismiss(); router.refresh(); toast({ title: "Valuación actualizada" })
    } finally { setBusy(false) }
  }

  async function handleSwap(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("swapAsset", {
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
        extras: adjustments.toInput(),
      })
      if (!result.success) { notifyFailure(result); return }
      onDismiss(); router.refresh(); toast({ title: "Swap registrado" })
    } finally { setBusy(false) }
  }

  async function handleMove(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("moveAssetBetweenAccounts", {
        fromAssetId: asset.id,
        quantity: Number.parseFloat(moveQty) || 0,
        toAccountId: moveTarget,
        networkFee: moveFeePaid,
        networkFeeTerms: moveFeeTerms,
        date: moveDate,
        notes: null,
        extras: adjustments.toInput(),
      })
      if (!result.success) { notifyFailure(result); return }
      onDismiss(); router.refresh(); toast({ title: "Activo movido" })
    } finally { setBusy(false) }
  }

  async function handleBuyMore(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("createAsset", {
        accountId: asset.account_id,
        type: asset.type,
        name: asset.name,
        ticker: asset.ticker,
        coinId: asset.coin_id,
        coinSymbol: asset.ticker,
        coinName: asset.name,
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
        extras: buyFunding === "cash" ? adjustments.toInput() : undefined,
      })
      if (!result.success) { notifyFailure(result); return }
      onDismiss(); router.refresh(); toast({ title: "Compra registrada" })
    } finally { setBusy(false) }
  }

  async function handleExpense(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("registerAssetExpense", {
        assetId: asset.id,
        quantitySpent: Number.parseFloat(expenseQty) || 0,
        spendCurrency: expenseDraft.currency,
        spendAmount: Number(expenseDraft.amount),
        categoryId: expenseCategoryId,
        date: expenseDate,
        notes: expenseNotes.trim() || null,
        extras: adjustments.toInput(),
      })
      if (!result.success) {
        notifyFailure(result)
        return
      }
      onDismiss(); router.refresh()
      toast({
        title: "Gasto registrado",
        description: result.amount
          ? `${fmtByCurrency(result.amount.currency, result.amount.amount)} · ${expenseQty} ${asset.ticker ?? "unidades"}`
          : undefined,
      })
    } finally { setBusy(false) }
  }

  async function handleIncome(e: React.FormEvent) {
    e.preventDefault()
    if (unavailableReason) { notifyFailure({ error: unavailableReason }); return }
    if (adjustments.invalid || adjustments.overBudget) { notifyFailure({ error: "Revisá las comisiones, el cashback y los saldos antes de guardar." }); return }
    setBusy(true)
    try {
      const result = await submit("registerAssetIncome", {
        assetId: asset.id,
        quantityReceived: Number.parseFloat(incomeQty) || 0,
        valueCurrency: incomeDraft.currency,
        valueAmount: Number(incomeDraft.amount),
        categoryId: incomeCategoryId,
        date: incomeDate,
        notes: incomeNotes.trim() || null,
        extras: adjustments.toInput(),
      })
      if (!result.success) {
        notifyFailure(result)
        return
      }
      onDismiss(); router.refresh()
      toast({
        title: "Ingreso registrado",
        description: result.amount
          ? `${fmtByCurrency(result.amount.currency, result.amount.amount)} · ${incomeQty} ${asset.ticker ?? "unidades"}`
          : undefined,
      })
    } finally { setBusy(false) }
  }

  async function handleDelete() {
    if (unavailableReason) return
    setBusy(true)
    try {
      const result = await deleteAsset(asset.id)
      if (result.success && result.pending) { toast({ title: "Solicitud enviada", description: "Pendiente de aprobación." }) }
      else if (result.success) { toast({ title: "Activo eliminado" }) }
      else { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      router.refresh()
    } finally { setBusy(false) }
  }

  async function copyDraft() {
    const values: Record<AssetOperation, Record<string, string>> = {
      sell: { Cantidad: qtySold, Moneda: proceedsCurrency, Monto: proceeds, Fecha: sellDate },
      buy: { Cantidad: buyQty, Moneda: buyCostCurrency, Monto: buyCostAmount, Financiación: buyFunding === "cash" ? "Efectivo de la cartera" : "Externa", Fecha: buyDate },
      swap: { Cantidad: swapQtyFrom, Destino: swapToName, "Cantidad recibida": swapQtyTo },
      move: { Cantidad: moveQty, "Comisión informada": moveFee, Bonificación: moveFeeCovered, Cobertura: moveFeeCoverage, "Comisión a tu cargo": String(moveFeePaid), Destino: investmentAccounts.find((account) => account.id === moveTarget)?.name ?? "", Fecha: moveDate },
      revalue: { "Precio unitario": unitPrice, Moneda: unitPriceCurrency, "Valor USD": statedUsd, "Valor ARS": statedArs, "Costo conocido": completeCost ? "Sí" : "Sin cambios", "Costo USD": purchaseCostUsd, "Costo ARS": purchaseCostArs },
      expense: { Cantidad: expenseQty, Moneda: expenseDraft.currency, Monto: expenseDraft.amount, Categoría: expenseCategories.find((category) => category.id === expenseCategoryId)?.name ?? "", Fecha: expenseDate, Notas: expenseNotes },
      income: { Cantidad: incomeQty, Moneda: incomeDraft.currency, Monto: incomeDraft.amount, Categoría: incomeCategories.find((category) => category.id === incomeCategoryId)?.name ?? "", Fecha: incomeDate, Notas: incomeNotes },
      delete: {},
    }
    const draft = [`Borrador: ${asset.name}`, ...Object.entries({ ...values[operation], "Comisiones y cashback": JSON.stringify({ comisiones: adjustments.values.map((value) => ({ medio: value.asset?.name ?? value.draft.source, unidades: value.draft.quantity, monto: value.amount, informada: value.reported, bonificada: value.covered, cobertura: value.draft.coverage, moneda: value.draft.currency, detalle: value.draft.label })), cashback: adjustments.cashbackEnabled ? { cripto: adjustments.coin?.name, unidades: adjustments.reward.quantity, monto: adjustments.reward.amount, moneda: adjustments.reward.currency, fecha: adjustments.creditDate, cartera: adjustments.destination } : null }) }).map(([label, value]) => `${label}: ${value || "sin completar"}`)].join("\n")
    try {
      await navigator.clipboard.writeText(draft)
      toast({ title: "Borrador copiado" })
    } catch {
      setCopyFallback(draft)
    }
  }

  const draftUnavailable = unavailableReason ?? (adjustments.values.some((value) => value.missing) || adjustments.destinationMissing ? "Un medio de pago o el destino del cashback cambió. Revisá los datos antes de guardar." : undefined)
  const notice = draftUnavailable ? <div className="space-y-2 border border-destructive p-3 text-xs" role="status">
    <p>{draftUnavailable}</p>
    <p>{operation === "delete" ? "Cerrá esta confirmación y revisá el estado actual del activo." : "Tu borrador sigue acá. Podés copiarlo antes de cerrar; no se va a registrar ninguna operación."}</p>
    {operation !== "delete" && <Button type="button" variant="outline" size="sm" onClick={copyDraft}>Copiar borrador</Button>}
    {copyFallback && <Textarea aria-label="Borrador para copiar" readOnly value={copyFallback} onFocus={(event) => event.target.select()} />}
  </div> : sourceChanged ? <p className="border p-3 text-xs" role="status">La posición cambió mientras editabas. Revisá las cantidades y los saldos antes de guardar.</p> : null

  return (
    <>
      <AlertDialog open={operation === "delete"} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{canDeleteDirectly ? "¿Eliminar activo?" : "¿Solicitar eliminación?"}</AlertDialogTitle>
            <AlertDialogDescription>{canDeleteDirectly ? `Se eliminará "${asset.name}" y sus movimientos asociados.` : "Se enviará una solicitud al administrador."}</AlertDialogDescription>
          </AlertDialogHeader>
          {notice}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={busy || Boolean(unavailableReason)}>{canDeleteDirectly ? "Eliminar" : "Enviar solicitud"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Vender */}
      <Dialog warnOnUnsavedChanges open={sellOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Vender {asset.name}</DialogTitle>
            <DialogDescription>El monto se estima con la cotización actual. Ajustalo al importe real de la venta.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleSell} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
            <AssetMovementFields quote={livePrice} draft={sale} quoteLoading={quoteLoading} ticker={asset.ticker} available={hasQuantity ? Number(asset.quantity) : undefined} showQuantity={hasQuantity} amountLabel="Monto recibido" quantityLabel="Cantidad a vender" historical={sellDate !== todayDateOnly()} unavailable={Boolean(unavailableReason)} />
            {livePrice && livePrice.currency !== proceedsCurrency && <OperationRateSelect rates={rates} value={operationRateKey} onChange={setOperationRateKey} />}
            {!unavailableReason && <OperationPreview quantity={asset.quantity} delta={-(Number(qtySold) || 0) - primaryPaidFee} ticker={asset.ticker} cash={proceedsCurrency === "ARS" ? accountCash?.ars : accountCash?.usd} cashDelta={(Number(proceeds) || 0) - (proceedsCurrency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd)} currency={proceedsCurrency} costArs={asset.cost_basis_known === false ? undefined : saleBasis(Number(asset.cost_basis_ars))} costUsd={asset.cost_basis_known === false ? undefined : saleBasis(Number(asset.cost_basis_usd))} />}
            {asset.cost_basis_known === false && <p className="text-xs text-muted-foreground">El costo de adquisición es desconocido. Registramos la venta sin calcular ganancia o pérdida.</p>}
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={sellDate} onChange={(e) => { sale.keepActualValues(); adjustments.keepActualValues(); setSellDate(e.target.value) }} /></div>
            <OperationAdjustments draft={adjustments} />
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || adjustments.invalid || adjustments.overBudget || quoteLoading || (hasQuantity && Number(qtySold) > Number(asset.quantity)) || !proceeds} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar venta</Button></DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>

      {/* Swap */}
      <Dialog warnOnUnsavedChanges open={swapOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Swap desde {asset.name}</DialogTitle>
            <DialogDescription>La cantidad recibida se estima con ambas cotizaciones. Ajustala a la operación real.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleSwap} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Cantidad a intercambiar (de {asset.quantity} {asset.ticker})</Label>
              <Input type="number" step="0.00000001" min="0" value={swapQtyFrom} onChange={(e) => setSwapQtyFrom(e.target.value)} required />
            </div>
            <div className="space-y-2 border p-3">
              <TrackedCryptoSelect enabled={swapOpen} excludeCoinId={asset.coin_id} selected={swapCoin?.id} onSelect={(coin) => { setSwapCoin(coin); setSwapToName(`${coin.symbol} en spot`); swapAmount.reset() }} />
              <Label className="text-xs">Buscar otra cripto</Label>
              <div className="flex gap-2">
                <Input value={swapQuery} onChange={(e) => setSwapQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchCoin() } }} placeholder="bitcoin, eth…" />
                <Button pending={searching} type="button" variant="outline" size="icon" aria-label="Buscar moneda" onClick={searchCoin} disabled={searching}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
              </div>
              {swapResults.length > 0 && (
                <div className="max-h-36 overflow-y-auto border">
                  {swapResults.map((c) => (
                    <button key={c.id} type="button" onClick={() => { setSwapCoin(c); swapAmount.reset(); setSwapToName(`${c.symbol} en spot`); setSwapResults([]); setSwapQuery("") }}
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
              <Input type="number" step="0.00000001" min="0" value={swapQtyTo} onChange={(e) => swapAmount.setValue(e.target.value)} required />
            </div>
            <QuoteAmountHint amount={swapAmount} loading={quoteLoading || swapQuoteLoading} />
            {!unavailableReason && livePrice && <QuoteReference label={`Origen (${asset.ticker ?? asset.name})`} quote={livePrice} />}
            {!unavailableReason && swapQuote && <QuoteReference label={`Destino (${swapCoin?.symbol ?? "cripto"})`} quote={swapQuote} />}
            {!unavailableReason && <OperationPreview quantity={asset.quantity} delta={-(Number(swapQtyFrom) || 0) - primaryPaidFee} ticker={asset.ticker} />}
            <p className="text-[11px] text-muted-foreground">El costo base se traslada en proporción a las unidades intercambiadas.</p>
            <OperationAdjustments draft={adjustments} />
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || adjustments.invalid || adjustments.overBudget || quoteLoading || swapQuoteLoading || Number(swapQtyFrom) > Number(asset.quantity) || !swapCoin} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar swap</Button></DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>

      {/* Mover */}
      <Dialog warnOnUnsavedChanges open={moveOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Mover {asset.name}</DialogTitle>
            <DialogDescription>Trasladá unidades entre carteras e indicá la comisión cobrada en el mismo activo.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleMove} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Total a retirar (de {asset.quantity})</Label>
              <Input type="number" step="0.00000001" min="0" value={moveQty} onChange={(e) => setMoveQty(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="asset-network-fee" className="text-xs">Comisión de red informada, incluida en el total (opcional)</Label>
              <Input id="asset-network-fee" type="number" step="0.00000001" min="0" disabled={moveFeeCoverage === "free"} value={moveFee} onChange={(e) => setMoveFee(e.target.value)} placeholder="0" />
              <Label htmlFor="asset-network-fee-coverage" className="text-xs">Cobro de la comisión de red</Label><Select value={moveFeeCoverage} onValueChange={(coverage) => { setMoveFeeCoverage(coverage as InvestmentFeeTerms["coverage"]); setMoveFeeCovered(""); if (coverage === "free") setMoveFee("0") }}><SelectTrigger id="asset-network-fee-coverage"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">A tu cargo</SelectItem><SelectItem value="subsidized">Bonificada o subsidiada</SelectItem><SelectItem value="free">Sin cargo</SelectItem></SelectContent></Select>
              {moveFeeCoverage === "subsidized" && <><Label htmlFor="asset-network-fee-covered" className="text-xs">Unidades de red bonificadas</Label><Input id="asset-network-fee-covered" type="number" min="0" step="0.00000001" required value={moveFeeCovered} onChange={(e) => setMoveFeeCovered(e.target.value)} /></>}
              <p className="privacy-sensitive text-xs">Comisión de red a tu cargo: {moveFeePaid.toLocaleString("es-AR", { maximumFractionDigits: 8 })} {asset.ticker}.</p>
              {moveFeeInvalid && <p className="text-xs text-destructive">La bonificación debe ser positiva y no puede superar la comisión informada.</p>}
              {Number(moveQty) > 0 && (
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
            {!unavailableReason && <OperationPreview quantity={asset.quantity} delta={-(Number(moveQty) || 0) - primaryPaidFee} ticker={asset.ticker} />}
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} /></div>
            <p className="text-xs text-muted-foreground">La comisión de red de arriba ya está descontada de lo que llega. Agregá abajo solamente otros cargos para no contarla dos veces.</p>
            <OperationAdjustments draft={adjustments} />
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || adjustments.invalid || adjustments.overBudget || moveFeeInvalid || !moveTarget || Number(moveQty) > Number(asset.quantity) || moveFeePaid >= Number(moveQty)} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Mover activo</Button></DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>

      {/* Revaluar */}
      <Dialog warnOnUnsavedChanges open={revalueOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Revaluar {asset.name}</DialogTitle>
            <DialogDescription>Actualizá el valor de referencia. Si encontraste el importe de compra, podés completar el costo desconocido.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleRevalue} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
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
            {asset.cost_basis_known === false && <div className="space-y-3 border p-3">
              <div className="flex gap-2"><Checkbox id="complete-purchase-cost" checked={completeCost} onCheckedChange={(checked) => setCompleteCost(checked === true)} /><Label htmlFor="complete-purchase-cost">Ahora sé cuánto pagué por esta posición</Label></div>
              {completeCost && <><p className="text-xs text-muted-foreground">Ingresá el costo total de las unidades que todavía tenés, incluidas las comisiones de compra. Esto no cambia el efectivo ni reconstruye ventas anteriores.</p>
                <Label htmlFor="purchase-cost-usd">Costo de adquisición USD</Label><Input id="purchase-cost-usd" type="number" min="0" step="0.01" required value={purchaseCostUsd} onChange={(event) => setPurchaseCostUsd(event.target.value)} />
                <Label htmlFor="purchase-cost-ars">Costo de adquisición ARS</Label><Input id="purchase-cost-ars" type="number" min="0" step="0.01" required value={purchaseCostArs} onChange={(event) => setPurchaseCostArs(event.target.value)} />
              </>}
            </div>}
            <DialogFooter><Button pending={busy} type="submit" disabled={busy} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar valuación</Button></DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>

      {/* Buy more */}
      <Dialog warnOnUnsavedChanges open={buyMoreOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Comprar más {asset.name}</DialogTitle>
            <DialogDescription>El costo se estima con la cotización actual. El monto registrado se suma al costo base.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleBuyMore} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
            <AssetMovementFields quote={livePrice} draft={purchase} quoteLoading={quoteLoading} ticker={asset.ticker} amountLabel="Cuánto pagaste" quantityLabel="Cantidad a comprar" quantityFirst historical={buyFunding === "external" || buyDate !== todayDateOnly()} unavailable={Boolean(unavailableReason)} />
            <div className="space-y-2">
              <Label className="text-xs">Financiación</Label>
              <Select value={buyFunding} onValueChange={(v) => { purchase.keepActualValues(); setBuyFunding(v as "cash" | "external"); adjustments.reset() }}>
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
            {livePrice && livePrice.currency !== buyCostCurrency && <OperationRateSelect rates={rates} value={operationRateKey} onChange={setOperationRateKey} />}
            {!unavailableReason && <OperationPreview quantity={asset.quantity} delta={(Number(buyQty) || 0) - adjustments.receivedFees} ticker={asset.ticker} cash={buyAvailableCash} cashDelta={buyFunding === "cash" ? -buyCostAmountNum - (buyCostCurrency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd) : 0} currency={buyCostCurrency} />}
            <p className="text-[11px] text-muted-foreground">El costo base suma el monto de esta compra al costo registrado.</p>
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={buyDate} onChange={(e) => { purchase.keepActualValues(); adjustments.keepActualValues(); setBuyDate(e.target.value) }} /></div>
            {buyFunding === "cash" && <OperationAdjustments draft={adjustments} />}
            <DialogFooter>
              <Button pending={busy} type="submit" disabled={busy || adjustments.invalid || adjustments.overBudget || quoteLoading || buyOverBudget || !buyCostAmount} className="gap-2">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar compra
              </Button>
            </DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>

      {/* Gasto */}
      <Dialog warnOnUnsavedChanges open={expenseOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Gasto con {asset.name}</DialogTitle>
            <DialogDescription>Se descuentan unidades del activo. El efectivo de la cartera no cambia.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleExpense} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
            <AssetMovementFields quote={livePrice} draft={expenseDraft} unavailable={Boolean(unavailableReason)} historical={expenseHistorical} quoteLoading={!expenseHistorical && quoteLoading} ticker={asset.ticker} available={Number(asset.quantity)} />
            {!expenseHistorical && livePrice && livePrice.currency !== expenseDraft.currency && <OperationRateSelect rates={rates} value={operationRateKey} onChange={setOperationRateKey} />}
            <div className="space-y-2">
              <Label className="text-xs">Categoría</Label>
              <Select value={expenseCategoryId} onValueChange={setExpenseCategoryId}>
                <SelectTrigger><SelectValue placeholder="Categoría" /></SelectTrigger>
                <SelectContent>{expenseCategories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {!unavailableReason && <OperationPreview quantity={asset.quantity} delta={-(Number(expenseQty) || 0) - primaryPaidFee + cashbackToSource} ticker={asset.ticker} />}
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={expenseDate} onChange={(e) => { expenseDraft.keepActualValues(); adjustments.keepActualValues(); setExpenseDate(e.target.value) }} /></div>
            <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={expenseNotes} onChange={(e) => setExpenseNotes(e.target.value)} maxLength={2000} placeholder="Opcional" /></div>
            <OperationAdjustments draft={adjustments} />
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || adjustments.invalid || adjustments.overBudget || quoteLoading || !expenseDraft.amount || !expenseQty || !expenseCategoryId || Number(expenseQty) > Number(asset.quantity)} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar gasto</Button></DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>

      {/* Ingreso */}
      <Dialog warnOnUnsavedChanges open={incomeOpen} onOpenChange={(open) => { if (!open) onDismiss() }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Ingreso en {asset.name}</DialogTitle>
            <DialogDescription>Se agregan unidades al activo sin cambiar su costo base ni el efectivo de la cartera.</DialogDescription>
          </DialogHeader>
          {notice}
          <form onSubmit={handleIncome} className="space-y-4">
            <fieldset disabled={Boolean(unavailableReason) || busy} className="min-w-0 space-y-4">
            <AssetMovementFields quote={livePrice} draft={incomeDraft} unavailable={Boolean(unavailableReason)} historical={incomeHistorical} quoteLoading={!incomeHistorical && quoteLoading} ticker={asset.ticker} />
            {!incomeHistorical && livePrice && livePrice.currency !== incomeDraft.currency && <OperationRateSelect rates={rates} value={operationRateKey} onChange={setOperationRateKey} />}
            <div className="space-y-2">
              <Label className="text-xs">Categoría</Label>
              <Select value={incomeCategoryId} onValueChange={setIncomeCategoryId}>
                <SelectTrigger><SelectValue placeholder="Categoría" /></SelectTrigger>
                <SelectContent>{incomeCategories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {!unavailableReason && <OperationPreview quantity={asset.quantity} delta={(Number(incomeQty) || 0) - primaryPaidFee} ticker={asset.ticker} />}
            <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={incomeDate} onChange={(e) => { incomeDraft.keepActualValues(); adjustments.keepActualValues(); setIncomeDate(e.target.value) }} /></div>
            <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={incomeNotes} onChange={(e) => setIncomeNotes(e.target.value)} maxLength={2000} placeholder="Opcional" /></div>
            <OperationAdjustments draft={adjustments} />
            <DialogFooter><Button pending={busy} type="submit" disabled={busy || adjustments.invalid || adjustments.overBudget || quoteLoading || !incomeDraft.amount || !incomeQty || !incomeCategoryId} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar ingreso</Button></DialogFooter>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
