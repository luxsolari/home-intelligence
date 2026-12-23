"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/utils"
import {
  DEFAULT_TIMEZONE,
  combineDateOnlyAndTimeToISOString,
  normalizeDateOnly,
  normalizeTimeHHmm,
  toTimeHHmmFromDate,
} from "@/lib/date-utils"
import { getCurrentProfile } from "@/features/people/profiles"
import { buildTransactionUpdateData, validateTransactionAccountSelection } from "@/features/transactions/actions"
import type { Transaction, TransactionType } from "@/lib/types"
import { getDataScope } from "@/features/settings/actions"
import { normalizePageSize, type PageSize } from "@/lib/pagination"

export type ProjectedTransactionRow = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

function parseBooleanFormValue(value: FormDataEntryValue | null) {
  if (!value) return false
  return value === "true" || value === "1" || value === "on"
}

function getMonthYearFromDateString(dateStr: string) {
  const [yearStr, monthStr] = dateStr.split("-")
  const year = Number.parseInt(yearStr, 10)
  const month = Number.parseInt(monthStr, 10)
  return {
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    month: Number.isFinite(month) ? month : new Date().getMonth() + 1,
  }
}

// ─── GET ─────────────────────────────────────────────────────────────────────

export async function getProjectedTransactions(month: number, year: number, requestedPage = 1, requestedPageSize?: number): Promise<{
  success: boolean
  transactions: ProjectedTransactionRow[]
  summary: Transaction[]
  totalCount: number
  page: number
  pageSize: PageSize
  error?: string
}> {
  const pageSize = normalizePageSize(requestedPageSize)
  const empty = { success: false, transactions: [] as ProjectedTransactionRow[], summary: [] as Transaction[], totalCount: 0, page: 1, pageSize }
  try {
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1 || year > 9999) {
      return { ...empty, error: "El período de proyecciones no es válido" }
    }
    const supabase = await createClient()
    const profile = await getCurrentProfile()
    if (!profile) return { ...empty, error: "No autenticado" }
    const scope = await getDataScope()
    const requested = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1_000_000) : 1

    const fetchPage = (pageNumber: number) => {
      let query = supabase
        .from("transactions")
        .select(`
          *,
          category:categories(id, name, type, color, icon, balance_deducting_default, is_savings_transfer),
          account:accounts!transactions_account_id_fkey(id, name, type, color, currency),
          destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, color, currency),
          creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
          updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
        `, { count: "exact" })
        .eq("is_projected", true)
        .eq("month", month)
        .eq("year", year)
        .order("transaction_date", { ascending: true })
        .order("id", { ascending: true })
        .range((pageNumber - 1) * pageSize, pageNumber * pageSize - 1)
      if (scope === "mine") query = query.eq("created_by", profile.id)
      return query
    }

    let summaryQuery = supabase
      .from("transactions")
      .select("id, transaction_type, amount_ars, amount_usd_oficial, amount_usd_crypto, account_id, destination_account_id, is_account_opening_balance, is_balance_deducting, category:categories(is_savings_transfer)")
      .eq("is_projected", true)
      .eq("month", month)
      .eq("year", year)
      .order("id", { ascending: true })
    if (scope === "mine") summaryQuery = summaryQuery.eq("created_by", profile.id)

    const [pageResult, summaryResult] = await Promise.all([fetchPage(requested), summaryQuery])
    if (summaryResult.error) {
      logServerError("Error fetching projected transaction summary:", summaryResult.error)
      return { ...empty, error: "No se pudieron cargar las proyecciones" }
    }
    const summary = (summaryResult.data ?? []) as unknown as Transaction[]
    const totalCount = summary.length
    const lastPage = Math.max(1, Math.ceil(totalCount / pageSize))
    const currentPage = Math.min(requested, lastPage)
    let rows = pageResult.data
    let error = pageResult.error
    if (currentPage !== requested && totalCount > 0) {
      const corrected = await fetchPage(currentPage)
      rows = corrected.data
      error = corrected.error
    }
    if (error) {
      logServerError("Error fetching projected transactions:", error)
      return { ...empty, error: "No se pudieron cargar las proyecciones" }
    }

    return {
      success: true,
      transactions: (rows ?? []) as ProjectedTransactionRow[],
      summary,
      totalCount,
      page: currentPage,
      pageSize,
    }
  } catch (err) {
    logServerError("Exception in getProjectedTransactions:", err)
    return { ...empty, error: "No se pudieron cargar las proyecciones" }
  }
}

