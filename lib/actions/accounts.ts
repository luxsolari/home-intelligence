"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDataScope } from "@/lib/actions/data-scope"
import { getMemberPermissions } from "@/lib/actions/member-permissions"
import { requestDeletion } from "@/lib/actions/pending-deletions"
import { requestEdit } from "@/lib/actions/pending-edits"
import { getCurrentProfile, getProfileById } from "@/lib/actions/profiles"
import { calculateAccountBalances, type AccountBalanceTransaction } from "@/lib/account-balance-utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/server-error-utils"
import type { Account, Asset, PermissionScope } from "@/lib/types"
import { canConvertAccountType } from "@/lib/account-rules"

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
  revalidatePath("/activos")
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

export async function getAccountAssetTotal(accountId: string): Promise<{ ars: number; usd: number }> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("assets")
    .select("amount_ars, amount_usd")
    .eq("account_id", accountId)

  return (data ?? []).reduce(
    (totals, asset) => ({
      ars: totals.ars + Number(asset.amount_ars ?? 0),
      usd: totals.usd + Number(asset.amount_usd ?? 0),
    }),
    { ars: 0, usd: 0 },
  )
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
      const [{ count: linkedAssetCount }, { count: deploymentCount }] = await Promise.all([
        supabase
          .from("assets")
          .select("*", { count: "exact", head: true })
          .eq("account_id", id),
        supabase
          .from("transactions")
          .select("*", { count: "exact", head: true })
          .eq("account_id", id)
          .eq("is_asset_deployment", true),
      ])
      const conversion = canConvertAccountType(original.type, parsed.data.type, {
        linkedAssetCount: linkedAssetCount ?? 0,
        deploymentCount: deploymentCount ?? 0,
      })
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
      mutationClient = createAdminClient()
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
      mutationClient = createAdminClient()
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

export async function getPortfolioDetail(portfolioId: string): Promise<{
  success: boolean
  error?: string
  data?: {
    portfolio: Account
    assets: Asset[]
    portfolioBalance: number
    cashArs: number
    deployedAmount: number
  }
}> {
  try {
    const supabase = await createClient()

    // 1. Obtener la cartera (solo cuentas de tipo "investment")
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("*")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .single()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // 2. Obtener los activos de la cartera respetando el alcance de datos
    const scopeUserId = await getScopeUserId()

    let assetsQuery = supabase
      .from("assets")
      .select(`
        *,
        creator:profiles!assets_created_by_fkey(full_name, avatar_color),
        updater:profiles!assets_updated_by_fkey(full_name, avatar_color)
      `)
      .eq("account_id", portfolioId)

    if (scopeUserId) assetsQuery = assetsQuery.eq("created_by", scopeUserId)

    const { data: assets, error: assetsError } = await assetsQuery

    if (assetsError) {
      logServerError("Error fetching portfolio assets:", assetsError)
      return { success: false, error: "Error al cargar activos" }
    }

    // 3. Calcular saldos.
    // initial_balance = presupuesto total en USD (efectivo disponible + desplegado en activos).
    // cash_ars = efectivo disponible en pesos (pool separado).
    // deployedAmount = suma de activos en USD (desplegado real).
    const deployedAmount = (assets ?? []).reduce(
      (sum, asset) => sum + Number(asset.amount_usd ?? 0),
      0,
    )
    const portfolioBalance = Number(portfolio.initial_balance ?? 0)
    const cashArs = Number(portfolio.cash_ars ?? 0)

    return {
      success: true,
      data: {
        portfolio: portfolio as Account,
        assets: (assets ?? []) as Asset[],
        portfolioBalance,
        cashArs,
        deployedAmount,
      },
    }
  } catch (error: unknown) {
    logServerError("Error fetching portfolio detail:", error)
    return { success: false, error: "Error inesperado" }
  }
}

export async function updatePortfolioBalance(
  portfolioId: string,
  newInitialBalance: number,
): Promise<{ success: boolean; error?: string; data?: Account }> {
  try {
    // 1. Verificar autenticación y permisos
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden modificar carteras" }
    }

    // 2. Validar el monto (debe ser un número finito mayor o igual a 0)
    if (!Number.isFinite(newInitialBalance) || newInitialBalance < 0) {
      return { success: false, error: "El saldo inicial no es válido" }
    }

    const supabase = await createClient()

    // 3. Verificar que la cartera exista y sea de tipo "investment"
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, type")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // 4. Actualizar el saldo inicial (efectivo disponible para desplegar)
    const { data, error } = await supabase
      .from("accounts")
      .update({
        initial_balance: newInitialBalance,
        updated_by: currentProfile.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", portfolioId)
      .select()
      .single()

    if (error) {
      logServerError("Error updating portfolio balance:", error)
      return { success: false, error: "Error al actualizar el saldo" }
    }

    revalidateAccountPaths()
    return { success: true, data: data as Account }
  } catch (error: unknown) {
    logServerError("Error updating portfolio balance:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado") }
  }
}

