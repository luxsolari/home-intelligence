import type { Account, AccountType, ExchangeRate, TransactionType } from "@/lib/types"

export interface AccountBalanceTransaction {
  transaction_type: TransactionType
  transaction_date: string | null
  account_id: string | null
  destination_account_id: string | null
  amount_ars: number | null
  amount_usd_oficial: number | null
  is_account_opening_balance?: boolean | null
  is_projected?: boolean | null
  amount_usd_crypto?: number | null
  is_balance_deducting?: boolean | null
  category?: { is_savings_transfer?: boolean | null; is_internal_transfer?: boolean | null } | null
}

export interface GlobalTotals {
  income: CurrencyTotals
  expense: CurrencyTotals
  transfer: CurrencyTotals
  transfer_deducting: CurrencyTotals
  transfer_deducting_non_savings: CurrencyTotals
  balance: CurrencyTotals
}

interface CurrencyTotals {
  ars: number
  usd_oficial: number
  usd_crypto: number
}

const emptyCurrencyTotals = (): CurrencyTotals => ({
  ars: 0,
  usd_oficial: 0,
  usd_crypto: 0,
})

type BalanceAccount = Pick<
  Account,
  "id" | "type" | "currency" | "initial_balance" | "initial_balance_date" | "impacts_balance"
>

function getAmountForAccount(
  transaction: AccountBalanceTransaction,
  account: BalanceAccount,
): number {
  return account.currency === "USD"
    ? Number(transaction.amount_usd_oficial ?? 0)
    : Number(transaction.amount_ars ?? 0)
}

function isOnOrAfterOpeningDate(
  transaction: AccountBalanceTransaction,
  account: BalanceAccount,
): boolean {
  return transaction.transaction_date !== null && transaction.transaction_date >= account.initial_balance_date
}

/** Apply a transaction identically to current and day-end balances. */
function applyTransactionToBalances(
  transaction: AccountBalanceTransaction,
  accountMap: Map<string, BalanceAccount>,
  balances: Record<string, number>,
): void {
  if (transaction.is_account_opening_balance || transaction.is_projected) return

  if (transaction.account_id) {
    const origin = accountMap.get(transaction.account_id)
    if (origin && isOnOrAfterOpeningDate(transaction, origin)) {
      const amount = getAmountForAccount(transaction, origin)
      balances[origin.id] += transaction.transaction_type === "income" ? amount : -amount
    }
  }

  // An expense with a destination account also credits that account,
  // as with a credit-card payment.
  if (
    (transaction.transaction_type === "transfer" || transaction.transaction_type === "expense") &&
    transaction.destination_account_id
  ) {
    const destination = accountMap.get(transaction.destination_account_id)
    if (destination && isOnOrAfterOpeningDate(transaction, destination)) {
      balances[destination.id] += getAmountForAccount(transaction, destination)
    }
  }
}

export function calculateAccountBalances(
  accounts: BalanceAccount[],
  transactions: AccountBalanceTransaction[],
): Record<string, number> {
  const accountMap = new Map(accounts.map((account) => [account.id, account]))
  const balances = Object.fromEntries(
    accounts.map((account) => [account.id, Number(account.initial_balance)]),
  )

  for (const transaction of transactions) {
    applyTransactionToBalances(transaction, accountMap, balances)
  }

  return balances
}

/** End-of-day balance split by account currency. */
export interface DayEndBalance {
  ars: number
  usd: number
  partial_ars: boolean
  partial_usd: boolean
}

/** The future classification is supplied only by the database snapshot clock. */
export interface SnapshotDayEndBalance extends DayEndBalance {
  future: boolean
}

/** Closing balances use all history, regardless of visible transaction filters.
 * Each account stays in its own currency. */
