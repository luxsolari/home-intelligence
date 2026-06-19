"use server"

import { createServerClient } from "@/lib/supabase/server"
import type { Category } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { getDataScope } from "@/lib/actions/data-scope"
import { getGlobalBalanceFactor } from "@/lib/account-balance-utils"

type BalanceTransactionRow = {
  category_id: string | null
  transaction_type: "expense" | "income" | "transfer"
  amount_ars: number | null
  amount_usd_oficial: number | null
  amount_usd_crypto: number | null
  is_balance_deducting: boolean | null
  transaction_date: string
  account_id: string | null
  destination_account_id: string | null
  is_account_opening_balance: boolean
  is_asset_deployment: boolean
}

function getBaseBalanceFactor(type: BalanceTransactionRow["transaction_type"]): number {
  if (type === "income") return 1
  if (type === "expense") return -1
  return 0
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }

  if (typeof error === "string" && error.includes("521")) {
    return "Supabase no disponible temporalmente. Intentar de nuevo."
  }

  return fallback
}

export interface MonthlyBalance {
  month: string // YYYY-MM
  categoryTotals: {
    [categoryId: string]: {
      ars: number
      usd_oficial: number
      usd_crypto: number
    }
  }
  totals: {
    expenses: { ars: number; usd_oficial: number; usd_crypto: number }
    income: { ars: number; usd_oficial: number; usd_crypto: number }
    transfers: { ars: number; usd_oficial: number; usd_crypto: number }
    deductingTransfers: { ars: number; usd_oficial: number; usd_crypto: number }
  }
}

export interface AnnualBalance {
  year: number
  categoryTotals: {
    [categoryId: string]: {
      ars: number
      usd_oficial: number
      usd_crypto: number
    }
  }
  totals: {
    expenses: { ars: number; usd_oficial: number; usd_crypto: number }
    income: { ars: number; usd_oficial: number; usd_crypto: number }
    transfers: { ars: number; usd_oficial: number; usd_crypto: number }
    deductingTransfers: { ars: number; usd_oficial: number; usd_crypto: number }
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
  }
  balanceUsedPercent: number
}

