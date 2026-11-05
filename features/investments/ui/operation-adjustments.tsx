"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Button, Input, Label } from "@/components/ui/form-basics"
import { AmountInput } from "@/components/financial/money-inputs"
import { Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { COIN_META } from "@/features/market/crypto"
import { estimateQuotedAmount } from "@/features/investments/rules"
import { AssetMovementFields, OperationPreview, QuoteReference, TrackedCryptoSelect, useAssetMovementDraft, useInvestmentQuote } from "./operation-preview"
import { fmtArs, fmtUsd, todayDateOnly } from "./constants"
import type { Account, AssetView, Category, CurrencyType, InvestmentFeeInput, InvestmentFeeTerms, InvestmentOperationExtras } from "@/lib/types"

type Coin = { id: string; symbol: string; name: string }
type FeeDraft = { coverage: InvestmentFeeTerms["coverage"]; subsidy: string; key: number; source: string; quantity: string; amount: string | null; currency: CurrencyType; label: string; snapshot: AssetView | null }
type Props = {
  accountId: string
  assets: AssetView[]
  accounts: Account[]
  cash?: { ars: number; usd: number }
  cashDelta?: { ars: number; usd: number }
  rate: number
  historical?: boolean
  acquisition?: boolean
  acquisitionCoinId?: string | null
  primaryAssetId?: string
  primaryQuantityDelta?: number
  receivedQuantity?: number
  allowCashback?: boolean
  incomeCategories?: Category[]
}

export function useOperationAdjustments(props: Props) {
  const [fees, setFees] = useState<FeeDraft[]>([])
  const [nextKey, setNextKey] = useState(0)
  const [cashbackEnabled, setCashbackEnabled] = useState(false)
  const [coin, setCoin] = useState<Coin | null>(null)
  const [destination, setDestination] = useState<string | null>(null)
  const [creditDate, setCreditDate] = useState(todayDateOnly())
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const defaultCategoryId = props.incomeCategories?.find((category) => /cashback|reintegro/i.test(category.name))?.id ?? ""
  const { quote, isLoading } = useInvestmentQuote({ type: "crypto", name: coin?.name ?? "", ticker: coin?.symbol ?? null, coin_id: coin?.id ?? null, current_unit_price_ars: null, current_unit_price_usd: null }, cashbackEnabled && coin != null)
  const reward = useAssetMovementDraft(creditDate === todayDateOnly() ? quote : null, props.rate)
  const availableAssets = props.assets.filter((asset) => asset.account_id === props.accountId && asset.quantity != null && asset.status === "open")
  const values = fees.map((fee) => {
    const current = availableAssets.find((asset) => `asset:${asset.id}` === fee.source)
    const asset = current ?? fee.snapshot
    const mode = fee.source.startsWith("cash:") ? "cash" : fee.source === "received" ? "received" : "asset"
    const price = !props.historical ? asset?.live_unit_price ?? null : null
    const factor = mode === "cash" ? 100 : 1e8
    const reported = fee.coverage === "free" ? 0 : Number(mode === "cash" ? fee.amount : fee.quantity) || 0
    const covered = fee.coverage === "free" ? 0 : fee.coverage === "subsidized" ? Number(fee.subsidy) || 0 : 0
    const paid = Math.max(0, Math.round((reported - covered) * factor) / factor)
    const estimate = mode === "asset" && paid > 0 ? estimateQuotedAmount(paid, fee.currency, price, props.rate) : null
    const amount = fee.coverage === "free" || paid === 0 ? "0" : mode === "cash" ? String(paid) : fee.amount ?? (estimate != null ? estimate.toFixed(2) : "")
    const denomination = mode === "cash" ? fee.currency : mode === "received" ? "unidades recibidas" : asset?.ticker ?? "unidades"
    const coverage = paid === 0 && covered === 0 ? "free" : fee.coverage
    const invalidTerms = fee.coverage === "subsidized" && (!(covered > 0) || covered > reported) || fee.coverage !== "free" && !(mode === "cash" ? fee.amount?.trim() : fee.quantity.trim())
    return { draft: fee, asset, price, amount, reported, covered, paid, invalidTerms, missing: mode === "asset" && paid > 0 && !current,
      input: { mode, currency: fee.currency, amount: mode === "received" ? 0 : Number(amount), quantity: mode === "cash" ? 0 : paid, assetId: mode === "asset" ? asset?.id : null, label: fee.label.trim() || "Comisión de la operación",
        terms: { coverage, reported, covered, denomination, mode } } satisfies InvestmentFeeInput }

  })
  const cashFees = values.reduce((total, value) => {
    if (value.input.mode === "cash") total[value.input.currency === "ARS" ? "ars" : "usd"] += value.input.amount || 0
    return total
  }, { ars: 0, usd: 0 })
  const capitalizedFees = values.reduce((total, value) => {
    if (props.acquisition && value.input.mode !== "received") total[value.input.currency === "ARS" ? "ars" : "usd"] += value.input.amount || 0
    return total
  }, { ars: 0, usd: 0 })
  const primaryFeeUnits = values.reduce((total, value) => total + (value.input.mode === "asset" && value.input.assetId === props.primaryAssetId ? value.input.quantity || 0 : 0), 0)
  const receivedFees = values.reduce((total, value) => total + (value.input.mode === "received" ? value.input.quantity || 0 : 0), 0)
  const netCashDelta = { ars: (props.cashDelta?.ars ?? 0) - cashFees.ars, usd: (props.cashDelta?.usd ?? 0) - cashFees.usd }
  const overBudget = props.cash != null && (netCashDelta.ars < -1e-6 && props.cash.ars + netCashDelta.ars < -1e-6 || netCashDelta.usd < -1e-6 && props.cash.usd + netCashDelta.usd < -1e-6)
  const assetOverBudget = availableAssets.some((asset) => {
    const paid = values.reduce((total, value) => total + (value.input.assetId === asset.id ? value.input.quantity : 0), 0)
    return paid > Number(asset.quantity) + (props.primaryAssetId === asset.id ? props.primaryQuantityDelta ?? 0 : 0) + 1e-9
  })
  const receivedOverBudget = receivedFees > 0 && receivedFees >= (props.receivedQuantity ?? 0)
  const destinationMissing = cashbackEnabled && !props.accounts.some((account) => account.id === (destination ?? props.accountId))
  const invalid = values.some((value) => value.invalidTerms || value.missing || value.input.mode !== "received" && (!value.amount.trim() || !Number.isFinite(value.input.amount) || value.input.amount < 0)
    || props.acquisition && value.input.mode === "asset" && value.input.quantity > 0 && (value.asset?.id === props.primaryAssetId || props.acquisitionCoinId && value.asset?.coin_id === props.acquisitionCoinId))
    || destinationMissing || cashbackEnabled && (!props.allowCashback || !coin || !creditDate || creditDate > todayDateOnly() || !(Number(reward.quantity) > 0) || !reward.amount.trim() || !Number.isFinite(Number(reward.amount)) || Number(reward.amount) < 0)
    || assetOverBudget || receivedOverBudget
  function updateFee(key: number, change: Partial<FeeDraft>) { setFees((previous) => previous.map((fee) => fee.key === key ? { ...fee, ...change } : fee)) }
  function reset() { setFees([]); setCashbackEnabled(false); setCoin(null); setDestination(null); setCategoryId(null); setCreditDate(todayDateOnly()); reward.reset() }
  function keepActualValues() { setFees(values.map((value) => ({ ...value.draft, amount: value.input.mode === "cash" ? value.draft.amount : value.amount }))); reward.keepActualValues() }
  function toInput(): InvestmentOperationExtras | undefined {
    if (!fees.length && !cashbackEnabled) return undefined
    return { fees: values.map((value) => value.input), cashback: cashbackEnabled ? {
      accountId: destination ?? props.accountId, coinId: coin?.id ?? "", symbol: coin?.symbol ?? "", name: coin?.name ?? "",
      quantity: Number(reward.quantity), currency: reward.currency, amount: Number(reward.amount), date: creditDate,
      categoryId: (categoryId ?? defaultCategoryId) || null,
    } : null }
  }
  return { props, fees, values, cashFees, capitalizedFees, primaryFeeUnits, receivedFees, overBudget, invalid, assetOverBudget, receivedOverBudget, availableAssets,
    destinationMissing, cashbackEnabled, setCashbackEnabled, coin, pickCoin: (value: Coin) => { setCoin(value); reward.reset() }, destination: destination ?? props.accountId, setDestination,
    creditDate, setCreditDate, categoryId: categoryId ?? defaultCategoryId, setCategoryId, reward, quote, isLoading,
    updateFee, removeFee: (key: number) => setFees((previous) => previous.filter((fee) => fee.key !== key)),
    addFee: () => { setFees((previous) => [...previous, { coverage: "paid", subsidy: "", key: nextKey, source: "cash:USD", quantity: "", amount: "", currency: "USD", label: "", snapshot: null }]); setNextKey((key) => key + 1) },
    reset, keepActualValues, toInput,
  }
}

export function OperationAdjustments({ draft }: { draft: ReturnType<typeof useOperationAdjustments> }) {
  const id = useId()
  return <div className="space-y-3 border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium">Comisiones y cargos</h4><Button type="button" size="sm" variant="outline" disabled={draft.fees.length >= 5} onClick={draft.addFee}>Agregar comisión</Button></div>
    <p className="text-xs text-muted-foreground">Ingresá los cargos reales por separado del importe principal.{draft.props.acquisition ? " Las comisiones se incluyen en el costo de adquisición; una retención reduce las unidades recibidas." : " Se descuentan del medio de pago que elijas."}</p>
    {draft.values.map((value, index) => <div key={value.draft.key} className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between gap-2"><Label htmlFor={`${id}-source-${index}`}>Comisión {index + 1}: medio de pago</Label><Button type="button" variant="ghost" size="sm" onClick={() => draft.removeFee(value.draft.key)} aria-label={`Quitar comisión ${index + 1}`}>Quitar</Button></div>
      <Select value={value.draft.source} onValueChange={(source) => {
        const asset = draft.availableAssets.find((item) => `asset:${item.id}` === source) ?? null
        draft.updateFee(value.draft.key, { source, snapshot: asset, quantity: "", subsidy: "", amount: source.startsWith("cash:") ? "" : null, currency: source === "cash:ARS" ? "ARS" : asset?.live_unit_price?.currency ?? "USD" })
      }}><SelectTrigger id={`${id}-source-${index}`}><SelectValue /></SelectTrigger><SelectContent>
        <SelectItem value="cash:USD">Efectivo USD de la cartera</SelectItem><SelectItem value="cash:ARS">Efectivo ARS de la cartera</SelectItem>
        {draft.props.acquisition && <SelectItem value="received">Retenida de lo recibido</SelectItem>}
        {draft.availableAssets.filter((asset) => !draft.props.acquisition || asset.id !== draft.props.primaryAssetId && (!draft.props.acquisitionCoinId || asset.coin_id !== draft.props.acquisitionCoinId)).map((asset) => <SelectItem key={asset.id} value={`asset:${asset.id}`}>{asset.name} · {asset.ticker ?? "unidades"}</SelectItem>)}
      </SelectContent></Select>
      <div className="space-y-1"><Label htmlFor={`${id}-coverage-${index}`}>Cobro de la comisión {index + 1}</Label><Select value={value.draft.coverage} onValueChange={(coverage) => draft.updateFee(value.draft.key, { coverage: coverage as InvestmentFeeTerms["coverage"], subsidy: "", ...(coverage === "free" ? { amount: "0", quantity: "0" } : value.input.mode === "asset" ? { amount: null } : {}) })}><SelectTrigger id={`${id}-coverage-${index}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">A tu cargo</SelectItem><SelectItem value="subsidized">Bonificada o subsidiada</SelectItem><SelectItem value="free">Sin cargo</SelectItem></SelectContent></Select></div>
      {value.draft.coverage !== "free" && value.input.mode !== "cash" && <div className="space-y-1"><Label htmlFor={`${id}-qty-${index}`}>Unidades de la comisión {index + 1}</Label><Input id={`${id}-qty-${index}`} type="number" step="0.00000001" min="0.00000001" required value={value.draft.quantity} onChange={(e) => draft.updateFee(value.draft.key, { quantity: e.target.value })} /></div>}
      {value.draft.coverage !== "free" && value.input.mode !== "received" && <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
        <div className="space-y-1"><Label htmlFor={`${id}-amount-${index}`}>{value.input.mode === "cash" ? "Importe informado" : "Valor de la parte a tu cargo"} de la comisión {index + 1}</Label><AmountInput id={`${id}-amount-${index}`} readOnly={value.input.mode !== "cash" && value.paid === 0} required value={value.input.mode === "cash" ? value.draft.amount ?? "" : value.amount} onChange={(e) => draft.updateFee(value.draft.key, { amount: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor={`${id}-currency-${index}`}>Moneda</Label><Select value={value.draft.currency} disabled={value.input.mode === "cash"} onValueChange={(currency) => draft.updateFee(value.draft.key, { currency: currency as CurrencyType })}><SelectTrigger id={`${id}-currency-${index}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent></Select></div>
      </div>}
      {value.draft.coverage === "subsidized" && <div className="space-y-1"><Label htmlFor={`${id}-subsidy-${index}`}>Parte bonificada de la comisión {index + 1} ({value.input.terms.denomination})</Label><Input id={`${id}-subsidy-${index}`} type="number" min="0" step={value.input.mode === "cash" ? "0.01" : "0.00000001"} required value={value.draft.subsidy} onChange={(e) => draft.updateFee(value.draft.key, { subsidy: e.target.value, ...(value.input.mode === "asset" ? { amount: null } : {}) })} /></div>}
      <p className="privacy-sensitive text-xs">{value.paid === 0 ? "Sin cargo efectivo: no se descuenta saldo ni se agrega costo base." : `A tu cargo: ${value.paid.toLocaleString("es-AR", { maximumFractionDigits: 8 })} ${value.input.terms.denomination}.`}</p>
      {value.invalidTerms && <p className="text-xs text-destructive">Completá la comisión informada. La bonificación no puede superarla.</p>}
      <div className="space-y-1"><Label htmlFor={`${id}-label-${index}`}>Detalle de la comisión {index + 1}</Label><Input id={`${id}-label-${index}`} maxLength={200} placeholder="Exchange, red, billetera o bróker (opcional)" value={value.draft.label} onChange={(e) => draft.updateFee(value.draft.key, { label: e.target.value })} /></div>
      {value.paid > 0 && value.asset && value.input.mode === "asset" && <p className="privacy-sensitive text-xs">Unidades disponibles: {Number(value.asset.quantity).toLocaleString("es-AR", { maximumFractionDigits: 8 })} → {(Number(value.asset.quantity) + (draft.props.primaryAssetId === value.asset.id ? draft.props.primaryQuantityDelta ?? 0 : 0) - draft.values.reduce((total, item) => total + (item.input.assetId === value.asset?.id ? item.input.quantity || 0 : 0), 0)).toLocaleString("es-AR", { maximumFractionDigits: 8 })} {value.asset.ticker}</p>}
      {value.paid > 0 && value.price && <QuoteReference quote={value.price} />}
      {value.paid > 0 && value.price && value.price.currency !== value.draft.currency && <p className="text-xs text-muted-foreground">Referencia de esta estimación: {fmtArs(draft.props.rate)} por USD. Ajustá el importe al valor real si fue distinto.</p>}
      {value.paid > 0 && value.input.mode === "asset" && !value.price && <p className="text-xs text-muted-foreground">Ingresá el valor real de estas unidades. No usamos el costo base como cotización.</p>}
      {value.missing && <p className="text-xs text-destructive">El activo que paga esta comisión ya no está disponible. Conservamos los datos para que puedas revisarlos.</p>}
    </div>)}
    {draft.fees.length > 0 && <p className="privacy-sensitive text-xs">Comisiones en efectivo: {fmtArs(draft.cashFees.ars)} · {fmtUsd(draft.cashFees.usd)}.{draft.receivedFees > 0 ? ` Se retienen ${draft.receivedFees.toLocaleString("es-AR", { maximumFractionDigits: 8 })} unidades de lo recibido.` : ""}</p>}
    {draft.fees.length > 0 && draft.props.cash && <div className="space-y-2">
      <p className="text-xs font-medium">Saldo final de efectivo, con comisiones</p>
      <OperationPreview cash={draft.props.cash.ars} cashDelta={(draft.props.cashDelta?.ars ?? 0) - draft.cashFees.ars} currency="ARS" />
      <OperationPreview cash={draft.props.cash.usd} cashDelta={(draft.props.cashDelta?.usd ?? 0) - draft.cashFees.usd} currency="USD" />
    </div>}
    {draft.props.acquisition && draft.fees.length > 0 && <p className="privacy-sensitive text-xs">Se suman al costo base: {fmtArs(draft.capitalizedFees.ars)} · {fmtUsd(draft.capitalizedFees.usd)}. Una retención de unidades conserva el costo pagado.</p>}
    {(draft.overBudget || draft.assetOverBudget || draft.receivedOverBudget) && <p className="text-xs text-destructive">El importe principal y las comisiones superan el saldo o las unidades disponibles.</p>}
    {draft.props.allowCashback && <div className="space-y-3 border-t pt-3">
      <div className="flex items-center gap-2"><Checkbox id={`${id}-cashback`} checked={draft.cashbackEnabled} onCheckedChange={(checked) => draft.setCashbackEnabled(checked === true)} /><Label htmlFor={`${id}-cashback`}>Registrar cashback ya acreditado</Label></div>
      {draft.cashbackEnabled && <>
        <p className="text-xs text-muted-foreground">Registrá las unidades que ya recibiste. La cripto puede ser distinta de la que usaste para pagar. No se agrega costo de adquisición.</p>
        {draft.destinationMissing && <p className="text-xs text-destructive">La cartera del cashback ya no está disponible. Conservamos los datos para que elijas otro destino.</p>}
        <CashbackCoinPicker selected={draft.coin} onSelect={draft.pickCoin} />
        <AssetMovementFields quantityFirst quote={draft.quote} draft={draft.reward} quoteLoading={draft.isLoading} ticker={draft.coin?.symbol ?? null} amountLabel="Valor del cashback acreditado" quantityLabel="Unidades de cashback acreditadas" historical={draft.creditDate !== todayDateOnly()} />
        {(!draft.creditDate || draft.creditDate > todayDateOnly()) && <p className="text-xs text-destructive">Indicá una fecha de acreditación que no sea futura.</p>}
        <p className="text-xs text-muted-foreground">Fecha: {draft.creditDate} · Cartera: {draft.props.accounts.find((account) => account.id === draft.destination)?.name ?? "sin elegir"}.</p>
        <details className="space-y-3"><summary className="cursor-pointer text-xs underline">Fecha, cartera y categoría del cashback</summary>
        <div className="space-y-1"><Label htmlFor={`${id}-destination`}>Cartera del cashback</Label><Select value={draft.destination} onValueChange={draft.setDestination}><SelectTrigger id={`${id}-destination`}><SelectValue /></SelectTrigger><SelectContent>{draft.props.accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>)}</SelectContent></Select></div>

        <div className="space-y-1"><Label htmlFor={`${id}-date`}>Fecha de acreditación del cashback</Label><Input id={`${id}-date`} type="date" max={todayDateOnly()} value={draft.creditDate} onChange={(e) => { draft.reward.keepActualValues(); draft.setCreditDate(e.target.value) }} required /></div>
        {!!draft.props.incomeCategories?.length && <div className="space-y-1"><Label htmlFor={`${id}-category`}>Categoría del cashback</Label><Select value={draft.categoryId || "none"} onValueChange={(value) => draft.setCategoryId(value === "none" ? "" : value)}><SelectTrigger id={`${id}-category`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Sin categoría</SelectItem>{draft.props.incomeCategories.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent></Select></div>}
        </details>
      </>}
    </div>}
  </div>
}

function CashbackCoinPicker({ selected, onSelect }: { selected: Coin | null; onSelect: (coin: Coin) => void }) {
  const id = useId()
  const [query, setQuery] = useState("")
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const [results, setResults] = useState<Coin[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function search() {
    if (query.trim().length < 2 || busy) return
    controller.current?.abort()
    const request = new AbortController(); controller.current = request
    setBusy(true); setError(false)
    try {
      const response = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(query.trim())}`, { signal: request.signal })
      const json = await response.json()
      if (request.signal.aborted) return
      if (!response.ok || !json.success) { setError(true); return }
      setResults(json.data ?? [])
    } catch { if (!request.signal.aborted) setError(true) } finally { if (controller.current === request) { setBusy(false); controller.current = null } }
  }
  return <div className="space-y-2">
    <TrackedCryptoSelect enabled label="Cripto del cashback" selected={selected?.id} onSelect={onSelect} additionalCoins={Object.entries(COIN_META).map(([coinId, coin]) => ({ id: coinId, ...coin }))} />
    <details className="space-y-2"><summary className="cursor-pointer text-xs underline">Buscar una cripto que no figura en la lista</summary>
    <Label htmlFor={`${id}-search`}>Buscar otra cripto para el cashback</Label><div className="flex gap-2"><Input id={`${id}-search`} value={query} onChange={(e) => { controller.current?.abort(); controller.current = null; setBusy(false); setError(false); setQuery(e.target.value); setResults([]) }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search() } }} /><Button type="button" variant="outline" pending={busy} disabled={busy} onClick={search}>Buscar</Button></div>
    {error && <p className="text-xs text-destructive">No se pudo buscar la cripto. Reintentá o elegí una de la lista.</p>}
    {results.map((coin) => <Button key={coin.id} type="button" variant="outline" size="sm" onClick={() => { onSelect(coin); setResults([]); setQuery("") }}>{coin.symbol} · {coin.name}</Button>)}
    </details>
    {selected && <p className="text-xs">Cashback en {selected.name} ({selected.symbol}). Se agrega a tu seguimiento si todavía no la seguís.</p>}
  </div>
}