export function calculateDayEndBalances(
  accounts: BalanceAccount[],
  transactions: AccountBalanceTransaction[],
  dates: string[],
): Record<string, DayEndBalance> {
  const result: Record<string, DayEndBalance> = {}
  if (accounts.length === 0 || dates.length === 0) return result

  const accountMap = new Map(accounts.map((account) => [account.id, account]))
  const balances = Object.fromEntries(
    accounts.map((account) => [account.id, Number(account.initial_balance)]),
  )

  const undatedAccounts = new Set<string>()
  for (const transaction of transactions) {
    if (transaction.transaction_date !== null || transaction.is_projected || transaction.is_account_opening_balance) continue
    const origin = transaction.account_id && accountMap.get(transaction.account_id)
    if (origin && getAmountForAccount(transaction, origin) !== 0) undatedAccounts.add(origin.id)
    const destination = transaction.destination_account_id && accountMap.get(transaction.destination_account_id)
    if (destination && (transaction.transaction_type === "transfer" || transaction.transaction_type === "expense")
      && getAmountForAccount(transaction, destination) !== 0) undatedAccounts.add(destination.id)
  }
  const orderedDates = [...new Set(dates)].sort()
  const orderedTransactions = transactions
    .filter((transaction): transaction is AccountBalanceTransaction & { transaction_date: string } => transaction.transaction_date !== null)
    .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))

  let cursor = 0
  for (const date of orderedDates) {
    while (cursor < orderedTransactions.length && orderedTransactions[cursor].transaction_date <= date) {
      applyTransactionToBalances(orderedTransactions[cursor], accountMap, balances)
      cursor += 1
    }

    const snapshot: DayEndBalance = { ars: 0, usd: 0, partial_ars: false, partial_usd: false }
    for (const account of accounts) {
      if (account.initial_balance_date > date || undatedAccounts.has(account.id)) {
        if (account.currency === "USD") snapshot.partial_usd = true
        else snapshot.partial_ars = true
        continue
      }
      const balance = balances[account.id]
      if (account.currency === "USD") snapshot.usd += balance
      else snapshot.ars += balance
    }
    result[date] = snapshot
  }

  return result
}

export function getCreditCardDebt(balance: number): number {
  return Math.max(0, -balance)
}

export function getBalancePerimeterTransferFactor(
  originImpactsBalance: boolean | null,
  destinationImpactsBalance: boolean | null,
  isBalanceDeducting: boolean,
): number {
  if (originImpactsBalance === null || destinationImpactsBalance === null) {
    if (originImpactsBalance === false || destinationImpactsBalance === false) return 0
    return isBalanceDeducting ? -1 : 0
  }
  if (originImpactsBalance === destinationImpactsBalance) return 0
  return originImpactsBalance ? -1 : 1
}

export function buildImpactsBalanceMap(
  accounts: Array<{ id: string; impacts_balance?: boolean | null }>,
): Map<string, boolean> {
  return new Map(
    accounts.map((account) => [account.id, Boolean(account.impacts_balance)]),
  )
}

export function getGlobalBalanceFactor(
  transaction: {
    transaction_type: TransactionType
    account_id?: string | null
    destination_account_id?: string | null
    is_balance_deducting?: boolean | null
  },
  impactsBalanceByAccount: Map<string, boolean>,
): number {
  const originImpacts = transaction.account_id
    ? impactsBalanceByAccount.get(transaction.account_id) ?? null
    : null

  if (transaction.transaction_type === "income") {
    return originImpacts === false ? 0 : 1
  }
  if (transaction.transaction_type === "expense") {
    if (transaction.destination_account_id) {
      // Card payments move value inside the balance perimeter but remain expenses.
      const destinationImpacts = impactsBalanceByAccount.get(transaction.destination_account_id) ?? null
      return getBalancePerimeterTransferFactor(originImpacts, destinationImpacts, false)
    }
    return originImpacts === false ? 0 : -1
  }

  const destinationImpacts = transaction.destination_account_id
    ? impactsBalanceByAccount.get(transaction.destination_account_id) ?? null
    : null

  return getBalancePerimeterTransferFactor(
    originImpacts,
    destinationImpacts,
    Boolean(transaction.is_balance_deducting),
  )
}

/** Expense reports use the origin even when a card payment is balance-neutral. */
function originImpactsBalance(
  transaction: { account_id?: string | null },
  impactsBalanceByAccount: Map<string, boolean>,
): boolean {
  const impacts = transaction.account_id
    ? impactsBalanceByAccount.get(transaction.account_id) ?? null
    : null
  return impacts !== false
}