export async function getMonthlyBalanceByYear(year: number): Promise<{
  success: boolean
  data?: {
    months: MonthlyBalance[]
    categories: Category[]
  }
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const scope = await getDataScope()
    let scopeUserId: string | null = null
    if (scope === "mine") {
      const { data: { user } } = await supabase.auth.getUser()
      scopeUserId = user?.id ?? null
    }

    // Get all transactions for the year
    const startDate = `${year}-01-01`
    const endDate = `${year}-12-31`

    let txQuery = supabase
      .from("transactions")
      .select("*, category:categories(*)")
      .eq("is_projected", false)
      .gte("transaction_date", startDate)
      .lte("transaction_date", endDate)
      .order("transaction_date", { ascending: true })

    if (scopeUserId) txQuery = txQuery.eq("created_by", scopeUserId)

    const { data: transactions, error: txError } = await txQuery

    if (txError) throw txError

    // Get all categories
    const { data: categories, error: catError } = await supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("name", { ascending: true })

    if (catError) throw catError

    const { data: accounts, error: accountsError } = await supabase
      .from("accounts")
      .select("id, impacts_balance")
    if (accountsError) throw accountsError
    const impactsBalanceByAccount = new Map(
      (accounts ?? []).map((account) => [account.id as string, Boolean(account.impacts_balance)]),
    )

    // Group transactions by month
    const monthlyData: { [key: string]: MonthlyBalance } = {}

    // Initialize all 12 months
    for (let month = 1; month <= 12; month++) {
      const monthKey = `${year}-${String(month).padStart(2, "0")}`
      monthlyData[monthKey] = {
        month: monthKey,
        categoryTotals: {},
        totals: {
          expenses: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          income: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          transfers: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          deductingTransfers: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
        },
      }

      // Initialize category totals
      categories?.forEach((cat) => {
        monthlyData[monthKey].categoryTotals[cat.id] = {
          ars: 0,
          usd_oficial: 0,
          usd_crypto: 0,
        }
      })
    }

    // Aggregate transactions
    const typedTransactions = (transactions || []) as BalanceTransactionRow[]

    typedTransactions.forEach((tx) => {
      if (tx.is_asset_deployment) return

      const monthKey = tx.transaction_date.substring(0, 7) // YYYY-MM
      if (!monthlyData[monthKey]) return

      const balance = monthlyData[monthKey]
      const desiredFactor = getGlobalBalanceFactor(tx, impactsBalanceByAccount)
      const shouldDisplayOperationally = !tx.is_account_opening_balance && desiredFactor !== 0
      const displayedBaseFactor = shouldDisplayOperationally
        ? getBaseBalanceFactor(tx.transaction_type)
        : 0
      const adjustmentFactor = displayedBaseFactor - desiredFactor

      // Add to category total
      if (shouldDisplayOperationally && tx.category_id && balance.categoryTotals[tx.category_id]) {
        balance.categoryTotals[tx.category_id].ars += tx.amount_ars || 0
        balance.categoryTotals[tx.category_id].usd_oficial += tx.amount_usd_oficial || 0
        balance.categoryTotals[tx.category_id].usd_crypto += tx.amount_usd_crypto || 0
      }

      // Add to type totals
      if (shouldDisplayOperationally && tx.transaction_type === "expense") {
        balance.totals.expenses.ars += tx.amount_ars || 0
        balance.totals.expenses.usd_oficial += tx.amount_usd_oficial || 0
        balance.totals.expenses.usd_crypto += tx.amount_usd_crypto || 0
      } else if (shouldDisplayOperationally && tx.transaction_type === "income") {
        balance.totals.income.ars += tx.amount_ars || 0
        balance.totals.income.usd_oficial += tx.amount_usd_oficial || 0
        balance.totals.income.usd_crypto += tx.amount_usd_crypto || 0
      } else if (shouldDisplayOperationally && tx.transaction_type === "transfer") {
        balance.totals.transfers.ars += tx.amount_ars || 0
        balance.totals.transfers.usd_oficial += tx.amount_usd_oficial || 0
        balance.totals.transfers.usd_crypto += tx.amount_usd_crypto || 0

      }

      balance.totals.deductingTransfers.ars += adjustmentFactor * (tx.amount_ars || 0)
      balance.totals.deductingTransfers.usd_oficial += adjustmentFactor * (tx.amount_usd_oficial || 0)
      balance.totals.deductingTransfers.usd_crypto += adjustmentFactor * (tx.amount_usd_crypto || 0)
    })

    const months = Object.values(monthlyData)

    return {
      success: true,
      data: {
        months,
        categories: categories || [],
      },
    }
  } catch (error: unknown) {
    const message = getErrorMessage(
      error,
      "Error de conexion con la base de datos. Intentar de nuevo en unos segundos.",
    )
    logServerError("Error fetching monthly balance:", error)
    return {
      success: false,
      error: message,
    }
  }
}

