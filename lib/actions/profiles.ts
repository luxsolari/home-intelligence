"use server"

import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/server-error-utils"
import type { UserRole } from "@/lib/types"

import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { generateTemporaryPassword } from "@/lib/readable-secret"

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  avatar_color: string
  avatar_url: string | null
  created_at: string
  updated_at: string
}

// Memoized per-request (React.cache dedupes by call-tree, not across
// requests): a single page render can fan out into dozens of server
// actions that each need the current user, and supabase.auth.getUser()
// is a real network round-trip to the Supabase Auth server — without this,
// that fan-out was tripping Supabase's Auth API rate limit in production.
export const getCurrentUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error) {
    logServerError("Error fetching current user:", error)
  }

  return user
})

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  try {
    const supabase = await createClient()
    const user = await getCurrentUser()

    if (!user) {
      return null
    }

    const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single()

    if (error) {
      logServerError("Error fetching current profile:", error)
      return null
    }

    return data as Profile
  } catch (err) {
    logServerError("Exception in getCurrentProfile:", err)
    return null
  }
})

export async function getAllProfiles(): Promise<Profile[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("is_system", false)
    .order("created_at")

  if (error) {
    console.error("Error fetching profiles:", error)
    return []
  }

  return data as Profile[]
}

export async function getProfileById(id: string): Promise<Pick<Profile, "role"> | null> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", id)
      .single()
    if (error) return null
    return data as Pick<Profile, "role">
  } catch {
    return null
  }
}

export async function updateUserRole(
  userId: string,
  role: UserRole,
): Promise<{ success: boolean; error?: string }> {
  // Check if current user is admin
  const currentProfile = await getCurrentProfile()
  if (!currentProfile || currentProfile.role !== "admin") {
    return { success: false, error: "Solo los administradores pueden cambiar roles" }
  }

  const adminClient = createAdminClient()
  const { error } = await adminClient
    .from("profiles")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", userId)

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath("/configuracion")
  revalidatePath("/admin/usuarios")
  return { success: true }
}

export async function deleteUser(userId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Check if current user is admin
    const currentProfile = await getCurrentProfile()
    if (!currentProfile || currentProfile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden eliminar usuarios" }
    }

    // Cannot delete yourself
    if (currentProfile.id === userId) {
      return { success: false, error: "No podes eliminarte a vos mismo" }
    }

    const adminClient = createAdminClient()

    // Reassign all records owned by this user to the system placeholder
    // before deleting, so they remain visible in "all" scope and budget
    // totals stay accurate. Both created_by and updated_by are handled
    // here so the FK SET NULL cascade has nothing left to nullify.
    // Accounts first: their trigger reassigns the protected opening
    // reconciliation before the generic transaction ownership pass.
    const tables = ["accounts", "transactions", "subscriptions", "assets", "dual_investments"] as const
    for (const table of tables) {
      const { error: createdByErr } = await adminClient
        .from(table)
        .update({ created_by: DELETED_USER_PLACEHOLDER_ID })
        .eq("created_by", userId)
      if (createdByErr) {
        logServerError(`Error reassigning created_by in ${table}:`, createdByErr)
        return { success: false, error: `Error al reasignar registros en ${table}` }
      }

      const { error: updatedByErr } = await adminClient
        .from(table)
        .update({ updated_by: DELETED_USER_PLACEHOLDER_ID })
        .eq("updated_by", userId)
      if (updatedByErr) {
        logServerError(`Error reassigning updated_by in ${table}:`, updatedByErr)
        return { success: false, error: `Error al reasignar registros en ${table}` }
      }
    }

    // Delete user from auth — cascades to their profiles row
    const { error } = await adminClient.auth.admin.deleteUser(userId)

    if (error) {
      logServerError("Error deleting user from Supabase auth:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/configuracion")
    revalidatePath("/admin/usuarios")
    return { success: true }
  } catch (err) {
    logServerError("Exception in deleteUser:", err)
    return { success: false, error: "Error inesperado al eliminar el usuario" }
  }
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath("/", "layout")
}

export async function updateOwnProfile(data: {
  full_name: string
  avatar_color?: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: data.full_name,
        ...(data.avatar_color ? { avatar_color: data.avatar_color } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", currentProfile.id)

    if (error) return { success: false, error: error.message }

    revalidatePath("/", "layout")
    return { success: true }
  } catch (err) {
    logServerError("Exception in updateOwnProfile:", err)
    return { success: false, error: "Error al actualizar perfil" }
  }
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const user = await getCurrentUser()
    if (!user?.email) return { success: false, error: "No autenticado" }

    // Verificar contraseña actual antes de permitir el cambio
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    })
    if (signInError) return { success: false, error: "La contraseña actual es incorrecta" }

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
    if (updateError) return { success: false, error: updateError.message }

    return { success: true }
  } catch (err) {
    logServerError("Exception in changePassword:", err)
    return { success: false, error: "Error inesperado al cambiar la contraseña" }
  }
}

export async function saveAvatarUrl(avatarUrl: string | null): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const currentProfile = await getCurrentProfile()
    if (!currentProfile) return { success: false, error: "No autenticado" }

    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq("id", currentProfile.id)

    if (error) return { success: false, error: error.message }

    revalidatePath("/", "layout")
    return { success: true }
  } catch (err) {
    logServerError("Exception in saveAvatarUrl:", err)
    return { success: false, error: "Error al guardar avatar" }
  }
}

/**
 * Sets a new password for another member and returns it once.
 *
 * This app sends no email, so there is no self-service reset link. Recovery is
 * deliberately admin-initiated and out of band: the person who is locked out
 * lives in the same household, asks, and an admin hands over the new password.
 * That keeps recovery working without an unauthenticated endpoint for anyone
 * to submit requests to.
 *
 * Not available for your own account. An admin who still knows their password
 * changes it from Perfil; one who does not cannot reach this either, which is
 * the one gap this leaves and is why a household wants more than one admin.
 */
export async function resetUserPassword(
  userId: string,
): Promise<{ success: boolean; password?: string; error?: string }> {
  try {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile || currentProfile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden restablecer contraseñas" }
    }

    if (currentProfile.id === userId) {
      return {
        success: false,
        error: "Para la tuya, usá Perfil → Cambiar contraseña",
      }
    }

    if (userId === DELETED_USER_PLACEHOLDER_ID) {
      return { success: false, error: "Ese perfil es del sistema" }
    }

    const password = generateTemporaryPassword()

    const adminClient = createAdminClient()
    const { error } = await adminClient.auth.admin.updateUserById(userId, { password })

    if (error) {
      logServerError("Error resetting user password:", error.message)
      return { success: false, error: "No se pudo restablecer la contraseña" }
    }

    revalidatePath("/admin/usuarios")
    return { success: true, password }
  } catch (err) {
    logServerError("Exception in resetUserPassword:", err)
    return { success: false, error: "Error inesperado al restablecer la contraseña" }
  }
}
