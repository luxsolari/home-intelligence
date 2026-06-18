"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { z } from "zod"
import type { Asset } from "@/lib/types"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/server-error-utils"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { requestDeletion } from "@/lib/actions/pending-deletions"

const assetSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(120),
  amount_usd: z.number().finite().nonnegative("El monto USD no puede ser negativo"),
  amount_ars: z.number().finite().nonnegative("El monto ARS no puede ser negativo"),
  asset_type: z.enum(["crypto", "stocks", "savings", "other"]).nullable(),
  platform: z.string().trim().max(120).nullable(),
  notes: z.string().trim().max(2000).nullable(),
  account_id: z.string().uuid().nullable(),
})

type AssetMutationInput = z.infer<typeof assetSchema>

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

export async function getAssets() {
  try {
    const supabase = await createClient()
    const scope = await getDataScope()

    let query = supabase
      .from("assets")
      .select(`
        *,
        account:accounts!assets_account_id_fkey(id, name, type, color, currency, impacts_balance),
        creator:profiles!assets_created_by_fkey(full_name, avatar_color),
        updater:profiles!assets_updated_by_fkey(full_name, avatar_color)
      `)
      .order("name", { ascending: true })

    if (scope === "mine") {
      const currentProfile = await getCurrentProfile()
      if (currentProfile) {
        if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
          query = query.or(`created_by.eq.${currentProfile.id},created_by.eq.${DELETED_USER_PLACEHOLDER_ID}`)
        } else {
          query = query.eq("created_by", currentProfile.id)
        }
      }
    }

    const { data, error } = await query

    if (error) {
      console.error("Error fetching assets:", error)
      return { success: false, error: error.message, data: null }
    }

    return { success: true, data: data as Asset[], error: null }
  } catch (error: unknown) {
    logServerError("Error fetching assets:", error)
    return { success: false, error: getErrorMessage(error, "Error al cargar activos"), data: null }
  }
}

// UUIDs fijos para las categorías de sistema de vinculación de activos.
const CATEGORY_ASSET_LINKED   = "00000000-0000-0000-0000-000000000006"

async function validateInvestmentAccount(
  accountId: string | null,
  allowInactiveAccountId?: string | null,
): Promise<string | null> {
  if (!accountId) return null
  const supabase = await createClient()
  const { data: account } = await supabase
    .from("accounts")
    .select("id, type, is_active")
    .eq("id", accountId)
    .maybeSingle()
  if (!account || account.type !== "investment") return "La cuenta seleccionada no es una cuenta de inversión"
  if (!account.is_active && account.id !== allowInactiveAccountId) {
    return "No se pueden vincular activos nuevos a cuentas inactivas"
  }
  return null
}

// Sincroniza la transacción de despliegue de un activo con su estado actual.
// Se llama tras crear o actualizar un activo para reflejar la vinculación
// con una cuenta de inversión en el libro mayor.
async function manageDeploymentTransaction(opts: {
  assetId: string
  assetName: string
  userId: string
  oldAccountId: string | null
  newAccountId: string | null
  oldAmountArs: number
  oldAmountUsd: number
  newAmountArs: number
  newAmountUsd: number
}) {
  const {
    assetId, assetName, userId,
    oldAccountId, newAccountId,
    oldAmountArs, oldAmountUsd,
    newAmountArs, newAmountUsd,
  } = opts

  // Usar admin client para transacciones de sistema (bypass RLS)
  const admin = createAdminClient()
  const today = new Date()
  const txDate = today.toISOString().split("T")[0]
  const month = today.getMonth() + 1
  const year = today.getFullYear()

  if (oldAccountId !== newAccountId) {
    // Cuenta cambió: borrar tx de despliegue anterior (si existe) y crear nueva
    if (oldAccountId) {
      await admin.from("transactions").delete()
        .eq("asset_id", assetId)
        .eq("is_asset_deployment", true)
    }
    if (newAccountId) {
      await admin.from("transactions").insert({
        asset_id:             assetId,
        account_id:           newAccountId,
        category_id:          CATEGORY_ASSET_LINKED,
        transaction_type:     "income",
        amount_ars:           newAmountArs,
        amount_usd_oficial:   newAmountUsd,
        amount_usd_crypto:    newAmountUsd,
        is_balance_deducting: false,
        is_projected:         false,
        is_asset_deployment:  true,
        transaction_date:     txDate,
        month,
        year,
        description:          `Activo vinculado: ${assetName}`,
        created_by:           userId,
        updated_by:           userId,
      })
    }
  } else if (newAccountId && (oldAmountArs !== newAmountArs || oldAmountUsd !== newAmountUsd)) {
    // Misma cuenta, montos cambiaron: actualizar tx existente
    await admin.from("transactions")
      .update({
        amount_ars:         newAmountArs,
        amount_usd_oficial: newAmountUsd,
        amount_usd_crypto:  newAmountUsd,
        updated_by:         userId,
      })
      .eq("asset_id", assetId)
      .eq("is_asset_deployment", true)
  }
}

