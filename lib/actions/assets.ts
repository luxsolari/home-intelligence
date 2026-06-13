"use server"

import { createClient } from "@/lib/supabase/server"
import type { Asset } from "@/lib/types"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/server-error-utils"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { requestDeletion } from "@/lib/actions/pending-deletions"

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

export async function createAsset(asset: Omit<Asset, "id" | "created_at" | "updated_at" | "created_by" | "updated_by">) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    const { data, error } = await supabase
      .from("assets")
      .insert({ ...asset, created_by: user?.id ?? null })
      .select()
      .single()

    if (error) {
      console.error("Error creating asset:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/activos")
    return { success: true, data }
  } catch (error: unknown) {
    logServerError("Error creating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al crear activo") }
  }
}

export async function updateAsset(id: string, asset: Partial<Omit<Asset, "id" | "created_at" | "updated_at" | "created_by" | "creator" | "updater">>) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    const { data, error } = await supabase
      .from("assets")
      .update({ ...asset, updated_by: user?.id ?? null })
      .eq("id", id)
      .select()
      .single()

    if (error) {
      console.error("Error updating asset:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/activos")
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

    revalidatePath("/activos")
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar activo") }
  }
}
