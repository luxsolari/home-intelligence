"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"

export interface Profile {
  id: string
  full_name: string
  role: "admin" | "member"
  avatar_color: string
  created_at: string
  updated_at: string
}

export async function getCurrentUser() {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  console.log("[v0] getCurrentUser - user:", user?.id || "none", "error:", error?.message || "none")
  return user
}

export async function getCurrentProfile(): Promise<Profile | null> {
  try {
    const supabase = await createClient()
    const user = await getCurrentUser()

    if (!user) {
      console.log("[v0] getCurrentProfile - no user, returning null")
      return null
    }

    console.log("[v0] getCurrentProfile - fetching profile for user:", user.id)
    const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single()

    if (error) {
      console.error("[v0] getCurrentProfile - error fetching profile:", error.message, error.code)
      return null
    }

    console.log("[v0] getCurrentProfile - profile found:", data?.full_name, "role:", data?.role)
    return data as Profile
  } catch (err) {
    console.error("[v0] getCurrentProfile - exception:", err)
    return null
  }
}

export async function getAllProfiles(): Promise<Profile[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from("profiles").select("*").order("created_at")

  if (error) {
    console.error("Error fetching profiles:", error)
    return []
  }

  return data as Profile[]
}

export async function updateUserRole(
  userId: string,
  role: "admin" | "member",
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  // Check if current user is admin
  const currentProfile = await getCurrentProfile()
  if (!currentProfile || currentProfile.role !== "admin") {
    return { success: false, error: "Solo los administradores pueden cambiar roles" }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", userId)

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath("/configuracion")
  return { success: true }
}

export async function deleteUser(userId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  // Check if current user is admin
  const currentProfile = await getCurrentProfile()
  if (!currentProfile || currentProfile.role !== "admin") {
    return { success: false, error: "Solo los administradores pueden eliminar usuarios" }
  }

  // Cannot delete yourself
  if (currentProfile.id === userId) {
    return { success: false, error: "No podes eliminarte a vos mismo" }
  }

  // Use admin client to delete user from auth
  const { createAdminClient } = await import("@/lib/supabase/admin")
  const adminClient = createAdminClient()
  
  // This will cascade delete from profiles table due to FK constraint
  const { error } = await adminClient.auth.admin.deleteUser(userId)

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath("/configuracion")
  return { success: true }
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath("/", "layout")
}
