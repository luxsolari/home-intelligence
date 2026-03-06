"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import type { Subscription } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { combineDateOnlyAndTimeToISOString, normalizeDateOnly } from "@/lib/date-utils"

export async function getSubscriptions(): Promise<{
  success: boolean
  data?: Subscription[]
  error?: string
}> {
  try {
    const supabase = await createServerClient()

    const { data, error } = await supabase.from("subscriptions").select("*").order("service_name", { ascending: true })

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
      period: formData.get("period") as "monthly" | "annual",
      payment_method: formData.get("payment_method") as string,
      renewal_date: renewalDateOnly || null,
      renewal_at: renewalAt,
      is_active: formData.get("is_active") === "true",
      is_trial: formData.get("is_trial") === "true",
      trial_end_date: trialDateOnly || null,
      trial_end_at: trialEndAt,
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
      period: formData.get("period") as "monthly" | "annual",
      payment_method: formData.get("payment_method") as string,
      renewal_date: renewalDateOnly || null,
      renewal_at: renewalAt,
      is_active: formData.get("is_active") === "true",
      is_trial: formData.get("is_trial") === "true",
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
  error?: string
}> {
  try {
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
