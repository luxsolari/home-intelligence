"use server"

import { getCurrentProfile } from "@/features/people/profiles"
import { getDataScope, getGlobalSetting } from "@/features/settings/actions"
import { tokenizeSearch } from "@/features/transactions/search"
import {
  LARGE_AMOUNT_FALLBACK,
  LARGE_AMOUNT_MIN_COUNT,
  LARGE_AMOUNT_WINDOWS,
  type LargeAmountMultiplier,
  type LargeAmountWindow,
  type WindowAvg,
} from "@/lib/constants"
import { aggregateGlobalTotals, buildImpactsBalanceMap, getGlobalBalanceFactor } from "@/lib/money-utils"
import { logServerError } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import type { Transaction, TransactionType } from "@/lib/types"

export async function getTransactions(params?: {
  month?: number
  year?: number
  type?: TransactionType
  categoryId?: string
  limit?: number
  createdBy?: string
  updatedBy?: string
  accountId?: string
  dateFrom?: string // YYYY-MM-DD; cuando está presente, anula los filtros year/month
  dateTo?: string   // YYYY-MM-DD; cuando está presente, anula los filtros year/month
  includeProjected?: boolean  // si false (default), excluye filas con is_projected=true
  search?: string   // búsqueda libre sobre descripción, notas, categoría, cuenta y persona
}) {
  try {
    const supabase = await createClient()
    const scope = await getDataScope()

    const hasDateRange = params?.dateFrom || params?.dateTo

    let query = supabase
      .from("transactions")
      .select(`
        *,
        category:categories(id, name, type, color, icon, balance_deducting_default, is_savings_transfer),
        account:accounts!transactions_account_id_fkey(id, name, type, color, currency),
        destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, color, currency),
        creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
        updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
      `)
      .order("transaction_date", { ascending: false })
      .order("transaction_occurred_at", { ascending: false, nullsFirst: false })

    // Excluir proyecciones por defecto; incluirlas solo si se solicita explícitamente
    if (!params?.includeProjected) {
      query = query.eq("is_projected", false)
    }

    if (hasDateRange) {
      // El rango de fechas reemplaza los filtros de año/mes
      if (params?.dateFrom) query = query.gte("transaction_date", params.dateFrom)
      if (params?.dateTo) query = query.lte("transaction_date", params.dateTo)
    } else {
      if (params?.month) query = query.eq("month", params.month)
      if (params?.year) query = query.eq("year", params.year)
    }

    if (params?.type) {
      query = query.eq("transaction_type", params.type)
    }
    if (params?.categoryId) {
      query = query.eq("category_id", params.categoryId)
    }
    if (params?.createdBy) {
      query = query.eq("created_by", params.createdBy)
    }
    if (params?.updatedBy) {
      query = query.eq("updated_by", params.updatedBy)
    }
    if (params?.accountId) {
      query = query.or(`account_id.eq.${params.accountId},destination_account_id.eq.${params.accountId}`)
    }

    // Búsqueda libre: cada término debe aparecer en algún campo (AND entre
    // términos, OR entre campos). Los nombres de categoría, cuenta y persona
    // viven en otras tablas, así que primero se resuelven a ids.
    const searchTokens = tokenizeSearch(params?.search)
    for (const token of searchTokens) {
      const pattern = `%${token}%`
      const [categoryMatches, accountMatches, profileMatches] = await Promise.all([
        supabase.from("categories").select("id").ilike("name", pattern),
        supabase.from("accounts").select("id").ilike("name", pattern),
        supabase.from("profiles").select("id").ilike("full_name", pattern),
      ])

      const clauses = [
        `description.ilike.${pattern}`,
        `notes.ilike.${pattern}`,
        `debt_name.ilike.${pattern}`,
      ]
      const categoryIds = (categoryMatches.data ?? []).map((row) => row.id)
      if (categoryIds.length > 0) clauses.push(`category_id.in.(${categoryIds.join(",")})`)
      const accountIds = (accountMatches.data ?? []).map((row) => row.id)
      if (accountIds.length > 0) {
        clauses.push(`account_id.in.(${accountIds.join(",")})`)
        clauses.push(`destination_account_id.in.(${accountIds.join(",")})`)
      }
      const profileIds = (profileMatches.data ?? []).map((row) => row.id)
      if (profileIds.length > 0) {
        clauses.push(`created_by.in.(${profileIds.join(",")})`)
        clauses.push(`updated_by.in.(${profileIds.join(",")})`)
      }

      query = query.or(clauses.join(","))
    }

    if (params?.limit) {
      query = query.limit(params.limit)
    }

    if (scope === "mine") {
      const currentProfile = await getCurrentProfile()
      if (currentProfile) {
        query = query.eq("created_by", currentProfile.id)
      }
    }

    const { data, error } = await query

    if (error) {
      console.error("Error fetching transactions:", error)
      return []
    }

    return data as (Transaction & {
      category: { id: string; name: string; type: string; color: string; icon: string } | null
      creator: { full_name: string; avatar_color: string } | null
      updater: { full_name: string; avatar_color: string } | null
    })[]
  } catch (err) {
    logServerError("Exception in getTransactions:", err)
    return []
  }
}

export async function getTopTransactionsByAmount(params?: { limit?: number; month?: number; year?: number }) {
  try {
    const supabase = await createClient()
    const scope = await getDataScope()

    const limit = params?.limit ?? 5

    let query = supabase
      .from("transactions")
      .select(`
        *,
        category:categories(id, name, type, color, icon, balance_deducting_default, is_savings_transfer),
        account:accounts!transactions_account_id_fkey(id, name, type, color, currency),
        destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, color, currency),
        creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
        updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
      `)
      .eq("is_projected", false)
      .eq("is_account_opening_balance", false)
      .or("transaction_type.neq.transfer,is_balance_deducting.eq.true")
      .order("amount_ars", { ascending: false })
      .order("transaction_date", { ascending: false })

    if (params?.month) {
      query = query.eq("month", params.month)
    }
    if (params?.year) {
      query = query.eq("year", params.year)
    }

    query = query.limit(limit)

    if (scope === "mine") {
      const currentProfile = await getCurrentProfile()
      if (currentProfile) {
        query = query.eq("created_by", currentProfile.id)
      }
    }

    const { data, error } = await query

    if (error) {
      console.error("Error fetching top transactions by amount:", error)
      return []
    }

    return data as (Transaction & {
      category: { id: string; name: string; type: string; color: string; icon: string } | null
      creator: { full_name: string; avatar_color: string } | null
      updater: { full_name: string; avatar_color: string } | null
    })[]
  } catch (err) {
    logServerError("Exception in getTopTransactionsByAmount:", err)
    return []
  }
}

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
      query = query.eq("created_by", currentProfile.id)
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
    .select("id, impacts_balance")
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
      yearQuery = yearQuery.eq("created_by", currentProfile.id)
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
    .select("id, impacts_balance")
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
        query = query.eq("created_by", currentProfile.id)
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
      .select("id, impacts_balance")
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
