"use server"

import { createClient } from "@/lib/supabase/server"
import type { Transaction, TransactionType } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { getDataScope } from "@/features/settings/scope"
import { getCurrentProfile } from "@/features/people/profiles"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { getShowOrphanedRecords } from "@/features/settings/scope"
import { tokenizeSearch } from "@/features/transactions/search"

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
        if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
          query = query.in("created_by", [currentProfile.id, DELETED_USER_PLACEHOLDER_ID])
        } else {
          query = query.eq("created_by", currentProfile.id)
        }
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
        if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
          // Usar .in() en vez de .or() para evitar conflicto con el or= del filtro de tipo:
          // PostgREST trata múltiples parámetros or= como OR a nivel raíz, no como AND.
          query = query.in("created_by", [currentProfile.id, DELETED_USER_PLACEHOLDER_ID])
        } else {
          query = query.eq("created_by", currentProfile.id)
        }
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
