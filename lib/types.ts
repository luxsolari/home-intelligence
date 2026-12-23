// Database types for Home Intelligence

export type TransactionType = "expense" | "income" | "transfer"
export type AccountType = "cash" | "bank" | "digital_wallet" | "credit_card" | "savings" | "investment"
export type CurrencyType = "ARS" | "USD"
export type SubscriptionStatus =
  | "activo"
  | "cancelado_pagado"
  | "inactivo"
  | "en_prueba"
  | "gratis"
  | "exploracion"

export type SubscriptionPeriod =
  | "weekly"
  | "monthly"
  | "bimestral"
  | "quarterly"
  | "biannual"
  | "annual"
  | "bi_anual"
  | "free"
  | (string & {})

export interface SubscriptionCategory {
  id: string
  name: string
  display_order: number
  created_at: string
}
export type IncomeSourceType = "employment" | "freelance" | "investment" | "bonus" | "other"

// Roles: admin manages the household; member writes by grant; viewer reads.
export type UserRole = "admin" | "member" | "viewer"

/** Roles an invite can grant. 'admin' is deliberately absent: the only path to
 *  an admin account is the first-run setup flow. */
export type InviteRole = Extract<UserRole, "member" | "viewer">

export interface Invite {
  id: string
  /** SHA-256 of the code. The plaintext is shown once, at creation, and never stored. */
  code_hash: string
  /** When set, only this address may redeem the invite. */
  email: string | null
  role: InviteRole
  created_by: string | null
  created_at: string
  expires_at: string
  redeemed_at: string | null
  redeemed_by: string | null
  revoked_at: string | null
}

export type InviteStatus = "pending" | "redeemed" | "revoked" | "expired"

export interface Account {
  id: string
  name: string
  type: AccountType
  currency: CurrencyType
  initial_balance: number
  initial_balance_date: string
  impacts_balance: boolean
  color: string
  icon: string
  is_active: boolean
  notes: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  creator?: { full_name: string; avatar_color: string | null } | null
  updater?: { full_name: string; avatar_color: string | null } | null
}

export interface PendingDeletion {
  id: string
  resource_type: "transaction" | "subscription" | "category" | "account" | "asset" | "dual_investment"
  resource_id: string
  requested_by: string
  requested_at: string
  status: "pending" | "approved" | "rejected"
  resolved_by: string | null
  resolved_at: string | null
  notes: string | null
}

export interface PendingDeletionWithDetail extends PendingDeletion {
  requester: { full_name: string; avatar_color: string } | null
  resource_label: string // human-readable description of the target resource
}

export type EditMode = "allow" | "request" | "block"
export type OthersAdminEditMode = "request" | "block"
export type PermissionScope = "own" | "others_member" | "others_admin"

export interface PendingEdit {
  id: string
  resource_type: "transaction" | "subscription" | "account" | "asset" | "investment_movement"
  resource_id: string
  requested_by: string | null
  requested_at: string
  status: "pending" | "approved" | "rejected"
  resolved_by: string | null
  resolved_at: string | null
  notes: string | null
  proposed_data: Record<string, unknown>
  original_data: Record<string, unknown> | null
}

export interface PendingEditWithDetail extends PendingEdit {
  requester: { full_name: string; avatar_color: string } | null
  resource_label: string
}

export interface MemberPermission {
  id: string
  user_id: string | null   // null = global default
  resource_type: "transaction" | "subscription" | "category" | "account" | "asset"
  edit_mode: EditMode                          // own records
  others_member_edit_mode: EditMode            // other members' records
  others_admin_edit_mode: OthersAdminEditMode  // admin-owned records (capped, no 'allow')
  created_at: string
  updated_at: string
}

// ─── Data scope ────────────────────────────────────────────────────────────
export type DataScope = "all" | "mine"

