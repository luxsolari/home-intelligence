// Database types for Home Intelligence

export type TransactionType = "expense" | "income" | "transfer"
export type AccountType = "cash" | "bank" | "digital_wallet" | "credit_card" | "savings" | "investment" | "legacy"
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

// ─── Roles & Permissions ───────────────────────────────────────────────────
// admin  – full access; manages users, settings, and all data
// member – can create/edit their own records and request deletions
// viewer – read-only access to all shared data
export type UserRole = "admin" | "member" | "viewer"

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
  cash_ars: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  creator?: { full_name: string; avatar_color: string | null } | null
  updater?: { full_name: string; avatar_color: string | null } | null
}

export interface PendingDeletion {
  id: string
  resource_type: "transaction" | "subscription" | "asset" | "category" | "account"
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
  resource_type: "transaction" | "subscription" | "account"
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
  resource_type: "transaction" | "subscription" | "category" | "account"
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

export interface Transaction {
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
  is_asset_deployment?: boolean
  asset_id?: string | null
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
  is_active: boolean
  is_trial: boolean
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

export interface Asset {
  id: string
  name: string
  amount_usd: number
  amount_ars: number
  asset_type: string | null
  platform: string | null
  notes: string | null
  quantity: number | null
  ticker: string | null
  deployment_amount_native?: number | null
  last_updated: string
  account_id?: string | null
  account?: Account | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  creator?: { full_name: string; avatar_color: string | null } | null
  updater?: { full_name: string; avatar_color: string | null } | null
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
