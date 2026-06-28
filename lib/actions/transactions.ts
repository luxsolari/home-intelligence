"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import type { Transaction, TransactionType, PermissionScope } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { combineDateOnlyAndTimeToISOString, normalizeDateOnly, normalizeTimeHHmm, toTimeHHmmFromDate } from "@/lib/date-utils"
import { DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile, getProfileById } from "@/lib/actions/profiles"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { requestDeletion } from "@/lib/actions/pending-deletions"
import { getMemberPermissions } from "@/lib/actions/member-permissions"
import { resolveEditMode } from "@/lib/permission-utils"
import { requestEdit } from "@/lib/actions/pending-edits"
import { aggregateGlobalTotals, getGlobalBalanceFactor } from "@/lib/account-balance-utils"
import { matchesTransferCounterparty } from "@/lib/account-rules"

function getMonthYearFromDateString(dateStr: string) {
  // Handle both date strings (YYYY-MM-DD) and timestamp strings
  const [yearStr, monthStr] = dateStr.split("-")
  const year = Number.parseInt(yearStr, 10)
  const month = Number.parseInt(monthStr, 10)

  return {
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    month: Number.isFinite(month) ? month : new Date().getMonth() + 1,
  }
}

export async function validateTransactionAccountSelection(
  supabase: Awaited<ReturnType<typeof createClient>>,
  values: {
    transactionType: TransactionType
    categoryId: string | null
    accountId: string | null
    destinationAccountId: string | null
    allowInactive?: boolean
  },
): Promise<{
  accountId: string | null
  destinationAccountId: string | null
  isInternalTransfer: boolean
  originCurrency?: "ARS" | "USD"
  destinationCurrency?: "ARS" | "USD"
  error?: string
}> {
  const { transactionType, categoryId, accountId, destinationAccountId, allowInactive = false } = values

  const { data: category, error: categoryError } = categoryId
    ? await supabase
        .from("categories")
        .select("type, is_internal_transfer, links_to_account_type, links_to_destination_account_type")
        .eq("id", categoryId)
        .single()
    : { data: null, error: null }

  if (categoryError) {
    return { accountId, destinationAccountId: null, isInternalTransfer: false, error: "Categoría no válida" }
  }
  if (category && category.type !== transactionType) {
    return {
      accountId,
      destinationAccountId: null,
      isInternalTransfer: false,
      error: "La categoría no corresponde al tipo de transacción",
    }
  }

  const isInternalTransfer = transactionType === "transfer" && Boolean(category?.is_internal_transfer)
  const normalizedDestinationId = isInternalTransfer ? destinationAccountId : null

  if (!accountId) {
    const { count } = await supabase
      .from("accounts")
      .select("*", { count: "exact", head: true })
    if ((count ?? 0) > 0) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "Seleccioná una cuenta",
      }
    }
  }

  if (isInternalTransfer && !normalizedDestinationId) {
    return {
      accountId,
      destinationAccountId: normalizedDestinationId,
      isInternalTransfer,
      error: "Seleccioná una cuenta de destino",
    }
  }
  if (accountId && normalizedDestinationId && accountId === normalizedDestinationId) {
    return {
      accountId,
      destinationAccountId: normalizedDestinationId,
      isInternalTransfer,
      error: "La cuenta de origen y destino deben ser diferentes",
    }
  }

  const ids = [...new Set([accountId, normalizedDestinationId].filter((id): id is string => Boolean(id)))]
  if (ids.length > 0) {
    const { data: accounts, error: accountsError } = await supabase
      .from("accounts")
      .select("id, type, currency, is_active")
      .in("id", ids)
    if (accountsError || (accounts?.length ?? 0) !== ids.length) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "Una de las cuentas seleccionadas no existe",
      }
    }
    if (!allowInactive && accounts?.some((account) => !account.is_active)) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "No se pueden registrar movimientos en cuentas inactivas",
      }
    }

    const origin = accounts?.find((account) => account.id === accountId)
    const destination = accounts?.find((account) => account.id === normalizedDestinationId)
    if (category?.links_to_account_type && origin?.type !== category.links_to_account_type) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "La cuenta seleccionada no es compatible con la categoría",
      }
    }
    if (
      !category?.links_to_account_type
      && !matchesTransferCounterparty(origin?.type as import("@/lib/types").AccountType, category?.links_to_destination_account_type)
    ) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "La cuenta origen no es compatible con esta transferencia",
      }
    }
    if (
      category?.links_to_destination_account_type
      && destination?.type !== category.links_to_destination_account_type
    ) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "La cuenta de destino no es compatible con la categoría",
      }
    }
    if (
      !category?.links_to_destination_account_type
      && !matchesTransferCounterparty(destination?.type as import("@/lib/types").AccountType, category?.links_to_account_type)
    ) {
      return {
        accountId,
        destinationAccountId: normalizedDestinationId,
        isInternalTransfer,
        error: "La cuenta destino no es compatible con esta transferencia",
      }
    }
    return {
      accountId,
      destinationAccountId: normalizedDestinationId,
      isInternalTransfer,
      originCurrency: origin?.currency as "ARS" | "USD" | undefined,
      destinationCurrency: destination?.currency as "ARS" | "USD" | undefined,
    }
  }

  return {
    accountId,
    destinationAccountId: normalizedDestinationId,
    isInternalTransfer,
  }
}

