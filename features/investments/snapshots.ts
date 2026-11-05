import "server-only"

import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { createAdminClient } from "@/lib/supabase/admin"
import { logServerError } from "@/lib/utils"
import { getErrorMessage } from "./access"
import { deriveHouseholdInvestmentData } from "./read-model"
import { toArs, toUsd } from "./rules"

// Daily snapshots update intraday; each keeps its own official FX rate.

/** Snapshots today's unified valuation for every investment account. Best-effort, cheap (no external calls). */
export async function snapshotInvestmentValuations(): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.deleted_at) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") return { success: false, error: "Solo los administradores pueden registrar valuaciones del hogar" }

    const derived = await deriveHouseholdInvestmentData()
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
        cost_basis_known: !s.unknown_cost_count,
        valuation_complete: !s.unpriced_asset_count,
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

