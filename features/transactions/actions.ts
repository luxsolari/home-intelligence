"use server"

import { createClient } from "@/lib/supabase/server"
import { applyAuthorizedMemberLedgerChange } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import type { TransactionType, PermissionScope } from "@/lib/types"
import {
  DEFAULT_TIMEZONE,
  combineDateOnlyAndTimeToISOString,
  normalizeDateOnly,
  normalizeTimeHHmm,
  toTimeHHmmFromDate,
} from "@/lib/date-utils"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import { requestDeletion, requestEdit } from "@/features/requests/actions"
import { getMemberPermissions } from "@/features/settings/actions"
import { resolveEditMode } from "@/lib/permission-utils"
import { matchesTransferCounterparty } from "@/lib/money-utils"
import { isInvestmentSystemTransactionCategory } from "@/features/investments/rules"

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

  // An internal-transfer expense may also have a destination account.
  const isInternalTransfer = Boolean(category?.is_internal_transfer)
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

async function validateManualCategoryMutation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  categoryId: string | null,
): Promise<string | null> {
  if (!categoryId) return null
  const { data: category, error } = await supabase
    .from("categories")
    .select("is_system, links_to_account_type, links_to_destination_account_type")
    .eq("id", categoryId)
    .maybeSingle()
  if (error) return "Categoría no válida"
  if (category && isInvestmentSystemTransactionCategory(category)) {
    return "Esta categoría es interna del sistema. Usá los controles del módulo correspondiente."
  }
  return null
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
  const manualCategoryError = await validateManualCategoryMutation(supabase, categoryId)
  if (manualCategoryError) return { success: false, error: manualCategoryError }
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

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

/** Parse form fields into a validated transaction update. */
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
  const manualCategoryError = await validateManualCategoryMutation(supabase, categoryId)
  if (manualCategoryError) return { error: manualCategoryError }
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
    .select("is_account_opening_balance, account_id, destination_account_id")
    .eq("id", id)
    .single()
  if (protectedTransaction?.is_account_opening_balance) {
    return { success: false, error: "La conciliación inicial se modifica desde la cuenta" }
  }

  // Direct edits and pending requests use the same update payload.
  const built = await buildTransactionUpdateData(id, formData, user.id)
  if ("error" in built) return { success: false, error: built.error }
  const updateData = built.data

  if (profile.role === "member") {
    const { data: existing } = await supabase.from("transactions").select("created_by, updated_at").eq("id", id).single()
    if (!existing) return { success: false, error: "Transacción no encontrada" }
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []

    const isOwn = existing.created_by === user.id
    let scope: PermissionScope = "own"
    if (!isOwn) {
      const ownerProfile = existing.created_by ? await getProfileById(existing.created_by) : null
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
      const { error } = await applyAuthorizedMemberLedgerChange({
        actorId: user.id, resource: "transaction", action: "update", recordId: id,
        expectedOwner: existing.created_by, expectedUpdatedAt: existing.updated_at, changes: updateData,
      })
      if (error) return { success: false, error: error.message }
      revalidatePath("/")
      revalidatePath("/transacciones")
      return { success: true }
    }
    // Own allow: falls through to the user client below. RLS permits it --
    // transactions_update_own_or_admin consults can_modify_own('transaction'),
    // which mirrors the resolveEditMode() call above.
  }

  const { error } = await supabase.from("transactions").update(updateData).eq("id", id)
  if (error) return { success: false, error: error.message }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function deleteTransaction(id: string): Promise<{
  success: boolean
  pending?: boolean
  unknown?: boolean
  error?: string
}> {
  const currentProfile = await getCurrentProfile()
  if (!currentProfile) return { success: false, error: "No autenticado" }
  if (currentProfile.role === "viewer") {
    return { success: false, error: "Los espectadores no pueden eliminar datos" }
  }

  const supabase = await createClient()
  const { data: protectedTransaction } = await supabase
    .from("transactions")
    .select("is_account_opening_balance, account_id, destination_account_id")
    .eq("id", id)
    .single()
  if (protectedTransaction?.is_account_opening_balance) {
    return { success: false, error: "La conciliación inicial se elimina junto con la cuenta" }
  }

  if (currentProfile.role === "member") {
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
      if (!result.success) {
        const definite = ["No autenticado", "Los espectadores no pueden solicitar eliminaciones", "El registro no existe", "No tenés permiso para solicitar esta eliminación", "Ya existe una solicitud pendiente para este registro"]
        return definite.includes(result.error ?? "") ? result : { ...result, unknown: true }
      }
      return { success: true, pending: true }
    }
    // mode === "allow" → cae al delete directo con el cliente de usuario
  }

  // Keep the user client: RLS can silently filter a cross-owner or stale target.
  // RETURNING confirms that the delete actually affected a visible row.
  const { data: deleted, error } = await supabase.from("transactions").delete().eq("id", id).select("id")
  if (error) return { success: false, unknown: true, error: error.message }
  if (!deleted?.length) {
    return { success: false, error: "No se pudo eliminar la transacción. Es posible que no exista o que no tengas permiso para eliminarla." }
  }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function deleteMultipleTransactions(ids: string[]): Promise<{
  successCount: number
  pendingCount: number
  errorCount: number
  errors: string[]
  outcomes: { id: string; status: "success" | "pending" | "error" | "unknown" | "unattempted" }[]
}> {
  const targets = [...new Set(ids)]
  const outcomes: { id: string; status: "success" | "pending" | "error" | "unknown" | "unattempted" }[] = []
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
      errorCount: targets.length,
      errors: ["No tienes permisos para eliminar transacciones"],
      outcomes: targets.map((id) => ({ id, status: "error" as const })),
    }
  }

  // Iterate over transactions sequentially to respect individual permissions
  for (const [index, id] of targets.entries()) {
    try {
      const res = await deleteTransaction(id)
      if (res.unknown) {
        outcomes.push({ id, status: "unknown" }, ...targets.slice(index + 1).map((id) => ({ id, status: "unattempted" as const })))
        break
      } else if (res.success && !res.pending) {
        successCount++
        outcomes.push({ id, status: "success" })
      } else if (res.success && res.pending) {
        pendingCount++
        outcomes.push({ id, status: "pending" })
      } else {
        errorCount++
        outcomes.push({ id, status: "error" })
        if (res.error && !errors.includes(res.error)) {
          errors.push(res.error)
        }
      }
    } catch {
      outcomes.push({ id, status: "unknown" }, ...targets.slice(index + 1).map((id) => ({ id, status: "unattempted" as const })))
      break
    }
  }

  // Only revalidate if we actually deleted or queued something
  if (successCount > 0 || pendingCount > 0 || outcomes.some((outcome) => outcome.status === "unknown")) {
    revalidatePath("/")
    revalidatePath("/transacciones")
  }

  return { successCount, pendingCount, errorCount, errors, outcomes }
}
