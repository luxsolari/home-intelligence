"use server"

import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import { buildInvestmentTransferMetadata, INVESTMENT_CATEGORY_IDS } from "@/features/investments/transfer-utils"
import { getAccountCash } from "@/features/investments/read-model"
import {
  authorizeInvestmentDeletion,
  canMutateInvestmentAccount,
  getErrorMessage,
  revalidateInvestmentPaths,
} from "@/features/investments/access"

function getMonthYear(dateStr: string) {
  const [y, m] = dateStr.split("-")
  return { year: Number.parseInt(y, 10), month: Number.parseInt(m, 10) }
}

// ─── Cash-flow mutations ─────────────────────────────────────────────────────

const cashTransferSchema = z.object({
  investmentAccountId: z.string().uuid(),
  counterpartyAccountId: z.string().uuid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

async function createTransferTransaction(params: {
  operation: "deposit" | "withdraw" | "between"
  categoryId: string
  originId: string
  destinationId: string
  currency: "ARS" | "USD"
  amount: number
  date: string
  notes: string | null
  userId: string
}): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const { month, year } = getMonthYear(params.date)
  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, name")
    .in("id", [params.originId, params.destinationId])
  if (accountsError) return { success: false, error: accountsError.message }

  const originName = accounts?.find((account) => account.id === params.originId)?.name ?? "Cuenta origen"
  const destinationName = accounts?.find((account) => account.id === params.destinationId)?.name ?? "Cuenta destino"
  const metadata = buildInvestmentTransferMetadata({
    operation: params.operation,
    originName,
    destinationName,
    currency: params.currency,
    amount: params.amount,
    userNotes: params.notes,
  })

  const { error } = await supabase.from("transactions").insert({
    category_id: params.categoryId,
    description: metadata.description,
    amount_ars: params.currency === "ARS" ? params.amount : 0,
    amount_usd_oficial: params.currency === "USD" ? params.amount : 0,
    amount_usd_crypto: 0,
    transaction_type: "transfer",
    is_balance_deducting: false,
    transaction_date: params.date,
    month,
    year,
    notes: metadata.notes,
    account_id: params.originId,
    destination_account_id: params.destinationId,
    created_by: params.userId,
    updated_by: params.userId,
  })
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function depositToInvestment(
  input: z.infer<typeof cashTransferSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashTransferSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }

    const permission = await canMutateInvestmentAccount(parsed.data.investmentAccountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const result = await createTransferTransaction({
      operation: "deposit",
      categoryId: INVESTMENT_CATEGORY_IDS.deposit,
      originId: parsed.data.counterpartyAccountId,
      destinationId: parsed.data.investmentAccountId,
      currency: parsed.data.currency,
      amount: parsed.data.amount,
      date: parsed.data.date,
      notes: parsed.data.notes ?? null,
      userId: profile.id,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error depositing to investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el depósito") }
  }
}

export async function withdrawFromInvestment(
  input: z.infer<typeof cashTransferSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashTransferSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }

    const permission = await canMutateInvestmentAccount(parsed.data.investmentAccountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(parsed.data.investmentAccountId)
    const available = parsed.data.currency === "ARS" ? cash.ars : cash.usd
    if (parsed.data.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${parsed.data.currency})` }
    }

    const result = await createTransferTransaction({
      operation: "withdraw",
      categoryId: INVESTMENT_CATEGORY_IDS.withdraw,
      originId: parsed.data.investmentAccountId,
      destinationId: parsed.data.counterpartyAccountId,
      currency: parsed.data.currency,
      amount: parsed.data.amount,
      date: parsed.data.date,
      notes: parsed.data.notes ?? null,
      userId: profile.id,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error withdrawing from investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el retiro") }
  }
}

const cashCardSchema = z.object({
  accountId: z.string().uuid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

/**
 * Gasto con tarjeta virtual pagado con el efectivo sin desplegar de la
 * cartera (ej. saldo ARS/USD de Binance que no está convertido a cripto).
 * A diferencia de registerAssetExpense, sí descuenta el efectivo derivado de
 * la cartera — no hay un activo puntual involucrado, así que es un simple
 * insert (no requiere la RPC atómica que sí usan las operaciones sobre activos).
 */
export async function registerCashExpense(
  input: z.infer<typeof cashCardSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashCardSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(d.accountId)
    const available = d.currency === "ARS" ? cash.ars : cash.usd
    if (d.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${d.currency})` }
    }

    const supabase = await createClient()
    const { error } = await supabase.from("investment_movements").insert({
      account_id: d.accountId,
      type: "expense",
      asset_id: null,
      amount_ars: d.currency === "ARS" ? -d.amount : 0,
      amount_usd: d.currency === "USD" ? -d.amount : 0,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error registering cash expense:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el gasto") }
  }
}

/**
 * Ingreso (cashback) acreditado como efectivo sin desplegar en la cartera,
 * sin pasar por una posición puntual. Simple insert, igual que un depósito.
 */
export async function registerCashIncome(
  input: z.infer<typeof cashCardSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashCardSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { error } = await supabase.from("investment_movements").insert({
      account_id: d.accountId,
      type: "income",
      asset_id: null,
      amount_ars: d.currency === "ARS" ? d.amount : 0,
      amount_usd: d.currency === "USD" ? d.amount : 0,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error registering cash income:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el ingreso") }
  }
}

const transferBetweenSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function transferBetweenInvestmentAccounts(
  input: z.infer<typeof transferBetweenSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = transferBetweenSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data
    if (d.fromAccountId === d.toAccountId) {
      return { success: false, error: "Elegí carteras de origen y destino distintas" }
    }

    const [fromPermission, toPermission] = await Promise.all([
      canMutateInvestmentAccount(d.fromAccountId, profile),
      canMutateInvestmentAccount(d.toAccountId, profile),
    ])
    if (!fromPermission.allowed) return { success: false, error: fromPermission.error }
    if (!toPermission.allowed) return { success: false, error: toPermission.error }

    const cash = await getAccountCash(d.fromAccountId)
    const available = d.currency === "ARS" ? cash.ars : cash.usd
    if (d.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera de origen (${d.currency})` }
    }

    // Categoría "Transf. entre carteras" (links origen y destino = investment).
    const result = await createTransferTransaction({
      operation: "between",
      categoryId: INVESTMENT_CATEGORY_IDS.between,
      originId: d.fromAccountId,
      destinationId: d.toAccountId,
      currency: d.currency,
      amount: d.amount,
      date: d.date,
      notes: d.notes ?? null,
      userId: profile.id,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error transferring between carteras:", error)
    return { success: false, error: getErrorMessage(error, "Error al transferir entre carteras") }
  }
}

// ─── Opening cash ────────────────────────────────────────────────────────────

const openingCashSchema = z.object({
  accountId: z.string().uuid(),
  amountArs: z.number().finite().nonnegative("El efectivo ARS no puede ser negativo"),
  amountUsd: z.number().finite().nonnegative("El efectivo USD no puede ser negativo"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida").optional(),
})

export async function setInvestmentOpeningCash(params: {
  accountId: string
  amountArs: number
  amountUsd: number
  date?: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const parsed = openingCashSchema.safeParse(params)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { data: existing } = await supabase
      .from("investment_movements")
      .select("id")
      .eq("account_id", d.accountId)
      .eq("type", "opening")
      .maybeSingle()

    const payload = {
      account_id: d.accountId,
      type: "opening" as const,
      amount_ars: d.amountArs,
      amount_usd: d.amountUsd,
      movement_date: d.date,
      created_by: profile.id,
    }

    if (existing) {
      const { error } = await supabase
        .from("investment_movements")
        .update({ amount_ars: d.amountArs, amount_usd: d.amountUsd })
        .eq("id", existing.id)
      if (error) return { success: false, error: error.message }
    } else if (d.amountArs !== 0 || d.amountUsd !== 0) {
      const { error } = await supabase.from("investment_movements").insert(payload)
      if (error) return { success: false, error: error.message }
    }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error setting opening cash:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el efectivo inicial") }
  }
}

// ─── Conversion (ARS ↔ USD inside a cartera) ─────────────────────────────────

const convertSchema = z.object({
  accountId: z.string().uuid(),
  fromCurrency: z.enum(["ARS", "USD"]),
  toCurrency: z.enum(["ARS", "USD"]),
  amountFrom: z.number().positive("El monto debe ser mayor a cero"),
  amountTo: z.number().positive("El monto recibido debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function convertCash(
  input: z.infer<typeof convertSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = convertSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data
    if (d.fromCurrency === d.toCurrency) {
      return { success: false, error: "Las monedas de origen y destino deben ser distintas" }
    }

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(d.accountId)
    const available = d.fromCurrency === "ARS" ? cash.ars : cash.usd
    if (d.amountFrom > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${d.fromCurrency})` }
    }

    const amountArs = d.fromCurrency === "ARS" ? -d.amountFrom : d.amountTo
    const amountUsd = d.fromCurrency === "USD" ? -d.amountFrom : d.amountTo

    const supabase = await createClient()
    const { error } = await supabase.from("investment_movements").insert({
      account_id: d.accountId,
      type: "conversion",
      amount_ars: amountArs,
      amount_usd: amountUsd,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error converting cash:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar la conversión") }
  }
}

export async function deleteInvestmentAccount(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden eliminar datos" }

    const supabase = await createClient()
    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .select("type, created_by")
      .eq("id", id)
      .maybeSingle()
    if (accountError) return { success: false, error: accountError.message }
    if (!account || account.type !== "investment") {
      return { success: false, error: "Cartera de inversión no encontrada" }
    }

    const authorization = await authorizeInvestmentDeletion(
      profile,
      "account",
      "account",
      id,
      (account.created_by as string | null) ?? null,
    )
    if (authorization.outcome === "denied") {
      return { success: false, error: authorization.error }
    }
    if (authorization.outcome === "pending") {
      revalidateInvestmentPaths()
      return { success: true, pending: true }
    }

    const { error } = await supabase.rpc("delete_investment_account", { p_account_id: id })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting investment account:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar la cartera") }
  }
}

export async function setInvestmentAccountActive(id: string, isActive: boolean): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const permission = await canMutateInvestmentAccount(id, profile, { allowInactive: true })
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { error } = await supabase
      .from("accounts")
      .update({ is_active: isActive, updated_by: profile.id, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("type", "investment")
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating investment account status:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar la cartera") }
  }
}
