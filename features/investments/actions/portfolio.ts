"use server"

import { z } from "zod"
import { prepareInvestmentRequest, executeInvestmentRequest, type InvestmentRequestKey, type InvestmentRequest, applyInvestmentOperation, operationExtrasSchema } from "./adjustments"
import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import {
  authorizeInvestmentDeletion,
  canMutateInvestmentAccount,
  getErrorMessage,
  getInvestmentWriteError,
  revalidateInvestmentPaths,
} from "@/features/investments/access"
import { deriveInvestmentData, emptyBuckets, getAccountCash, getScopeUserId } from "@/features/investments/read-model"
import { compareInvestmentHistory, buildInvestmentTransferMetadata, INVESTMENT_CATEGORY_IDS } from "@/features/investments/rules"
import { addDaysToDateOnly, getDateOnlyInTZ, normalizeDateOnly } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import type {
  AssetView,
  DualInvestmentView,
  InvestmentAccountDetail,
  InvestmentHistoryEntry,
  InvestmentOverview,
  ValuationSnapshotPoint,
  InvestmentOperationExtras,
} from "@/lib/types"

function getMonthYear(dateStr: string) {
  const [y, m] = dateStr.split("-")
  return { year: Number.parseInt(y, 10), month: Number.parseInt(m, 10) }
}

// ─── Cash-flow mutations ─────────────────────────────────────────────────────

const carteraSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(100), currency: z.enum(["ARS", "USD"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/), notes: z.string().trim().max(2000).nullable(),
  amountArs: z.number().finite().nonnegative(), amountUsd: z.number().finite().nonnegative(),
  date: z.string().refine((value) => normalizeDateOnly(value) === value, "Fecha inválida"),
})

/** Account and opening cash share the request transaction. */
export async function createInvestmentAccount(input: z.infer<typeof carteraSchema>, requestId: InvestmentRequestKey): Promise<{ success: boolean; error?: string; data?: { id: string } }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = carteraSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "createInvestmentAccount", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
    const { data, error } = await executeInvestmentRequest(await createClient(), attempt.request, "create_cartera", parsed.data)
    if (error) return getInvestmentWriteError(error)
    revalidateInvestmentPaths()
    return { success: true, data: { id: data as string } }
  } catch (error) { return { success: false, error: getErrorMessage(error, "No se pudo crear la cartera") } }
}

export async function cancelInvestmentRequest(id: string, intent: { actorId: string; action: string; input: unknown }): Promise<{ success: boolean; canceled?: boolean; error?: string }> {
  if (!z.guid().safeParse(id).success) return { success: false, error: "Solicitud inválida" }
  const client = await createClient()
  const { data, error } = await client.rpc("cancel_investment_request", { p_request_id: id, p_intent: intent })
  if (error) return { success: false, error: error.message }
  revalidateInvestmentPaths()
  return data
}

const cashTransferSchema = z.object({
  investmentAccountId: z.guid(),
  counterpartyAccountId: z.guid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
  extras: operationExtrasSchema.optional(),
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
  profile: { id: string; role: string }
  extras?: InvestmentOperationExtras
  request?: InvestmentRequest
}): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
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

  const { error } = await applyInvestmentOperation(supabase, {
    kind: "transfer", date: params.date, account_id: params.operation === "deposit" ? params.destinationId : params.originId,
    transaction: {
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
    },
  }, params.extras, params.profile, params.request)
  if (error) return getInvestmentWriteError(error)
  return { success: true }
}

export async function depositToInvestment(
  input: z.infer<typeof cashTransferSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashTransferSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "depositToInvestment", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }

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
      profile, extras: parsed.data.extras, request: attempt.request,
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
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashTransferSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "withdrawFromInvestment", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }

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
      profile, extras: parsed.data.extras, request: attempt.request,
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
  accountId: z.guid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  categoryId: z.guid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
  extras: operationExtrasSchema.optional(),
})

