"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import type { Setting } from "@/lib/types"

export async function getSetting(key: string): Promise<string | null> {
  const supabase = await createClient()

  const { data, error } = await supabase.from("settings").select("value").eq("key", key).maybeSingle()

  if (error) {
    console.error("Error fetching setting:", error)
    return null
  }

  return data?.value || null
}

export async function getAllSettings(): Promise<Setting[]> {
  const supabase = await createClient()

  const { data, error } = await supabase.from("settings").select("*")

  if (error) {
    console.error("Error fetching settings:", error)
    return []
  }

  return data as Setting[]
}

export async function getSettingsMap(): Promise<Record<string, string>> {
  const settings = await getAllSettings()
  const map: Record<string, string> = {}
  for (const s of settings) {
    if (s.value !== null) map[s.key] = s.value
  }
  return map
}

export async function upsertSetting(key: string, value: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  // Check if setting exists
  const { data: existing } = await supabase.from("settings").select("id").eq("key", key).maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from("settings")
      .update({ value, updated_at: new Date().toISOString() })
      .eq("key", key)
    if (error) return { success: false, error: error.message }
  } else {
    const { error } = await supabase.from("settings").insert({ key, value })
    if (error) return { success: false, error: error.message }
  }

  revalidatePath("/")
  revalidatePath("/configuracion")
  return { success: true }
}

export async function upsertMultipleSettings(
  entries: { key: string; value: string }[],
): Promise<{ success: boolean; error?: string }> {
  for (const entry of entries) {
    const result = await upsertSetting(entry.key, entry.value)
    if (!result.success) return result
  }
  return { success: true }
}

export async function deleteSetting(key: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from("settings").delete().eq("key", key)
  if (error) return { success: false, error: error.message }
  revalidatePath("/configuracion")
  return { success: true }
}

export async function clearAllData(): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  // Delete in order to respect potential references
  const tables = ["transactions", "exchange_rates", "subscriptions", "assets"]
  for (const table of tables) {
    const { error } = await supabase.from(table).delete().gte("created_at", "1900-01-01")
    if (error) return { success: false, error: `Error limpiando ${table}: ${error.message}` }
  }

  revalidatePath("/")
  return { success: true }
}

export async function getDataStats(): Promise<Record<string, number>> {
  const supabase = await createClient()
  const stats: Record<string, number> = {}

  const tables = [
    { key: "transactions", table: "transactions" },
    { key: "categories", table: "categories" },
    { key: "subscriptions", table: "subscriptions" },
    { key: "exchange_rates", table: "exchange_rates" },
    { key: "assets", table: "assets" },
  ]

  for (const { key, table } of tables) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true })
    stats[key] = count || 0
  }

  return stats
}