export function aggregateGlobalTotals(
  transactions: AccountBalanceTransaction[],
  impactsBalanceByAccount: Map<string, boolean>,
): GlobalTotals {
  const globalTransactions = transactions
  const totals: GlobalTotals = {
    income: emptyCurrencyTotals(),
    expense: emptyCurrencyTotals(),
    transfer: emptyCurrencyTotals(),
    transfer_deducting: emptyCurrencyTotals(),
    transfer_deducting_non_savings: emptyCurrencyTotals(),
    balance: emptyCurrencyTotals(),
  }

  for (const transaction of globalTransactions) {
    const amounts = {
      ars: Number(transaction.amount_ars ?? 0),
      usd_oficial: Number(transaction.amount_usd_oficial ?? 0),
      usd_crypto: Number(transaction.amount_usd_crypto ?? 0),
    }
    const factor = getGlobalBalanceFactor(transaction, impactsBalanceByAccount)

    for (const currency of Object.keys(amounts) as Array<keyof CurrencyTotals>) {
      const amount = amounts[currency]
      const contribution = factor * amount
      totals.balance[currency] += contribution

      if (!transaction.is_account_opening_balance) {
        if (transaction.transaction_type === "income" && factor !== 0) {
          totals.income[currency] += amount
        } else if (
          transaction.transaction_type === "expense"
          && originImpactsBalance(transaction, impactsBalanceByAccount)
        ) {
          totals.expense[currency] += amount
        } else if (transaction.transaction_type === "transfer") {
          totals.transfer[currency] += amount
        }
      }
    }
  }

  for (const currency of ["ars", "usd_oficial", "usd_crypto"] as const) {
    totals.transfer_deducting[currency] =
      totals.income[currency] - totals.expense[currency] - totals.balance[currency]
  }

  // Exclude historical savings transfers from optional projections while
  // retaining current balance-perimeter adjustments.
  const nonSavingsTransactions = globalTransactions.filter(
    (transaction) =>
      !transaction.category?.is_savings_transfer
      && !transaction.is_account_opening_balance,
  )
  const nonSavingsBalance = nonSavingsTransactions.reduce(
    (sum, transaction) => {
      const factor = getGlobalBalanceFactor(transaction, impactsBalanceByAccount)
      sum.ars += factor * Number(transaction.amount_ars ?? 0)
      sum.usd_oficial += factor * Number(transaction.amount_usd_oficial ?? 0)
      sum.usd_crypto += factor * Number(transaction.amount_usd_crypto ?? 0)
      return sum
    },
    emptyCurrencyTotals(),
  )
  const nonSavingsIncome = nonSavingsTransactions.reduce(
    (sum, transaction) => {
      if (
        transaction.transaction_type === "income"
        && !transaction.is_account_opening_balance
        && getGlobalBalanceFactor(transaction, impactsBalanceByAccount) !== 0
      ) {
        sum.ars += Number(transaction.amount_ars ?? 0)
        sum.usd_oficial += Number(transaction.amount_usd_oficial ?? 0)
        sum.usd_crypto += Number(transaction.amount_usd_crypto ?? 0)
      }
      return sum
    },
    emptyCurrencyTotals(),
  )
  const nonSavingsExpense = nonSavingsTransactions.reduce(
    (sum, transaction) => {
      if (
        transaction.transaction_type === "expense"
        && originImpactsBalance(transaction, impactsBalanceByAccount)
      ) {
        sum.ars += Number(transaction.amount_ars ?? 0)
        sum.usd_oficial += Number(transaction.amount_usd_oficial ?? 0)
        sum.usd_crypto += Number(transaction.amount_usd_crypto ?? 0)
      }
      return sum
    },
    emptyCurrencyTotals(),
  )
  for (const currency of ["ars", "usd_oficial", "usd_crypto"] as const) {
    totals.transfer_deducting_non_savings[currency] =
      nonSavingsIncome[currency] - nonSavingsExpense[currency] - nonSavingsBalance[currency]
  }

  return totals
}

