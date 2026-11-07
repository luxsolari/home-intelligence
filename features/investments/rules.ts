import type {
  Asset,
  AssetType,
  DualInvestment,
  DualInvestmentDirection,
  EditMode,
  ExchangeRate,
  InvestmentMovement,
  InvestmentHistoryEntry,
  InvestmentFeeTerms,
  InvestmentRates,
  LiveUnitPrice,
  Transaction,
  TransactionType,
  ValuationSnapshotPoint,
} from "@/lib/types"

type InvestmentTransferOperation = "deposit" | "withdraw" | "between"

export const INVESTMENT_HISTORY_LABELS: Record<string, string> = {
  fee: "Comisión",
  deposit: "Depósito", withdraw: "Retiro", opening: "Efectivo inicial",
  buy: "Compra", sell: "Venta", conversion: "Conversión", swap: "Swap",
  move: "Movimiento entre carteras", valuation: "Revaluación", expense: "Gasto",
  income: "Ingreso", dual_lock: "Bloqueo inversión dual", dual_settle: "Liquidación inversión dual",
}

export function compareInvestmentHistory(a: InvestmentHistoryEntry, b: InvestmentHistoryEntry) {
  return (b.date ?? "").localeCompare(a.date ?? "")
    || (b.occurred_at ?? "").localeCompare(a.occurred_at ?? "")
    || (b.created_at ?? "").localeCompare(a.created_at ?? "")
    || b.id.localeCompare(a.id)
}

export function filterInvestmentHistory(entries: InvestmentHistoryEntry[], filters: {
  query: string; type: string; assetId: string; from: string; to: string
}) {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-AR")
  const terms = normalize(filters.query.trim()).split(/\s+/).filter(Boolean)
  return entries.filter((entry) => {
    if (filters.type && entry.type !== filters.type) return false
    if (filters.assetId && entry.asset_id !== filters.assetId && entry.counter_asset_id !== filters.assetId) return false
    if ((filters.from || filters.to) && (!entry.date || (filters.from && entry.date < filters.from) || (filters.to && entry.date > filters.to))) return false
    const text = normalize([INVESTMENT_HISTORY_LABELS[entry.type] ?? entry.type, entry.asset_name, entry.counter_asset_name, entry.category_name, entry.description, entry.fee_terms?.coverage === "free" ? "sin cargo gratis bonificada" : entry.fee_terms?.coverage === "subsidized" ? "bonificada subsidiada" : ""].filter(Boolean).join(" "))
    return terms.every((term) => text.includes(term))
  }).sort(compareInvestmentHistory)
}

export const INVESTMENT_CATEGORY_IDS = {
  deposit: "00000000-0000-0000-0000-000000000010",
  withdraw: "00000000-0000-0000-0000-000000000011",
  between: "00000000-0000-0000-0000-000000000012",
} as const

type InvestmentTransferMetadataInput = {
  operation: InvestmentTransferOperation
  originName: string
  destinationName: string
  currency: "ARS" | "USD"
  amount: number
  userNotes?: string | null
}

type TransactionCategoryOption = {
  id: string
  type: TransactionType
  is_system?: boolean | null
  links_to_account_type?: string | null
  links_to_destination_account_type?: string | null
}

type InvestmentAccountOption = {
  id: string
  type: string
  is_active?: boolean | null
}

