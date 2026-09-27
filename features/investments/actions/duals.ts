"use server"

import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import {
  authorizeInvestmentDeletion,
  canDirectlyMutateAsset,
  canMutateInvestmentAccount,
  getErrorMessage,
  revalidateInvestmentPaths,
} from "@/features/investments/access"
import type { Asset, DualInvestment } from "@/lib/types"

// ─── Dual Investments (Binance-style structured product) ────────────────────
// Locks a slice of a held crypto position into a fixed-term contract via
// apply_dual_investment_open; at settlement (always a manual entry — no
// automated settlement-price lookup exists), apply_dual_investment_settle
// either credits back the same asset or converts into the counter asset at
// the strike price, optionally re-locking the proceeds into a new cycle
// (auto-compound, same pair only).

const createDualInvestmentSchema = z.object({
  accountId: z.string().uuid(),
  sourceAssetId: z.string().uuid(),
  direction: z.enum(["buy_low", "sell_high"]),
  principalQuantity: z.number().positive(),
  strikePrice: z.number().positive(),
  apy: z.number().nonnegative(),
  counterCoinId: z.string().trim().max(80).nullable().optional(),
  counterTicker: z.string().trim().max(30).nullable().optional(),
  counterName: z.string().trim().max(120).nullable().optional(),
  subscribedAt: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  settlementDate: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function createDualInvestment(
  input: z.infer<typeof createDualInvestmentSchema>,
): Promise<{ success: boolean; error?: string; data?: { id: string } }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = createDualInvestmentSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: assetRaw } = await supabase.from("assets").select("*").eq("id", d.sourceAssetId).maybeSingle()
    if (!assetRaw) return { success: false, error: "Activo no encontrado" }
    const a = assetRaw as Asset
    if (a.account_id !== d.accountId) return { success: false, error: "El activo no pertenece a esa cartera" }
    if (a.status === "closed") return { success: false, error: "La posición ya está cerrada" }
    if (a.type !== "crypto") return { success: false, error: "Las inversiones duales solo aplican a criptomonedas" }

    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const totalQty = Number(a.quantity ?? 0)
    if (d.principalQuantity > totalQty + 1e-9) {
      return { success: false, error: "No hay suficiente cantidad disponible en el activo" }
    }
    const fraction = totalQty > 0 ? d.principalQuantity / totalQty : 0

    const { data, error } = await supabase.rpc("apply_dual_investment_open", {
      p_source: { id: a.id },
      p_contract: {
        account_id: d.accountId,
        direction: d.direction,
        principal_quantity: d.principalQuantity,
        principal_cost_basis_ars: Number(a.cost_basis_ars) * fraction,
        principal_cost_basis_usd: Number(a.cost_basis_usd) * fraction,
        strike_price: d.strikePrice,
        apy: d.apy,
        counter_coin_id: d.counterCoinId ?? null,
        counter_ticker: d.counterTicker ?? null,
        counter_name: d.counterName ?? null,
        subscribed_at: d.subscribedAt,
        settlement_date: d.settlementDate,
        notes: d.notes ?? null,
      },
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true, data: { id: data as string } }
  } catch (error: unknown) {
    logServerError("Error creating dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al crear la inversión dual") }
  }
}

const settleDualInvestmentSchema = z.object({
  dualInvestmentId: z.string().uuid(),
  exercised: z.boolean(),
  settledQuantity: z.number().positive(),
  settledAssetId: z.string().uuid().nullable().optional(), // merge into an existing held asset
  newAsset: z
    .object({
      name: z.string().trim().min(1).max(120),
      ticker: z.string().trim().max(30).nullable().optional(),
      coinId: z.string().trim().max(80).nullable().optional(),
    })
    .nullable()
    .optional(), // create a new asset row — used only when settledAssetId is absent
  settledAt: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
  // Auto-compound, same pair only: server derives the new cycle's source/direction/counter
  // from the settling contract's own outcome; only these three genuinely-per-cycle terms
  // are user-entered.
  autoCompound: z
    .object({
      strikePrice: z.number().positive(),
      apy: z.number().nonnegative(),
      settlementDate: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
      notes: z.string().trim().max(2000).nullable().optional(),
    })
    .nullable()
    .optional(),
})