export function matchesRequiredAccountType(
  accountType: AccountType,
  requiredType: string | null | undefined,
): boolean {
  return !requiredType || accountType === requiredType
}

export function matchesTransferCounterparty(
  accountType: AccountType,
  specialEndpointType: string | null | undefined,
): boolean {
  // Same-type special accounts use a separate transfer category.
  if (specialEndpointType === "savings" || specialEndpointType === "investment") {
    return accountType !== specialEndpointType
  }
  return true
}

export function deriveTransferDestinationAmount(
  originDraft: string,
  originCurrency: Account["currency"] | null,
  rate: Pick<ExchangeRate, "buy_rate" | "sell_rate"> | null,
): string {
  const origin = Number.parseFloat(originDraft)
  if (!originCurrency || !rate || !Number.isFinite(origin) || origin <= 0) return ""
  const quote = originCurrency === "ARS" ? rate.sell_rate : rate.buy_rate
  if (!Number.isFinite(quote) || quote <= 0) return ""
  const destination = originCurrency === "ARS" ? origin / quote : origin * quote
  return Number.isFinite(destination) ? destination.toFixed(2) : ""
}

export function canConvertAccountType(
  from: AccountType,
  to: AccountType,
): { allowed: boolean; reason?: string } {
  if (from === to) return { allowed: true }
  return { allowed: false, reason: "Esta conversión de tipo de cuenta no está permitida" }
}

export interface CurrencyBalance {
  ars: number
  usd_oficial: number
  usd_crypto: number
}

export function computeNetBalance(totals: {
  income: CurrencyBalance
  expense: CurrencyBalance
  transfer_deducting: CurrencyBalance
}): CurrencyBalance {
  return {
    ars: totals.income.ars - totals.expense.ars - totals.transfer_deducting.ars,
    usd_oficial: totals.income.usd_oficial - totals.expense.usd_oficial - totals.transfer_deducting.usd_oficial,
    usd_crypto: totals.income.usd_crypto - totals.expense.usd_crypto - totals.transfer_deducting.usd_crypto,
  }
}

export function computeRunningBalances(
  carryIn: CurrencyBalance,
  deltas: CurrencyBalance[],
): CurrencyBalance[] {
  const result: CurrencyBalance[] = []
  let running = { ...carryIn }
  for (const delta of deltas) {
    running = {
      ars: running.ars + delta.ars,
      usd_oficial: running.usd_oficial + delta.usd_oficial,
      usd_crypto: running.usd_crypto + delta.usd_crypto,
    }
    result.push({ ...running })
  }
  return result
}

// Net worth from account and investment balances
type NetWorthAccount = {
  type: string
  currency: "ARS" | "USD"
  balance: number
}

interface CalculateNetWorthInput {
  liquid: {
    ars: number
    usd: number
  }
  investments: {
    ars: number
    usd: number
  }
  rate: number
}

export interface NetWorthBreakdown {
  liquidArs: number
  liquidUsdOficial: number
  liquidUsdCrypto: number
  liquidArsUsd: number
  liquidDirectUsd: number
  liquidUsd: number
  investmentArs: number
  investmentUsd: number
  investmentArsUsd: number
  investmentDirectUsd: number
  investmentsUsd: number
  totalUsd: number
  rate: number
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? value : 0
}

function arsToUsd(ars: number, rate: number): number {
  const normalizedRate = safeNumber(rate)
  if (normalizedRate <= 0) return 0
  return safeNumber(ars) / normalizedRate
}

export function calculateLiquidNetWorthFromAccounts(accounts: NetWorthAccount[]) {
  return accounts.reduce(
    (total, account) => {
      if (account.type === "investment") return total

      if (account.currency === "USD") {
        total.usd += safeNumber(account.balance)
      } else {
        total.ars += safeNumber(account.balance)
      }
      return total
    },
    { ars: 0, usd: 0 },
  )
}