function formatAmount(currency: "ARS" | "USD", amount: number) {
  return `${currency} ${Number(amount).toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function buildDescription(operation: InvestmentTransferOperation, originName: string, destinationName: string) {
  if (operation === "deposit") return `Depósito a ${destinationName} desde ${originName}`
  if (operation === "withdraw") return `Retiro de ${originName} a ${destinationName}`
  return `Transferencia entre carteras: ${originName} → ${destinationName}`
}

export function buildInvestmentTransferMetadata(input: InvestmentTransferMetadataInput) {
  const details = [
    "Creado desde Activos",
    `Origen: ${input.originName}`,
    `Destino: ${input.destinationName}`,
    `Monto: ${formatAmount(input.currency, input.amount)}`,
  ].join(" · ")

  return {
    description: buildDescription(input.operation, input.originName, input.destinationName),
    notes: input.userNotes?.trim() ? `${input.userNotes.trim()}\n\n${details}` : details,
  }
}

export function getInvestmentTransferUserNotes(notes: string | null): string {
  if (!notes) return ""
  const marker = "\n\nCreado desde Activos · "
  const markerIndex = notes.lastIndexOf(marker)
  return markerIndex >= 0 ? notes.slice(0, markerIndex) : notes.startsWith("Creado desde Activos · ") ? "" : notes
}

export function isInvestmentSystemTransactionCategory(category: {
  is_system?: boolean | null
  links_to_account_type?: string | null
  links_to_destination_account_type?: string | null
}) {
  return Boolean(
    category.is_system
    && (
      category.links_to_account_type === "investment"
      || category.links_to_destination_account_type === "investment"
    ),
  )
}

export function getUserSelectableTransactionCategories<T extends TransactionCategoryOption>(
  categories: T[],
  selectedType: TransactionType,
  currentCategoryId?: string | null,
) {
  return categories.filter((category) => {
    if (category.type !== selectedType) return false
    if (!isInvestmentSystemTransactionCategory(category)) return true
    return Boolean(currentCategoryId && category.id === currentCategoryId)
  })
}

export function getActiveInvestmentOperationAccounts<T extends InvestmentAccountOption>(accounts: T[]) {
  return accounts.filter((account) => account.type === "investment" && account.is_active)
}

export function buildInvestmentAccountDeletionPlan(accountId: string) {
  return {
    transferAccountId: accountId,
    transferDestinationAccountId: accountId,
    movementAccountId: accountId,
    assetAccountId: accountId,
    accountId,
  }
}

// Shared cash calculation for displayed balances and mutation checks.

type CashMovementRow = {
  type: string
  asset_id: string | null
  amount_ars: number | null
  amount_usd: number | null
}

type CashTransferRow = {
  account_id: string | null
  destination_account_id: string | null
  amount_ars: number | null
  amount_usd_oficial: number | null
}

/** Asset-linked card entries change a position, not cartera cash. */
export function isAssetLinkedCardMovement(type: string, assetId: string | null): boolean {
  return (type === "expense" || type === "income" || type === "fee") && assetId != null
}

/** Capitalized asset fees dispose at their reviewed value; other fees have no proceeds. */
export function investmentRealizedContribution(movement: Pick<InvestmentMovement, "type" | "asset_id" | "amount_ars" | "amount_usd" | "cost_basis_removed_ars" | "cost_basis_removed_usd" | "operation_component">) {
  const disposal = movement.type === "sell" || movement.type === "expense" && movement.asset_id != null
  const assetFee = movement.type === "fee" && movement.asset_id != null
  const cashSaleFee = movement.type === "fee" && movement.asset_id == null && movement.operation_component === "fee_disposal"
  const valuedFee = assetFee && movement.operation_component === "fee_acquisition"
  return {
    realized_proceeds_ars: disposal || valuedFee ? Math.abs(Number(movement.amount_ars)) : cashSaleFee ? Number(movement.amount_ars) : 0,
    realized_proceeds_usd: disposal || valuedFee ? Math.abs(Number(movement.amount_usd)) : cashSaleFee ? Number(movement.amount_usd) : 0,
    realized_cost_ars: disposal || assetFee ? Number(movement.cost_basis_removed_ars ?? 0) : 0,
    realized_cost_usd: disposal || assetFee ? Number(movement.cost_basis_removed_usd ?? 0) : 0,
  }
}

/** Unknown purchase history is not a zero-cost acquisition. */
export function hasUnknownRealizedCost(movement: Pick<InvestmentMovement, "type" | "asset_id" | "cost_basis_known">) {
  return movement.cost_basis_known === false && (movement.type === "sell" || (movement.type === "expense" || movement.type === "fee") && movement.asset_id != null)
}

export function resolveAssetValuation(asset: Pick<Asset, "type" | "quantity" | "cost_basis_ars" | "cost_basis_usd" | "stated_value_ars" | "stated_value_usd" | "cost_basis_known">, unit: LiveUnitPrice | null) {
  if (QUANTITY_ASSET_TYPES.includes(asset.type)) {
    const quantity = Number(asset.quantity ?? 0)
    const available = unit != null && Number.isFinite(unit.price) && unit.price > 0
    return { value_ars: available && unit.currency === "ARS" ? unit.price * quantity : 0,
      value_usd: available && unit.currency === "USD" ? unit.price * quantity : 0,
      price_unavailable: quantity > 0 && !available }
  }
  const ars = Number(asset.stated_value_ars ?? 0), usd = Number(asset.stated_value_usd ?? 0)
  const declared = asset.stated_value_ars != null || asset.stated_value_usd != null
  const unavailable = !declared && asset.cost_basis_known === false
  return { value_ars: unavailable ? 0 : declared ? ars : Number(asset.cost_basis_ars), value_usd: unavailable ? 0 : declared ? usd : Number(asset.cost_basis_usd), price_unavailable: unavailable }
}

export function valuationChartPoint(point: ValuationSnapshotPoint, currency: "ars" | "usd") {
  return { recorded_at: point.recorded_at,
    value: point.valuation_complete === false ? null : currency === "usd" ? point.value_usd : point.value_ars,
    cost: point.valuation_complete === false || point.cost_basis_known === false ? null : currency === "usd" ? point.cost_usd : point.cost_ars }
}

/** Portfolio cash combines internal movements and transfers, excluding asset-linked expenses and income. */
export function computeAccountCash(
  accountId: string,
  movements: CashMovementRow[],
  transfers: CashTransferRow[],
): { ars: number; usd: number } {
  let ars = 0
  let usd = 0
  for (const m of movements) {
    if (isAssetLinkedCardMovement(m.type, m.asset_id)) continue
    ars += Number(m.amount_ars ?? 0)
    usd += Number(m.amount_usd ?? 0)
  }
  for (const t of transfers) {
    if (t.destination_account_id === accountId) {
      ars += Number(t.amount_ars ?? 0)
      usd += Number(t.amount_usd_oficial ?? 0)
    }
    if (t.account_id === accountId) {
      ars -= Number(t.amount_ars ?? 0)
      usd -= Number(t.amount_usd_oficial ?? 0)
    }
  }
  return { ars, usd }
}


export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]

/** Split stored two-decimal basis once; the remainder must conserve its cents. */
export function splitCostBasis(amount: number, quantity: number, totalQuantity: number): { removed: number; remaining: number } {
  const cents = Math.round(amount * 100)
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(cents)
    || !Number.isFinite(quantity) || !Number.isFinite(totalQuantity) || totalQuantity <= 0 || totalQuantity >= 1e21) {
    throw new Error("Costo base o cantidad fuera de la precisión disponible")
  }
  const units = BigInt(totalQuantity.toFixed(8).replace(".", ""))
  if (units === BigInt(0)) throw new Error("La cantidad de la posición debe ser positiva")
  const removedUnits = BigInt(Math.min(totalQuantity, Math.max(0, quantity)).toFixed(8).replace(".", ""))
  const two = BigInt(2)
  const removedCents = Number((two * BigInt(cents) * removedUnits + units) / (two * units))
  return { removed: removedCents / 100, remaining: (cents - removedCents) / 100 }
}

/** Use the same instrument identity for position merging and quote lookup. */
export function getPositionIdentity(type: AssetType, name: string, ticker?: string | null, coinId?: string | null): { field: "coin_id" | "name" | "ticker"; value: string } | null {
  if (type === "crypto" && coinId?.trim()) return { field: "coin_id", value: coinId.trim() }
  if (type === "fci" && name.trim()) return { field: "name", value: name.trim() }
  return ticker?.trim() ? { field: "ticker", value: ticker.trim() } : null
}


export interface UnitPriceCandidates {
  cryptoPriceUsd?: number | null
  marketPriceArs?: number | null
  manualUnitPriceUsd?: number | null
  manualUnitPriceArs?: number | null
}


export interface MovementAmount {
  currency: "ARS" | "USD"
  amount: number
}

export function estimateQuotedAmount(quantity: number, currency: "ARS" | "USD", quote: LiveUnitPrice | null, rate?: number): number | null {
  if (!quote || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(quote.price) || quote.price <= 0) return null
  const native = quantity * quote.price
  const converted = quote.currency === currency ? native : rate && Number.isFinite(rate) && rate > 0
    ? currency === "ARS" ? native * rate : native / rate : null
  return converted != null && Number.isFinite(converted) ? converted : null
}

export interface AssetMovementDraft {
  quantity: string
  amount: string
  currency: "ARS" | "USD" | null
  lastEdited: "quantity" | "amount"
  independent: boolean
}

export function resolveAssetMovementDraft(draft: AssetMovementDraft, quote: LiveUnitPrice | null, rate?: number) {
  const currency = draft.currency ?? quote?.currency ?? "USD"
  const unitPrice = estimateQuotedAmount(1, currency, quote, rate)
  let { quantity, amount } = draft
  if (!draft.independent && unitPrice != null && unitPrice > 0) {
    const source = draft.lastEdited === "quantity" ? quantity : amount
    const numeric = source.trim() ? Number(source) : NaN
    const derived = Number.isFinite(numeric) && numeric >= 0
      ? draft.lastEdited === "quantity" ? numeric * unitPrice : numeric / unitPrice : NaN
    const value = Number.isFinite(derived) ? draft.lastEdited === "quantity" ? derived.toFixed(2) : derived.toFixed(8).replace(/\.?0+$/, "") : ""
    if (draft.lastEdited === "quantity") amount = value
    else quantity = value
  }
  return { quantity, amount, currency, unitPrice }
}

/** Nonfinite, zero and negative quotes are unavailable. */
function positive(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value > 0 ? value : null
}

/**
 * Crypto uses only synced USD. Listed assets prefer market ARS, then manual
 * USD/ARS; physical assets use declared value instead of a unit price.
 */
export function resolveAssetUnitPrice(
  type: AssetType,
  candidates: UnitPriceCandidates,
): LiveUnitPrice | null {
  if (type === "crypto") {
    const usd = positive(candidates.cryptoPriceUsd)
    return usd != null ? { currency: "USD", price: usd } : null
  }

  if (!QUANTITY_ASSET_TYPES.includes(type)) return null

  const marketArs = positive(candidates.marketPriceArs)
  if (marketArs != null) return { currency: "ARS", price: marketArs }

  const manualUsd = positive(candidates.manualUnitPriceUsd)
  if (manualUsd != null) return { currency: "USD", price: manualUsd }

  const manualArs = positive(candidates.manualUnitPriceArs)
  if (manualArs != null) return { currency: "ARS", price: manualArs }

  return null
}

/** Manual amount wins; otherwise use quantity × quote price in its native currency.
 * Missing prices return null. Mixed-currency P&L is normalized on read. */
export function resolveMovementAmount(
  quantity: number,
  livePrice: LiveUnitPrice | null,
  override?: MovementAmount | null,
): MovementAmount | null {
  if (override) return override
  if (!livePrice) return null
  return { currency: livePrice.currency, amount: quantity * livePrice.price }
}


export interface DualInvestmentPrices {
  sourceUnitPriceUsd?: number | null
  counterUnitPriceUsd?: number | null
}


export interface DualInvestmentValuationInput {
  direction: DualInvestmentDirection
  principalQuantity: number
  strikePrice: number
  principalCostBasisArs: number
  principalCostBasisUsd: number
}

/**
 * sell_high caps the locked asset at its strike. buy_low quotes the counterasset:
 * scale principal by min(1, counterSpot / strike), never by the strike itself.
 * Missing source or buy_low counter prices yield an unavailable valuation.
 */
export function resolveDualInvestmentLockedValue(
  di: DualInvestmentValuationInput,
  prices: DualInvestmentPrices,
): { value_ars: number; value_usd: number; price_unavailable: false } | { value_ars: null; value_usd: null; price_unavailable: true } {
  const sourcePrice = positive(prices.sourceUnitPriceUsd)
  if (sourcePrice == null) {
    return { value_ars: null, value_usd: null, price_unavailable: true }
  }

  const counterPrice = positive(prices.counterUnitPriceUsd)
  if (di.direction === "buy_low" && counterPrice == null) {
    return { value_ars: null, value_usd: null, price_unavailable: true }
  }

  const principalValueUsd = sourcePrice * di.principalQuantity
  const strike = positive(di.strikePrice)
  if (strike == null) return { value_ars: 0, value_usd: principalValueUsd, price_unavailable: false }

  if (di.direction === "sell_high") {
    return { value_ars: 0, value_usd: Math.min(sourcePrice, strike) * di.principalQuantity, price_unavailable: false }
  }

  if (counterPrice == null) return { value_ars: null, value_usd: null, price_unavailable: true }
  return { value_ars: 0, value_usd: principalValueUsd * Math.min(1, counterPrice / strike), price_unavailable: false }
}

type RateRow = Pick<ExchangeRate, "rate_type" | "buy_rate" | "sell_rate"> & Partial<Pick<ExchangeRate, "source" | "created_at">>

/** Newest rows first; values and provenance use the same selected row. */
export function resolveInvestmentRates(rows: RateRow[]): InvestmentRates | null {
  const latest = new Map<string, RateRow>()
  for (const row of rows) if (!latest.has(row.rate_type)) latest.set(row.rate_type, row)
  const pick = (type: string) => {
    const row = latest.get(type)
    const value = Number(row?.sell_rate ?? row?.buy_rate ?? NaN)
    return row && Number.isFinite(value) && value > 0 ? { row, value } : null
  }
  const oficial = pick("usd_oficial")
  const crypto = pick("usd_crypto")
  if (!oficial || !crypto) return null
  const mep = pick("usd_mep")
  const reference = (selected: NonNullable<ReturnType<typeof pick>>, label: string) => ({
    label: `${label} · ${selected.row.source === "manual" ? "ingresada a mano" : "fuente de cotizaciones"}`,
    recordedAt: selected.row.created_at ?? null,
  })
  return { oficial: oficial.value, crypto: crypto.value, mep: (mep ?? oficial).value, references: {
    oficial: reference(oficial, "USD Oficial"), crypto: reference(crypto, "USD Cripto"),
    mep: reference(mep ?? oficial, mep ? "USD MEP" : "USD Oficial (sin referencia MEP)"),
  } }
}


export type RateKey = "crypto" | "oficial" | "mep"

export function rateValue(rates: InvestmentRates, key: RateKey): number {
  const value = rates[key]
  if (!Number.isFinite(value) || value <= 0) throw new Error("Cotización no disponible")
  return value
}


export function toUsd(ars: number, usd: number, rate: number): number {
  return usd + (rate > 0 ? ars / rate : 0)
}


export function toArs(ars: number, usd: number, rate: number): number {
  return ars + usd * rate
}


export function pnl(
  valueArs: number,
  valueUsd: number,
  costArs: number,
  costUsd: number,
  rate: number,
): { abs: number; pct: number } {
  const value = toUsd(valueArs, valueUsd, rate)
  const cost = toUsd(costArs, costUsd, rate)
  const abs = value - cost
  return { abs, pct: cost > 0 ? (abs / cost) * 100 : 0 }
}

export type HistoryCorrectionAction = "edit" | "delete"

export interface LinkedHistoryMovement {
  movement: InvestmentMovement
  contract: DualInvestment | null
}

export type HistoryCorrectionContext =
  | {
      kind: "movement"
      movement: InvestmentMovement
      pairedMovement: InvestmentMovement | null
      positions: Asset[]
      contract: DualInvestment | null
      linkedMovements: LinkedHistoryMovement[]
      mode: EditMode
      operationTransfer?: Transaction | null
    }
  | {
      kind: "transfer"
      transaction: Transaction
      systemTransfer: boolean
      mode: EditMode
    }

export interface CorrectedPosition {
  id: string
  expectedUpdatedAt: string
  quantity: number | null
  costBasisArs: number
  costBasisUsd: number
  currentUnitPriceArs: number | null
  currentUnitPriceUsd: number | null
  statedValueArs: number | null
  statedValueUsd: number | null
  status: "open" | "closed"
}

/** Exact inverse defaults only when the whole family is reconstructible and has no later consumers. */
export function investmentOperationDeletionDefaults(context: Extract<HistoryCorrectionContext, { kind: "movement" }>): CorrectedPosition[] | null {
  const operationId = context.movement.operation_id
  if (!operationId || context.linkedMovements.some(({ movement }) => movement.operation_id !== operationId)) return null
  const family = [...new Map([context.movement, context.pairedMovement, ...context.linkedMovements.map(({ movement }) => movement)]
    .filter((movement): movement is InvestmentMovement => movement != null).map((movement) => [movement.id, movement])).values()]
  if (family.some((movement) => !["buy", "sell", "expense", "income", "fee", "opening", "conversion"].includes(movement.type))) return null
  const units = (value: number) => BigInt(value.toFixed(8).replace(".", ""))
  const deltas = new Map(context.positions.map((position) => [position.id, { quantity: BigInt(0), ars: 0, usd: 0 }]))
  for (const movement of family) {
    if (![movement.quantity_delta ?? 0, movement.amount_ars, movement.amount_usd, movement.cost_basis_removed_ars ?? 0, movement.cost_basis_removed_usd ?? 0].every((value) => Number.isFinite(Number(value)))) return null
    if (movement.asset_id) {
      const delta = deltas.get(movement.asset_id)
      if (!delta) return null
      delta.quantity += units(Number(movement.quantity_delta ?? 0))
      if (movement.type === "buy") {
        delta.ars -= Math.round(Number(movement.amount_ars) * 100)
        delta.usd -= Math.round(Number(movement.amount_usd) * 100)
      } else if (["sell", "expense", "fee"].includes(movement.type)) {
        delta.ars -= Math.round(Number(movement.cost_basis_removed_ars ?? 0) * 100)
        delta.usd -= Math.round(Number(movement.cost_basis_removed_usd ?? 0) * 100)
      }
    }
    if (movement.type === "fee" && movement.operation_component === "fee_acquisition") {
      const delta = movement.counter_asset_id ? deltas.get(movement.counter_asset_id) : undefined
      if (!delta) return null
      delta.ars += Math.round(Math.abs(Number(movement.amount_ars)) * 100)
      delta.usd += Math.round(Math.abs(Number(movement.amount_usd)) * 100)
    }
  }
  const result: CorrectedPosition[] = []
  for (const position of context.positions) {
    if (position.quantity == null || !Number.isFinite(Number(position.quantity))) return null
    const delta = deltas.get(position.id)!
    const quantity = units(Number(position.quantity)) - delta.quantity
    const ars = Math.round(Number(position.cost_basis_ars) * 100) - delta.ars
    const usd = Math.round(Number(position.cost_basis_usd) * 100) - delta.usd
    if (quantity < BigInt(0) || ars < 0 || usd < 0 || quantity === BigInt(0) && (ars !== 0 || usd !== 0)) return null
    result.push({ id: position.id, expectedUpdatedAt: position.updated_at, quantity: Number(quantity) / 1e8,
      costBasisArs: ars / 100, costBasisUsd: usd / 100, status: quantity > BigInt(0) ? "open" : "closed",
      currentUnitPriceArs: position.current_unit_price_ars, currentUnitPriceUsd: position.current_unit_price_usd,
      statedValueArs: position.stated_value_ars, statedValueUsd: position.stated_value_usd })
  }
  return result
}

// Reject oversized atomic corrections rather than truncating their dependency sets.
export const MAX_HISTORY_CORRECTION_ITEMS = 1000

export interface MovementCorrectionInput {
  kind: "movement"
  action: HistoryCorrectionAction
  id: string
  expectedUpdatedAt: string
  confirmedPositions: boolean
  transfer?: {
    id: string
    expectedUpdatedAt: string
    amount: number
    currency: "ARS" | "USD"
    notes: string | null
    occurredAt?: string | null
  }
  movement: {
    amountArs: number
    amountUsd: number
    quantityDelta: number | null
    counterQuantityDelta: number | null
    costBasisRemovedArs: number | null
    costBasisRemovedUsd: number | null
    categoryId: string | null
    date: string
    notes: string | null
    feeTerms?: InvestmentFeeTerms
  }
  move: { quantityFrom: number; quantityTo: number; expectedPairedUpdatedAt: string } | null
  positions: CorrectedPosition[]
  linkedMovements: Array<{
    id: string
    expectedUpdatedAt: string
    amountArs: number
    amountUsd: number
    quantityDelta: number | null
    counterQuantityDelta: number | null
    costBasisRemovedArs: number | null
    costBasisRemovedUsd: number | null
    contractExpectedUpdatedAt: string | null
    principalCostBasisArs: number | null
    principalCostBasisUsd: number | null
    confirmed: boolean
    feeTerms?: InvestmentFeeTerms
  }>
  contract: {
    expectedUpdatedAt: string
    principalQuantity: number
    principalCostBasisArs: number
    principalCostBasisUsd: number
    settledQuantity: number | null
    settledAt: string | null
    exercised: boolean | null
    strikePrice: number
    apy: number
    notes: string | null
  } | null
}

export interface TransferCorrectionInput {
  kind: "transfer"
  action: HistoryCorrectionAction
  id: string
  expectedUpdatedAt: string
  amount: number
  currency: "ARS" | "USD"
  date: string
  notes: string | null
}

export type HistoryCorrectionInput = MovementCorrectionInput | TransferCorrectionInput
