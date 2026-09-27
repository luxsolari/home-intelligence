"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDataScope } from "@/features/settings/scope"
import { getMemberPermissions } from "@/features/settings/member-permissions"
import { requestDeletion } from "@/features/requests/deletions"
import { requestEdit } from "@/features/requests/edits"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import {
  calculateAccountBalances,
  calculateDayEndBalances,
  type AccountBalanceTransaction,
  type DayEndBalance,
} from "@/lib/account-balance-utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/server-error-utils"
import type { Account, PermissionScope } from "@/lib/types"
import { canConvertAccountType } from "@/lib/account-balance-utils"

const accountSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(100, "El nombre es demasiado largo"),
  type: z.enum(["cash", "bank", "digital_wallet", "credit_card", "savings", "investment"]),
  currency: z.enum(["ARS", "USD"]),
  initial_balance: z.number().finite("El saldo inicial no es válido"),
  initial_balance_date: z.string().refine(
    (value) => normalizeDateOnly(value) === value,
    "La fecha del saldo inicial no es válida",
  ),
  impacts_balance: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "El color no es válido"),
  icon: z.string().trim().min(1).max(50),
  is_active: z.boolean(),
  notes: z.string().trim().max(2000, "Las notas son demasiado largas").nullable(),
})

export type AccountMutationInput = z.infer<typeof accountSchema>

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

function revalidateAccountPaths() {
  revalidatePath("/cuentas")
  revalidatePath("/balances")
  revalidatePath("/transacciones")
  revalidatePath("/")
}

async function getScopeUserId(): Promise<string | null> {
  if (await getDataScope() !== "mine") return null
  const profile = await getCurrentProfile()
  return profile?.id ?? null
}

async function getPermissionScope(
  currentUserId: string,
  ownerId: string | null,
): Promise<PermissionScope> {
  if (ownerId === currentUserId) return "own"
  const ownerProfile = ownerId ? await getProfileById(ownerId) : null
  return ownerProfile?.role === "admin" ? "others_admin" : "others_member"
}

export async function getAccounts(): Promise<{
  success: boolean
  data: Account[] | null
  error: string | null
}> {
  try {
    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()

    let query = supabase
      .from("accounts")
      .select(`
        *,
        creator:profiles!accounts_created_by_fkey(full_name, avatar_color),
        updater:profiles!accounts_updated_by_fkey(full_name, avatar_color)
      `)
      .order("name", { ascending: true })

    if (scopeUserId) query = query.eq("created_by", scopeUserId)

    const { data, error } = await query
    if (error) return { success: false, error: error.message, data: null }

    return { success: true, data: data as Account[], error: null }
  } catch (error: unknown) {
    logServerError("Error fetching accounts:", error)
    return { success: false, error: getErrorMessage(error, "Error al cargar cuentas"), data: null }
  }
}

/**
 * Saldo de cierre de cada fecha pedida, para las cuentas en vista.
 *
 * Es un saldo real: acumula todas las transacciones hasta esa fecha, no sólo
 * las que la lista tenga filtradas. `accountId` acota el saldo a una cuenta;
 * sin él se suman las cuentas que impactan saldo, cada moneda por separado.
 */
