// Database types for Home Intelligence

export type TransactionType = "expense" | "income" | "transfer"
export type CurrencyType = "ARS" | "USD"
export type SubscriptionPeriod = "monthly" | "annual"
export type IncomeSourceType = "employment" | "freelance" | "investment" | "bonus" | "other"

export interface Category {
  id: string
  name: string
  type: TransactionType
  balance_deducting_default: boolean
  is_savings_transfer: boolean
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
  created_by: string | null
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
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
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
  is_active: boolean
  is_trial: boolean
  trial_end_date: string | null
  trial_end_at?: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface Asset {
  id: string
  name: string
  amount_usd: number
  amount_ars: number
  asset_type: string | null
  platform: string | null
  notes: string | null
  last_updated: string
  created_by: string | null
  created_at: string
  updated_at: string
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