function revalidateAssetPaths() {
  revalidatePath("/activos")
  revalidatePath("/cuentas")
  revalidatePath("/")
}

export async function createAsset(asset: AssetMutationInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }
    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetSchema.safeParse(asset)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message }
    const accountError = await validateInvestmentAccount(parsed.data.account_id)
    if (accountError) return { success: false, error: accountError }

    const { data, error } = await supabase
      .from("assets")
      .insert({
        ...parsed.data,
        platform: parsed.data.platform || null,
        notes: parsed.data.notes || null,
        last_updated: new Date().toISOString(),
        created_by: user.id,
        updated_by: user.id,
      })
      .select()
      .single()

    if (error) {
      console.error("Error creating asset:", error)
      return { success: false, error: error.message }
    }

    if (parsed.data.account_id) {
      await manageDeploymentTransaction({
        assetId:      (data as Asset).id,
        assetName:    parsed.data.name,
        userId:       user.id,
        oldAccountId: null,
        newAccountId: parsed.data.account_id,
        oldAmountArs: 0,
        oldAmountUsd: 0,
        newAmountArs: parsed.data.amount_ars,
        newAmountUsd: parsed.data.amount_usd,
      })
    }

    revalidateAssetPaths()
    return { success: true, data }
  } catch (error: unknown) {
    logServerError("Error creating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al crear activo") }
  }
}

export async function updateAsset(id: string, asset: AssetMutationInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }
    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetSchema.safeParse(asset)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message }
    const { data: existing } = await supabase
      .from("assets")
      .select("created_by, account_id, amount_ars, amount_usd")
      .eq("id", id)
      .maybeSingle()
    if (!existing) return { success: false, error: "Activo no encontrado" }
    if (profile.role === "member" && existing.created_by !== user.id) {
      return { success: false, error: "Solo podés editar tus propios activos" }
    }
    const accountError = await validateInvestmentAccount(parsed.data.account_id, existing.account_id)
    if (accountError) return { success: false, error: accountError }

    const mutationClient = profile.role === "member" ? createAdminClient() : supabase
    const { data, error } = await mutationClient
      .from("assets")
      .update({
        ...parsed.data,
        platform: parsed.data.platform || null,
        notes: parsed.data.notes || null,
        last_updated: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq("id", id)
      .select()
      .single()

    if (error) {
      console.error("Error updating asset:", error)
      return { success: false, error: error.message }
    }

    await manageDeploymentTransaction({
      assetId:      id,
      assetName:    parsed.data.name,
      userId:       user.id,
      oldAccountId: existing.account_id,
      newAccountId: parsed.data.account_id,
      oldAmountArs: Number(existing.amount_ars),
      oldAmountUsd: Number(existing.amount_usd),
      newAmountArs: parsed.data.amount_ars,
      newAmountUsd: parsed.data.amount_usd,
    })

    revalidateAssetPaths()
    return { success: true, data }
  } catch (error: unknown) {
    logServerError("Error updating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar activo") }
  }
}

export async function deleteAsset(id: string): Promise<{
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

    if (currentProfile.role === "member") {
      const supabase = await createClient()
      const { data: asset } = await supabase.from("assets").select("created_by").eq("id", id).maybeSingle()
      if (!asset || asset.created_by !== currentProfile.id) {
        return { success: false, error: "Solo podés eliminar tus propios activos" }
      }
      const result = await requestDeletion("asset", id)
      if (!result.success) return result
      return { success: true, pending: true }
    }

    // Admin: delete directly
    const supabase = await createClient()
    const { error } = await supabase.from("assets").delete().eq("id", id)
    if (error) {
      console.error("Error deleting asset:", error)
      return { success: false, error: error.message }
    }

    revalidateAssetPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar activo") }
  }
}
