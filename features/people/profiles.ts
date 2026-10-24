"use server"

import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/utils"
import type { UserRole } from "@/lib/types"

import { generateTemporaryPassword } from "@/features/people/credentials"
import { isDemoMode, MIN_PASSWORD_LENGTH } from "@/lib/constants"

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  avatar_color: string
  avatar_url: string | null
  created_at: string
  updated_at: string
  /** Retained for attribution after deactivation. */
  deleted_at: string | null
  deleted_by: string | null
}

// Cache the Auth lookup within one render to avoid request fan-out and rate limits.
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

    // Reject sessions issued before deactivation.
    if (data?.deleted_at || data?.is_system) return null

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
    // Hide departed members from pickers; attribution reads still include them.
    .eq("is_system", false)
    .is("deleted_at", null)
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
      .is("deleted_at", null)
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

/** Disable data access and anonymize the profile; retain its ID for attribution.
 * Keep auth.users so the profile foreign key and creator links survive. */
export async function deactivateUser(userId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const currentProfile = await getCurrentProfile()
    if (!currentProfile || currentProfile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden desactivar usuarios" }
    }

    if (currentProfile.id === userId) {
      return { success: false, error: "No podes desactivarte a vos mismo" }
    }

    const adminClient = createAdminClient()

    // RLS checks this state even while an already-issued JWT remains valid.
    const { data: deactivated, error: profileError } = await adminClient
      .from("profiles")
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: currentProfile.id,
        full_name: `Miembro ${userId.slice(0, 4)}`,
        avatar_url: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId)
      .eq("is_system", false)
      .select("id")
      .maybeSingle()

    if (profileError || !deactivated) {
      logServerError("Error marking profile as deleted:", profileError ?? "Profile not found")
      return {
        success: false,
        error: "No se pudo desactivar el perfil. Reintentá.",
      }
    }

    // GoTrue has no permanent ban duration. A failed ban must not restore access.
    let banError: unknown
    try {
      const result = await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: "876000h",
      })
      banError = result.error
    } catch (err) {
      banError = err
    }
    revalidatePath("/configuracion")
    revalidatePath("/admin/usuarios")
    if (banError) {
      logServerError("Error banning deactivated user:", banError)
      return {
        success: false,
        error: "El perfil quedó desactivado, pero no se pudo bloquear el inicio de sesión. Reintentá.",
      }
    }
    return { success: true }
  } catch (err) {
    logServerError("Exception in deactivateUser:", err)
    return { success: false, error: "Error inesperado al desactivar el usuario" }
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
    // Demo credentials are public. The auth.users trigger enforces this beyond the UI.
    if (isDemoMode()) {
      return {
        success: false,
        error: "Las cuentas de demostración no pueden cambiar su contraseña.",
      }
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 72) {
      return {
        success: false,
        error: `La contraseña debe tener entre ${MIN_PASSWORD_LENGTH} y 72 caracteres`,
      }
    }

    const supabase = await createClient()
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    const user = await getCurrentUser()
    if (!user?.email) return { success: false, error: "No autenticado" }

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

/** Admin recovery returns a temporary password once; no email reset exists. */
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

    const adminClient = createAdminClient()
    const { data: targetProfile, error: targetError } = await adminClient
      .from("profiles")
      .select("is_system")
      .eq("id", userId)
      .maybeSingle()
    if (targetError || !targetProfile) {
      return { success: false, error: "Perfil no encontrado" }
    }
    if (targetProfile.is_system) {
      return { success: false, error: "Ese perfil es del sistema" }
    }

    const password = generateTemporaryPassword()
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
