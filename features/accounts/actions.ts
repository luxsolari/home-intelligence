"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getAccountBalanceSnapshot } from "@/lib/account-balance-snapshot"
import { normalizePageSize, type PageSize } from "@/lib/pagination"
import { applyAuthorizedMemberLedgerChange } from "@/lib/supabase/admin"
import { getDataScope, getMemberPermissions } from "@/features/settings/actions"
import { requestDeletion, requestEdit } from "@/features/requests/actions"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import {
  type SnapshotDayEndBalance,
  canConvertAccountType,
} from "@/lib/money-utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/utils"
import type { Account, PermissionScope } from "@/lib/types"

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

/** Closing balances use full history; accountId narrows to one account. */
export async function getDayEndBalances(params: {
  dates: string[]
  accountId?: string
}): Promise<{
  success: boolean
  balances: Record<string, SnapshotDayEndBalance>
  hasArs: boolean
  hasUsd: boolean
  error?: string
}> {
  const empty = { success: true, balances: {}, hasArs: false, hasUsd: false }
  if (params.dates.length === 0) return empty

  try {
    const mine = await getDataScope() === "mine"
    const scopeUserId = mine ? await getScopeUserId() : null
    if (mine && !scopeUserId) throw new Error("No se pudo identificar tu sesión")
    const snapshot = await getAccountBalanceSnapshot({
      mine, dates: params.dates, accountIds: params.accountId ? [params.accountId] : null,
    })
    return {
      success: true,
      balances: snapshot.days,
      hasArs: snapshot.hasArs,
      hasUsd: snapshot.hasUsd,
    }
  } catch (error: unknown) {
    logServerError("Error calculating day-end balances:", error)
    return { ...empty, success: false, error: getErrorMessage(error, "Error al calcular saldos diarios") }
  }
}

export async function getAccountsWithBalances(): Promise<{
  success: boolean
  accounts: Account[]
  balances: Record<string, number>
  balanceKnown: Record<string, boolean>
  error?: string
}> {
  try {
    const mine = await getDataScope() === "mine"
    if (mine && !(await getScopeUserId())) throw new Error("No se pudo identificar tu sesión")
    const snapshot = await getAccountBalanceSnapshot({ mine, includeAll: true })
    const balances = Object.fromEntries(Object.entries(snapshot.balances).filter(([id]) => snapshot.balanceKnown[id] === true))
    return { success: true, accounts: snapshot.accounts, balances, balanceKnown: snapshot.balanceKnown }
  } catch (error: unknown) {
    logServerError("Error calculating account balances:", error)
    return { success: false, accounts: [], balances: {}, balanceKnown: {}, error: getErrorMessage(error, "Error al calcular saldos") }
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

    let crossOwner = false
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
      crossOwner = scope !== "own"
    }

    const { data, error } = crossOwner
      ? await applyAuthorizedMemberLedgerChange({
          actorId: currentProfile.id, resource: "account", action: "update", recordId: id,
          expectedOwner: original.created_by, expectedUpdatedAt: original.updated_at, changes: updateData,
        })
      : await supabase.from("accounts").update(updateData).eq("id", id).select().single()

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

    let crossOwner = false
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
      crossOwner = scope !== "own"
    }

    const { error } = crossOwner
      ? await applyAuthorizedMemberLedgerChange({
          actorId: currentProfile.id, resource: "account", action: "delete", recordId: id,
          expectedOwner: account.created_by,
        })
      : await supabase.from("accounts").delete().eq("id", id)
    if (error) return { success: false, error: error.message }

    revalidateAccountPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting account:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar cuenta") }
  }
}

export async function getAccountTransactions(
  accountId: string,
  options?: { page?: number; pageSize?: number },
): Promise<{
  success: boolean
  transactions: Record<string, unknown>[]
  totalCount: number
  page: number
  pageSize: PageSize
  error?: string
}> {
  const pageSize = normalizePageSize(options?.pageSize)
  const requestedPage = Number.isSafeInteger(options?.page) && (options?.page ?? 0) > 0 ? Math.min(options!.page!, 1_000_000) : 1
  try {
    const supabase = await createClient()
    const mine = await getDataScope() === "mine"
    const scopeUserId = mine ? await getScopeUserId() : null
    if (mine && !scopeUserId) throw new Error("No se pudo identificar tu sesión")
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId)) throw new Error("La cuenta no es válida")
    if (mine) {
      const { data: ownedAccount, error: accountError } = await supabase.from("accounts")
        .select("id").eq("id", accountId).eq("created_by", scopeUserId).maybeSingle()
      if (accountError) throw accountError
      if (!ownedAccount) throw new Error("Cuenta no encontrada")
    }
    const buildQuery = (pageNumber: number) => supabase.from("transactions")
      .select(`id, description, transaction_type, transaction_date, transaction_occurred_at,
        amount_ars, amount_usd_oficial, amount_usd_crypto, account_id, destination_account_id,
        category:categories(id, name, type, color, icon)`, { count: "exact" })
      .eq("is_projected", false)
      .or(`account_id.eq.${accountId},and(destination_account_id.eq.${accountId},transaction_type.in.(transfer,expense))`)
      .order("transaction_date", { ascending: false, nullsFirst: false })
      .order("transaction_occurred_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .range((pageNumber - 1) * pageSize, pageNumber * pageSize - 1)

    const first = await buildQuery(requestedPage)
    if (first.error) throw first.error
    const totalCount = first.count ?? 0
    const lastPage = Math.max(1, Math.ceil(totalCount / pageSize))
    const currentPage = Math.min(requestedPage, lastPage)
    let rows = first.data
    if (currentPage !== requestedPage && totalCount > 0) {
      const corrected = await buildQuery(currentPage)
      if (corrected.error) throw corrected.error
      rows = corrected.data
    }
    return { success: true, transactions: (rows ?? []) as Record<string, unknown>[], totalCount, page: currentPage, pageSize }
  } catch (error: unknown) {
    logServerError("Error fetching account transactions:", error)
    return { success: false, transactions: [], totalCount: 0, page: 1, pageSize, error: getErrorMessage(error, "Error al cargar movimientos de la cuenta") }
  }
}

export async function getAccountBalance(accountId: string): Promise<{
  success: boolean
  balance: number
  balanceKnown?: boolean
  error?: string
}> {
  try {
    const mine = await getDataScope() === "mine"
    if (mine && !(await getScopeUserId())) throw new Error("No se pudo identificar tu sesión")
    const snapshot = await getAccountBalanceSnapshot({ mine, accountIds: [accountId] })
    if (snapshot.accountIds.length !== 1 || snapshot.accountIds[0] !== accountId) {
      return { success: false, balance: 0, error: "Cuenta no encontrada" }
    }
    if (!snapshot.balanceKnown[accountId]) return { success: false, balance: 0, balanceKnown: false, error: "Saldo desconocido" }
    return { success: true, balance: snapshot.balances[accountId], balanceKnown: true }
  } catch (error: unknown) {
    logServerError("Error calculating account balance:", error)
    return { success: false, balance: 0, error: getErrorMessage(error, "Error al calcular saldo") }
  }
}