export async function getAnnualBalanceComparison(years: number[]): Promise<{
  success: boolean
  data?: {
    years: AnnualBalance[]
    categories: Category[]
  }
  error?: string
}> {
  try {
    const supabase = await createServerClient()

    // Get all categories first
    const { data: categories, error: catError } = await supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })

    if (catError) throw catError

    const { data: accounts, error: accountsError } = await supabase
      .from("accounts")
      .select("id, impacts_balance")
    if (accountsError) throw accountsError
    const impactsBalanceByAccount = new Map(
      (accounts ?? []).map((account) => [account.id as string, Boolean(account.impacts_balance)]),
    )

    const annualData: AnnualBalance[] = []
    const scope = await getDataScope()
    let scopeUserId: string | null = null
    if (scope === "mine") {
      const { data: { user } } = await supabase.auth.getUser()
      scopeUserId = user?.id ?? null
    }

    for (const year of years) {
      const startDate = `${year}-01-01`
      const endDate = `${year}-12-31`

      let annualTxQuery = supabase
        .from("transactions")
        .select("*, category:categories(*)")
        .eq("is_projected", false)
        .gte("transaction_date", startDate)
        .lte("transaction_date", endDate)

      if (scopeUserId) annualTxQuery = annualTxQuery.eq("created_by", scopeUserId)

      const { data: transactions, error: txError } = await annualTxQuery

      if (txError) throw txError

      // Initialize year balance
      const yearBalance: AnnualBalance = {
        year,
        categoryTotals: {},
        totals: {
          expenses: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          income: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          transfers: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          deductingTransfers: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
          balance: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
        },
        balanceUsedPercent: 0,
      }

      // Initialize category totals
      categories?.forEach((cat) => {
        yearBalance.categoryTotals[cat.id] = {
          ars: 0,
          usd_oficial: 0,
          usd_crypto: 0,
        }
      })

      // Aggregate transactions
      const typedTransactions = (transactions || []) as BalanceTransactionRow[]
      let openingAdjustmentArs = 0

      typedTransactions.forEach((tx) => {
        if (tx.is_asset_deployment) return

        const desiredFactor = getGlobalBalanceFactor(tx, impactsBalanceByAccount)
        const shouldDisplayOperationally = !tx.is_account_opening_balance && desiredFactor !== 0
        const displayedBaseFactor = shouldDisplayOperationally
          ? getBaseBalanceFactor(tx.transaction_type)
          : 0
        const adjustmentFactor = displayedBaseFactor - desiredFactor
        // Add to category total
        if (shouldDisplayOperationally && tx.category_id && yearBalance.categoryTotals[tx.category_id]) {
          yearBalance.categoryTotals[tx.category_id].ars += tx.amount_ars || 0
          yearBalance.categoryTotals[tx.category_id].usd_oficial += tx.amount_usd_oficial || 0
          yearBalance.categoryTotals[tx.category_id].usd_crypto += tx.amount_usd_crypto || 0
        }

        // Add to type totals
        if (shouldDisplayOperationally && tx.transaction_type === "expense") {
          yearBalance.totals.expenses.ars += tx.amount_ars || 0
          yearBalance.totals.expenses.usd_oficial += tx.amount_usd_oficial || 0
          yearBalance.totals.expenses.usd_crypto += tx.amount_usd_crypto || 0
        } else if (shouldDisplayOperationally && tx.transaction_type === "income") {
          yearBalance.totals.income.ars += tx.amount_ars || 0
          yearBalance.totals.income.usd_oficial += tx.amount_usd_oficial || 0
          yearBalance.totals.income.usd_crypto += tx.amount_usd_crypto || 0
        } else if (shouldDisplayOperationally && tx.transaction_type === "transfer") {
          yearBalance.totals.transfers.ars += tx.amount_ars || 0
          yearBalance.totals.transfers.usd_oficial += tx.amount_usd_oficial || 0
          yearBalance.totals.transfers.usd_crypto += tx.amount_usd_crypto || 0

        }

        yearBalance.totals.deductingTransfers.ars += adjustmentFactor * (tx.amount_ars || 0)
        yearBalance.totals.deductingTransfers.usd_oficial += adjustmentFactor * (tx.amount_usd_oficial || 0)
        yearBalance.totals.deductingTransfers.usd_crypto += adjustmentFactor * (tx.amount_usd_crypto || 0)
        if (tx.is_account_opening_balance) {
          openingAdjustmentArs += adjustmentFactor * (tx.amount_ars || 0)
        }
      })

      // Calculate balance
      yearBalance.totals.balance.ars =
        yearBalance.totals.income.ars -
        (yearBalance.totals.expenses.ars + yearBalance.totals.deductingTransfers.ars)
      yearBalance.totals.balance.usd_oficial =
        yearBalance.totals.income.usd_oficial -
        (yearBalance.totals.expenses.usd_oficial + yearBalance.totals.deductingTransfers.usd_oficial)
      yearBalance.totals.balance.usd_crypto =
        yearBalance.totals.income.usd_crypto -
        (yearBalance.totals.expenses.usd_crypto + yearBalance.totals.deductingTransfers.usd_crypto)

      // Calculate balance used percentage
      if (yearBalance.totals.income.ars > 0) {
        const operationalAdjustments =
          yearBalance.totals.deductingTransfers.ars - openingAdjustmentArs
        yearBalance.balanceUsedPercent =
          ((yearBalance.totals.expenses.ars + operationalAdjustments) /
            yearBalance.totals.income.ars) *
          100
      }

      annualData.push(yearBalance)
    }

    return {
      success: true,
      data: {
        years: annualData,
        categories: categories || [],
      },
    }
  } catch (error: unknown) {
    const message = getErrorMessage(
      error,
      "Error de conexion con la base de datos. Intentar de nuevo en unos segundos.",
    )
    logServerError("Error fetching annual balance:", error)
    return {
      success: false,
      error: message,
    }
  }
}
