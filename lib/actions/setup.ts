"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getGlobalSetting, upsertGlobalSetting } from "@/lib/actions/settings"
import { createAccount } from "@/lib/actions/accounts"
import { isValidTimeZone, getDateOnlyInTZ } from "@/lib/date-utils"
import { HOUSEHOLD_NAME_KEY, SETUP_COMPLETED_KEY, TIMEZONE_KEY } from "@/lib/constants"
import { logServerError } from "@/lib/server-error-utils"

const firstAdminSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  fullName: z.string().trim().min(1).max(120),
})

/**
 * Creates the household's first account, which the handle_new_user trigger
 * promotes to admin because no profile exists yet.
 *
 * This is the only path to an admin account: invites can grant member or
 * viewer only, and the guard below closes this door permanently the moment a
 * profile exists.
 */
export async function createFirstAdmin(formData: FormData) {
  if (await isOnboardingComplete()) {
    redirect("/auth/login")
  }

  const parsed = firstAdminSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    fullName: formData.get("full_name"),
  })

  if (!parsed.success) {
    redirect("/auth/setup?error=datos")
  }

  const { email, password, fullName } = parsed.data

  const admin = createAdminClient()
  const { error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    // There is no administrator yet to confirm on their behalf, and the
    // built-in mailer is not dependable, so the first account is confirmed
    // directly.
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })

  if (createError) {
    logServerError("First admin creation error:", createError.message)
    redirect("/auth/setup?error=cuenta")
  }

  const supabase = await createClient()
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })

  if (signInError) {
    logServerError("First admin sign-in error:", signInError.message)
    redirect("/auth/login")
  }

  revalidatePath("/", "layout")
  redirect("/auth/setup")
}

const setupAccountSchema = z.object({
  name: z.string().trim().min(1, "La cuenta necesita un nombre").max(100, "El nombre es demasiado largo"),
  type: z.enum(["cash", "bank", "digital_wallet", "credit_card", "savings", "investment"]),
  currency: z.enum(["ARS", "USD"]),
  initialBalance: z.number().finite("El saldo inicial no es válido"),
})

const completeSetupSchema = z.object({
  householdName: z
    .string()
    .trim()
    .min(1, "El hogar necesita un nombre")
    .max(80, "El nombre es demasiado largo"),
  timezone: z
    .string()
    .trim()
    .min(1, "Elegí una zona horaria")
    .max(64)
    // Validated against Intl rather than against COMMON_TIMEZONES: the schema's
    // job is "can the application use this zone", not "is it on the UI's
    // shortlist". Otherwise widening the picker would need a schema change too.
    .refine(isValidTimeZone, "Esa zona horaria no es válida"),
  accounts: z.array(setupAccountSchema).max(10, "Demasiadas cuentas para el primer arranque"),
})

export type CompleteSetupInput = z.infer<typeof completeSetupSchema>

/**
 * Finishes first-run setup: household name, timezone, and any opening
 * accounts. Writing SETUP_COMPLETED_KEY is what closes the flow, so the wizard
 * is resumable until it succeeds and unreachable afterwards.
 */
export async function completeSetup(
  input: CompleteSetupInput,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") {
      return { success: false, error: "Solo un administrador puede completar la configuración" }
    }

    if ((await getGlobalSetting(SETUP_COMPLETED_KEY)) === "true") {
      return { success: false, error: "La configuración inicial ya se completó" }
    }

    const parsed = completeSetupSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    }

    const { householdName, timezone, accounts } = parsed.data

    const household = await upsertGlobalSetting(HOUSEHOLD_NAME_KEY, householdName)
    if (!household.success) {
      return { success: false, error: household.error ?? "No se pudo guardar el nombre del hogar" }
    }

    const tz = await upsertGlobalSetting(TIMEZONE_KEY, timezone)
    if (!tz.success) {
      return { success: false, error: tz.error ?? "No se pudo guardar la zona horaria" }
    }

    // Opening balances are dated today in the household's own timezone, never
    // in the server's.
    const openingDate = getDateOnlyInTZ(new Date(), timezone)

    for (const account of accounts) {
      const created = await createAccount({
        name: account.name,
        type: account.type,
        currency: account.currency,
        initial_balance: account.initialBalance,
        initial_balance_date: openingDate,
        impacts_balance: true,
        color: "#6B7280",
        icon: "wallet",
        is_active: true,
        notes: null,
      })

      if (!created.success) {
        return {
          success: false,
          error: `No se pudo crear la cuenta "${account.name}": ${created.error ?? "error desconocido"}`,
        }
      }
    }

    const done = await upsertGlobalSetting(SETUP_COMPLETED_KEY, "true")
    if (!done.success) {
      return { success: false, error: done.error ?? "No se pudo cerrar la configuración" }
    }

    revalidatePath("/", "layout")
    return { success: true }
  } catch (err) {
    logServerError("Exception completing setup:", err)
    return { success: false, error: "No se pudo completar la configuración" }
  }
}

export async function isOnboardingComplete(): Promise<boolean> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('is_onboarding_complete')

  if (error) {
    logServerError("Error checking onboarding status:", error.message)
    return false
  }

  return data as boolean
}
