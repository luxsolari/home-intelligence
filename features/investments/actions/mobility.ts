"use server"

import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/features/people/profiles"
import { addCryptoToTracked } from "@/features/market/crypto-prices"
import { logServerError } from "@/lib/server-error-utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import {
  canDirectlyMutateAsset,
  canMutateInvestmentAccount,
  getErrorMessage,
  memberOwnsOrAdmin,
  revalidateInvestmentPaths,
} from "@/features/investments/access"
import type { Asset, AssetType } from "@/lib/types"

// ─── Asset mobility (swap within cartera / move across carteras) ─────────────

async function findOpenAsset(
  supabase: Awaited<ReturnType<typeof createClient>>,
  accountId: string,
  type: AssetType,
  coinId: string | null,
  ticker: string | null,
): Promise<Asset | null> {
  let q = supabase
    .from("assets")
    .select("*")
    .eq("account_id", accountId)
    .eq("type", type)
    .eq("status", "open")
    .limit(1)
  if (type === "crypto" && coinId) q = q.eq("coin_id", coinId)
  else if (ticker) q = q.eq("ticker", ticker)
  else return null
  const { data } = await q.maybeSingle()
  return (data as Asset) ?? null
}

/** Estado absoluto del activo origen tras retirarle una porción. */
function reducedSourcePayload(asset: Asset, fraction: number, qtySold: number, userId: string, date: string) {
  const close = fraction >= 1 - 1e-9
  const totalQty = Number(asset.quantity ?? 0)
  return {
    id: asset.id,
    account_id: asset.account_id,
    quantity: close ? 0 : Math.max(0, totalQty - qtySold),
    cost_basis_ars: close ? 0 : Number(asset.cost_basis_ars) * (1 - fraction),
    cost_basis_usd: close ? 0 : Number(asset.cost_basis_usd) * (1 - fraction),
    status: close ? "closed" : "open",
    closed_at: close ? date : null,
    updated_by: userId,
  }
}