export async function settleDualInvestment(
  input: z.infer<typeof settleDualInvestmentSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = settleDualInvestmentSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    if (!d.settledAssetId && !d.newAsset) {
      return { success: false, error: "Indicá en qué activo se acreditó la liquidación" }
    }

    const supabase = await createClient()
    const { data: diRaw } = await supabase.from("dual_investments").select("*").eq("id", d.dualInvestmentId).maybeSingle()
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    const di = diRaw as DualInvestment
    if (di.status !== "pending") return { success: false, error: "La inversión dual ya fue liquidada o cancelada" }

    const { data: sourceAsset } = await supabase.from("assets").select("created_by").eq("id", di.source_asset_id).maybeSingle()
    const assetPermission = await canDirectlyMutateAsset(profile, (sourceAsset?.created_by as string | null) ?? null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(di.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const settledAsset = d.settledAssetId
      ? { id: d.settledAssetId, account_id: di.account_id }
      : {
          account_id: di.account_id,
          type: "crypto",
          name: d.newAsset!.name,
          ticker: d.newAsset!.ticker ?? null,
          coin_id: d.newAsset!.coinId ?? null,
        }

    const { error } = await supabase.rpc("apply_dual_investment_settle", {
      p_settlement: {
        id: d.dualInvestmentId,
        exercised: d.exercised,
        settled_asset: settledAsset,
        settled_quantity: d.settledQuantity,
        settled_at: d.settledAt,
        notes: d.notes ?? null,
      },
      p_next: d.autoCompound
        ? {
            strike_price: d.autoCompound.strikePrice,
            apy: d.autoCompound.apy,
            settlement_date: d.autoCompound.settlementDate,
            notes: d.autoCompound.notes ?? null,
          }
        : null,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error settling dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al liquidar la inversión dual") }
  }
}

export async function cancelDualInvestment(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const supabase = await createClient()
    const { data: diRaw } = await supabase.from("dual_investments").select("*").eq("id", id).maybeSingle()
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    const di = diRaw as DualInvestment
    if (di.status !== "pending") return { success: false, error: "La inversión dual ya fue liquidada o cancelada" }

    const { data: sourceAsset } = await supabase.from("assets").select("created_by").eq("id", di.source_asset_id).maybeSingle()
    const assetPermission = await canDirectlyMutateAsset(profile, (sourceAsset?.created_by as string | null) ?? null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(di.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const { error } = await supabase.rpc("apply_dual_investment_cancel", { p_cancel: { id } })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error cancelling dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al cancelar la inversión dual") }
  }
}

export async function updateDualInvestment(params: {
  dualInvestmentId: string
  strikePrice?: number
  apy?: number
  settlementDate?: string
  counterCoinId?: string | null
  counterTicker?: string | null
  counterName?: string | null
  notes?: string | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    if (params.settlementDate !== undefined && normalizeDateOnly(params.settlementDate) !== params.settlementDate) {
      return { success: false, error: "Fecha inválida" }
    }

    const supabase = await createClient()
    const { data: diRaw } = await supabase.from("dual_investments").select("*").eq("id", params.dualInvestmentId).maybeSingle()
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    const di = diRaw as DualInvestment
    if (di.status !== "pending") return { success: false, error: "Solo se pueden editar inversiones duales pendientes" }

    const { data: sourceAsset } = await supabase.from("assets").select("created_by").eq("id", di.source_asset_id).maybeSingle()
    const assetPermission = await canDirectlyMutateAsset(profile, (sourceAsset?.created_by as string | null) ?? null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(di.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const update: Record<string, unknown> = { updated_by: profile.id, updated_at: new Date().toISOString() }
    if (params.strikePrice !== undefined) update.strike_price = params.strikePrice
    if (params.apy !== undefined) update.apy = params.apy
    if (params.settlementDate !== undefined) update.settlement_date = params.settlementDate
    if (params.counterCoinId !== undefined) update.counter_coin_id = params.counterCoinId
    if (params.counterTicker !== undefined) update.counter_ticker = params.counterTicker
    if (params.counterName !== undefined) update.counter_name = params.counterName
    if (params.notes !== undefined) update.notes = params.notes

    const { error } = await supabase.from("dual_investments").update(update).eq("id", params.dualInvestmentId)
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar la inversión dual") }
  }
}

/**
 * Solo se pueden eliminar contratos ya liquidados o cancelados — uno pendiente
 * todavía tiene principal real bloqueado, y solo cancelDualInvestment sabe
 * restituirlo de forma atómica.
 */
export async function deleteDualInvestment(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden eliminar datos" }

    const supabase = await createClient()
    const { data: diRaw, error: diError } = await supabase
      .from("dual_investments")
      .select("status, source_asset_id")
      .eq("id", id)
      .maybeSingle()
    if (diError) return { success: false, error: diError.message }
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    if (diRaw.status === "pending" || diRaw.status === "settling") {
      return { success: false, error: "Cancelá el contrato antes de eliminarlo" }
    }

    const { data: sourceAsset, error: assetError } = await supabase
      .from("assets")
      .select("created_by")
      .eq("id", diRaw.source_asset_id)
      .maybeSingle()
    if (assetError) return { success: false, error: assetError.message }
    if (!sourceAsset) return { success: false, error: "Activo de origen no encontrado" }

    const authorization = await authorizeInvestmentDeletion(
      profile,
      "asset",
      "dual_investment",
      id,
      (sourceAsset.created_by as string | null) ?? null,
    )
    if (authorization.outcome === "denied") {
      return { success: false, error: authorization.error }
    }
    if (authorization.outcome === "pending") {
      revalidateInvestmentPaths()
      return { success: true, pending: true }
    }

    const { error } = await supabase.rpc("delete_dual_investment", { p_dual_investment_id: id })
    if (error) {
      if (error.code === "23503") {
        return { success: false, error: "Este contrato tiene un ciclo posterior; eliminá ese primero" }
      }
      return { success: false, error: error.message }
    }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar la inversión dual") }
  }
}
