"use server"

import { createServerClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import type { Subscription, SubscriptionCategory, SubscriptionStatus, PermissionScope } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { combineDateOnlyAndTimeToISOString, normalizeDateOnly } from "@/lib/date-utils"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile, getProfileById } from "@/lib/actions/profiles"
import { DELETED_USER_PLACEHOLDER_ID } from "@/lib/constants"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { requestDeletion } from "@/lib/actions/pending-deletions"
import { advancePeriod } from "@/lib/subscription-utils"
import { getMemberPermissions } from "@/lib/actions/member-permissions"
import { resolveEditMode } from "@/lib/permission-utils"
import { requestEdit } from "@/lib/actions/pending-edits"

/** Deriva los flags de compatibilidad desde el nuevo campo status */
function statusToFlags(status: SubscriptionStatus) {
  return {
    is_active: status !== "inactivo",
    is_trial:  status === "en_prueba",
  }
}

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
      const currentProfile = await getCurrentProfile()
      if (currentProfile) {
        if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
          query = query.or(`created_by.eq.${currentProfile.id},is_shared.eq.true,created_by.eq.${DELETED_USER_PLACEHOLDER_ID}`)
        } else {
          query = query.or(`created_by.eq.${currentProfile.id},is_shared.eq.true`)
        }
      }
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

    const status = (formData.get("status") as SubscriptionStatus) || "activo"
    const { is_active, is_trial } = statusToFlags(status)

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
      status,
      is_active,
      is_trial,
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

function buildSubscriptionUpdateData(
  formData: FormData,
  renewalDateOnly: string | null,
  trialDateOnly: string | null,
  renewalAt: string | null,
  trialEndAt: string | null,
) {
  const status = (formData.get("status") as SubscriptionStatus) || "activo"
  const { is_active, is_trial } = statusToFlags(status)
  return {
    service_name: formData.get("service_name") as string,
    category: formData.get("category") as string,
    description: formData.get("description") as string,
    cost_usd: Number.parseFloat(formData.get("cost_usd") as string) || 0,
    cost_ars: Number.parseFloat(formData.get("cost_ars") as string) || 0,
    period: formData.get("period") as string,
    payment_method: formData.get("payment_method") as string,
    renewal_date: renewalDateOnly || null,
    renewal_at: renewalAt,
    status,
    is_active,
    is_trial,
    is_shared: formData.get("is_shared") === "true",
    trial_end_date: trialDateOnly || null,
    trial_end_at: trialEndAt,
  }
}

export async function updateSubscription(
  id: string,
  formData: FormData,
): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden editar suscripciones" }

    const renewalDateOnly = normalizeDateOnly(formData.get("renewal_date") as string)
    const trialDateOnly = normalizeDateOnly(formData.get("trial_end_date") as string)
    const renewalAt = renewalDateOnly ? combineDateOnlyAndTimeToISOString(renewalDateOnly, "00:00") : null
    const trialEndAt = trialDateOnly ? combineDateOnlyAndTimeToISOString(trialDateOnly, "00:00") : null

    const updateData = buildSubscriptionUpdateData(formData, renewalDateOnly, trialDateOnly, renewalAt, trialEndAt)

    if (profile.role === "member") {
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      const permissionsResult = await getMemberPermissions()
      const permissions = permissionsResult.data ?? []

      const isOwn = existing?.created_by === user.id
      let scope: PermissionScope = "own"
      if (!isOwn) {
        const ownerProfile = await getProfileById(existing?.created_by ?? "")
        scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
      }

      const mode = resolveEditMode(user.id, "subscription", permissions, scope)

      if (mode === "block") {
        return { success: false, error: isOwn
          ? "Las ediciones de suscripciones están bloqueadas para tu cuenta"
          : "No tienes permiso para editar este registro"
        }
      }

      if (mode === "request") {
        const { data: original } = await supabase.from("subscriptions").select("*").eq("id", id).single()
        const result = await requestEdit("subscription", id, updateData as Record<string, unknown>, original ?? {})
        if (!result.success) return result
        return { success: true, pending: true }
      }

      // mode === 'allow'
      if (!isOwn) {
        // Cross-user allow: RLS blocks user client — use admin client
        const adminClient = createAdminClient()
        const { error } = await adminClient.from("subscriptions").update(updateData).eq("id", id)
        if (error) return { success: false, error: error.message }
        revalidatePath("/suscripciones")
        revalidatePath("/")
        return { success: true }
      }
      // Own allow: fall through to user client below
    }

    const { error } = await supabase.from("subscriptions").update(updateData).eq("id", id)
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

    const supabase = await createServerClient()

    if (currentProfile.role === "member") {
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      const permissionsResult = await getMemberPermissions()
      const permissions = permissionsResult.data ?? []

      const isOwn = existing?.created_by === currentProfile.id
      let scope: PermissionScope = "own"
      if (!isOwn) {
        const ownerProfile = await getProfileById(existing?.created_by ?? "")
        scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
      }

      const mode = resolveEditMode(currentProfile.id, "subscription", permissions, scope)

      if (mode === "block") {
        return { success: false, error: isOwn
          ? "Las eliminaciones de suscripciones están bloqueadas para tu cuenta"
          : "No tienes permiso para eliminar este registro"
        }
      }

      if (mode === "request") {
        const result = await requestDeletion("subscription", id)
        if (!result.success) return result
        return { success: true, pending: true }
      }
      // mode === "allow" → cae al delete directo con el cliente de usuario
    }

    // Admin, or member with 'allow' on their own record. Both pass RLS directly:
    // subscriptions_delete_own_or_admin is is_admin() OR the own-record branch
    // gated on can_modify_own('subscription').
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

    // Sincroniza status junto con is_active para mantener consistencia
    const newStatus: SubscriptionStatus = isActive ? "activo" : "inactivo"
    const { error } = await supabase
      .from("subscriptions")
      .update({ is_active: isActive, status: newStatus })
      .eq("id", id)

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

export async function updateSubscriptionStatus(
  id: string,
  status: SubscriptionStatus,
): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { is_active, is_trial } = statusToFlags(status)

    const { error } = await supabase
      .from("subscriptions")
      .update({ status, is_active, is_trial })
      .eq("id", id)

    if (error) throw error

    revalidatePath("/suscripciones")
    revalidatePath("/")

    return { success: true }
  } catch (error) {
    logServerError("Error updating subscription status:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error desconocido",
    }
  }
}

export async function renewSubscription(id: string): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const { data, error: fetchError } = await supabase
      .from("subscriptions")
      .select("id, period, renewal_at, status")
      .eq("id", id)
      .single()

    if (fetchError) throw fetchError
    if (!data.renewal_at) return { success: false, error: "La suscripción no tiene fecha de renovación registrada" }
    if (data.status !== "activo") return { success: false, error: "Solo se pueden renovar suscripciones activas" }

    const nextRenewalAt = advancePeriod(data.renewal_at, data.period)
    const nextRenewalDateOnly = nextRenewalAt.split("T")[0]

    const { error: updateError } = await supabase
      .from("subscriptions")
      .update({ renewal_at: nextRenewalAt, renewal_date: nextRenewalDateOnly })
      .eq("id", id)

    if (updateError) throw updateError

    revalidatePath("/suscripciones")
    revalidatePath("/")

    return { success: true }
  } catch (error) {
    logServerError("Error renewing subscription:", error)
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