const swapSchema = z.object({
  fromAssetId: z.string().uuid(),
  quantityFrom: z.number().positive(),
  // destino: cripto nueva o ticker/tipo
  toType: z.enum(["crypto", "stock", "cedear", "bond", "fci"]),
  toName: z.string().trim().min(1).max(120),
  toTicker: z.string().trim().max(30).nullable().optional(),
  toCoinId: z.string().trim().max(80).nullable().optional(),
  toCoinSymbol: z.string().trim().max(30).nullable().optional(),
  toCoinName: z.string().trim().max(120).nullable().optional(),
  quantityTo: z.number().positive(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function swapAsset(
  input: z.infer<typeof swapSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = swapSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: fromRaw } = await supabase.from("assets").select("*").eq("id", d.fromAssetId).maybeSingle()
    if (!fromRaw) return { success: false, error: "Activo de origen no encontrado" }
    const from = fromRaw as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, from.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(from.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    if (from.status === "closed") return { success: false, error: "La posición de origen está cerrada" }

    const totalQty = Number(from.quantity ?? 0)
    if (totalQty <= 0) return { success: false, error: "La posición de origen no tiene cantidad" }
    if (d.quantityFrom > totalQty + 1e-9) return { success: false, error: "No podés intercambiar más de lo que tenés" }

    const fraction = Math.min(1, d.quantityFrom / totalQty)
    const costMovedArs = Number(from.cost_basis_ars) * fraction
    const costMovedUsd = Number(from.cost_basis_usd) * fraction

    if (d.toType === "crypto" && d.toCoinId && d.toCoinSymbol) {
      await addCryptoToTracked(d.toCoinId, d.toCoinSymbol, d.toCoinName ?? d.toCoinSymbol)
    }

    const foundTarget = await findOpenAsset(supabase, from.account_id, d.toType, d.toCoinId ?? null, d.toTicker ?? null)
    const target = foundTarget && memberOwnsOrAdmin(profile, foundTarget.created_by) ? foundTarget : null
    const toPayload = target
      ? {
          id: target.id,
          account_id: from.account_id,
          quantity: Number(target.quantity ?? 0) + d.quantityTo,
          cost_basis_ars: Number(target.cost_basis_ars) + costMovedArs,
          cost_basis_usd: Number(target.cost_basis_usd) + costMovedUsd,
          updated_by: profile.id,
        }
      : {
          account_id: from.account_id,
          type: d.toType,
          name: d.toName,
          ticker: d.toTicker ?? null,
          coin_id: d.toCoinId ?? null,
          quantity: d.quantityTo,
          cost_basis_ars: costMovedArs,
          cost_basis_usd: costMovedUsd,
          opened_at: d.date,
          created_by: profile.id,
          updated_by: profile.id,
        }

    const { error } = await supabase.rpc("apply_asset_swap", {
      p_from: reducedSourcePayload(from, fraction, d.quantityFrom, profile.id, d.date),
      p_to: toPayload,
      p_movement: {
        account_id: from.account_id,
        quantity_delta: -d.quantityFrom,
        counter_quantity_delta: d.quantityTo,
        movement_date: d.date,
        notes: d.notes ?? null,
        created_by: profile.id,
      },
    })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error swapping asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el swap") }
  }
}

const moveSchema = z.object({
  fromAssetId: z.string().uuid(),
  quantity: z.number().positive(),
  toAccountId: z.string().uuid(),
  networkFee: z.number().nonnegative().optional().default(0),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function moveAssetBetweenAccounts(
  input: z.infer<typeof moveSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = moveSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: fromRaw } = await supabase.from("assets").select("*").eq("id", d.fromAssetId).maybeSingle()
    if (!fromRaw) return { success: false, error: "Activo de origen no encontrado" }
    const from = fromRaw as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, from.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(from.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    if (from.status === "closed") return { success: false, error: "La posición está cerrada" }
    if (d.toAccountId === from.account_id) return { success: false, error: "Elegí una cartera de destino distinta" }

    const { data: destAccount } = await supabase.from("accounts").select("type, created_by, is_active").eq("id", d.toAccountId).maybeSingle()
    if (!destAccount || destAccount.type !== "investment") {
      return { success: false, error: "La cuenta de destino debe ser una cartera de inversión" }
    }
    if (!memberOwnsOrAdmin(profile, destAccount.created_by as string | null)) {
      return { success: false, error: "No tenés permiso para operar la cartera de destino" }
    }
    if (destAccount.is_active === false) {
      return { success: false, error: "La cartera de destino está cerrada" }
    }

    const totalQty = Number(from.quantity ?? 0)
    if (totalQty <= 0) return { success: false, error: "La posición no tiene cantidad" }
    if (d.quantity > totalQty + 1e-9) return { success: false, error: "No podés mover más de lo que tenés" }
    if (d.networkFee >= d.quantity) {
      return { success: false, error: "La comisión de red no puede ser mayor o igual a la cantidad retirada" }
    }

    // La cantidad que sale de la cartera de origen paga costo/comisión de red; la
    // cartera de destino recibe menos. El costo base se traslada en proporción a
    // lo efectivamente recibido — el costo de la porción consumida por la
    // comisión se pierde silenciosamente, igual que en un swap/mover sin comisión.
    const receivedQuantity = d.quantity - d.networkFee
    const fraction = Math.min(1, d.quantity / totalQty)
    const costMovedArs = Number(from.cost_basis_ars) * fraction
    const costMovedUsd = Number(from.cost_basis_usd) * fraction
    const costArrivedArs = costMovedArs * (receivedQuantity / d.quantity)
    const costArrivedUsd = costMovedUsd * (receivedQuantity / d.quantity)

    const feeNote = d.networkFee > 0 ? `Comisión de red: ${d.networkFee} ${from.ticker ?? ""}`.trim() : null
    const notes = [feeNote, d.notes ?? null].filter(Boolean).join(" · ") || null

    const foundTarget = await findOpenAsset(supabase, d.toAccountId, from.type, from.coin_id, from.ticker)
    const target = foundTarget && memberOwnsOrAdmin(profile, foundTarget.created_by) ? foundTarget : null
    const toPayload = target
      ? {
          id: target.id,
          account_id: d.toAccountId,
          quantity: Number(target.quantity ?? 0) + receivedQuantity,
          cost_basis_ars: Number(target.cost_basis_ars) + costArrivedArs,
          cost_basis_usd: Number(target.cost_basis_usd) + costArrivedUsd,
          updated_by: profile.id,
        }
      : {
          account_id: d.toAccountId,
          type: from.type,
          name: from.name,
          ticker: from.ticker,
          coin_id: from.coin_id,
          quantity: receivedQuantity,
          cost_basis_ars: costArrivedArs,
          cost_basis_usd: costArrivedUsd,
          cedear_ratio: from.cedear_ratio,
          opened_at: d.date,
          created_by: profile.id,
          updated_by: profile.id,
        }

    const { error } = await supabase.rpc("apply_asset_move", {
      p_from: reducedSourcePayload(from, fraction, d.quantity, profile.id, d.date),
      p_to: toPayload,
      p_move: {
        quantity_from: d.quantity,
        quantity_to: receivedQuantity,
        movement_date: d.date,
        notes,
        created_by: profile.id,
      },
    })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error moving asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al mover el activo") }
  }
}