export async function getDayEndBalances(params: {
  dates: string[]
  accountId?: string
}): Promise<{
  success: boolean
  balances: Record<string, DayEndBalance>
  hasArs: boolean
  hasUsd: boolean
  error?: string
}> {
  const empty = { success: true, balances: {}, hasArs: false, hasUsd: false }
  if (params.dates.length === 0) return empty

  try {
    const accountsResult = await getAccounts()
    const allAccounts = accountsResult.data ?? []

    const scopedAccounts = params.accountId
      ? allAccounts.filter((account) => account.id === params.accountId)
      : allAccounts.filter((account) => account.type !== "legacy" && Boolean(account.impacts_balance))

    if (scopedAccounts.length === 0) return empty

    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()
    const latestDate = params.dates.reduce((max, date) => (date > max ? date : max), params.dates[0])

    let query = supabase
      .from("transactions")
      .select(`
        transaction_type,
        transaction_date,
        account_id,
        destination_account_id,
        amount_ars,
        amount_usd_oficial,
        is_account_opening_balance,
        category:categories(is_internal_transfer)
      `)
      .eq("is_projected", false)
      .lte("transaction_date", latestDate)

    if (scopeUserId) query = query.eq("created_by", scopeUserId)

    const { data, error } = await query
    if (error) throw error

    return {
      success: true,
      balances: calculateDayEndBalances(
        scopedAccounts,
        (data ?? []) as AccountBalanceTransaction[],
        params.dates,
      ),
      hasArs: scopedAccounts.some((account) => account.currency !== "USD"),
      hasUsd: scopedAccounts.some((account) => account.currency === "USD"),
    }
  } catch (error: unknown) {
    logServerError("Error calculating day-end balances:", error)
    return { ...empty, success: false, error: getErrorMessage(error, "Error al calcular saldos diarios") }
  }
}

export async function getAccountBalances(accounts: Account[]): Promise<{
  success: boolean
  balances: Record<string, number>
  error?: string
}> {
  if (accounts.length === 0) return { success: true, balances: {} }

  try {
    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()

    let query = supabase
      .from("transactions")
      .select(`
        transaction_type,
        transaction_date,
        account_id,
        destination_account_id,
        amount_ars,
        amount_usd_oficial,
        is_account_opening_balance,
        category:categories(is_internal_transfer)
      `)
      .eq("is_projected", false)

    if (scopeUserId) query = query.eq("created_by", scopeUserId)

    const { data, error } = await query
    if (error) throw error

    return {
      success: true,
      balances: calculateAccountBalances(
        accounts,
        (data ?? []) as AccountBalanceTransaction[],
      ),
    }
  } catch (error: unknown) {
    logServerError("Error calculating account balances:", error)
    return {
      success: false,
      balances: Object.fromEntries(accounts.map((account) => [account.id, Number(account.initial_balance)])),
      error: getErrorMessage(error, "Error al calcular saldos"),
    }
  }
}

export async function getAccountsWithBalances(): Promise<{
  success: boolean
  accounts: Account[]
  balances: Record<string, number>
  error?: string
}> {
  const result = await getAccounts()
  if (!result.success || !result.data) {
    return { success: false, accounts: [], balances: {}, error: result.error ?? undefined }
  }

  const balanceResult = await getAccountBalances(result.data)
  return {
    success: balanceResult.success,
    accounts: result.data,
    balances: balanceResult.balances,
    error: balanceResult.error,
  }
}

export async function createAccount(
  input: AccountMutationInput,
): Promise<{ success: boolean; error?: string; data?: Account }> {
  try {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden crear cuentas" }
    }

    const parsed = accountSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "Datos de cuenta inválidos" }
    }

    const supabase = await createClient()
    const { data, error } = await supabase
      .from("accounts")
      .insert({
        ...parsed.data,
        created_by: currentProfile.id,
        updated_by: currentProfile.id,
      })
      .select()
      .single()

    if (error) return { success: false, error: error.message }

    revalidateAccountPaths()
    return { success: true, data: data as Account }
  } catch (error: unknown) {
    logServerError("Error creating account:", error)
    return { success: false, error: getErrorMessage(error, "Error al crear cuenta") }
  }
}

