"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { getCurrentProfile, getCurrentUser } from "@/features/people/profiles"
import { APP_VERSION } from "@/lib/changelog"
import { isDemoMode, TIMEZONE_KEY } from "@/lib/constants"
import { DEFAULT_TIMEZONE, isValidTimeZone } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createClient, createServerClient } from "@/lib/supabase/server"
import type { DataScope, EditMode, MemberPermission, Setting } from "@/lib/types"

export async function getSetting(key: string): Promise<string | null> {
  const supabase = await createClient()

  const user = await getCurrentUser()

  // First try to fetch from user overrides
  if (user) {
    const { data: userData, error: userError } = await supabase
      .from("user_settings")
      .select("value")
      .eq("key", key)
      .eq("user_id", user.id)
      .maybeSingle()

    if (!userError && userData) {
      return userData.value || null
    }
  }

  // Fallback to global settings
  const { data, error } = await supabase.from("settings").select("value").eq("key", key).maybeSingle()

  if (error) {
    console.error("Error fetching setting:", error)
    return null
  }

  return data?.value || null
}

export async function getAllSettings(): Promise<Setting[]> {
  const supabase = await createClient()

  const { data: globalData } = await supabase.from("settings").select("*")
  const globals = globalData || []

  const user = await getCurrentUser()
  if (user) {
    const { data: userData } = await supabase
      .from("user_settings")
      .select("*")
      .eq("user_id", user.id)

    if (userData && userData.length > 0) {
      // Merge: override globals with user-specific keys
      const map = new Map(globals.map((s) => [s.key, s]))
      for (const u of userData) {
        map.set(u.key, { ...u, id: `user-${u.user_id}-${u.key}` } as Setting)
      }
      return Array.from(map.values()) as Setting[]
    }
  }

  return globals as Setting[]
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
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return { success: false, error: "Usuario no autenticado" }

  if (key === "tracked_cryptos" || key === "custom_cryptos") {
    return { success: false, error: "Usá la configuración de cotizaciones para modificar el seguimiento" }
  }

  const invalid = invalidTimezoneError([{ key, value }])
  if (invalid) return { success: false, error: invalid }

  const row = {
    user_id: user.id,
    key,
    value,
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase.from("user_settings").upsert(row, { onConflict: "user_id, key" })

  if (error) return { success: false, error: error.message }

  revalidatePath("/")
  revalidatePath("/configuracion")
  return { success: true }
}

export async function upsertMultipleSettings(
  entries: { key: string; value: string }[],
  expectedTracking?: { tracked_cryptos: string | null; custom_cryptos: string | null },
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return { success: false, error: "Usuario no autenticado" }

  const invalid = invalidTimezoneError(entries)
  if (invalid) return { success: false, error: invalid }

  if (entries.some((entry) => entry.key === "tracked_cryptos" || entry.key === "custom_cryptos")) {
    if (!expectedTracking) return { success: false, error: "Recargá la configuración antes de guardar el seguimiento", conflict: true }
    const { error } = await supabase.rpc("save_crypto_tracking", { p_entries: entries, p_expected: expectedTracking })
    if (error) return { success: false, error: error.message, ...(error.code === "40001" ? { conflict: true } : {}) }
    revalidatePath("/configuracion")
    revalidatePath("/cotizaciones")
    revalidatePath("/activos")
    return { success: true }
  }

  const rows = entries.map((entry) => ({
    user_id: user.id,
    key: entry.key,
    value: entry.value,
    updated_at: new Date().toISOString(),
  }))

  const { error } = await supabase.from("user_settings").upsert(rows, { onConflict: "user_id, key" })

  if (error) return { success: false, error: error.message }

  revalidatePath("/")
  revalidatePath("/configuracion")
  return { success: true }
}

export async function getGlobalSetting(key: string): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.from("settings").select("value").eq("key", key).maybeSingle()
  if (error) return null
  return data?.value || null
}

/** Use the global zone for household-wide DateOnly writes. */
export async function getHouseholdTimezone(): Promise<string> {
  const stored = await getGlobalSetting(TIMEZONE_KEY)
  if (!stored) return DEFAULT_TIMEZONE

  // Older rows may contain invalid zones despite current write validation.
  // Intl also accepts numeric UTC offsets, but pg_timezone_names does not.
  if (!/^[+-]/.test(stored) && isValidTimeZone(stored)) return stored

  console.error(`[settings] user_timezone is not a valid IANA zone: ${JSON.stringify(stored)}. Falling back to ${DEFAULT_TIMEZONE}.`)
  return DEFAULT_TIMEZONE
}

/** Validate generic setting writes as well as first-run input. */
function invalidTimezoneError(entries: { key: string; value: string }[]): string | null {
  for (const entry of entries) {
    if (entry.key === TIMEZONE_KEY && !isValidTimeZone(entry.value)) {
      return `"${entry.value}" no es una zona horaria válida`
    }
  }
  return null
}