function parseBooleanFormValue(value: FormDataEntryValue | null) {
  if (!value) return false
  return value === "true" || value === "1" || value === "on"
}

function validateInternalTransferAmounts(
  validation: Awaited<ReturnType<typeof validateTransactionAccountSelection>>,
  amountArs: number,
  amountUsdOficial: number,
): string | null {
  if (!validation.isInternalTransfer) return null
  const amountByCurrency = { ARS: Math.abs(amountArs), USD: Math.abs(amountUsdOficial) }
  if (validation.originCurrency && amountByCurrency[validation.originCurrency] <= 0) {
    return `Ingresá el monto ${validation.originCurrency} debitado de la cuenta origen`
  }
  if (validation.destinationCurrency && amountByCurrency[validation.destinationCurrency] <= 0) {
    return `Ingresá el monto ${validation.destinationCurrency} acreditado en la cuenta destino`
  }
  return null
}

function validateTransactionAmounts(
  amountArs: number,
  amountUsdOficial: number,
  amountUsdCrypto: number,
): string | null {
  if (![amountArs, amountUsdOficial, amountUsdCrypto].every(Number.isFinite)) {
    return "Los montos no son válidos"
  }
  if ([amountArs, amountUsdOficial, amountUsdCrypto].every((amount) => amount === 0)) {
    return "Ingresá al menos un monto"
  }
  return null
}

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
      .eq("is_asset_deployment", false)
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