export async function updateAccount(
  id: string,
  input: AccountMutationInput,
): Promise<{ success: boolean; pending?: boolean; error?: string; data?: Account }> {
  try {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden modificar cuentas" }
    }

    const parsed = accountSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "Datos de cuenta inválidos" }
    }

    const supabase = await createClient()
    const { data: original, error: originalError } = await supabase
      .from("accounts")
      .select("*")
      .eq("id", id)
      .single()
    if (originalError || !original) return { success: false, error: "Cuenta no encontrada" }

    if (original.type !== parsed.data.type) {
      const conversion = canConvertAccountType(original.type, parsed.data.type)
      if (!conversion.allowed) return { success: false, error: conversion.reason }
    }

    const updateData = {
      ...parsed.data,
      updated_by: currentProfile.id,
      updated_at: new Date().toISOString(),
    }

    let mutationClient = supabase
    if (currentProfile.role === "member") {
      const permissionsResult = await getMemberPermissions()
      const scope = await getPermissionScope(currentProfile.id, original.created_by)
      const mode = resolveEditMode(
        currentProfile.id,
        "account",
        permissionsResult.data ?? [],
        scope,
      )

      if (mode === "block") {
        return { success: false, error: "No tenés permiso para editar esta cuenta" }
      }
      if (mode === "request") {
        const request = await requestEdit("account", id, updateData, original)
        if (!request.success) return request
        return { success: true, pending: true }
      }
      // Own records pass RLS directly now -- accounts_{update,delete}_own_or_admin
      // consult can_modify_own('account'), which mirrors the resolveEditMode()
      // call above. The admin client is kept only for a cross-user grant, which
      // RLS should and does refuse.
      if (scope !== "own") mutationClient = createAdminClient()
    }

    const { data, error } = await mutationClient
      .from("accounts")
      .update(updateData)
      .eq("id", id)
      .select()
      .single()

    if (error) return { success: false, error: error.message }

    revalidateAccountPaths()
    return { success: true, data: data as Account }
  } catch (error: unknown) {
    logServerError("Error updating account:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar cuenta") }
  }
}

export async function deleteAccount(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden eliminar datos" }
    }

    const supabase = await createClient()
    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .select("created_by")
      .eq("id", id)
      .single()
    if (accountError || !account) return { success: false, error: "Cuenta no encontrada" }

    let mutationClient = supabase
    if (currentProfile.role === "member") {
      const permissionsResult = await getMemberPermissions()
      const scope = await getPermissionScope(currentProfile.id, account.created_by)
      const mode = resolveEditMode(
        currentProfile.id,
        "account",
        permissionsResult.data ?? [],
        scope,
      )

      if (mode === "block") {
        return { success: false, error: "No tenés permiso para eliminar esta cuenta" }
      }
      if (mode === "request") {
        const result = await requestDeletion("account", id)
        if (!result.success) return result
        return { success: true, pending: true }
      }
      // Own records pass RLS directly now -- accounts_{update,delete}_own_or_admin
      // consult can_modify_own('account'), which mirrors the resolveEditMode()
      // call above. The admin client is kept only for a cross-user grant, which
      // RLS should and does refuse.
      if (scope !== "own") mutationClient = createAdminClient()
    }

    const { error } = await mutationClient.from("accounts").delete().eq("id", id)
    if (error) return { success: false, error: error.message }

    revalidateAccountPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting account:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar cuenta") }
  }
}