export async function updateAssetAllocations(
  portfolioId: string,
  allocations: Record<string, number>,
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Verificar autenticación y permisos
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden modificar carteras" }
    }

    const supabase = await createClient()

    // 2. Verificar que la cartera exista y sea de tipo "investment"
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, initial_balance")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // 3. Cargar los activos actuales de la cartera
    const { data: assets, error: assetsError } = await supabase
      .from("assets")
      .select("id, amount_usd")
      .eq("account_id", portfolioId)

    if (assetsError || !assets) {
      return { success: false, error: "Error al cargar activos" }
    }

    // 4. Calcular el monto desplegado (suma de activos desplegados).
    //    El rebalanceo redistribuye SOLO el monto desplegado, no el saldo total
    //    de la cartera (efectivo disponible + desplegado). De lo contrario se
    //    sobredesplegaría más allá del saldo inicial.
    const deployedAmount = assets.reduce(
      (sum, asset) => sum + Number(asset.amount_usd ?? 0),
      0,
    )

    // 5. Actualizar cada activo con el nuevo monto según su porcentaje asignado.
    //    Se asume amount_ars = amount_usd * 40 (TODO: usar tipo de cambio real).
    for (const [assetId, percent] of Object.entries(allocations)) {
      const newAmountUsd = deployedAmount > 0 ? (deployedAmount * percent) / 100 : 0
      const { error: updateError } = await supabase
        .from("assets")
        .update({
          amount_usd: newAmountUsd,
          amount_ars: newAmountUsd * 40,
          updated_by: currentProfile.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", assetId)
        .eq("account_id", portfolioId)

      if (updateError) {
        logServerError("Error updating asset allocation:", updateError)
        return { success: false, error: "Error al actualizar la asignación" }
      }
    }

    revalidateAccountPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating asset allocations:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado") }
  }
}

// Cierra una cartera marcándola como inactiva (is_active = false). Esto deshabilita
// la edición pero conserva todo el historial de la cartera y sus activos.
export async function closePortfolio(
  portfolioId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Verificar autenticación y permisos
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden cerrar carteras" }
    }

    const supabase = await createClient()

    // 2. Verificar que la cartera exista y sea de tipo "investment"
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, type")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // 3. Marcar la cartera como inactiva (conserva el historial)
    const { error } = await supabase
      .from("accounts")
      .update({
        is_active: false,
        updated_by: currentProfile.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", portfolioId)

    if (error) {
      logServerError("Error closing portfolio:", error)
      return { success: false, error: "Error al cerrar la cartera" }
    }

    revalidateAccountPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error closing portfolio:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado") }
  }
}

// Convierte efectivo entre el pool ARS y el pool USD dentro de una cartera de inversión.
// ARS→USD: descuenta `amount` de cash_ars, acredita `amount / rate` en initial_balance.
// USD→ARS: descuenta `amount` de initial_balance, acredita `amount * rate` en cash_ars.
// `rate` es el tipo de cambio ARS por 1 USD.
export async function convertPortfolioCash(
  portfolioId: string,
  fromCurrency: "ARS" | "USD",
  amount: number,
  rate: number,
): Promise<{ success: boolean; error?: string }> {
  try {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden modificar carteras" }
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: "El monto debe ser mayor a cero" }
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      return { success: false, error: "El tipo de cambio no es válido" }
    }

    const supabase = await createClient()
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, type, initial_balance, cash_ars")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    const currentCashUsd = Number(portfolio.initial_balance ?? 0)
    const currentCashArs = Number(portfolio.cash_ars ?? 0)
    let newCashUsd: number
    let newCashArs: number

    if (fromCurrency === "ARS") {
      if (currentCashArs < amount) {
        return { success: false, error: `Saldo ARS insuficiente (disponible: $${currentCashArs.toFixed(2)})` }
      }
      const usdGained = amount / rate
      newCashArs = Number((currentCashArs - amount).toFixed(4))
      newCashUsd = Number((currentCashUsd + usdGained).toFixed(4))
    } else {
      if (currentCashUsd < amount) {
        return { success: false, error: `Saldo USD insuficiente (disponible: US$${currentCashUsd.toFixed(2)})` }
      }
      const arsGained = amount * rate
      newCashUsd = Number((currentCashUsd - amount).toFixed(4))
      newCashArs = Number((currentCashArs + arsGained).toFixed(4))
    }

    const { error } = await supabase
      .from("accounts")
      .update({
        initial_balance: newCashUsd,
        cash_ars: newCashArs,
        updated_by: currentProfile.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", portfolioId)

    if (error) {
      logServerError("Error converting portfolio cash:", error)
      return { success: false, error: "Error al registrar la conversión" }
    }

    revalidateAccountPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error converting portfolio cash:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado") }
  }
}

// Elimina una cartera de forma permanente. Solo los administradores pueden hacerlo.
// La eliminación de los activos asociados se realiza en cascada vía la FK.
export async function deletePortfolio(
  portfolioId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Verificar autenticación y rol de administrador
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden eliminar carteras" }
    }

    const supabase = await createClient()

    // 2. Verificar que la cartera exista y sea de tipo "investment"
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, type")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // 3. Eliminar la cartera (los activos se eliminan en cascada vía la FK)
    const { error } = await supabase
      .from("accounts")
      .delete()
      .eq("id", portfolioId)

    if (error) {
      logServerError("Error deleting portfolio:", error)
      return { success: false, error: "Error al eliminar la cartera" }
    }

    revalidateAccountPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting portfolio:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado") }
  }
}
