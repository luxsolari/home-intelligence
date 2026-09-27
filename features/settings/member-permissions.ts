"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"
import type { EditMode, MemberPermission } from "@/lib/types"

export async function getMemberPermissions(): Promise<{
  success: boolean
  data?: MemberPermission[]
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { data, error } = await supabase
      .from("member_permissions")
      .select("*")
      .order("user_id", { ascending: true, nullsFirst: true })
      .order("updated_at", { ascending: false })
    if (error) throw error
    return { success: true, data: (data ?? []) as MemberPermission[] }
  } catch (error) {
    logServerError("Error fetching member permissions:", error)
    return { success: false, error: "Error al cargar permisos" }
  }
}


const FIELD_TO_COLUMN = {
  own:           "edit_mode",
  others_member: "others_member_edit_mode",
  others_admin:  "others_admin_edit_mode",
} as const

export async function upsertMemberPermission(
  userId: string | null,
  resourceType: "transaction" | "subscription" | "category" | "account" | "asset",
  field: "own" | "others_member" | "others_admin",
  mode: EditMode,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden modificar permisos" }
    }

    const supabase = await createServerClient()
    const column = FIELD_TO_COLUMN[field]

    // Find existing row (handles null user_id correctly)
    let existingQuery = supabase
      .from("member_permissions")
      .select("id")
      .eq("resource_type", resourceType)
    existingQuery = userId === null
      ? existingQuery.is("user_id", null)
      : existingQuery.eq("user_id", userId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (existing) {
      // Update only the column being changed
      const { error } = await supabase
        .from("member_permissions")
        .update({ [column]: mode, updated_at: new Date().toISOString() })
        .eq("id", existing.id)
      if (error) throw error
    } else {
      // Insert new row with safe defaults for all columns
      const { error } = await supabase
        .from("member_permissions")
        .insert({
          user_id: userId,
          resource_type: resourceType,
          edit_mode: "request",
          others_member_edit_mode: "request",
          others_admin_edit_mode: "block",
          [column]: mode,  // override the column being set
          updated_at: new Date().toISOString(),
        })
      if (error) throw error
    }

    revalidatePath("/configuracion")
    return { success: true }
  } catch (error) {
    logServerError("Error upserting member permission:", error)
    return { success: false, error: "Error al guardar permiso" }
  }
}

export async function deleteMemberPermission(
  userId: string,
  resourceType: "transaction" | "subscription" | "category" | "account" | "asset",
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden modificar permisos" }
    }

    const supabase = await createServerClient()
    const { error } = await supabase
      .from("member_permissions")
      .delete()
      .eq("user_id", userId)
      .eq("resource_type", resourceType)
    if (error) throw error

    revalidatePath("/configuracion")
    return { success: true }
  } catch (error) {
    logServerError("Error deleting member permission:", error)
    return { success: false, error: "Error al eliminar permiso" }
  }
}
