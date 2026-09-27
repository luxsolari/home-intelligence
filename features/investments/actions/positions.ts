"use server"

import { z } from "zod"
import {
  authorizeInvestmentDeletion,
  canDirectlyMutateAsset,
  canMutateInvestmentAccount,
  getErrorMessage,
  memberOwnsOrAdmin,
  revalidateInvestmentPaths,
} from "@/features/investments/access"
import { getAccountCash, getAssetUnitPriceDirect } from "@/features/investments/read-model"
import { QUANTITY_ASSET_TYPES, resolveMovementAmount, type MovementAmount } from "@/features/investments/rules"
import { addCryptoToTracked } from "@/features/market/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { PATRIMONIO_ACCOUNT_ID } from "@/lib/constants"
import { getDateOnlyInTZ, normalizeDateOnly } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import type { Asset, DualInvestment } from "@/lib/types"

/** Provisiona (idempotente) la cartera "Patrimonio" para activos sin plataforma. */
async function ensurePatrimonioAccount(userId: string): Promise<void> {
  const supabase = await createClient()
  const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
  await supabase.from("accounts").upsert(
    {
      id: PATRIMONIO_ACCOUNT_ID,
      name: "Patrimonio",
      type: "investment",
      currency: "USD",
      initial_balance: 0,
      initial_balance_date: today,
      impacts_balance: false,
      color: "#64748B",
      icon: "gem",
      is_active: true,
      created_by: userId,
      updated_by: userId,
    },
    { onConflict: "id", ignoreDuplicates: true },
  )
}

// ─── Asset mutations ─────────────────────────────────────────────────────────

const assetBaseSchema = z.object({
  accountId: z.string().uuid(),
  type: z.enum(["crypto", "stock", "cedear", "bond", "fci", "real_estate", "hard_asset"]),
  name: z.string().trim().min(1, "El nombre es obligatorio").max(120),
  ticker: z.string().trim().max(30).nullable().optional(),
  coinId: z.string().trim().max(80).nullable().optional(),
  coinSymbol: z.string().trim().max(30).nullable().optional(),
  coinName: z.string().trim().max(120).nullable().optional(),
  quantity: z.number().nonnegative().nullable().optional(),
  costCurrency: z.enum(["ARS", "USD"]),
  costAmount: z.number().nonnegative(),
  currentUnitPriceArs: z.number().nonnegative().nullable().optional(),
  currentUnitPriceUsd: z.number().nonnegative().nullable().optional(),
  statedValueArs: z.number().nonnegative().nullable().optional(),
  statedValueUsd: z.number().nonnegative().nullable().optional(),
  cedearRatio: z.number().positive().nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  openedAt: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  funding: z.enum(["cash", "external"]),
})