export async function createTransaction(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: "No autenticado" }
  const profile = await getCurrentProfile()
  if (!profile || profile.role === "viewer") {
    return { success: false, error: "Sin permisos para crear transacciones" }
  }

  const { data: tzData } = await supabase.from("settings").select("value").eq("key", "user_timezone").maybeSingle()
  const userTimezone = tzData?.value || DEFAULT_TIMEZONE

  const transactionDateStr = normalizeDateOnly(formData.get("transaction_date") as string)
  if (!transactionDateStr) {
    return { success: false, error: "Fecha invalida" }
  }

  const transactionTimeStr =
    normalizeTimeHHmm(formData.get("transaction_time") as string) ||
    toTimeHHmmFromDate(new Date())
  const transactionOccurredAt = combineDateOnlyAndTimeToISOString(transactionDateStr, transactionTimeStr, userTimezone)
  if (!transactionOccurredAt) {
    return { success: false, error: "Hora invalida" }
  }

  const { month, year } = getMonthYearFromDateString(transactionDateStr)
  const transactionType = formData.get("transaction_type") as TransactionType
  if (!["expense", "income", "transfer"].includes(transactionType)) {
    return { success: false, error: "Tipo de transacción inválido" }
  }
  const categoryId = ((formData.get("category_id") as string) || "").trim() || null
  const accountValidation = await validateTransactionAccountSelection(supabase, {
    transactionType,
    categoryId,
    accountId: (formData.get("account_id") as string) || null,
    destinationAccountId: (formData.get("destination_account_id") as string) || null,
  })
  if (accountValidation.error) return { success: false, error: accountValidation.error }
  const isBalanceDeducting =
    transactionType === "transfer" ? parseBooleanFormValue(formData.get("is_balance_deducting")) : false
  const transferDirection = isBalanceDeducting ? (formData.get("transfer_direction") as "entrada" | "salida" | null) : null

  // Get raw amounts from form
  let amountArs = Number.parseFloat(formData.get("amount_ars") as string) || 0
  let amountUsdOficial = Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0
  let amountUsdCrypto = Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0
  const generalAmountError = validateTransactionAmounts(amountArs, amountUsdOficial, amountUsdCrypto)
  if (generalAmountError) return { success: false, error: generalAmountError }
  const amountError = validateInternalTransferAmounts(accountValidation, amountArs, amountUsdOficial)
  if (amountError) return { success: false, error: amountError }

  // Adjust amounts based on direction:
  // "entrada" (money entering): store as negative (subtracting negative = adding to balance)
  // "salida" (money leaving): store as positive (subtracting = removing from balance)
  if (transferDirection === "entrada") {
    amountArs = -Math.abs(amountArs)
    amountUsdOficial = -Math.abs(amountUsdOficial)
    amountUsdCrypto = -Math.abs(amountUsdCrypto)
  } else if (transferDirection === "salida") {
    // Ensure amounts are positive for deduction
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
    is_tax_deductible: transactionType === "transfer" ? null : parseBooleanFormValue(formData.get("is_tax_deductible")) || null,
    debt_name: transactionType === "expense" ? ((formData.get("debt_name") as string) || null) : null,
    is_gross_amount: transactionType === "income" ? parseBooleanFormValue(formData.get("is_gross_amount")) : false,
    transaction_date: transactionDateStr,
    transaction_occurred_at: transactionOccurredAt,
    month,
    year,
    notes: (formData.get("notes") as string) || null,
    account_id: accountValidation.accountId,
    destination_account_id: accountValidation.destinationAccountId,
    created_by: user.id,
    updated_by: user.id,
  }

  const { error } = await supabase.from("transactions").insert([data])

  if (error) {
    console.error("Error creating transaction:", error)
    return { success: false, error: error.message }
  }

  // Sincronizar pools de efectivo en carteras de inversión cuando la transferencia
  // tiene una cartera como origen o destino. Se usa admin client para evitar bloqueos RLS.
  if (accountValidation.isInternalTransfer) {
    const adminClient = createAdminClient()

    // Depósito: el destino es una cartera de inversión → acreditar pool de efectivo
    if (accountValidation.destinationAccountId) {
      const { data: destAcc } = await adminClient
        .from("accounts")
        .select("type, initial_balance, cash_ars")
        .eq("id", accountValidation.destinationAccountId)
        .single()

      if (destAcc?.type === "investment") {
        const destCurrency = accountValidation.destinationCurrency
        const originCurrency = accountValidation.originCurrency

        if (destCurrency === "USD" && originCurrency === "ARS") {
          // Transferencia cruzada ARS→inversión USD: el pesos se acredita en el pool ARS.
          // El usuario convierte a dólares manualmente con "Convertir Efectivo".
          const add = Math.abs(amountArs)
          if (add > 0) {
            await adminClient.from("accounts").update({
              cash_ars: Number(destAcc.cash_ars) + add,
              updated_at: new Date().toISOString(),
            }).eq("id", accountValidation.destinationAccountId)
          }
        } else if (destCurrency === "USD") {
          // Transferencia USD→inversión USD: acreditar pool de dólares
          const add = Math.abs(amountUsdOficial)
          if (add > 0) {
            await adminClient.from("accounts").update({
              initial_balance: Number(destAcc.initial_balance) + add,
              updated_at: new Date().toISOString(),
            }).eq("id", accountValidation.destinationAccountId)
          }
        } else if (destCurrency === "ARS") {
          const add = Math.abs(amountArs)
          if (add > 0) {
            await adminClient.from("accounts").update({
              cash_ars: Number(destAcc.cash_ars) + add,
              updated_at: new Date().toISOString(),
            }).eq("id", accountValidation.destinationAccountId)
          }
        }
        revalidatePath("/activos")
        revalidatePath(`/activos/${accountValidation.destinationAccountId}`)
      }
    }

    // Retiro: el origen es una cartera de inversión → descontar pool de efectivo
    if (accountValidation.accountId) {
      const { data: srcAcc } = await adminClient
        .from("accounts")
        .select("type, initial_balance, cash_ars")
        .eq("id", accountValidation.accountId)
        .single()

      if (srcAcc?.type === "investment") {
        const originCurrency = accountValidation.originCurrency
        if (originCurrency === "USD") {
          const sub = Math.abs(amountUsdOficial)
          if (sub > 0) {
            await adminClient.from("accounts").update({
              initial_balance: Math.max(0, Number(srcAcc.initial_balance) - sub),
              updated_at: new Date().toISOString(),
            }).eq("id", accountValidation.accountId)
          }
        } else if (originCurrency === "ARS") {
          const sub = Math.abs(amountArs)
          if (sub > 0) {
            await adminClient.from("accounts").update({
              cash_ars: Math.max(0, Number(srcAcc.cash_ars) - sub),
              updated_at: new Date().toISOString(),
            }).eq("id", accountValidation.accountId)
          }
        }
        revalidatePath("/activos")
        revalidatePath(`/activos/${accountValidation.accountId}`)
      }
    }
  }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