// ─── CREATE ──────────────────────────────────────────────────────────────────

export async function createProjectedTransaction(formData: FormData) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos para crear proyecciones" }
    }

    const { data: tzData } = await supabase
      .from("settings")
      .select("value")
      .eq("key", "user_timezone")
      .maybeSingle()
    const userTimezone = tzData?.value || DEFAULT_TIMEZONE

    const transactionDateStr = normalizeDateOnly(formData.get("transaction_date") as string)
    if (!transactionDateStr) return { success: false, error: "Fecha inválida" }

    const transactionTimeStr =
      normalizeTimeHHmm(formData.get("transaction_time") as string) ||
      toTimeHHmmFromDate(new Date())
    const transactionOccurredAt = combineDateOnlyAndTimeToISOString(
      transactionDateStr,
      transactionTimeStr,
      userTimezone,
    )
    if (!transactionOccurredAt) return { success: false, error: "Hora inválida" }

    const { month, year } = getMonthYearFromDateString(transactionDateStr)
    const transactionType = formData.get("transaction_type") as TransactionType
    if (!["expense", "income", "transfer"].includes(transactionType)) {
      return { success: false, error: "Tipo de transacción inválido" }
    }
    const categoryId = (formData.get("category_id") as string) || null
    const accountValidation = await validateTransactionAccountSelection(supabase, {
      transactionType,
      categoryId,
      accountId: (formData.get("account_id") as string) || null,
      destinationAccountId: (formData.get("destination_account_id") as string) || null,
    })
    if (accountValidation.error) return { success: false, error: accountValidation.error }
    const isBalanceDeducting =
      transactionType === "transfer"
        ? parseBooleanFormValue(formData.get("is_balance_deducting"))
        : false
    const transferDirection = isBalanceDeducting
      ? (formData.get("transfer_direction") as "entrada" | "salida" | null)
      : null

    let amountArs = Number.parseFloat(formData.get("amount_ars") as string) || 0
    let amountUsdOficial = Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0
    let amountUsdCrypto = Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0
    if ([amountArs, amountUsdOficial, amountUsdCrypto].every((amount) => amount === 0)) {
      return { success: false, error: "Ingresá al menos un monto" }
    }
    if (accountValidation.isInternalTransfer) {
      const amounts = { ARS: Math.abs(amountArs), USD: Math.abs(amountUsdOficial) }
      if (accountValidation.originCurrency && amounts[accountValidation.originCurrency] <= 0) {
        return { success: false, error: `Ingresá el monto ${accountValidation.originCurrency} debitado de la cuenta origen` }
      }
      if (accountValidation.destinationCurrency && amounts[accountValidation.destinationCurrency] <= 0) {
        return { success: false, error: `Ingresá el monto ${accountValidation.destinationCurrency} acreditado en la cuenta destino` }
      }
    }

    if (transferDirection === "entrada") {
      amountArs = -Math.abs(amountArs)
      amountUsdOficial = -Math.abs(amountUsdOficial)
      amountUsdCrypto = -Math.abs(amountUsdCrypto)
    } else if (transferDirection === "salida") {
      amountArs = Math.abs(amountArs)
      amountUsdOficial = Math.abs(amountUsdOficial)
      amountUsdCrypto = Math.abs(amountUsdCrypto)
    }

    const data = {
      category_id: categoryId,
      description: formData.get("description") as string,
      amount_ars: amountArs,
      amount_usd_oficial: amountUsdOficial,
      amount_usd_crypto: amountUsdCrypto,
      transaction_type: transactionType,
      is_balance_deducting: isBalanceDeducting,
      transfer_direction: transferDirection,
      transaction_date: transactionDateStr,
      transaction_occurred_at: transactionOccurredAt,
      month,
      year,
      notes: (formData.get("notes") as string) || null,
      account_id: accountValidation.accountId,
      destination_account_id: accountValidation.destinationAccountId,
      created_by: user.id,
      updated_by: user.id,
      is_projected: true,
    }

    const { error } = await supabase.from("transactions").insert([data])
    if (error) {
      logServerError("Error creating projected transaction:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/proyecciones")
    return { success: true }
  } catch (err) {
    logServerError("Exception in createProjectedTransaction:", err)
    return { success: false, error: "Error inesperado" }
  }
}

