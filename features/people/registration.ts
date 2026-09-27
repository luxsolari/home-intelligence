"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getCurrentProfile } from "@/features/people/profiles"
import { getGlobalSetting, upsertGlobalSetting } from "@/features/settings/actions"
import { createAccount } from "@/features/accounts/actions"
import { isValidTimeZone, getDateOnlyInTZ } from "@/lib/date-utils"
import { HOUSEHOLD_NAME_KEY, SETUP_COMPLETED_KEY, TIMEZONE_KEY } from "@/lib/constants"
import { generateInviteCode, hashInviteCode } from "@/features/people/credentials"
import { logServerError } from "@/lib/server-error-utils"
import type { Invite, InviteStatus } from "@/lib/types"

// First administrator and household setup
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

// Invites for later members
const createInviteSchema = z.object({
  role: z.enum(["member", "viewer"]),
  // Required. With no confirmation email, the address the admin names is the
  // only thing tying the account to a person they meant to invite.
  email: z
    .string()
    .trim()
    .min(1, "El email es obligatorio")
    .email("El email no es válido")
    .max(255, "El email es demasiado largo"),
  expiresInDays: z
    .number()
    .int("Los días deben ser un número entero")
    .min(1, "La invitación debe durar al menos un día")
    .max(30, "La invitación no puede durar más de 30 días"),
})

export type CreateInviteInput = z.infer<typeof createInviteSchema>

export interface InviteSummary extends Omit<Invite, "code_hash"> {
  status: InviteStatus
}

function deriveStatus(invite: Pick<Invite, "expires_at" | "redeemed_at" | "revoked_at">): InviteStatus {
  if (invite.revoked_at) return "revoked"
  if (invite.redeemed_at) return "redeemed"
  if (new Date(invite.expires_at) <= new Date()) return "expired"
  return "pending"
}

/**
 * Creates an invite and returns the code in plaintext — the only time it
 * exists outside the admin's clipboard. Only the SHA-256 reaches the database,
 * so a leaked backup does not hand anyone a working invite.
 */
export async function createInvite(
  input: CreateInviteInput,
): Promise<{ success: boolean; code?: string; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden crear invitaciones" }
    }

    const parsed = createInviteSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "Datos de invitación inválidos" }
    }

    const { role, email, expiresInDays } = parsed.data
    const code = generateInviteCode()
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)

    const supabase = await createClient()
    const { error } = await supabase.from("invites").insert({
      code_hash: hashInviteCode(code),
      email: email.toLowerCase(),
      role,
      created_by: profile.id,
      expires_at: expiresAt.toISOString(),
    })

    if (error) {
      logServerError("Error creating invite:", error.message)
      return { success: false, error: "No se pudo crear la invitación" }
    }

    revalidatePath("/admin/usuarios")
    return { success: true, code }
  } catch (err) {
    logServerError("Exception creating invite:", err)
    return { success: false, error: "No se pudo crear la invitación" }
  }
}

export async function listInvites(): Promise<{
  success: boolean
  data?: InviteSummary[]
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden ver las invitaciones" }
    }

    const supabase = await createClient()
    const { data, error } = await supabase
      .from("invites")
      .select("id, email, role, created_by, created_at, expires_at, redeemed_at, redeemed_by, revoked_at")
      .order("created_at", { ascending: false })

    if (error) {
      logServerError("Error listing invites:", error.message)
      return { success: false, error: "No se pudieron cargar las invitaciones" }
    }

    const summaries = (data ?? []).map((row) => ({
      ...(row as Omit<Invite, "code_hash">),
      status: deriveStatus(row as Pick<Invite, "expires_at" | "redeemed_at" | "revoked_at">),
    }))

    return { success: true, data: summaries }
  } catch (err) {
    logServerError("Exception listing invites:", err)
    return { success: false, error: "No se pudieron cargar las invitaciones" }
  }
}

/** Revokes rather than deletes, so the record of who invited whom survives. */
export async function revokeInvite(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden revocar invitaciones" }
    }

    const supabase = await createClient()
    const { error } = await supabase
      .from("invites")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .is("redeemed_at", null)
      .is("revoked_at", null)

    if (error) {
      logServerError("Error revoking invite:", error.message)
      return { success: false, error: "No se pudo revocar la invitación" }
    }

    revalidatePath("/admin/usuarios")
    return { success: true }
  } catch (err) {
    logServerError("Exception revoking invite:", err)
    return { success: false, error: "No se pudo revocar la invitación" }
  }
}

const DEFAULT_EXPIRY_DAYS = 7
const MIN_EXPIRY_DAYS = 1
const MAX_EXPIRY_DAYS = 30

/**
 * Issues a fresh code for an invite whose code is gone or expired.
 *
 * The old code cannot be shown again — only its hash was ever stored — so
 * "regenerate" means revoking the old invite and issuing a new one carrying the
 * same role and email binding. The old row is kept, revoked, so the record of
 * who was invited to what survives. A redeemed invite is not regenerable:
 * that person already has an account.
 */
export async function regenerateInvite(
  id: string,
): Promise<{ success: boolean; code?: string; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden regenerar invitaciones" }
    }

    const supabase = await createClient()
    const { data: original, error: readError } = await supabase
      .from("invites")
      .select("id, email, role, created_at, expires_at, redeemed_at, revoked_at")
      .eq("id", id)
      .maybeSingle()

    if (readError || !original) {
      logServerError("Error reading invite to regenerate:", readError?.message ?? "not found")
      return { success: false, error: "No se encontró la invitación" }
    }

    if (original.redeemed_at) {
      return { success: false, error: "Esa invitación ya fue usada; no se puede regenerar" }
    }

    // Reuse the original's validity window rather than silently resetting it to
    // the default, so a deliberately short-lived invite stays short-lived.
    const originalDays = Math.round(
      (new Date(original.expires_at as string).getTime() -
        new Date(original.created_at as string).getTime()) /
        (24 * 60 * 60 * 1000),
    )
    const expiresInDays = Number.isFinite(originalDays)
      ? Math.min(MAX_EXPIRY_DAYS, Math.max(MIN_EXPIRY_DAYS, originalDays))
      : DEFAULT_EXPIRY_DAYS

    const code = generateInviteCode()
    const { error: insertError } = await supabase.from("invites").insert({
      code_hash: hashInviteCode(code),
      email: original.email,
      role: original.role,
      created_by: profile.id,
      expires_at: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString(),
    })

    if (insertError) {
      logServerError("Error creating replacement invite:", insertError.message)
      return { success: false, error: "No se pudo generar el nuevo código" }
    }

    // Only once the replacement exists, so a failure here cannot leave the
    // admin with neither a usable old invite nor a new one.
    if (!original.revoked_at) {
      const { error: revokeError } = await supabase
        .from("invites")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", id)
        .is("redeemed_at", null)

      if (revokeError) {
        logServerError("Error revoking superseded invite:", revokeError.message)
      }
    }

    revalidatePath("/admin/usuarios")
    return { success: true, code }
  } catch (err) {
    logServerError("Exception regenerating invite:", err)
    return { success: false, error: "No se pudo regenerar la invitación" }
  }
}