export async function getAccountMonthlyBreakdown(year: number): Promise<{
  success: boolean
  accounts: Account[]
  monthlyNets: Record<string, Record<string, number>>
  error?: string
}> {
  try {
    const accountsResult = await getAccounts()
    if (!accountsResult.success || !accountsResult.data) {
      throw new Error(accountsResult.error ?? "Error al cargar cuentas")
    }

    const accounts = accountsResult.data
    const accountMap = new Map(accounts.map((account) => [account.id, account]))
    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()

    let query = supabase
      .from("transactions")
      .select(`
        transaction_date,
        transaction_type,
        account_id,
        destination_account_id,
        amount_ars,
        amount_usd_oficial
      `)
      .eq("is_projected", false)
      .gte("transaction_date", `${year}-01-01`)
      .lte("transaction_date", `${year}-12-31`)

    if (scopeUserId) query = query.eq("created_by", scopeUserId)
    const { data, error } = await query
    if (error) throw error

    const monthlyNets: Record<string, Record<string, number>> = {}
    const addNet = (accountId: string, monthKey: string, amount: number) => {
      monthlyNets[accountId] ??= {}
      monthlyNets[accountId][monthKey] = (monthlyNets[accountId][monthKey] ?? 0) + amount
    }

    for (const transaction of (data ?? []) as AccountBalanceTransaction[]) {
      const monthKey = transaction.transaction_date.substring(0, 7)
      if (transaction.account_id) {
        const origin = accountMap.get(transaction.account_id)
        if (origin && transaction.transaction_date >= origin.initial_balance_date) {
          const amount = origin.currency === "USD"
            ? Number(transaction.amount_usd_oficial ?? 0)
            : Number(transaction.amount_ars ?? 0)
          addNet(origin.id, monthKey, transaction.transaction_type === "income" ? amount : -amount)
        }
      }

      if (transaction.transaction_type === "transfer" && transaction.destination_account_id) {
        const destination = accountMap.get(transaction.destination_account_id)
        if (destination && transaction.transaction_date >= destination.initial_balance_date) {
          const amount = destination.currency === "USD"
            ? Number(transaction.amount_usd_oficial ?? 0)
            : Number(transaction.amount_ars ?? 0)
          addNet(destination.id, monthKey, amount)
        }
      }
    }

    return { success: true, accounts, monthlyNets }
  } catch (error: unknown) {
    logServerError("Error fetching account monthly breakdown:", error)
    return {
      success: false,
      accounts: [],
      monthlyNets: {},
      error: getErrorMessage(error, "Error al calcular desglose por cuenta"),
    }
  }
}

export async function getAccountTransactions(accountId: string): Promise<{
  success: boolean
  charges: Record<string, unknown>[]
  payments: Record<string, unknown>[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()
    const select = `
      id, description, transaction_type, transaction_date, transaction_occurred_at,
      amount_ars, amount_usd_oficial, amount_usd_crypto,
      account_id, destination_account_id,
      category:categories(id, name, type, color, icon)
    `

    let chargesQuery = supabase
      .from("transactions")
      .select(select)
      .eq("account_id", accountId)
      .eq("is_projected", false)
      .order("transaction_date", { ascending: false })
      .order("transaction_occurred_at", { ascending: false, nullsFirst: false })

    let paymentsQuery = supabase
      .from("transactions")
      .select(select)
      .eq("destination_account_id", accountId)
      .eq("transaction_type", "transfer")
      .eq("is_projected", false)
      .order("transaction_date", { ascending: false })
      .order("transaction_occurred_at", { ascending: false, nullsFirst: false })

    if (scopeUserId) {
      chargesQuery = chargesQuery.eq("created_by", scopeUserId)
      paymentsQuery = paymentsQuery.eq("created_by", scopeUserId)
    }

    const [
      { data: charges, error: chargesError },
      { data: payments, error: paymentsError },
    ] = await Promise.all([chargesQuery, paymentsQuery])

    if (chargesError) throw chargesError
    if (paymentsError) throw paymentsError

    return {
      success: true,
      charges: (charges ?? []) as Record<string, unknown>[],
      payments: (payments ?? []) as Record<string, unknown>[],
    }
  } catch (error: unknown) {
    logServerError("Error fetching account transactions:", error)
    return {
      success: false,
      charges: [],
      payments: [],
      error: getErrorMessage(error, "Error al cargar movimientos de la cuenta"),
    }
  }
}

export async function getAccountBalance(accountId: string): Promise<{
  success: boolean
  balance: number
  error?: string
}> {
  const accountsResult = await getAccounts()
  const account = accountsResult.data?.find((item) => item.id === accountId)
  if (!account) return { success: false, balance: 0, error: "Cuenta no encontrada" }

  const result = await getAccountBalances([account])
  return {
    success: result.success,
    balance: result.balances[accountId] ?? Number(account.initial_balance),
    error: result.error,
  }
}

