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

function parseBooleanFormValue(value: FormDataEntryValue | null) {
  if (!value) return false
  return value === "true" || value === "1" || value === "on"
}

function aggregateTotals(
  data: Array<{
    transaction_type: TransactionType
    amount_ars: number | null
    amount_usd_oficial: number | null
    amount_usd_crypto: number | null
    is_balance_deducting?: boolean | null
    is_savings_transfer?: boolean | null
  }>,
) {
  const totals = {
    income: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    expense: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    transfer: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    transfer_deducting: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    transfer_deducting_non_savings: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
  }

  data.forEach((t) => {
    const type = t.transaction_type
    totals[type].ars += t.amount_ars || 0
    totals[type].usd_oficial += t.amount_usd_oficial || 0
    totals[type].usd_crypto += t.amount_usd_crypto || 0

    if (type === "transfer" && t.is_balance_deducting) {
      totals.transfer_deducting.ars += t.amount_ars || 0
      totals.transfer_deducting.usd_oficial += t.amount_usd_oficial || 0
      totals.transfer_deducting.usd_crypto += t.amount_usd_crypto || 0

      // Only include non-savings transfers in the new field
      if (!t.is_savings_transfer) {
        totals.transfer_deducting_non_savings.ars += t.amount_ars || 0
        totals.transfer_deducting_non_savings.usd_oficial += t.amount_usd_oficial || 0
        totals.transfer_deducting_non_savings.usd_crypto += t.amount_usd_crypto || 0
      }
    }
  })

  return totals
}

export async function getTransactions(params?: {
  month?: number
  year?: number
  type?: TransactionType
  categoryId?: string
  limit?: number
  createdBy?: string
  updatedBy?: string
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
    if (params?.limit) {
      query = query.limit(params.limit)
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
        creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
        updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
      `)
      .eq("is_projected", false)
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
  const isBalanceDeducting =
    transactionType === "transfer" ? parseBooleanFormValue(formData.get("is_balance_deducting")) : false
  const transferDirection = isBalanceDeducting ? (formData.get("transfer_direction") as "entrada" | "salida" | null) : null

  // Get raw amounts from form
  let amountArs = Number.parseFloat(formData.get("amount_ars") as string) || 0
  let amountUsdOficial = Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0
  let amountUsdCrypto = Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0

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
    category_id: (formData.get("category_id") as string) || null,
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
    created_by: user?.id || null,
    updated_by: user?.id || null,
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
  const isBalanceDeducting =
    transactionType === "transfer" ? parseBooleanFormValue(formData.get("is_balance_deducting")) : false
  const transferDirection = isBalanceDeducting
    ? (formData.get("transfer_direction") as "entrada" | "salida" | null)
    : null

  let amountArs = Number.parseFloat(formData.get("amount_ars") as string) || 0
  let amountUsdOficial = Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0
  let amountUsdCrypto = Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0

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
      category_id: (formData.get("category_id") as string) || null,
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

  const { error } = await supabase.from("transactions").update(updateData).eq("id", id)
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
    category: { is_savings_transfer: boolean } | null
  }>


  // Transform data for aggregation with savings awareness
  const transformedData = typedData.map((t) => ({
    transaction_type: t.transaction_type,
    amount_ars: t.amount_ars,
    amount_usd_oficial: t.amount_usd_oficial,
    amount_usd_crypto: t.amount_usd_crypto,
    is_balance_deducting: t.is_balance_deducting,
    is_savings_transfer: t.category?.is_savings_transfer || false,
  }))

  return aggregateTotals(transformedData)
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
    category: { is_savings_transfer: boolean } | null
  }>


  // Transform data for aggregation with savings awareness
  const transformedData = typedData.map((t) => ({
    transaction_type: t.transaction_type,
    amount_ars: t.amount_ars,
    amount_usd_oficial: t.amount_usd_oficial,
    amount_usd_crypto: t.amount_usd_crypto,
    is_balance_deducting: t.is_balance_deducting,
    is_savings_transfer: t.category?.is_savings_transfer || false,
  }))

  return aggregateTotals(transformedData)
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
      category: { is_savings_transfer: boolean } | null
    }>

    const transformedData = typedData.map((t) => ({
      transaction_type: t.transaction_type,
      amount_ars: t.amount_ars,
      amount_usd_oficial: t.amount_usd_oficial,
      amount_usd_crypto: t.amount_usd_crypto,
      is_balance_deducting: t.is_balance_deducting,
      is_savings_transfer: t.category?.is_savings_transfer || false,
    }))

    const totals = aggregateTotals(transformedData)

    const balance = {
      ars: totals.income.ars - totals.expense.ars - totals.transfer_deducting.ars,
      usd_oficial: totals.income.usd_oficial - totals.expense.usd_oficial - totals.transfer_deducting.usd_oficial,
      usd_crypto: totals.income.usd_crypto - totals.expense.usd_crypto - totals.transfer_deducting.usd_crypto,
    }

    // Only fetch firstTransactionDate when no upToDate ceiling (dashboard use case)
    let firstTransactionDate: string | null = null
    if (!params?.upToDate) {
      const { data: firstRow } = await supabase
        .from("transactions")
        .select("transaction_date")
        .eq("is_projected", false)
        .order("transaction_date", { ascending: true })
        .limit(1)
        .single()
      firstTransactionDate = firstRow?.transaction_date ?? null
    }

    return { success: true, data: { balance, firstTransactionDate } }
  } catch (error: unknown) {
    logServerError("Error fetching cumulative balance:", error)
    return { success: false, error: "Error al calcular saldo acumulado" }
  }
}
