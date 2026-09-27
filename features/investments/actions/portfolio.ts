"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"
import { addDaysToDateOnly, getDateOnlyInTZ } from "@/lib/date-utils"
import { toArs, toUsd } from "@/features/investments/valuation-utils"
import { deriveInvestmentData, emptyBuckets, getScopeUserId } from "@/features/investments/read-model"
import { getErrorMessage } from "@/features/investments/access"
import type {
  AssetView,
  DualInvestmentView,
  InvestmentAccountDetail,
  InvestmentHistoryEntry,
  InvestmentOverview,
  ValuationSnapshotPoint,
} from "@/lib/types"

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

// ─── Valuation snapshots (for "value over time" charts) ────────────────────
// Forward-looking only: one row per (account, day), upserted on every price
// sync so the day's row stays fresh intraday. Unified in ARS/USD using that
// day's own oficial rate (frozen at snapshot time) so the series stays
// internally consistent — never reinterpreted with today's live rate later.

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