/** Extrae y procesa todos los campos del formulario en un objeto listo para almacenar. */
export async function buildTransactionUpdateData(id: string, formData: FormData, userId: string) {
  const supabase = await createClient()
  const { data: tzData } = await supabase.from("settings").select("value").eq("key", "user_timezone").maybeSingle()
  const userTimezone = tzData?.value || DEFAULT_TIMEZONE

  const transactionDateStr = normalizeDateOnly(formData.get("transaction_date") as string)
  if (!transactionDateStr) return { error: "Fecha invalida" as const }

  const transactionTimeStr =
    normalizeTimeHHmm(formData.get("transaction_time") as string) || toTimeHHmmFromDate(new Date())
  const transactionOccurredAt = combineDateOnlyAndTimeToISOString(transactionDateStr, transactionTimeStr, userTimezone)
  if (!transactionOccurredAt) return { error: "Hora invalida" as const }

  const { month, year } = getMonthYearFromDateString(transactionDateStr)
  const transactionType = formData.get("transaction_type") as TransactionType
  if (!["expense", "income", "transfer"].includes(transactionType)) {
    return { error: "Tipo de transacción inválido" as const }
  }
  const categoryId = ((formData.get("category_id") as string) || "").trim() || null
  const accountValidation = await validateTransactionAccountSelection(supabase, {
    transactionType,
    categoryId,
    accountId: (formData.get("account_id") as string) || null,
    destinationAccountId: (formData.get("destination_account_id") as string) || null,
    allowInactive: true,
  })
  if (accountValidation.error) return { error: accountValidation.error }
  const isBalanceDeducting =
    transactionType === "transfer" ? parseBooleanFormValue(formData.get("is_balance_deducting")) : false
  const transferDirection = isBalanceDeducting
    ? (formData.get("transfer_direction") as "entrada" | "salida" | null)
    : null

  let amountArs = Number.parseFloat(formData.get("amount_ars") as string) || 0
  let amountUsdOficial = Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0
  let amountUsdCrypto = Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0
  const generalAmountError = validateTransactionAmounts(amountArs, amountUsdOficial, amountUsdCrypto)
  if (generalAmountError) return { error: generalAmountError }
  const amountError = validateInternalTransferAmounts(accountValidation, amountArs, amountUsdOficial)
  if (amountError) return { error: amountError }

  if (transferDirection === "entrada") {
    amountArs = -Math.abs(amountArs)
    amountUsdOficial = -Math.abs(amountUsdOficial)
    amountUsdCrypto = -Math.abs(amountUsdCrypto)
  } else if (transferDirection === "salida") {
    amountArs = Math.abs(amountArs)
    amountUsdOficial = Math.abs(amountUsdOficial)
    amountUsdCrypto = Math.abs(amountUsdCrypto)
  }

  return {
    data: {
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
      debt_name: transactionType === "expense" ? ((formData.get("debt_name") as string) || null) : null,
      is_gross_amount:
        transactionType === "income" ? parseBooleanFormValue(formData.get("is_gross_amount")) : false,
      transaction_date: transactionDateStr,
      transaction_occurred_at: transactionOccurredAt,
      month,
      year,
      notes: (formData.get("notes") as string) || null,
      account_id: accountValidation.accountId,
      destination_account_id: accountValidation.destinationAccountId,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    },
  }
}