// ─── UPDATE ──────────────────────────────────────────────────────────────────

export async function updateProjectedTransaction(
  id: string,
  formData: FormData,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos" }
    }

    // Members may edit only their own projected records.
    const { data: existing } = await supabase
      .from("transactions")
      .select("id, created_by, is_projected")
      .eq("id", id)
      .eq("is_projected", true)
      .single()

    if (!existing) return { success: false, error: "Proyección no encontrada" }
    if (profile.role === "member" && existing.created_by !== user.id) {
      return { success: false, error: "Sin permisos para editar esta proyección" }
    }

    const result = await buildTransactionUpdateData(id, formData, user.id)
    if ("error" in result) return { success: false, error: result.error }

    // RLS permits this directly: transactions_update_own_or_admin allows an
    // author to edit their own projection without a member_permissions grant,
    // matching the ownership check above.
    const { error } = await supabase
      .from("transactions")
      .update({ ...result.data, is_projected: true })
      .eq("id", id)

    if (error) {
      logServerError("Error updating projected transaction:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/proyecciones")
    return { success: true }
  } catch (err) {
    logServerError("Exception in updateProjectedTransaction:", err)
    return { success: false, error: "Error inesperado" }
  }
}

// ─── DELETE ──────────────────────────────────────────────────────────────────

export async function deleteProjectedTransaction(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos" }
    }

    const { data: existing } = await supabase
      .from("transactions")
      .select("id, created_by")
      .eq("id", id)
      .eq("is_projected", true)
      .single()

    if (!existing) return { success: false, error: "Proyección no encontrada" }
    if (profile.role === "member" && existing.created_by !== user.id) {
      return { success: false, error: "Sin permisos para eliminar esta proyección" }
    }

    // RLS permits this directly: transactions_delete_own_or_admin allows an
    // author to delete their own projection, matching the ownership check above.
    const { error } = await supabase.from("transactions").delete().eq("id", id)
    if (error) {
      logServerError("Error deleting projected transaction:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/proyecciones")
    return { success: true }
  } catch (err) {
    logServerError("Exception in deleteProjectedTransaction:", err)
    return { success: false, error: "Error inesperado" }
  }
}

// ─── CONFIRM ─────────────────────────────────────────────────────────────────

export async function confirmProjectedTransaction(
  id: string,
  formData: FormData,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos" }
    }

    const { data: existing } = await supabase
      .from("transactions")
      .select("id, created_by")
      .eq("id", id)
      .eq("is_projected", true)
      .single()

    if (!existing) return { success: false, error: "Proyección no encontrada" }
    if (profile.role === "member" && existing.created_by !== user.id) {
      return { success: false, error: "Sin permisos para confirmar esta proyección" }
    }

    const result = await buildTransactionUpdateData(id, formData, user.id)
    if ("error" in result) return { success: false, error: result.error }

    // RLS permits this directly: transactions_update_own_or_admin allows an
    // author to edit their own projection without a member_permissions grant,
    // matching the ownership check above.
    const { error } = await supabase
      .from("transactions")
      .update({ ...result.data, is_projected: false })
      .eq("id", id)

    if (error) {
      logServerError("Error confirming projected transaction:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/proyecciones")
    revalidatePath("/transacciones")
    revalidatePath("/")
    return { success: true }
  } catch (err) {
    logServerError("Exception in confirmProjectedTransaction:", err)
    return { success: false, error: "Error inesperado" }
  }
}
