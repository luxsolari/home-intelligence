"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getCurrentProfile } from "@/lib/actions/profiles"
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


export async function upsertMemberPermission(
  userId: string | null,
  resourceType: "transaction" | "subscription",
  editMode: EditMode,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden modificar permisos" }
    }

    const supabase = await createServerClient()

    if (userId === null) {
      // PostgreSQL UNIQUE doesn't treat NULL === NULL, so standard upsert always INSERTs.
      // Manual update-or-insert to keep exactly one global row per resource_type.
      const { data: existing } = await supabase
        .from("member_permissions")
        .select("id")
        .is("user_id", null)
        .eq("resource_type", resourceType)
        .maybeSingle()

      if (existing) {
        const { error } = await supabase
          .from("member_permissions")
          .update({ edit_mode: editMode, updated_at: new Date().toISOString() })
          .eq("id", existing.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from("member_permissions")
          .insert({ user_id: null, resource_type: resourceType, edit_mode: editMode, updated_at: new Date().toISOString() })
        if (error) throw error
      }
    } else {
      const { error } = await supabase
        .from("member_permissions")
        .upsert(
          { user_id: userId, resource_type: resourceType, edit_mode: editMode, updated_at: new Date().toISOString() },
          { onConflict: "user_id,resource_type" },
        )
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
  resourceType: "transaction" | "subscription",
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
