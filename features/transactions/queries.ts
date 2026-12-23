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
import { logServerError } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import { transactionCursorFilter } from "@/lib/transaction-cursor"
import { normalizePageSize, type PageSize } from "@/lib/pagination"
import type { Transaction, TransactionType } from "@/lib/types"

type TransactionQueryParams = {
  month?: number
  year?: number
  type?: TransactionType
  categoryId?: string
  limit?: number
  createdBy?: string
  updatedBy?: string
  accountId?: string
  dateFrom?: string // YYYY-MM-DD; overrides year/month when present
  dateTo?: string   // YYYY-MM-DD; overrides year/month when present
  includeProjected?: boolean // false by default; excludes is_projected rows
  includeUndated?: boolean // include unassigned dates alongside the selected period
  search?: string // free text across description, notes, category, account, and person
  after?: string
  page?: number
  pageSize?: number
  throwOnError?: boolean
}

export type TransactionListRow = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

async function queryTransactions(params: TransactionQueryParams, paged: boolean) {
  const supabase = await createClient()
  const scope = await getDataScope()

  let scopeUserId: string | null = null
  if (scope === "mine") {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) throw new Error("No se pudo identificar tu sesión")
    scopeUserId = currentProfile.id
  }

  const hasDateRange = params.dateFrom || params.dateTo
  const searchClauses: string[] = []
  for (const token of tokenizeSearch(params.search)) {
    const pattern = `%${token}%`
    const [categoryMatches, accountMatches, profileMatches] = await Promise.all([
      supabase.from("categories").select("id").ilike("name", pattern),
      supabase.from("accounts").select("id").ilike("name", pattern),
      supabase.from("profiles").select("id").ilike("full_name", pattern),
    ])

    const clauses = [`description.ilike.${pattern}`, `notes.ilike.${pattern}`, `debt_name.ilike.${pattern}`]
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
    searchClauses.push(clauses.join(","))
  }

  const pageSize = normalizePageSize(params.pageSize)
  const requestedPage = Number.isSafeInteger(params.page) && (params.page ?? 0) > 0 ? Math.min(params.page!, 1_000_000) : 1

  function buildQuery(pageNumber: number) {
    const selectClause = `
      *,
      investment_transfer_provenance(transaction_id),
      transaction_fx_projection(ars, usd_oficial, usd_crypto),
      category:categories(id, name, type, color, icon, balance_deducting_default, is_savings_transfer),
      account:accounts!transactions_account_id_fkey(id, name, type, color, currency),
      destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, color, currency),
      creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
      updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
    `
    let query = supabase
      .from("transactions")
      .select(selectClause, paged ? { count: "exact" } : undefined)
      .order("transaction_date", { ascending: false, nullsFirst: false })
      .order("transaction_occurred_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })

    if (params.after) {
      const filter = transactionCursorFilter(params.after)
      if (!filter) throw new Error("El cursor de movimientos no es válido")
      query = query.or(filter)
    }
    if (!params.includeProjected) query = query.eq("is_projected", false)

    if (params.includeUndated && (hasDateRange || params.month || params.year)) {
      const datedConditions: string[] = []
      if (hasDateRange) {
        for (const [operator, date] of [["gte", params.dateFrom], ["lte", params.dateTo]] as const) {
          if (!date) continue
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("La fecha de filtro no es válida")
          datedConditions.push(`transaction_date.${operator}.${date}`)
        }
      } else {
        if (params.month) {
          if (!Number.isSafeInteger(params.month)) throw new Error("El mes de filtro no es válido")
          datedConditions.push(`month.eq.${params.month}`)
        }
        if (params.year) {
          if (!Number.isSafeInteger(params.year)) throw new Error("El año de filtro no es válido")
          datedConditions.push(`year.eq.${params.year}`)
        }
      }
      query = query.or(`transaction_date.is.null,and(${datedConditions.join(",")})`)
    } else if (hasDateRange) {
      if (params.dateFrom) query = query.gte("transaction_date", params.dateFrom)
      if (params.dateTo) query = query.lte("transaction_date", params.dateTo)
    } else {
      if (params.month) query = query.eq("month", params.month)
      if (params.year) query = query.eq("year", params.year)
    }

    if (params.type) query = query.eq("transaction_type", params.type)
    if (params.categoryId) query = query.eq("category_id", params.categoryId)
    if (params.createdBy) query = query.eq("created_by", params.createdBy)
    if (params.updatedBy) query = query.eq("updated_by", params.updatedBy)
    if (params.accountId) query = query.or(`account_id.eq.${params.accountId},destination_account_id.eq.${params.accountId}`)
    for (const clause of searchClauses) query = query.or(clause)
    if (scopeUserId) query = query.eq("created_by", scopeUserId)

    if (paged) {
      const from = (pageNumber - 1) * pageSize
      query = query.range(from, from + pageSize - 1)
    } else if (params.limit) {
      query = query.limit(params.limit)
    }
    return query
  }

  const first = await buildQuery(requestedPage)
  if (first.error) throw first.error
  let rows = first.data
  let currentPage = requestedPage
  if (paged) {
    const totalCount = first.count ?? 0
    const lastPage = Math.max(1, Math.ceil(totalCount / pageSize))
    const clampedPage = Math.min(requestedPage, lastPage)
    if (clampedPage !== requestedPage && totalCount > 0) {
      const corrected = await buildQuery(clampedPage)
      if (corrected.error) throw corrected.error
      rows = corrected.data
    }
    currentPage = clampedPage
  }

  return {
    rows: (rows ?? []) as TransactionListRow[],
    totalCount: first.count ?? 0,
    page: currentPage,
    pageSize,
  }
}