export async function createAsset(
  input: z.infer<typeof assetBaseSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetBaseSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    // Activos sin plataforma (inmuebles, físicos, coleccionables) → cartera Patrimonio.
    if (d.accountId === PATRIMONIO_ACCOUNT_ID) {
      await ensurePatrimonioAccount(profile.id)
    }

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const costArs = d.costCurrency === "ARS" ? d.costAmount : 0
    const costUsd = d.costCurrency === "USD" ? d.costAmount : 0

    // Chequeo de plausibilidad: si se conoce el precio de mercado actual (misma moneda
    // que el costo), el costo por unidad no debería desviarse en órdenes de magnitud.
    // Detecta errores de tipeo/moneda como un costo pesos-escala cargado en el campo USD.
    if (d.quantity && d.quantity > 0) {
      const referencePrice = d.costCurrency === "ARS" ? d.currentUnitPriceArs : d.currentUnitPriceUsd
      if (referencePrice && referencePrice > 0) {
        const costPerUnit = d.costAmount / d.quantity
        const ratio = costPerUnit / referencePrice
        if (ratio > 20 || ratio < 0.05) {
          return {
            success: false,
            error: `El costo por unidad (${costPerUnit.toFixed(2)} ${d.costCurrency}) difiere demasiado del precio de mercado actual (${referencePrice.toFixed(2)} ${d.costCurrency}). Revisá la moneda y el monto ingresado.`,
          }
        }
      }
    }

    // Validar efectivo suficiente para compras financiadas con caja.
    if (d.funding === "cash") {
      const cash = await getAccountCash(d.accountId)
      const available = d.costCurrency === "ARS" ? cash.ars : cash.usd
      if (d.costAmount > available + 1e-6) {
        return { success: false, error: `Efectivo insuficiente en la cartera (${d.costCurrency})` }
      }
    }

    // Auto-tracking de cripto desconocida.
    if (d.type === "crypto" && d.coinId && d.coinSymbol) {
      await addCryptoToTracked(d.coinId, d.coinSymbol, d.coinName ?? d.coinSymbol)
    }

    const supabase = await createClient()

    // Promedio ponderado: fusionar en una posición abierta existente del mismo activo.
    let mergeTarget: Asset | null = null
    if (QUANTITY_ASSET_TYPES.includes(d.type)) {
      let mergeQuery = supabase
        .from("assets")
        .select("*")
        .eq("account_id", d.accountId)
        .eq("type", d.type)
        .eq("status", "open")
        .limit(1)
      mergeQuery = d.type === "crypto" && d.coinId
        ? mergeQuery.eq("coin_id", d.coinId)
        : mergeQuery.eq("ticker", d.ticker ?? "")
      const { data: found } = await mergeQuery.maybeSingle()
      mergeTarget = (found as Asset) ?? null
      // No fusionar en una posición ajena: crear una nueva propia.
      if (mergeTarget && !memberOwnsOrAdmin(profile, mergeTarget.created_by)) mergeTarget = null
    }

    const movement = d.funding === "cash"
      ? {
          account_id: d.accountId,
          type: "buy",
          amount_ars: d.costCurrency === "ARS" ? -costArs : 0,
          amount_usd: d.costCurrency === "USD" ? -costUsd : 0,
          quantity_delta: d.quantity ?? null,
          movement_date: d.openedAt,
          created_by: profile.id,
        }
      : null

    let assetPayload: Record<string, unknown>
    if (mergeTarget) {
      assetPayload = {
        id: mergeTarget.id,
        quantity: Number(mergeTarget.quantity ?? 0) + Number(d.quantity ?? 0),
        cost_basis_ars: Number(mergeTarget.cost_basis_ars) + costArs,
        cost_basis_usd: Number(mergeTarget.cost_basis_usd) + costUsd,
        current_unit_price_ars: d.currentUnitPriceArs ?? null,
        current_unit_price_usd: d.currentUnitPriceUsd ?? null,
        updated_by: profile.id,
      }
    } else {
      assetPayload = {
        account_id: d.accountId,
        type: d.type,
        name: d.name,
        ticker: d.ticker ?? null,
        coin_id: d.coinId ?? null,
        quantity: d.quantity ?? null,
        cost_basis_ars: costArs,
        cost_basis_usd: costUsd,
        stated_value_ars: d.statedValueArs ?? null,
        stated_value_usd: d.statedValueUsd ?? null,
        current_unit_price_ars: d.currentUnitPriceArs ?? null,
        current_unit_price_usd: d.currentUnitPriceUsd ?? null,
        cedear_ratio: d.cedearRatio ?? null,
        status: "open",
        notes: d.notes ?? null,
        opened_at: d.openedAt,
        created_by: profile.id,
      }
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error creating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el activo") }
  }
}

