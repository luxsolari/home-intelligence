"use server"

import { createClient } from "@/lib/supabase/server"
import type { TransactionType } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { aggregateGlobalTotals, buildImpactsBalanceMap, getGlobalBalanceFactor } from "@/lib/account-balance-utils"
import { getGlobalSetting } from "@/lib/actions/settings"
import {
  LARGE_AMOUNT_FALLBACK,
  LARGE_AMOUNT_MIN_COUNT,
  LARGE_AMOUNT_WINDOWS,
  type LargeAmountWindow,
  type LargeAmountMultiplier,
  type WindowAvg,
} from "@/lib/large-amount-config"

export async function getMonthlyTotals(
  year: number,
  month: number,
  options: { isProjected?: boolean } = {},
) {
  const { isProjected = false } = options
  const supabase = await createClient()
  const scope = await getDataScope()

  let query = supabase
    .from("transactions")
    .select(`
      transaction_type,
      amount_ars,
      amount_usd_oficial,
      amount_usd_crypto,
      is_balance_deducting,
      transaction_date,
      account_id,
      destination_account_id,
      is_account_opening_balance,
      category:categories(is_savings_transfer)
    `)
    .eq("is_projected", isProjected)
    .eq("year", year)
    .eq("month", month)

  if (scope === "mine") {
    const currentProfile = await getCurrentProfile()
    if (currentProfile) {
      if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
        query = query.or(`created_by.eq.${currentProfile.id},created_by.eq.${DELETED_USER_PLACEHOLDER_ID}`)
      } else {
        query = query.eq("created_by", currentProfile.id)
      }
    }
  }

  const { data, error } = await query

  if (error) {
    console.error("Error fetching monthly totals:", error)
    return null
  }

  const typedData = (data || []) as unknown as Array<{
    transaction_type: TransactionType
    amount_ars: number | null
    amount_usd_oficial: number | null
    amount_usd_crypto: number | null
    is_balance_deducting?: boolean | null
    transaction_date: string
    account_id: string | null
    destination_account_id: string | null
    is_account_opening_balance?: boolean | null
    category: { is_savings_transfer: boolean } | null
  }>

  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, impacts_balance, type")
  if (accountsError) return null
  const impactsBalanceByAccount = buildImpactsBalanceMap(accounts ?? [])

  return aggregateGlobalTotals(typedData, impactsBalanceByAccount)
}

export async function getYearlyTotals(year: number) {
  const supabase = await createClient()
  const scope = await getDataScope()

  let yearQuery = supabase
    .from("transactions")
    .select(`
      transaction_type,
      amount_ars,
      amount_usd_oficial,
      amount_usd_crypto,
      is_balance_deducting,
      transaction_date,
      account_id,
      destination_account_id,
      is_account_opening_balance,
      category:categories(is_savings_transfer)
    `)
    .eq("is_projected", false)
    .eq("year", year)

  if (scope === "mine") {
    const currentProfile = await getCurrentProfile()
    if (currentProfile) {
      if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
        yearQuery = yearQuery.or(`created_by.eq.${currentProfile.id},created_by.eq.${DELETED_USER_PLACEHOLDER_ID}`)
      } else {
        yearQuery = yearQuery.eq("created_by", currentProfile.id)
      }
    }
  }

  const { data, error } = await yearQuery

  if (error) {
    console.error("Error fetching yearly totals:", error)
    return null
  }

  const typedData = (data || []) as unknown as Array<{
    transaction_type: TransactionType
    amount_ars: number | null
    amount_usd_oficial: number | null
    amount_usd_crypto: number | null
    is_balance_deducting?: boolean | null
    transaction_date: string
    account_id: string | null
    destination_account_id: string | null
    is_account_opening_balance?: boolean | null
    category: { is_savings_transfer: boolean } | null
  }>

  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, impacts_balance, type")
  if (accountsError) return null
  const impactsBalanceByAccount = buildImpactsBalanceMap(accounts ?? [])

  return aggregateGlobalTotals(typedData, impactsBalanceByAccount)
}