export async function getTransactions(params?: TransactionQueryParams): Promise<TransactionListRow[]> {
  try {
    const result = await queryTransactions(params ?? {}, false)
    return result.rows
  } catch (err) {
    logServerError("Exception in getTransactions:", err)
    if (params?.throwOnError) throw err
    return []
  }
}

export async function getTransactionsPage(
  params: Omit<TransactionQueryParams, "limit" | "after" | "page" | "pageSize"> & { page?: number; pageSize?: PageSize },
): Promise<{ transactions: TransactionListRow[]; totalCount: number; page: number; pageSize: PageSize }> {
  const result = await queryTransactions(params, true)
  return {
    transactions: result.rows,
    totalCount: result.totalCount,
    page: result.page,
    pageSize: result.pageSize,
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

    const { month, year } = params ?? {}
    if (month !== undefined || year !== undefined) {
      if (!Number.isInteger(month) || !Number.isInteger(year) || month! < 1 || month! > 12 || year! < 1 || year! > 9999) {
        throw new Error("El período de transacciones no es válido")
      }
      const start = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`
      const days = new Date(Date.UTC(year! < 100 ? year! + 400 : year!, month!, 0)).getUTCDate()
      const end = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${days}`
      query = query.gte("transaction_date", start).lte("transaction_date", end)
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
      throw error
    }

    return data as (Transaction & {
      category: { id: string; name: string; type: string; color: string; icon: string } | null
      creator: { full_name: string; avatar_color: string } | null
      updater: { full_name: string; avatar_color: string } | null
    })[]
  } catch (err) {
    logServerError("Exception in getTopTransactionsByAmount:", err)
    throw err
  }
}

// ─── LARGE AMOUNT THRESHOLD ──────────────────────────────────────────────────

export async function getLargeAmountAvgsByWindow(): Promise<Record<LargeAmountWindow, WindowAvg>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("large_expense_window_averages")
  if (error) {
    logServerError("Error fetching large amount averages:", error)
    return Object.fromEntries(LARGE_AMOUNT_WINDOWS.map((months) => [months, { avg: LARGE_AMOUNT_FALLBACK, count: 0 }])) as Record<LargeAmountWindow, WindowAvg>
  }
  const rows = (data ?? []) as Array<{ window_months: number; expense_count: number; expense_sum: number }>
  const byWindow = new Map(rows.map((row) => [row.window_months, row]))
  return Object.fromEntries(
    LARGE_AMOUNT_WINDOWS.map((months) => {
      const row = byWindow.get(months)
      const count = Number(row?.expense_count ?? 0)
      if (count < LARGE_AMOUNT_MIN_COUNT) return [months, { avg: LARGE_AMOUNT_FALLBACK, count }] as const
      const sum = Number(row?.expense_sum ?? 0)
      return [months, { avg: sum / count, count }] as const
    }),
  ) as Record<LargeAmountWindow, WindowAvg>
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