export async function upsertGlobalSetting(key: string, value: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const profile = await getCurrentProfile()
  if (!profile) return { success: false, error: "No autenticado" }
  if (profile.role !== "admin") return { success: false, error: "Sin permisos" }

  const invalid = invalidTimezoneError([{ key, value }])
  if (invalid) return { success: false, error: invalid }

  const { error } = await supabase
    .from("settings")
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" })

  if (error) return { success: false, error: error.message }

  revalidatePath("/admin/sistema")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function upsertMultipleGlobalSettings(
  entries: { key: string; value: string }[],
): Promise<{ success: boolean; error?: string }> {
  const profile = await getCurrentProfile()
  if (!profile) return { success: false, error: "No autenticado" }
  if (profile.role !== "admin") return { success: false, error: "Sin permisos" }

  const invalid = invalidTimezoneError(entries)
  if (invalid) return { success: false, error: invalid }

  const supabase = await createClient()
  const rows = entries.map((entry) => ({
    key: entry.key,
    value: entry.value,
    updated_at: new Date().toISOString(),
  }))

  const { error } = await supabase.from("settings").upsert(rows, { onConflict: "key" })

  if (error) return { success: false, error: error.message }

  revalidatePath("/admin/sistema")
  revalidatePath("/transacciones")
  revalidatePath("/")
  return { success: true }
}

export async function deleteSetting(key: string): Promise<{ success: boolean; error?: string }> {
  // Now deletes the user override, falling back to global default
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return { success: false, error: "Usuario no autenticado" }
  if (key === "tracked_cryptos" || key === "custom_cryptos") {
    return { success: false, error: "Usá la configuración de cotizaciones para modificar el seguimiento" }
  }

  const { error } = await supabase.from("user_settings").delete().eq("key", key).eq("user_id", user.id)
  
  if (error) return { success: false, error: error.message }
  
  revalidatePath("/configuracion")
  return { success: true }
}

export async function deleteMultipleSettings(keys: string[]): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return { success: false, error: "Usuario no autenticado" }
  if (keys.some((key) => key === "tracked_cryptos" || key === "custom_cryptos")) {
    return { success: false, error: "Usá la configuración de cotizaciones para modificar el seguimiento" }
  }

  const { error } = await supabase.from("user_settings").delete().in("key", keys).eq("user_id", user.id)
  
  if (error) return { success: false, error: error.message }
  
  revalidatePath("/")
  revalidatePath("/configuracion")
  return { success: true }
}

export async function clearAllData(): Promise<{ success: boolean; error?: string }> {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== "admin") {
    return { success: false, error: "Solo los administradores pueden limpiar todos los datos" }
  }
  const supabase = await createClient()

  if (!isDemoMode()) {
    const { data: runId, error: startError } = await supabase.rpc("begin_household_clear")
    if (startError || !runId) return { success: false, error: "No pudimos iniciar la limpieza de datos" }

    const stages = ["cuentas", "transacciones", "cotizaciones", "suscripciones"]
    for (const [index, label] of stages.entries()) {
      const { error } = await supabase.rpc("clear_household_stage", { p_run: runId, p_stage: index + 1 })
      if (error) {
        revalidatePath("/")
        return { success: false, error: `La limpieza quedó incompleta. No pudimos confirmar la etapa de ${label}.` }
      }
    }
    revalidatePath("/")
    return { success: true }
  }

  // Accounts go first so their trigger can remove protected opening rows.
  const tables = ["accounts", "transactions", "exchange_rates", "subscriptions"]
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
    { key: "accounts", table: "accounts" },
    { key: "assets", table: "assets" },
  ]

  for (const { key, table } of tables) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true })
    stats[key] = count || 0
  }

  // Indicadores de salud de datos
  const { count: nullCat } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true })
    .is("category_id", null)
    .eq("is_account_opening_balance", false)
  stats.null_category_transactions = nullCat || 0

  const { count: inactiveAcc } = await supabase
    .from("accounts")
    .select("*", { count: "exact", head: true })
    .eq("is_active", false)
  stats.inactive_accounts = inactiveAcc || 0

  return stats
}

// Static application metadata used by the client update check
export async function getAppVersion() {
  return APP_VERSION
}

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

export async function getDataScope(): Promise<DataScope> {
  const cookieStore = await cookies()
  return cookieStore.get("data_scope")?.value === "mine" ? "mine" : "all"
}

export async function setDataScope(scope: DataScope): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set("data_scope", scope, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    sameSite: "lax",
    httpOnly: false, // readable client-side for optimistic UI
  })
  revalidatePath("/", "layout")
}