export async function updateTransaction(id: string, formData: FormData): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: "No autenticado" }

  const profile = await getCurrentProfile()
  if (!profile) return { success: false, error: "No autenticado" }
  if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden editar transacciones" }

  const { data: protectedTransaction } = await supabase
    .from("transactions")
    .select("is_account_opening_balance, is_asset_deployment")
    .eq("id", id)
    .single()
  if (protectedTransaction?.is_account_opening_balance) {
    return { success: false, error: "La conciliación inicial se modifica desde la cuenta" }
  }
  if (protectedTransaction?.is_asset_deployment) {
    return { success: false, error: "El despliegue de activo se modifica desde la sección Activos" }
  }

  // Construir el objeto de actualización (compartido entre update directo y solicitud pendiente)
  const built = await buildTransactionUpdateData(id, formData, user.id)
  if ("error" in built) return { success: false, error: built.error }
  const updateData = built.data

  if (profile.role === "member") {
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []

    const isOwn = existing?.created_by === user.id
    let scope: PermissionScope = "own"
    if (!isOwn) {
      const ownerProfile = await getProfileById(existing?.created_by ?? "")
      scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
    }

    const mode = resolveEditMode(user.id, "transaction", permissions, scope)

    if (mode === "block") {
      return { success: false, error: isOwn
        ? "Las ediciones de transacciones están bloqueadas para tu cuenta"
        : "No tienes permiso para editar este registro"
      }
    }

    if (mode === "request") {
      const { data: original } = await supabase.from("transactions").select("*").eq("id", id).single()
      const result = await requestEdit("transaction", id, updateData as Record<string, unknown>, original ?? {})
      if (!result.success) return result
      return { success: true, pending: true }
    }

    // mode === 'allow'
    if (!isOwn) {
      // Cross-user allow: RLS blocks user client — use admin client
      const adminClient = createAdminClient()
      const { error } = await adminClient.from("transactions").update(updateData).eq("id", id)
      if (error) return { success: false, error: error.message }
      revalidatePath("/")
      revalidatePath("/transacciones")
      return { success: true }
    }
    // Own allow: fall through to user client below
  }

  const mutationClient = profile.role === "member" ? createAdminClient() : supabase
  const { error } = await mutationClient.from("transactions").update(updateData).eq("id", id)
  if (error) return { success: false, error: error.message }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function deleteTransaction(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  const currentProfile = await getCurrentProfile()
  if (!currentProfile) return { success: false, error: "No autenticado" }
  if (currentProfile.role === "viewer") {
    return { success: false, error: "Los espectadores no pueden eliminar datos" }
  }

  const protectionClient = await createClient()
  const { data: protectedTransaction } = await protectionClient
    .from("transactions")
    .select("is_account_opening_balance, is_asset_deployment")
    .eq("id", id)
    .single()
  if (protectedTransaction?.is_account_opening_balance) {
    return { success: false, error: "La conciliación inicial se elimina junto con la cuenta" }
  }
  if (protectedTransaction?.is_asset_deployment) {
    return { success: false, error: "El despliegue de activo se elimina desvinculando el activo" }
  }

  if (currentProfile.role === "member") {
    const supabase = await createClient()
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []

    const isOwn = existing?.created_by === currentProfile.id
    let scope: PermissionScope = "own"
    if (!isOwn) {
      const ownerProfile = await getProfileById(existing?.created_by ?? "")
      scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
    }

    const mode = resolveEditMode(currentProfile.id, "transaction", permissions, scope)

    if (mode === "block") {
      return { success: false, error: isOwn
        ? "Las eliminaciones de transacciones están bloqueadas para tu cuenta"
        : "No tienes permiso para eliminar este registro"
      }
    }

    if (mode === "request") {
      const result = await requestDeletion("transaction", id)
      if (!result.success) return result
      return { success: true, pending: true }
    }
    // mode === "allow" → caer al delete directo (admin client used below)
  }

  // Admin o member con permiso allow: delete directly (admin client bypasses RLS)
  const adminClient = createAdminClient()
  const { error } = await adminClient.from("transactions").delete().eq("id", id)
  if (error) return { success: false, error: error.message }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function getMonthlyTotals(year: number, month: number) {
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
      is_asset_deployment,
      category:categories(is_savings_transfer)
    `)
    .eq("is_projected", false)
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
    is_asset_deployment?: boolean | null
    category: { is_savings_transfer: boolean } | null
  }>

  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, impacts_balance")
  if (accountsError) return null
  const impactsBalanceByAccount = new Map(
    (accounts ?? []).map((account) => [account.id as string, Boolean(account.impacts_balance)]),
  )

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
      is_asset_deployment,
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
    is_asset_deployment?: boolean | null
    category: { is_savings_transfer: boolean } | null
  }>

  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, impacts_balance")
  if (accountsError) return null
  const impactsBalanceByAccount = new Map(
    (accounts ?? []).map((account) => [account.id as string, Boolean(account.impacts_balance)]),
  )

  return aggregateGlobalTotals(typedData, impactsBalanceByAccount)
}

export async function deleteMultipleTransactions(ids: string[]): Promise<{
  successCount: number
  pendingCount: number
  errorCount: number
  errors: string[]
}> {
  let successCount = 0
  let pendingCount = 0
  let errorCount = 0
  const errors: string[] = []

  // Ensure user is authenticated before looping
  const currentProfile = await getCurrentProfile()
  if (!currentProfile || currentProfile.role === "viewer") {
    return {
      successCount: 0,
      pendingCount: 0,
      errorCount: ids.length,
      errors: ["No tienes permisos para eliminar transacciones"],
    }
  }

  // Iterate over transactions sequentially to respect individual permissions
  for (const id of ids) {
    try {
      const res = await deleteTransaction(id)
      if (res.success && !res.pending) {
        successCount++
      } else if (res.success && res.pending) {
        pendingCount++
      } else {
        errorCount++
        if (res.error && !errors.includes(res.error)) {
          errors.push(res.error)
        }
      }
    } catch (err: unknown) {
      errorCount++
      const message = err instanceof Error ? err.message : "Error desconocido"
      if (!errors.includes(message)) {
        errors.push(message)
      }
    }
  }

  // Only revalidate if we actually deleted or queued something
  if (successCount > 0 || pendingCount > 0) {
    revalidatePath("/")
    revalidatePath("/transacciones")
  }

  return { successCount, pendingCount, errorCount, errors }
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
      .eq("is_asset_deployment", false)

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
      .select("id, impacts_balance")
    if (accountsError) throw accountsError
    const impactsBalanceByAccount = new Map(
      (accounts ?? []).map((account) => [account.id as string, Boolean(account.impacts_balance)]),
    )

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
        .eq("is_asset_deployment", false)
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
