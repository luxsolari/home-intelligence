"use server"

import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/features/people/profiles"
import { getScopeUserId } from "@/features/investments/read-model"
import { INVESTMENT_HISTORY_LABELS } from "@/features/investments/rules"
import { logServerError } from "@/lib/utils"
import { normalizePageSize, type PageSize } from "@/lib/pagination"
import type { InvestmentHistoryPage } from "@/lib/types"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function parseDateFilter(value: string | undefined): { value: string | null } | null {
  const trimmed = value?.trim() ?? ""
  if (!trimmed) return { value: null }
  if (!DATE_ONLY_PATTERN.test(trimmed)) return null
  const [year, month, day] = trimmed.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return { value: trimmed }
}

export interface InvestmentHistoryQuery {
  page?: number
  pageSize?: PageSize
  query?: string
  type?: string
  assetId?: string
  from?: string
  to?: string
}

export async function getInvestmentAccountHistoryPage(
  accountId: string,
  filters: InvestmentHistoryQuery = {},
): Promise<{ success: boolean; data?: InvestmentHistoryPage; error?: string }> {
  try {
    if (!UUID_PATTERN.test(accountId)) return { success: false, error: "La cartera no es válida" }
    if (!(await getCurrentProfile())) return { success: false, error: "No autenticado" }

    const page = Number.isSafeInteger(filters.page) && (filters.page ?? 0) > 0 ? filters.page! : 1
    const pageSize = normalizePageSize(filters.pageSize)
    const query = typeof filters.query === "string" ? filters.query.trim().slice(0, 200) : ""
    const type = typeof filters.type === "string" ? filters.type.trim() : ""
    if (type && !Object.hasOwn(INVESTMENT_HISTORY_LABELS, type)) {
      return { success: false, error: "El tipo de operación no es válido" }
    }
    const assetId = typeof filters.assetId === "string" ? filters.assetId.trim() : ""
    if (assetId && !UUID_PATTERN.test(assetId)) return { success: false, error: "El activo no es válido" }
    const from = parseDateFilter(filters.from)
    const to = parseDateFilter(filters.to)
    if (!from || !to) return { success: false, error: "Las fechas del filtro no son válidas" }

    const client = await createClient()
    const scopeUserId = await getScopeUserId()
    let accountQuery = client.from("accounts").select("id").eq("type", "investment").eq("id", accountId)
    if (scopeUserId) accountQuery = accountQuery.eq("created_by", scopeUserId)
    const { data: account, error: accountError } = await accountQuery.maybeSingle()
    if (accountError) throw accountError
    if (!account) return { success: false, error: "Cartera no encontrada" }

    const { data, error } = await client.rpc("investment_account_history_page", {
      p_account_id: accountId,
      p_page: page,
      p_page_size: pageSize,
      p_query: query || null,
      p_type: type || null,
      p_asset_id: assetId || null,
      p_from: from.value,
      p_to: to.value,
    })
    if (error) {
      logServerError("Error fetching investment account history page:", error)
      return { success: false, error: "No se pudo cargar el historial de movimientos" }
    }

    const pageData = data as Partial<InvestmentHistoryPage> | null
    if (!pageData
      || !Array.isArray(pageData.items)
      || !Array.isArray(pageData.assets)
      || typeof pageData.totalCount !== "number"
      || typeof pageData.allCount !== "number"
      || typeof pageData.page !== "number"
      || typeof pageData.pageSize !== "number") {
      return { success: false, error: "No se pudo cargar el historial de movimientos" }
    }
    return { success: true, data: pageData as InvestmentHistoryPage }
  } catch (error) {
    logServerError("Exception fetching investment account history page:", error)
    return { success: false, error: "No se pudo cargar el historial de movimientos" }
  }
}