export async function getCumulativeBalance(params?: { upToDate?: string }): Promise<{
  success: boolean
  data?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  }
  error?: string
}> {
  try {
    const supabase = await createClient()
    const scope = await getDataScope()

    let query = supabase
      .from("transactions")
      .select(`
        transaction_type,
        amount_ars,
        amount_usd_oficial,
        amount_usd_crypto,
        is_balance_deducting,
        account_id,
        destination_account_id,
        category:categories(is_savings_transfer)
      `)
      .eq("is_projected", false)

    if (params?.upToDate) {
      query = query.lt("transaction_date", params.upToDate)
    }

    if (scope === "mine") {
      const currentProfile = await getCurrentProfile()
      if (currentProfile) {
        if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
          query = query.or(`created_by.eq.${currentProfile.id},created_by.eq.${DELETED_USER_PLACEHOLDER_ID}`)
        } else {
          query = query.eq("created_by", currentProfile.id)
        }
      }
    }

    const { data, error } = await query

    if (error) {
      logServerError("Error fetching cumulative balance:", error)
      return { success: false, error: error.message }
    }

    const typedData = (data || []) as unknown as Array<{
      transaction_type: TransactionType
      amount_ars: number | null
      amount_usd_oficial: number | null
      amount_usd_crypto: number | null
      is_balance_deducting?: boolean | null
      account_id: string | null
      destination_account_id: string | null
      category: { is_savings_transfer: boolean } | null
    }>

    const { data: accounts, error: accountsError } = await supabase
      .from("accounts")
      .select("id, impacts_balance, type")
    if (accountsError) throw accountsError
    const impactsBalanceByAccount = buildImpactsBalanceMap(accounts ?? [])

    const balance = typedData.reduce((total, transaction) => {
      const factor = getGlobalBalanceFactor(transaction, impactsBalanceByAccount)
      total.ars += factor * Number(transaction.amount_ars ?? 0)
      total.usd_oficial += factor * Number(transaction.amount_usd_oficial ?? 0)
      total.usd_crypto += factor * Number(transaction.amount_usd_crypto ?? 0)
      return total
    }, {
      ars: 0,
      usd_oficial: 0,
      usd_crypto: 0,
    })

    // Only fetch firstTransactionDate when no upToDate ceiling (dashboard use case)
    let firstTransactionDate: string | null = null
    if (!params?.upToDate) {
      let firstQuery = supabase
        .from("transactions")
        .select("transaction_date")
        .eq("is_projected", false)
        .order("transaction_date", { ascending: true })
        .limit(1)
      if (scope === "mine") {
        const currentProfile = await getCurrentProfile()
        if (currentProfile) firstQuery = firstQuery.eq("created_by", currentProfile.id)
      }
      const { data: firstRows } = await firstQuery
      firstTransactionDate = firstRows?.[0]?.transaction_date ?? null
    }

    return { success: true, data: { balance, firstTransactionDate } }
  } catch (error: unknown) {
    logServerError("Error fetching cumulative balance:", error)
    return { success: false, error: "Error al calcular saldo acumulado" }
  }
}

// ─── LARGE AMOUNT THRESHOLD ──────────────────────────────────────────────────

export async function getLargeAmountAvgsByWindow(): Promise<Record<LargeAmountWindow, WindowAvg>> {
  const supabase = await createClient()

  const results = await Promise.all(
    LARGE_AMOUNT_WINDOWS.map(async (months) => {
      const since = new Date()
      since.setMonth(since.getMonth() - months)
      const sinceStr = since.toISOString().slice(0, 10)

      const { data } = await supabase
        .from("transactions")
        .select("amount_ars")
        .eq("transaction_type", "expense")
        .eq("is_projected", false)
        .gte("transaction_date", sinceStr)

      const count = data?.length ?? 0
      if (count < LARGE_AMOUNT_MIN_COUNT) return [months, { avg: LARGE_AMOUNT_FALLBACK, count }] as const

      const sum = data!.reduce((acc, t) => acc + Math.abs(Number(t.amount_ars ?? 0)), 0)
      return [months, { avg: sum / count, count }] as const
    }),
  )

  return Object.fromEntries(results) as Record<LargeAmountWindow, WindowAvg>
}

export async function getLargeAmountThreshold(): Promise<number> {
  const [multiplierSetting, windowSetting] = await Promise.all([
    getGlobalSetting("large_amount_multiplier"),
    getGlobalSetting("large_amount_window_months"),
  ])

  const multiplier = Number(multiplierSetting ?? "3") as LargeAmountMultiplier
  const windowMonths = Number(windowSetting ?? "6") as LargeAmountWindow

  const avgs = await getLargeAmountAvgsByWindow()
  const { avg, count } = avgs[windowMonths] ?? { avg: LARGE_AMOUNT_FALLBACK, count: 0 }

  if (count < LARGE_AMOUNT_MIN_COUNT) return LARGE_AMOUNT_FALLBACK
  return Math.round(avg * multiplier)
}
