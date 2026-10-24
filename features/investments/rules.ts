import type {
  Asset,
  AssetType,
  DualInvestment,
  DualInvestmentDirection,
  EditMode,
  ExchangeRate,
  InvestmentMovement,
  InvestmentRates,
  LiveUnitPrice,
  Transaction,
  TransactionType,
} from "@/lib/types"

type InvestmentTransferOperation = "deposit" | "withdraw" | "between"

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
  return (type === "expense" || type === "income") && assetId != null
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
    } else if (t.account_id === accountId) {
      ars -= Number(t.amount_ars ?? 0)
      usd -= Number(t.amount_usd_oficial ?? 0)
    }
  }
  return { ars, usd }
}


export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]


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

/** Zero or negative quotes are unavailable; valuation can fall back to cost. */
function positive(value: number | null | undefined): number | null {
  return value != null && value > 0 ? value : null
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
 * Missing source price falls back to cost; missing counterprice leaves principal
 * at its own spot.
 */
export function resolveDualInvestmentLockedValue(
  di: DualInvestmentValuationInput,
  prices: DualInvestmentPrices,
): { value_ars: number; value_usd: number } {
  const sourcePrice = positive(prices.sourceUnitPriceUsd)
  if (sourcePrice == null) {
    return { value_ars: di.principalCostBasisArs, value_usd: di.principalCostBasisUsd }
  }

  const principalValueUsd = sourcePrice * di.principalQuantity
  const strike = positive(di.strikePrice)
  if (strike == null) return { value_ars: 0, value_usd: principalValueUsd }

  if (di.direction === "sell_high") {
    return { value_ars: 0, value_usd: Math.min(sourcePrice, strike) * di.principalQuantity }
  }

  const counterPrice = positive(prices.counterUnitPriceUsd)
  if (counterPrice == null) return { value_ars: 0, value_usd: principalValueUsd }

  return { value_ars: 0, value_usd: principalValueUsd * Math.min(1, counterPrice / strike) }
}

type RateRow = Pick<ExchangeRate, "rate_type" | "buy_rate" | "sell_rate">

/** Newest rows first; both required USD rates must be valid. */
export function resolveInvestmentRates(rows: RateRow[]): InvestmentRates | null {
  const latest = new Map<string, RateRow>()
  for (const row of rows) {
    if (!latest.has(row.rate_type)) latest.set(row.rate_type, row)
  }

  const pick = (type: string) => {
    const row = latest.get(type)
    const value = Number(row?.sell_rate ?? row?.buy_rate ?? NaN)
    return Number.isFinite(value) && value > 0 ? value : null
  }
  const oficial = pick("usd_oficial")
  const crypto = pick("usd_crypto")
  if (oficial === null || crypto === null) return null

  return { oficial, crypto, mep: pick("usd_mep") ?? oficial }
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

// Reject oversized atomic corrections rather than truncating their dependency sets.
export const MAX_HISTORY_CORRECTION_ITEMS = 1000

export interface MovementCorrectionInput {
  kind: "movement"
  action: HistoryCorrectionAction
  id: string
  expectedUpdatedAt: string
  confirmedPositions: boolean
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