const sellSchema = z.object({
  assetId: z.string().uuid(),
  quantitySold: z.number().positive().nullable().optional(),
  proceedsCurrency: z.enum(["ARS", "USD"]),
  proceedsAmount: z.number().nonnegative(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function sellAsset(
  input: z.infer<typeof sellSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = sellSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: asset } = await supabase.from("assets").select("*").eq("id", d.assetId).maybeSingle()
    if (!asset) return { success: false, error: "Activo no encontrado" }
    if ((asset as Asset).status === "closed") return { success: false, error: "La posición ya está cerrada" }

    const a = asset as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(a.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    const hasQuantity = a.quantity !== null && QUANTITY_ASSET_TYPES.includes(a.type)
    const totalQty = Number(a.quantity ?? 0)
    const qtySold = hasQuantity ? Number(d.quantitySold ?? totalQty) : totalQty

    if (hasQuantity && qtySold > totalQty + 1e-9) {
      return { success: false, error: "No podés vender más cantidad de la que tenés" }
    }

    const fraction = hasQuantity && totalQty > 0 ? Math.min(1, qtySold / totalQty) : 1
    const costRemovedArs = Number(a.cost_basis_ars) * fraction
    const costRemovedUsd = Number(a.cost_basis_usd) * fraction
    const close = !hasQuantity || fraction >= 1 - 1e-9
    const newQty = hasQuantity ? Math.max(0, totalQty - qtySold) : 0

    const assetPayload = {
      id: a.id,
      quantity: close ? 0 : newQty,
      cost_basis_ars: close ? 0 : Number(a.cost_basis_ars) - costRemovedArs,
      cost_basis_usd: close ? 0 : Number(a.cost_basis_usd) - costRemovedUsd,
      status: close ? "closed" : "open",
      closed_at: close ? d.date : null,
      updated_by: profile.id,
    }

    const movement = {
      account_id: a.account_id,
      type: "sell",
      amount_ars: d.proceedsCurrency === "ARS" ? d.proceedsAmount : 0,
      amount_usd: d.proceedsCurrency === "USD" ? d.proceedsAmount : 0,
      quantity_delta: hasQuantity ? -qtySold : null,
      cost_basis_removed_ars: costRemovedArs,
      cost_basis_removed_usd: costRemovedUsd,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error selling asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar la venta") }
  }
}

const assetExpenseSchema = z.object({
  assetId: z.string().uuid(),
  quantitySpent: z.number().positive(),
  // Opcionales: si no vienen, el monto se deriva de cantidad × precio en vivo.
  // Sirven como override cuando la operación se liquidó a un precio distinto al spot.
  spendCurrency: z.enum(["ARS", "USD"]).nullable().optional(),
  spendAmount: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

/** Spend position units without touching cartera cash. */
export async function registerAssetExpense(
  input: z.infer<typeof assetExpenseSchema>,
): Promise<{
  success: boolean
  error?: string
  amount?: MovementAmount
  /** El cliente debe revelar los campos de monto: no hubo precio para derivarlo. */
  needsManualAmount?: boolean
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetExpenseSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: asset } = await supabase.from("assets").select("*").eq("id", d.assetId).maybeSingle()
    if (!asset) return { success: false, error: "Activo no encontrado" }
    const a = asset as Asset
    if (a.status === "closed") return { success: false, error: "La posición ya está cerrada" }
    if (a.quantity === null || !QUANTITY_ASSET_TYPES.includes(a.type)) {
      return { success: false, error: "Este tipo de activo no admite gastos parciales" }
    }

    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(a.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const totalQty = Number(a.quantity ?? 0)
    if (d.quantitySpent > totalQty + 1e-9) {
      return { success: false, error: "No podés gastar más cantidad de la que tenés" }
    }

    // Monto fiat: override manual si vino, si no cantidad × precio en vivo.
    const override =
      d.spendCurrency != null && d.spendAmount != null
        ? { currency: d.spendCurrency, amount: d.spendAmount }
        : null
    const spend = resolveMovementAmount(
      d.quantitySpent,
      await getAssetUnitPriceDirect(a),
      override,
    )
    if (!spend) {
      return {
        success: false,
        error: "Sin cotización sincronizada para este activo. Ingresá el monto del gasto a mano.",
        needsManualAmount: true,
      }
    }

    const fraction = totalQty > 0 ? Math.min(1, d.quantitySpent / totalQty) : 1
    const costRemovedArs = Number(a.cost_basis_ars) * fraction
    const costRemovedUsd = Number(a.cost_basis_usd) * fraction
    const close = fraction >= 1 - 1e-9
    const newQty = Math.max(0, totalQty - d.quantitySpent)

    const assetPayload = {
      id: a.id,
      quantity: close ? 0 : newQty,
      cost_basis_ars: close ? 0 : Number(a.cost_basis_ars) - costRemovedArs,
      cost_basis_usd: close ? 0 : Number(a.cost_basis_usd) - costRemovedUsd,
      status: close ? "closed" : "open",
      closed_at: close ? d.date : null,
      updated_by: profile.id,
    }

    const movement = {
      account_id: a.account_id,
      type: "expense",
      amount_ars: spend.currency === "ARS" ? -spend.amount : 0,
      amount_usd: spend.currency === "USD" ? -spend.amount : 0,
      quantity_delta: -d.quantitySpent,
      cost_basis_removed_ars: costRemovedArs,
      cost_basis_removed_usd: costRemovedUsd,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    // Se devuelve el monto efectivamente registrado: cuando se deriva del
    // precio en vivo puede diferir del estimado que vio el cliente si hubo un
    // sync entremedio, así que la UI muestra el valor real, no el previsto.
    return { success: true, amount: spend }
  } catch (error: unknown) {
    logServerError("Error registering asset expense:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el gasto") }
  }
}

const assetIncomeSchema = z.object({
  assetId: z.string().uuid(),
  quantityReceived: z.number().positive(),
  // Opcionales: si no vienen, el valor se deriva de cantidad × precio en vivo.
  valueCurrency: z.enum(["ARS", "USD"]).nullable().optional(),
  valueAmount: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

/** Credit position units without cost basis or cartera cash movement. */
export async function registerAssetIncome(
  input: z.infer<typeof assetIncomeSchema>,
): Promise<{
  success: boolean
  error?: string
  amount?: MovementAmount
  /** El cliente debe revelar los campos de monto: no hubo precio para derivarlo. */
  needsManualAmount?: boolean
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetIncomeSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: asset } = await supabase.from("assets").select("*").eq("id", d.assetId).maybeSingle()
    if (!asset) return { success: false, error: "Activo no encontrado" }
    const a = asset as Asset
    if (a.status === "closed") return { success: false, error: "La posición ya está cerrada" }
    if (a.quantity === null || !QUANTITY_ASSET_TYPES.includes(a.type)) {
      return { success: false, error: "Este tipo de activo no admite ingresos parciales" }
    }

    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(a.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    // Valor fiat acreditado: override manual si vino, si no cantidad × precio en vivo.
    const override =
      d.valueCurrency != null && d.valueAmount != null
        ? { currency: d.valueCurrency, amount: d.valueAmount }
        : null
    const value = resolveMovementAmount(
      d.quantityReceived,
      await getAssetUnitPriceDirect(a),
      override,
    )
    if (!value) {
      return {
        success: false,
        error: "Sin cotización sincronizada para este activo. Ingresá el valor recibido a mano.",
        needsManualAmount: true,
      }
    }

    const assetPayload = {
      id: a.id,
      quantity: Number(a.quantity ?? 0) + d.quantityReceived,
      updated_by: profile.id,
    }

    const movement = {
      account_id: a.account_id,
      type: "income",
      amount_ars: value.currency === "ARS" ? value.amount : 0,
      amount_usd: value.currency === "USD" ? value.amount : 0,
      quantity_delta: d.quantityReceived,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    // Ver la nota en registerAssetExpense: se devuelve el valor real registrado.
    return { success: true, amount: value }
  } catch (error: unknown) {
    logServerError("Error registering asset income:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el ingreso") }
  }
}

export async function revalueAsset(params: {
  assetId: string
  currentUnitPriceArs?: number | null
  currentUnitPriceUsd?: number | null
  statedValueArs?: number | null
  statedValueUsd?: number | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const supabase = await createClient()
    const { data: existing } = await supabase.from("assets").select("created_by, account_id").eq("id", params.assetId).maybeSingle()
    if (!existing) return { success: false, error: "Activo no encontrado" }
    const assetPermission = await canDirectlyMutateAsset(profile, existing.created_by as string | null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(existing.account_id as string, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const { error } = await supabase
      .from("assets")
      .update({
        current_unit_price_ars: params.currentUnitPriceArs ?? null,
        current_unit_price_usd: params.currentUnitPriceUsd ?? null,
        stated_value_ars: params.statedValueArs ?? null,
        stated_value_usd: params.statedValueUsd ?? null,
        updated_by: profile.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.assetId)
    if (error) return { success: false, error: error.message }

    // Historial de valuación (movimiento sin efecto sobre el efectivo: monto 0).
    const parts: string[] = []
    if (params.currentUnitPriceUsd != null) parts.push(`Precio US$${params.currentUnitPriceUsd}`)
    if (params.currentUnitPriceArs != null) parts.push(`Precio $${params.currentUnitPriceArs}`)
    if (params.statedValueUsd != null) parts.push(`Valor US$${params.statedValueUsd}`)
    if (params.statedValueArs != null) parts.push(`Valor $${params.statedValueArs}`)
    await supabase.from("investment_movements").insert({
      account_id: existing.account_id,
      type: "valuation",
      asset_id: params.assetId,
      amount_ars: 0,
      amount_usd: 0,
      notes: parts.join(" · ") || "Revaluación",
      created_by: profile.id,
    })

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error revaluing asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al revaluar el activo") }
  }
}

export async function updateAsset(params: {
  assetId: string
  name?: string
  ticker?: string | null
  notes?: string | null
  cedearRatio?: number | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const supabase = await createClient()
    const { data: existing } = await supabase.from("assets").select("created_by, account_id").eq("id", params.assetId).maybeSingle()
    if (!existing) return { success: false, error: "Activo no encontrado" }
    const assetPermission = await canDirectlyMutateAsset(profile, existing.created_by as string | null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(existing.account_id as string, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const update: Record<string, unknown> = { updated_by: profile.id, updated_at: new Date().toISOString() }
    if (params.name !== undefined) update.name = params.name
    if (params.ticker !== undefined) update.ticker = params.ticker
    if (params.notes !== undefined) update.notes = params.notes
    if (params.cedearRatio !== undefined) update.cedear_ratio = params.cedearRatio

    const { error } = await supabase.from("assets").update(update).eq("id", params.assetId)
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar el activo") }
  }
}

export async function deleteAsset(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden eliminar datos" }

    const supabase = await createClient()
    const { data: asset, error: assetError } = await supabase
      .from("assets")
      .select("created_by")
      .eq("id", id)
      .maybeSingle()
    if (assetError) return { success: false, error: assetError.message }
    if (!asset) return { success: false, error: "Activo no encontrado" }

    const authorization = await authorizeInvestmentDeletion(
      profile,
      "asset",
      "asset",
      id,
      (asset.created_by as string | null) ?? null,
    )
    if (authorization.outcome === "denied") {
      return { success: false, error: authorization.error }
    }
    if (authorization.outcome === "pending") {
      revalidateInvestmentPaths()
      return { success: true, pending: true }
    }

    const { error } = await supabase.rpc("delete_investment_asset", { p_asset_id: id })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar el activo") }
  }
}

// Dual contracts lock held crypto; settlement is manual and may start a new cycle.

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

/** Pending contracts must be cancelled to release locked principal. */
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