export function calculateNetWorthUsd(input: CalculateNetWorthInput): NetWorthBreakdown {
  if (!Number.isFinite(input.rate) || input.rate <= 0) {
    throw new Error("Cotización ARS/USD no disponible")
  }
  const rate = input.rate
  const liquidArs = safeNumber(input.liquid.ars)
  const liquidDirectUsd = safeNumber(input.liquid.usd)
  const investmentArs = safeNumber(input.investments.ars)
  const investmentUsd = safeNumber(input.investments.usd)

  const liquidArsUsd = arsToUsd(liquidArs, rate)
  const liquidUsd = liquidArsUsd + liquidDirectUsd
  const investmentArsUsd = arsToUsd(investmentArs, rate)
  const investmentDirectUsd = investmentUsd
  const investmentsUsd = investmentArsUsd + investmentDirectUsd

  return {
    liquidArs,
    liquidUsdOficial: liquidDirectUsd,
    liquidUsdCrypto: 0,
    liquidArsUsd,
    liquidDirectUsd,
    liquidUsd,
    investmentArs,
    investmentUsd,
    investmentArsUsd,
    investmentDirectUsd,
    investmentsUsd,
    totalUsd: liquidUsd + investmentsUsd,
    rate,
  }
}

// Multi-currency form calculations
export type CurrencyField = "ars" | "usdOficial" | "usdCrypto"

export interface CurrencyAmounts {
  ars: number
  usdOficial: number
  usdCrypto: number
}

export type CurrencyAmountDrafts = Record<CurrencyField, string>

export interface CurrencyPins {
  ars: boolean
  usdOficial: boolean
  usdCrypto: boolean
}

export interface CurrencyMarketRates {
  oficialBuy: number
  oficialSell: number
  cryptoBuy: number
  cryptoSell: number
}

const round = (value: number) => Number(value.toFixed(6))

export function currencyAmountsToDrafts(values: CurrencyAmounts): CurrencyAmountDrafts {
  return {
    ars: values.ars === 0 ? "" : String(values.ars),
    usdOficial: values.usdOficial === 0 ? "" : String(values.usdOficial),
    usdCrypto: values.usdCrypto === 0 ? "" : String(values.usdCrypto),
  }
}

export function recalculateCurrencyAmounts(
  source: CurrencyField,
  values: CurrencyAmounts,
  pins: CurrencyPins,
  rates: CurrencyMarketRates,
): CurrencyAmounts {
  const next = { ...values }
  let arsBase = values.ars

  if (source === "ars") {
    arsBase = values.ars
  } else if (source === "usdOficial") {
    arsBase = values.usdOficial * rates.oficialBuy
    if (!pins.ars) next.ars = round(arsBase)
  } else {
    arsBase = values.usdCrypto * rates.cryptoBuy
    if (!pins.ars) next.ars = round(arsBase)
  }

  if (source !== "usdOficial" && !pins.usdOficial) {
    next.usdOficial = rates.oficialSell > 0 ? round(arsBase / rates.oficialSell) : 0
  }
  if (source !== "usdCrypto" && !pins.usdCrypto) {
    next.usdCrypto = rates.cryptoSell > 0 ? round(arsBase / rates.cryptoSell) : 0
  }

  return next
}

export function updateCurrencyAmountFromDraft(
  source: CurrencyField,
  draft: string,
  values: CurrencyAmounts,
  pins: CurrencyPins,
  rates: CurrencyMarketRates,
): { values: CurrencyAmounts; drafts: CurrencyAmountDrafts } {
  const sourceValues = { ...values, [source]: Number.parseFloat(draft) || 0 }
  const nextValues = recalculateCurrencyAmounts(source, sourceValues, pins, rates)

  return {
    values: nextValues,
    drafts: {
      ...currencyAmountsToDrafts(nextValues),
      [source]: draft,
    },
  }
}

export function calculateEffectiveRates(values: CurrencyAmounts): {
  oficial: number | null
  crypto: number | null
} {
  return {
    oficial: values.usdOficial > 0 ? round(values.ars / values.usdOficial) : null,
    crypto: values.usdCrypto > 0 ? round(values.ars / values.usdCrypto) : null,
  }
}
