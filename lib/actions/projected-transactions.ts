"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/server-error-utils"
import {
  combineDateOnlyAndTimeToISOString,
  normalizeDateOnly,
  normalizeTimeHHmm,
  toTimeHHmmFromDate,
} from "@/lib/date-utils"
import { DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { buildTransactionUpdateData, validateTransactionAccountSelection } from "@/lib/actions/transactions"
import type { Transaction, TransactionType } from "@/lib/types"
import { getDataScope } from "@/lib/actions/data-scope"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"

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

export async function getProjectedTransactions(month: number, year: number) {
  try {
    const supabase = await createClient()
    const profile = await getCurrentProfile()
    if (!profile) return []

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
      .eq("is_projected", true)
      .eq("month", month)
      .eq("year", year)
      .order("transaction_date", { ascending: true })

    if (await getDataScope() === "mine") {
      if (profile.role === "admin" && (await getShowOrphanedRecords())) {
        query = query.in("created_by", [profile.id, DELETED_USER_PLACEHOLDER_ID])
      } else {
        query = query.eq("created_by", profile.id)
      }
    }

    const { data, error } = await query
    if (error) {
      logServerError("Error fetching projected transactions:", error)
      return []
    }

    return data as (Transaction & {
      category: { id: string; name: string; type: string; color: string; icon: string } | null
      creator: { full_name: string; avatar_color: string } | null
      updater: { full_name: string; avatar_color: string } | null
    })[]
  } catch (err) {
    logServerError("Exception in getProjectedTransactions:", err)
    return []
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
      is_recurring: parseBooleanFormValue(formData.get("is_recurring")),
      payment_method: (formData.get("payment_method") as string) || null,
      is_tax_deductible:
        transactionType === "transfer"
          ? null
          : parseBooleanFormValue(formData.get("is_tax_deductible")) || null,
      debt_name:
        transactionType === "expense" ? ((formData.get("debt_name") as string) || null) : null,
      is_gross_amount:
        transactionType === "income" ? parseBooleanFormValue(formData.get("is_gross_amount")) : false,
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

    // Verificar que la proyección existe y pertenece al usuario (si es member)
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

    const mutationClient = profile.role === "member" ? createAdminClient() : supabase
    const { error } = await mutationClient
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

    const adminClient = createAdminClient()
    const { error } = await adminClient.from("transactions").delete().eq("id", id)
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

    const mutationClient = profile.role === "member" ? createAdminClient() : supabase
    const { error } = await mutationClient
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