export interface Category {
  id: string
  name: string
  type: TransactionType
  balance_deducting_default: boolean
  is_savings_transfer: boolean
  is_internal_transfer: boolean
  is_system: boolean
  default_transfer_direction: "entrada" | "salida" | null
  is_recurring: boolean
  default_payment_method: string | null
  is_tax_deductible: boolean
  income_source_type: IncomeSourceType | null
  monthly_budget: number | null
  budget_currency: string
  color: string
  icon: string
  sort_order: number
  is_active: boolean
  links_to_account_type: string | null
  links_to_destination_account_type: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface ExchangeRate {
  id: string
  rate_type: "usd_oficial" | "usd_crypto" | "usd_tarjeta" | "usd_mep"
  buy_rate: number
  sell_rate: number
  spread: number
  source: "api" | "manual"
  recorded_at: string
  sync_run_id?: string | null
  created_by: string | null
  created_at: string
}

export interface CryptoPrice {
  id: string
  coin_id: string
  symbol: string
  name: string
  price_usd: number
  price_ars: number
  market_cap_usd: number | null
  change_24h_usd: number | null
  change_24h_ars: number | null
  recorded_at: string
  sync_run_id?: string | null
  created_at: string
  updated_at: string
}

/** Live price for stock/cedear/bond (ticker-keyed) or fci (fund-name-keyed). */
export interface MarketPrice {
  id: string
  asset_class: "stock" | "cedear" | "bond" | "fci"
  symbol: string
  price_ars: number
  pct_change: number | null
  recorded_at: string
  sync_run_id?: string | null
  created_at: string
}

export interface Transaction {
  operation_id?: string | null
  operation_component?: InvestmentOperationComponent | null
  investment_transfer_provenance?: { transaction_id: string } | null
  transaction_fx_projection?: { ars: number | null; usd_oficial: number | null; usd_crypto: number | null } | null
  id: string
  category_id: string | null
  category?: Category
  description: string | null
  amount_ars: number
  amount_usd_oficial: number
  amount_usd_crypto: number
  transaction_type: TransactionType
  is_balance_deducting: boolean
  transfer_direction: "entrada" | "salida" | null
  is_recurring: boolean
  payment_method: string | null
  is_tax_deductible: boolean | null
  debt_name: string | null
  is_gross_amount: boolean
  transaction_date: string
  transaction_occurred_at?: string | null
  month: number
  year: number
  notes: string | null
  account_id?: string | null
  account?: Account | null
  destination_account_id?: string | null
  destination_account?: Account | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  is_projected: boolean
  is_account_opening_balance?: boolean
}

export interface Subscription {
  id: string
  service_name: string
  category: string | null
  description: string | null
  cost_usd: number
  cost_ars: number
  period: SubscriptionPeriod
  payment_method: string | null
  renewal_date: string | null
  renewal_at?: string | null
  status: SubscriptionStatus
  is_shared: boolean
  trial_end_date: string | null
  trial_end_at?: string | null
  created_by: string | null
  updated_by?: string | null
  created_at: string
  updated_at: string
  creator?: { full_name: string; avatar_color: string } | null
  updater?: { full_name: string; avatar_color: string } | null
}

export interface Setting {
  id: string
  key: string
  value: string | null
  description: string | null
  created_at: string
  updated_at: string
}

// UI Types
export interface MonthlyBalance {
  month: number
  year: number
  totalExpenses: {
    ars: number
    usd_oficial: number
    usd_crypto: number
  }
  totalIncome: {
    ars: number
    usd_oficial: number
    usd_crypto: number
  }
  totalTransfers: {
    ars: number
    usd_oficial: number
    usd_crypto: number
  }
  balance: {
    ars: number
    usd_oficial: number
    usd_crypto: number
  }
}

export interface KPIData {
  currentMonthExpenses: number
  currentMonthIncome: number
  balance: number
  savingsRate: number
  comparedToLastMonth: {
    expenses: number
    income: number
  }
}

// ─── Investments module ──────────────────────────────────────────────────────

export type AssetType =
  | "crypto"
  | "stock"
  | "cedear"
  | "bond"
  | "fci"
  | "real_estate"
  | "hard_asset"

export type InvestmentMovementType =
  | "opening"
  | "conversion"
  | "buy"
  | "sell"
  | "swap"
  | "move"
  | "valuation"
  | "expense"
  | "income"
  | "dual_lock"
  | "dual_settle"
  | "fee"

export type InvestmentOperationComponent = "principal" | "fee_acquisition" | "fee_disposal" | "fee_expense" | "fee_received" | "cashback"

export interface InvestmentFeeTerms {
  coverage: "paid" | "free" | "subsidized"
  reported: number
  covered: number
  denomination: string
  mode?: "cash" | "asset" | "received"
}

export interface InvestmentFeeInput {
  mode: "cash" | "asset" | "received"
  currency: CurrencyType
  amount: number
  quantity: number
  assetId?: string | null
  label?: string
  terms?: InvestmentFeeTerms
}

export interface InvestmentCashbackInput {
  accountId: string
  coinId: string
  symbol: string
  name: string
  quantity: number
  currency: CurrencyType
  amount: number
  categoryId?: string | null
  date: string
}

export interface InvestmentOperationExtras {
  fees?: InvestmentFeeInput[]
  cashback?: InvestmentCashbackInput | null
}

export type DualInvestmentDirection = "buy_low" | "sell_high"
export type DualInvestmentStatus = "pending" | "settling" | "settled" | "cancelled"

/** Binance-style dual investment: a slice of a crypto position locked into a fixed-term contract. */
export interface DualInvestment {
  id: string
  account_id: string
  source_asset_id: string
  direction: DualInvestmentDirection
  principal_quantity: number
  principal_cost_basis_ars: number
  principal_cost_basis_usd: number
  /** False means the numeric buckets are not a complete acquisition cost. */
  cost_basis_known?: boolean
  strike_price: number
  apy: number // display-only estimate, never authoritative for settlement
  counter_coin_id: string | null
  counter_ticker: string | null
  counter_name: string | null
  subscribed_at: string
  settlement_date: string
  status: DualInvestmentStatus
  exercised: boolean | null
  settled_asset_id: string | null
  settled_quantity: number | null
  settled_at: string | null
  rolled_from_id: string | null
  notes: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  creator?: { full_name: string; avatar_color: string | null } | null
  source_asset?: { name: string; ticker: string | null; coin_id: string | null; created_by?: string | null } | null
  settled_asset?: { name: string; ticker: string | null; coin_id: string | null } | null
}

/** A pending contract enriched with its live, strike-clamped locked-value estimate (see computeDualInvestmentLockedValue). */
export interface DualInvestmentView extends DualInvestment {
  /** Numeric value buckets are placeholders when the live quote is unavailable. */
  price_unavailable?: boolean
  current_value_ars: number
  current_value_usd: number
}

export interface Asset {
  id: string
  account_id: string
  type: AssetType
  name: string
  ticker: string | null
  coin_id: string | null
  quantity: number | null
  cost_basis_ars: number
  cost_basis_usd: number
  cost_basis_known?: boolean
  stated_value_ars: number | null
  stated_value_usd: number | null
  current_unit_price_ars: number | null
  current_unit_price_usd: number | null
  cedear_ratio: number | null
  metadata: Record<string, unknown> | null
  status: "open" | "closed"
  notes: string | null
  opened_at: string
  closed_at: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  position_version: number
  updated_at: string
  creator?: { full_name: string; avatar_color: string | null } | null
}

export interface InvestmentMovement {
  id: string
  account_id: string
  type: InvestmentMovementType
  asset_id: string | null
  counter_asset_id: string | null
  amount_ars: number
  amount_usd: number
  quantity_delta: number | null
  counter_quantity_delta: number | null
  cost_basis_removed_ars: number | null
  cost_basis_removed_usd: number | null
  cost_basis_known?: boolean
  category_id: string | null
  group_id: string | null
  dual_investment_id: string | null
  occurred_at: string
  movement_date: string
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  operation_id?: string | null
  operation_component?: InvestmentOperationComponent | null
  fee_terms?: InvestmentFeeTerms | null
}

