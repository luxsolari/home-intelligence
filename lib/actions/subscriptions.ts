"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import type { Subscription, SubscriptionCategory } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { combineDateOnlyAndTimeToISOString, normalizeDateOnly } from "@/lib/date-utils"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { requestDeletion } from "@/lib/actions/pending-deletions"

export async function getSubscriptions(): Promise<{
  success: boolean
  data?: Subscription[]
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const scope = await getDataScope()

    let query = supabase
      .from("subscriptions")
      .select(`
        *,
        creator:profiles!subscriptions_created_by_fkey(full_name, avatar_color),
        updater:profiles!subscriptions_updated_by_fkey(full_name, avatar_color)
      `)
      .order("service_name", { ascending: true })

    if (scope === "mine") {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) query = query.or(`created_by.eq.${user.id},is_shared.eq.true`)
    }

    const { data, error } = await query

    if (error) throw error

    return { success: true, data: data || [] }
  } catch (error) {
    logServerError("Error fetching subscriptions:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error desconocido",
    }
  }
}

export async function createSubscription(formData: FormData): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()

    const renewalDateOnly = normalizeDateOnly(formData.get("renewal_date") as string)
    const trialDateOnly = normalizeDateOnly(formData.get("trial_end_date") as string)

    const renewalAt = renewalDateOnly
      ? combineDateOnlyAndTimeToISOString(renewalDateOnly, "00:00")
      : null
    const trialEndAt = trialDateOnly
      ? combineDateOnlyAndTimeToISOString(trialDateOnly, "00:00")
      : null

    const subscription = {
      service_name: formData.get("service_name") as string,
      category: formData.get("category") as string,
      description: formData.get("description") as string,
      cost_usd: Number.parseFloat(formData.get("cost_usd") as string) || 0,
      cost_ars: Number.parseFloat(formData.get("cost_ars") as string) || 0,
      period: formData.get("period") as string,
      payment_method: formData.get("payment_method") as string,
      renewal_date: renewalDateOnly || null,
      renewal_at: renewalAt,
      is_active: formData.get("is_active") === "true",
      is_trial: formData.get("is_trial") === "true",
      is_shared: formData.get("is_shared") === "true",
      trial_end_date: trialDateOnly || null,
      trial_end_at: trialEndAt,
      created_by: (await supabase.auth.getUser()).data.user?.id ?? null,
    }

    const { error } = await supabase.from("subscriptions").insert([subscription])

    if (error) throw error

    revalidatePath("/suscripciones")
    revalidatePath("/")

    return { success: true }
  } catch (error) {
    logServerError("Error creating subscription:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error desconocido",
    }
  }
}

export async function updateSubscription(
  id: string,
  formData: FormData,
): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()

    const renewalDateOnly = normalizeDateOnly(formData.get("renewal_date") as string)
    const trialDateOnly = normalizeDateOnly(formData.get("trial_end_date") as string)

    const renewalAt = renewalDateOnly
      ? combineDateOnlyAndTimeToISOString(renewalDateOnly, "00:00")
      : null
    const trialEndAt = trialDateOnly
      ? combineDateOnlyAndTimeToISOString(trialDateOnly, "00:00")
      : null

    const subscription = {
      service_name: formData.get("service_name") as string,
      category: formData.get("category") as string,
      description: formData.get("description") as string,
      cost_usd: Number.parseFloat(formData.get("cost_usd") as string) || 0,
      cost_ars: Number.parseFloat(formData.get("cost_ars") as string) || 0,
      period: formData.get("period") as string,
      payment_method: formData.get("payment_method") as string,
      renewal_date: renewalDateOnly || null,
      renewal_at: renewalAt,
      is_active: formData.get("is_active") === "true",
      is_trial: formData.get("is_trial") === "true",
      is_shared: formData.get("is_shared") === "true",
      trial_end_date: trialDateOnly || null,
      trial_end_at: trialEndAt,
    }

    const { error } = await supabase.from("subscriptions").update(subscription).eq("id", id)

    if (error) throw error

    revalidatePath("/suscripciones")
    revalidatePath("/")

    return { success: true }
  } catch (error) {
    logServerError("Error updating subscription:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error desconocido",
    }
  }
}

export async function deleteSubscription(id: string): Promise<{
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
      const result = await requestDeletion("subscription", id)
      if (!result.success) return result
      return { success: true, pending: true }
    }

    // Admin: delete directly
    const supabase = await createServerClient()
    const { error } = await supabase.from("subscriptions").delete().eq("id", id)
    if (error) throw error

    revalidatePath("/suscripciones")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    logServerError("Error deleting subscription:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error desconocido",
    }
  }
}

export async function toggleSubscriptionActive(
  id: string,
  isActive: boolean,
): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()

    const { error } = await supabase.from("subscriptions").update({ is_active: isActive }).eq("id", id)

    if (error) throw error

    revalidatePath("/suscripciones")
    revalidatePath("/")

    return { success: true }
  } catch (error) {
    logServerError("Error toggling subscription:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error desconocido",
    }
  }
}

// ─── Subscription Categories ─────────────────────────────────────────────────

export async function getSubscriptionCategories(): Promise<{
  success: boolean
  data?: SubscriptionCategory[]
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { data, error } = await supabase
      .from("subscription_categories")
      .select("*")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
    if (error) throw error
    return { success: true, data: data ?? [] }
  } catch (error) {
    logServerError("Error fetching subscription categories:", error)
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}

export async function addSubscriptionCategory(name: string): Promise<{
  success: boolean
  category?: SubscriptionCategory
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") return { success: false, error: "Solo los administradores pueden agregar categorías" }

    const supabase = await createServerClient()
    const { data, error } = await supabase
      .from("subscription_categories")
      .insert({ name: name.trim(), display_order: 50 })
      .select()
      .single()
    if (error) throw error
    revalidatePath("/suscripciones")
    return { success: true, category: data as SubscriptionCategory }
  } catch (error) {
    logServerError("Error adding subscription category:", error)
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}

export async function deleteSubscriptionCategory(id: string): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") return { success: false, error: "Solo los administradores pueden eliminar categorías" }

    const supabase = await createServerClient()
    const { error } = await supabase.from("subscription_categories").delete().eq("id", id)
    if (error) throw error
    revalidatePath("/suscripciones")
    return { success: true }
  } catch (error) {
    logServerError("Error deleting subscription category:", error)
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}
