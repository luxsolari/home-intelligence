"use server"

import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import { logServerError } from "@/lib/server-error-utils"
import type { UserRole } from "@/lib/types"

import { generateTemporaryPassword } from "@/features/people/credentials"
import { isDemoMode } from "@/lib/demo"

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  avatar_color: string
  avatar_url: string | null
  created_at: string
  updated_at: string
  /** Set when the member was deactivated. The row is retained so
   *  created_by/updated_by stay resolvable — see TD-001. */
  deleted_at: string | null
  deleted_by: string | null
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

    // A deactivated member is treated as having no profile, so the dashboard
    // layout redirects them to login. They cannot authenticate anyway — the
    // auth user is banned — but a session issued before deactivation would
    // otherwise still resolve. See TD-001.
    if (data?.deleted_at) return null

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
    // Membership list: deactivated members are excluded from pickers, user
    // management and permission UI. Attribution reads must NOT copy this —
    // resolving a departed member's name is the point of keeping the row.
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
      // Permission check: a deactivated member grants no role.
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

/**
 * Deactivates a member: revokes their access and retains their profile row.
 *
 * Replaces the old hard delete, which reassigned every record to the
 * "Usuario Eliminado" placeholder and so collapsed all departed members into
 * one identity, destroying attribution irreversibly. See TD-001.
 *
 * Access is revoked by BANNING the auth user rather than deleting it. The row
 * in auth.users is left completely untouched, so the profiles.id foreign key
 * — which is also the primary key, and therefore cannot be made nullable —
 * stays valid with no schema surgery. `deleteUser(id, shouldSoftDelete)` was
 * the obvious alternative and was rejected: its own documentation says it
 * allows "identification from the hashed user ID", which does not promise the
 * row or its id survive intact, and that is the one thing this design depends
 * on.
 *
 * Personal data is scrubbed on the way out. The row is kept forever as an
 * attribution target, so it must not keep holding a name: `full_name` becomes
 * a stable opaque label derived from the profile id, which stays distinct
 * between departed members without storing anything personal.
 */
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

    // 100 years. GoTrue takes a duration string; there is no "forever", and a
    // reactivation path would set this to 'none'.
    const { error: banError } = await adminClient.auth.admin.updateUserById(userId, {
      ban_duration: "876000h",
    })
    if (banError) {
      logServerError("Error revoking access for user:", banError)
      return { success: false, error: banError.message }
    }

    // Records are deliberately NOT reassigned. created_by and updated_by keep
    // pointing at this profile, which is what makes the attribution survive.
    const { error: profileError } = await adminClient
      .from("profiles")
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: currentProfile.id,
        full_name: `Miembro ${userId.slice(0, 4)}`,
        avatar_url: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId)

    if (profileError) {
      // The ban already applied, so access is revoked either way. Surface the
      // failure rather than reporting a clean deactivation: the profile still
      // holds the member's name, which matters for an erasure request.
      logServerError("Error marking profile as deleted:", profileError)
      return {
        success: false,
        error: "Se revocó el acceso pero no se pudo anonimizar el perfil. Reintentá.",
      }
    }

    revalidatePath("/configuracion")
    revalidatePath("/admin/usuarios")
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
    // The demo publishes its own credentials, so "knows the current password"
    // authorizes nothing there: any visitor could set a new one and lock out
    // every visitor after them. The hourly reset would not undo it either --
    // 04-baseline-reset.sql restores public tables plus profiles, and auth.users
    // is not among them.
    //
    // This refusal is for the error message, not for the enforcement. A visitor
    // holding a session also holds a JWT, and GoTrue's PUT /auth/v1/user changes
    // a password without this application being involved at all. What actually
    // binds is the BEFORE UPDATE trigger on auth.users in
    // supabase/demo/01-restrict-demo-account.sql, which every path ends at.
    if (isDemoMode()) {
      return {
        success: false,
        error: "Las cuentas de demostración no pueden cambiar su contraseña.",
      }
    }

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