/** Spend uninvested cartera cash, without changing an asset position. */
export async function registerCashExpense(
  input: z.infer<typeof cashCardSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashCardSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "registerCashExpense", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(d.accountId)
    const available = d.currency === "ARS" ? cash.ars : cash.usd
    if (d.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${d.currency})` }
    }

    const supabase = await createClient()
    const { error } = await applyInvestmentOperation(supabase, {
      kind: "cash", account_id: d.accountId, date: d.date,
      movement: {
      account_id: d.accountId,
      type: "expense",
      asset_id: null,
      amount_ars: d.currency === "ARS" ? -d.amount : 0,
      amount_usd: d.currency === "USD" ? -d.amount : 0,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
      },
    }, d.extras, profile, attempt.request)
    if (error) return getInvestmentWriteError(error)

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error registering cash expense:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el gasto") }
  }
}

/**
 * Credit cashback to uninvested portfolio cash without changing a position.
 */
export async function registerCashIncome(
  input: z.infer<typeof cashCardSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashCardSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "registerCashIncome", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { error } = await applyInvestmentOperation(supabase, {
      kind: "cash", account_id: d.accountId, date: d.date,
      movement: {
      account_id: d.accountId,
      type: "income",
      asset_id: null,
      amount_ars: d.currency === "ARS" ? d.amount : 0,
      amount_usd: d.currency === "USD" ? d.amount : 0,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
      },
    }, d.extras, profile, attempt.request)
    if (error) return getInvestmentWriteError(error)

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error registering cash income:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el ingreso") }
  }
}

const transferBetweenSchema = z.object({
  fromAccountId: z.guid(),
  toAccountId: z.guid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
  extras: operationExtrasSchema.optional(),
})

export async function transferBetweenInvestmentAccounts(
  input: z.infer<typeof transferBetweenSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = transferBetweenSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "transferBetweenInvestmentAccounts", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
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

    // The portfolio-transfer category links two investment accounts.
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
      profile, extras: parsed.data.extras, request: attempt.request,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error transferring between portfolios:", error)
    return { success: false, error: getErrorMessage(error, "Error al transferir entre carteras") }
  }
}

// ─── Opening cash ────────────────────────────────────────────────────────────

const openingCashSchema = z.object({
  accountId: z.guid(),
  amountArs: z.number().finite().nonnegative("El efectivo ARS no puede ser negativo"),
  amountUsd: z.number().finite().nonnegative("El efectivo USD no puede ser negativo"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida").optional(),
})

export async function setInvestmentOpeningCash(params: {
  accountId: string
  amountArs: number
  amountUsd: number
  date?: string
}): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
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
      if (error) return getInvestmentWriteError(error)
    } else if (d.amountArs !== 0 || d.amountUsd !== 0) {
      const { error } = await supabase.from("investment_movements").insert(payload)
      if (error) return getInvestmentWriteError(error)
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
  accountId: z.guid(),
  fromCurrency: z.enum(["ARS", "USD"]),
  toCurrency: z.enum(["ARS", "USD"]),
  amountFrom: z.number().positive("El monto debe ser mayor a cero"),
  amountTo: z.number().positive("El monto recibido debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
  extras: operationExtrasSchema.optional(),
})

export async function convertCash(
  input: z.infer<typeof convertSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = convertSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "convertCash", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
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
    const { error } = await applyInvestmentOperation(supabase, {
      kind: "cash", account_id: d.accountId, date: d.date,
      movement: {
      account_id: d.accountId,
      type: "conversion",
      amount_ars: amountArs,
      amount_usd: amountUsd,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
      },
    }, d.extras, profile, attempt.request)
    if (error) return getInvestmentWriteError(error)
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
    if (error) return getInvestmentWriteError(error)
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
    if (error) return getInvestmentWriteError(error)

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating investment account status:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar la cartera") }
  }
}

// ─── Reads ───────────────────────────────────────────────────────────────────

export async function getInvestmentOverview(): Promise<{
  success: boolean
  data?: InvestmentOverview
  error?: string
}> {
  try {
    if (!(await getCurrentProfile())) return { success: false, error: "No autenticado" }
    const derived = await deriveInvestmentData()
    if ("error" in derived) return { success: false, error: derived.error }

    const summaries = derived.accounts.map((a) => derived.summaries.get(a.id)!)
    const total = emptyBuckets()
    let assetCount = 0
    const assets: AssetView[] = []
    const dualInvestments: DualInvestmentView[] = []
    for (const s of summaries) {
      total.cash_ars += s.cash_ars
      total.cash_usd += s.cash_usd
      total.cost_ars += s.cost_ars
      total.cost_usd += s.cost_usd
      total.value_ars += s.value_ars
      total.value_usd += s.value_usd
      total.locked_ars += s.locked_ars
      total.locked_usd += s.locked_usd
      total.locked_cost_ars += s.locked_cost_ars
      total.locked_cost_usd += s.locked_cost_usd
      total.realized_proceeds_ars += s.realized_proceeds_ars
      total.realized_proceeds_usd += s.realized_proceeds_usd
      total.realized_cost_ars += s.realized_cost_ars
      total.realized_cost_usd += s.realized_cost_usd
      total.unpriced_asset_count += s.unpriced_asset_count ?? 0
      total.unknown_cost_count += s.unknown_cost_count ?? 0
      total.unknown_realized_count += s.unknown_realized_count ?? 0
      assetCount += s.asset_count
      assets.push(...(derived.assetsByAccount.get(s.account.id) ?? []))
      dualInvestments.push(...(derived.dualByAccount.get(s.account.id) ?? []))
    }

    return {
      success: true,
      data: {
        accounts: summaries,
        assets,
        dual_investments: dualInvestments,
        total,
        asset_count: assetCount,
        account_count: summaries.length,
        rates: derived.rates,
      },
    }
  } catch (error: unknown) {
    logServerError("Error building investment overview:", error)
    return { success: false, error: getErrorMessage(error, "Error al cargar inversiones") }
  }
}

export async function getInvestmentAccountDetail(accountId: string): Promise<{
  success: boolean
  data?: InvestmentAccountDetail
  error?: string
}> {
  try {
    const derived = await deriveInvestmentData()
    if ("error" in derived) return { success: false, error: derived.error }

    const summary = derived.summaries.get(accountId)
    if (!summary) return { success: false, error: "Cartera no encontrada" }

    const supabase = await createClient()
    const history: InvestmentHistoryEntry[] = []

    // Internal movements
    const { data: movements, error: movementsError } = await supabase
      .from("investment_movements")
      .select("id, type, amount_ars, amount_usd, movement_date, occurred_at, created_at, notes, asset_id, counter_asset_id, category_id, quantity_delta, counter_quantity_delta, cost_basis_removed_ars, cost_basis_removed_usd, operation_id, operation_component, fee_terms, cost_basis_known")
      .eq("account_id", accountId)
      .order("movement_date", { ascending: false })
    if (movementsError) return { success: false, error: movementsError.message }
    const openingMovement = movements?.find((movement) => movement.type === "opening")

    const assetNameById = new Map<string, string>()
    for (const a of [...Array.from(derived.assetsByAccount.values()).flat(), ...Array.from(derived.closedByAccount.values()).flat()]) {
      assetNameById.set(a.id, a.name)
    }

    const categoryIds = Array.from(new Set((movements ?? []).map((m) => m.category_id as string | null).filter((id): id is string => !!id)))
    const categoryNameById = new Map<string, string>()
    if (categoryIds.length > 0) {
      const { data: categoriesData } = await supabase.from("categories").select("id, name").in("id", categoryIds)
      for (const c of categoriesData ?? []) categoryNameById.set(c.id as string, c.name as string)
    }

    for (const m of movements ?? []) {
      history.push({
        id: `mov-${m.id}`,
        kind: "movement",
        type: m.type as string,
        date: m.movement_date as string,
        occurred_at: (m.occurred_at as string) ?? null,
        amount_ars: Number(m.amount_ars ?? 0),
        amount_usd: Number(m.amount_usd ?? 0),
        description: (m.notes as string) ?? null,
        asset_name: m.asset_id ? assetNameById.get(m.asset_id as string) ?? null : null,
        category_name: m.category_id ? categoryNameById.get(m.category_id as string) ?? null : null,
        created_at: m.created_at,
        operation_id: m.operation_id, operation_component: m.operation_component, fee_terms: m.fee_terms, cost_basis_known: m.cost_basis_known,
        account_id: accountId, account_name: summary.account.name,
        asset_id: m.asset_id,
        counter_asset_id: m.counter_asset_id,
        counter_asset_name: m.counter_asset_id ? assetNameById.get(m.counter_asset_id) ?? null : null,
        quantity_delta: m.quantity_delta == null ? null : Number(m.quantity_delta),
        counter_quantity_delta: m.counter_quantity_delta == null ? null : Number(m.counter_quantity_delta),
        cost_basis_removed_ars: m.cost_basis_removed_ars == null ? null : Number(m.cost_basis_removed_ars),
        cost_basis_removed_usd: m.cost_basis_removed_usd == null ? null : Number(m.cost_basis_removed_usd),
      })
    }

    // Deposits / withdrawals (transfers)
    const { data: transfers } = await supabase
      .from("transactions")
      .select("id, account_id, destination_account_id, amount_ars, amount_usd_oficial, transaction_date, transaction_occurred_at, created_at, description, operation_id, operation_component")
      .eq("transaction_type", "transfer")
      .eq("is_projected", false)
      .or(`account_id.eq.${accountId},destination_account_id.eq.${accountId}`)
      .order("transaction_date", { ascending: false })

    for (const t of transfers ?? []) {
      const incoming = t.destination_account_id === accountId
      const sign = incoming ? 1 : -1
      history.push({
        id: `tx-${t.id}`,
        kind: "transfer",
        created_at: t.created_at,
        operation_id: t.operation_id, operation_component: t.operation_component,
        account_id: accountId, account_name: summary.account.name,
        type: incoming ? "deposit" : "withdraw",
        date: t.transaction_date as string,
        occurred_at: (t.transaction_occurred_at as string) ?? null,
        amount_ars: sign * Number(t.amount_ars ?? 0),
        amount_usd: sign * Number(t.amount_usd_oficial ?? 0),
        description: (t.description as string) ?? null,
        asset_name: null,
        category_name: null,
      })
    }

    history.sort(compareInvestmentHistory)

    return {
      success: true,
      data: {
        summary,
        cash_by_account: Object.fromEntries(
          derived.accounts.map((account) => {
            const cash = derived.summaries.get(account.id)!
            return [account.id, { ars: cash.cash_ars, usd: cash.cash_usd }]
          }),
        ),
        opening_cash: {
          ars: Number(openingMovement?.amount_ars ?? 0),
          usd: Number(openingMovement?.amount_usd ?? 0),
        },
        assets: derived.assetsByAccount.get(accountId) ?? [],
        closed_assets: derived.closedByAccount.get(accountId) ?? [],
        dual_investments: derived.dualByAccount.get(accountId) ?? [],
        dual_investments_closed: derived.dualClosedByAccount.get(accountId) ?? [],
        history,
        rates: derived.rates,
      },
    }
  } catch (error: unknown) {
    logServerError("Error building investment account detail:", error)
    return { success: false, error: getErrorMessage(error, "Error al cargar la cartera") }
  }
}

/** Daily valuation series for one account, most recent `days` days. */
export async function getAccountValuationHistory(
  accountId: string,
  days = 90,
): Promise<{ success: boolean; data: ValuationSnapshotPoint[]; error?: string; conflict?: boolean }> {
  try {
    const supabase = await createClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const since = addDaysToDateOnly(today, -days) ?? today

    const { data, error } = await supabase
      .from("investment_valuation_snapshots")
      .select("recorded_at, value_ars, value_usd, cost_ars, cost_usd, cost_basis_known, valuation_complete")
      .eq("account_id", accountId)
      .gte("recorded_at", since)
      .order("recorded_at", { ascending: true })

    if (error) return { success: false, data: [], error: error.message }
    return {
      success: true,
      data: (data ?? []).map((r) => ({
        recorded_at: r.recorded_at as string,
        value_ars: Number(r.value_ars),
        value_usd: Number(r.value_usd),
        cost_ars: Number(r.cost_ars),
        cost_usd: Number(r.cost_usd),
        cost_basis_known: r.cost_basis_known,
        valuation_complete: r.valuation_complete,
      })),
    }
  } catch (error: unknown) {
    logServerError("Error fetching account valuation history:", error)
    return { success: false, data: [], error: getErrorMessage(error, "Error al obtener historial de valuación") }
  }
}

/** Daily valuation series summed across every investment account the current user can see. */
export async function getPortfolioValuationHistory(
  days = 90,
): Promise<{ success: boolean; data: ValuationSnapshotPoint[]; error?: string; conflict?: boolean }> {
  try {
    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()

    let accountsQuery = supabase.from("accounts").select("id").eq("type", "investment")
    if (scopeUserId) accountsQuery = accountsQuery.eq("created_by", scopeUserId)
    const { data: accountsData, error: accountsError } = await accountsQuery
    if (accountsError) return { success: false, data: [], error: accountsError.message }

    const accountIds = (accountsData ?? []).map((a) => a.id as string)
    if (accountIds.length === 0) return { success: true, data: [] }

    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const since = addDaysToDateOnly(today, -days) ?? today

    const { data, error } = await supabase
      .from("investment_valuation_snapshots")
      .select("recorded_at, value_ars, value_usd, cost_ars, cost_usd, cost_basis_known, valuation_complete")
      .in("account_id", accountIds)
      .gte("recorded_at", since)
      .order("recorded_at", { ascending: true })

    if (error) return { success: false, data: [], error: error.message }

    const byDate = new Map<string, ValuationSnapshotPoint>()
    for (const row of data ?? []) {
      const date = row.recorded_at as string
      const existing = byDate.get(date) ?? { recorded_at: date, value_ars: 0, value_usd: 0, cost_ars: 0, cost_usd: 0 }
      existing.value_ars += Number(row.value_ars)
      existing.value_usd += Number(row.value_usd)
      existing.cost_ars += Number(row.cost_ars)
      existing.cost_usd += Number(row.cost_usd)
      existing.cost_basis_known = existing.cost_basis_known !== false && row.cost_basis_known !== false
      existing.valuation_complete = existing.valuation_complete !== false && row.valuation_complete !== false
      byDate.set(date, existing)
    }

    return {
      success: true,
      data: Array.from(byDate.values()).sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)),
    }
  } catch (error: unknown) {
    logServerError("Error fetching portfolio valuation history:", error)
    return { success: false, data: [], error: getErrorMessage(error, "Error al obtener historial de valuación") }
  }
}


/** Read one linked operation on demand, within the current account visibility scope. */
export async function getInvestmentOperationHistory(operationId: string, accountId: string): Promise<{ success: boolean; data?: InvestmentHistoryEntry[]; error?: string }> {
  try {
    if (!z.guid().safeParse(operationId).success || !z.guid().safeParse(accountId).success) return { success: false, error: "Operación inválida" }
    if (!(await getCurrentProfile())) return { success: false, error: "No autenticado" }
    const client = await createClient()
    const scopeUser = await getScopeUserId()
    let accountQuery = client.from("accounts").select("id, name").eq("type", "investment")
    if (scopeUser) accountQuery = accountQuery.eq("created_by", scopeUser)
    const { data: accounts, error: accountError } = await accountQuery
    const accountIds = accounts?.map((account) => account.id) ?? []
    if (accountError || !accountIds.includes(accountId)) return { success: false, error: "La cartera está fuera de tu vista de datos" }
    const [movementResult, transferResult] = await Promise.all([
      client.from("investment_movements").select("*").eq("operation_id", operationId).in("account_id", accountIds),
      client.from("transactions").select("*").eq("operation_id", operationId).eq("transaction_type", "transfer").eq("is_projected", false).or(`account_id.eq.${accountId},destination_account_id.eq.${accountId}`),
    ])
    if (movementResult.error || transferResult.error) return { success: false, error: "No se pudieron cargar los movimientos vinculados" }
    const movements = movementResult.data ?? []
    const assetIds = [...new Set(movements.flatMap((row) => [row.asset_id, row.counter_asset_id]).filter((id): id is string => Boolean(id)))]
    const categoryIds = [...new Set(movements.map((row) => row.category_id).filter((id): id is string => Boolean(id)))]
    const [assetResult, categoryResult] = await Promise.all([
      assetIds.length ? client.from("assets").select("id, name").in("id", assetIds).in("account_id", accountIds) : Promise.resolve({ data: [], error: null }),
      categoryIds.length ? client.from("categories").select("id, name").in("id", categoryIds) : Promise.resolve({ data: [], error: null }),
    ])
    if (assetResult.error || categoryResult.error) return { success: false, error: "No se pudieron cargar los detalles vinculados" }
    const assetNames = new Map((assetResult.data ?? []).map((asset) => [asset.id, asset.name]))
    const categoryNames = new Map((categoryResult.data ?? []).map((category) => [category.id, category.name]))
    const names = new Map((accounts ?? []).map((account) => [account.id, account.name]))
    const data: InvestmentHistoryEntry[] = movements.map((row) => ({ id: `mov-${row.id}`, kind: "movement", type: row.type,
      date: row.movement_date, occurred_at: row.occurred_at, created_at: row.created_at, description: row.notes,
      account_id: row.account_id, account_name: names.get(row.account_id) ?? null,
      amount_ars: Number(row.amount_ars), amount_usd: Number(row.amount_usd), asset_id: row.asset_id, counter_asset_id: row.counter_asset_id,
      asset_name: assetNames.get(row.asset_id) ?? null, counter_asset_name: assetNames.get(row.counter_asset_id) ?? null,
      category_name: categoryNames.get(row.category_id) ?? null, operation_id: row.operation_id, operation_component: row.operation_component, fee_terms: row.fee_terms,
      quantity_delta: row.quantity_delta == null ? null : Number(row.quantity_delta), counter_quantity_delta: row.counter_quantity_delta == null ? null : Number(row.counter_quantity_delta),
      cost_basis_removed_ars: row.cost_basis_removed_ars == null ? null : Number(row.cost_basis_removed_ars), cost_basis_removed_usd: row.cost_basis_removed_usd == null ? null : Number(row.cost_basis_removed_usd), cost_basis_known: row.cost_basis_known,
    }))
    for (const row of transferResult.data ?? []) {
      const incoming = row.destination_account_id === accountId
      data.push({ id: `tx-${row.id}`, kind: "transfer", type: incoming ? "deposit" : "withdraw", date: row.transaction_date,
        occurred_at: row.transaction_occurred_at, created_at: row.created_at, description: row.description,
        account_id: accountId, account_name: names.get(accountId) ?? null,
        amount_ars: (incoming ? 1 : -1) * Number(row.amount_ars), amount_usd: (incoming ? 1 : -1) * Number(row.amount_usd_oficial),
        asset_name: null, category_name: null, operation_id: row.operation_id, operation_component: row.operation_component })
    }
    return { success: true, data: data.sort(compareInvestmentHistory) }
  } catch (error) {
    logServerError("Error reading linked investment history:", error)
    return { success: false, error: "No se pudo cargar la operación vinculada" }
  }
}
