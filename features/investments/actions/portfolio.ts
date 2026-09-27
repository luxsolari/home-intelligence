"use server"

import { z } from "zod"
import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import {
  authorizeInvestmentDeletion,
  canMutateInvestmentAccount,
  getErrorMessage,
  revalidateInvestmentPaths,
} from "@/features/investments/access"
import { deriveInvestmentData, emptyBuckets, getAccountCash, getScopeUserId } from "@/features/investments/read-model"
import { buildInvestmentTransferMetadata, INVESTMENT_CATEGORY_IDS, toArs, toUsd } from "@/features/investments/rules"
import { addDaysToDateOnly, getDateOnlyInTZ, normalizeDateOnly } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import type {
  AssetView,
  DualInvestmentView,
  InvestmentAccountDetail,
  InvestmentHistoryEntry,
  InvestmentOverview,
  ValuationSnapshotPoint,
} from "@/lib/types"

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

/** Spend uninvested cartera cash, without changing an asset position. */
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
      .select("id, type, amount_ars, amount_usd, movement_date, occurred_at, notes, asset_id, category_id")
      .eq("account_id", accountId)
      .order("movement_date", { ascending: false })
    if (movementsError) return { success: false, error: movementsError.message }
    const openingMovement = movements?.find((movement) => movement.type === "opening")

    const assetNameById = new Map<string, string>()
    for (const a of [...(derived.assetsByAccount.get(accountId) ?? []), ...(derived.closedByAccount.get(accountId) ?? [])]) {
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
      })
    }

    // Deposits / withdrawals (transfers)
    const { data: transfers } = await supabase
      .from("transactions")
      .select("id, account_id, destination_account_id, amount_ars, amount_usd_oficial, transaction_date, transaction_occurred_at, description")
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

    history.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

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

// Daily snapshots update intraday; each keeps its own official FX rate.

/** Snapshots today's unified valuation for every investment account. Best-effort, cheap (no external calls). */
export async function snapshotInvestmentValuations(): Promise<{ success: boolean; error?: string }> {
  try {
    const derived = await deriveInvestmentData({ useAdmin: true })
    if ("error" in derived) return { success: false, error: derived.error }
    const { summaries, rates } = derived
    if (summaries.size === 0) return { success: true }

    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const rows = Array.from(summaries.values()).map((s) => {
      const totalArs = s.cash_ars + s.value_ars
      const totalUsd = s.cash_usd + s.value_usd
      return {
        account_id: s.account.id,
        recorded_at: today,
        value_ars: toArs(totalArs, totalUsd, rates.oficial),
        value_usd: toUsd(totalArs, totalUsd, rates.oficial),
        cost_ars: toArs(s.cost_ars, s.cost_usd, rates.oficial),
        cost_usd: toUsd(s.cost_ars, s.cost_usd, rates.oficial),
      }
    })

    const admin = createAdminClient()
    const { error } = await admin
      .from("investment_valuation_snapshots")
      .upsert(rows, { onConflict: "account_id,recorded_at" })
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error snapshotting investment valuations:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar snapshot de valuación") }
  }
}

/** Daily valuation series for one account, most recent `days` days. */
export async function getAccountValuationHistory(
  accountId: string,
  days = 90,
): Promise<{ success: boolean; data: ValuationSnapshotPoint[]; error?: string }> {
  try {
    const supabase = await createClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const since = addDaysToDateOnly(today, -days) ?? today

    const { data, error } = await supabase
      .from("investment_valuation_snapshots")
      .select("recorded_at, value_ars, value_usd, cost_ars, cost_usd")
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
): Promise<{ success: boolean; data: ValuationSnapshotPoint[]; error?: string }> {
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
      .select("recorded_at, value_ars, value_usd, cost_ars, cost_usd")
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