  /** Current unit price in the asset's quoted currency. */
export interface LiveUnitPrice {
  currency: "ARS" | "USD"
  price: number
  source?: "saved_crypto" | "saved_market" | "manual" | "coingecko"
  recordedAt?: string | null
}

/** An open/closed position enriched with its current value split by currency bucket. */
export interface AssetView extends Asset {
  price_unavailable?: boolean
  current_value_ars: number
  current_value_usd: number
  /** Precio unitario vigente, o null si cotiza por valor declarado o no hay precio sincronizado. Cumple `price × quantity === current_value_*`. */
  live_unit_price: LiveUnitPrice | null
  /** Sum of principal_quantity across this asset's pending dual investments — a unit-count annotation, distinct from the value-bucket locked_ars/usd fields on the account summary. */
  locked_quantity: number
}

/** ARS-per-USD rates used for client-side FX normalization (configurable per view). */
export interface InvestmentRates {
  oficial: number
  crypto: number
  mep: number
  references?: Partial<Record<"oficial" | "crypto" | "mep", { label: string; recordedAt: string | null }>>
}

/** Raw per-currency components for one investment account; the client applies the FX toggle. */
export interface RealizedBuckets {
  realized_proceeds_ars: number
  realized_proceeds_usd: number
  realized_cost_ars: number
  realized_cost_usd: number
}

export interface InvestmentAccountSummary extends RealizedBuckets {
  cash_ars_partial?: boolean
  cash_usd_partial?: boolean
  unpriced_asset_count?: number
  unknown_cost_count?: number
  unknown_realized_count?: number
  account: Account
  cash_ars: number
  cash_usd: number
  cost_ars: number // deployed at cost — includes pending dual investments' stored principal_cost_basis
  cost_usd: number
  value_ars: number // current value bucket — includes pending dual investments' strike-clamped estimate
  value_usd: number
  /** Informational breakdown of the pending-dual-investment slice already folded into cost_ars/usd above — never re-added into a total. */
  locked_cost_ars: number
  locked_cost_usd: number
  /** Informational breakdown of the pending-dual-investment slice already folded into value_ars/usd above — never re-added into a total. */
  locked_ars: number
  locked_usd: number
  asset_count: number
}

export interface InvestmentOverview {
  accounts: InvestmentAccountSummary[]
  assets: AssetView[] // all open positions across accounts, for the grouped list
  dual_investments: DualInvestmentView[] // pending contracts across all accounts, for the grouped list
  total: {
    unpriced_asset_count?: number
    unknown_cost_count?: number
    unknown_realized_count?: number
    cash_ars: number
    cash_usd: number
    cost_ars: number
    cost_usd: number
    value_ars: number
    value_usd: number
    locked_cost_ars: number
    locked_cost_usd: number
    locked_ars: number
    locked_usd: number
  } & RealizedBuckets
  asset_count: number
  account_count: number
  rates: InvestmentRates
}

export interface InvestmentHistoryEntry {
  cost_basis_known?: boolean
  id: string
  kind: "transfer" | "movement"
  type: string
  date: string | null // YYYY-MM-DD; undated transfers remain undated
  occurred_at: string | null
  amount_ars: number
  amount_usd: number
  description: string | null
  asset_name: string | null
  category_name: string | null
  created_at?: string | null
  asset_id?: string | null
  counter_asset_id?: string | null
  counter_asset_name?: string | null
  quantity_delta?: number | null
  counter_quantity_delta?: number | null
  cost_basis_removed_ars?: number | null
  cost_basis_removed_usd?: number | null
  operation_id?: string | null
  operation_component?: InvestmentOperationComponent | null
  account_id?: string | null
  account_name?: string | null
  fee_terms?: InvestmentFeeTerms | null
}

export interface InvestmentHistoryPage {
  items: InvestmentHistoryEntry[]
  totalCount: number
  allCount: number
  page: number
  pageSize: number
  assets: Array<{ id: string; name: string }>
}

export interface InvestmentAccountDetail {
  summary: InvestmentAccountSummary
  cash_by_account: Record<string, { ars: number; usd: number }>
  opening_cash: { ars: number; usd: number }
  assets: AssetView[]
  closed_assets: AssetView[]
  dual_investments: DualInvestmentView[] // pending contracts for this account
  dual_investments_closed: DualInvestment[] // settled + cancelled, for the read-only "liquidadas" section
  rates: InvestmentRates
}

/** One day's unified valuation for an account (or summed across accounts for the portfolio view). */
export interface ValuationSnapshotPoint {
  cost_basis_known?: boolean
  valuation_complete?: boolean
  recorded_at: string // YYYY-MM-DD
  value_ars: number
  value_usd: number
  cost_ars: number
  cost_usd: number
}
