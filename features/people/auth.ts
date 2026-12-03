"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { createAccount } from "@/features/accounts/actions"
import {
  claimInvite,
  finalizeInviteRedemption,
  generateInviteCode,
  hashInviteCode,
  markInviteRedemptionUnconfirmed,
  releaseInviteClaim,
} from "@/features/people/credentials"
import { getCurrentProfile } from "@/features/people/profiles"
import { getGlobalSetting, upsertGlobalSetting } from "@/features/settings/actions"
import { HOUSEHOLD_NAME_KEY, isDemoMode, MIN_PASSWORD_LENGTH, SETUP_COMPLETED_KEY, TIMEZONE_KEY } from "@/lib/constants"
import { getDateOnlyInTZ, isValidTimeZone } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { boundedArray } from "@/lib/validation"
import type { Invite, InviteStatus } from "@/lib/types"

export async function login(formData: FormData) {
  const supabase = await createClient()

  const email = formData.get("email") as string
  const password = formData.get("password") as string

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    redirect("/auth/error")
  }

  revalidatePath("/", "layout")
  redirect("/")
}

const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(72),
  fullName: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1),
})

/** An address-bound invite replaces email confirmation; create confirmed users. */
export async function signup(formData: FormData) {
  // First run belongs to /auth/setup.
  if (!(await isOnboardingComplete())) {
    redirect("/auth/setup")
  }

  const parsed = signupSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    fullName: formData.get("full_name"),
    code: formData.get("invite_code"),
  })

  if (!parsed.success) {
    redirect("/auth/sign-up?error=datos")
  }

  const { email, password, fullName, code } = parsed.data

  const claim = await claimInvite(code, email)
  if (!claim.ok) {
    redirect(`/auth/sign-up?error=${claim.reason}`)
  }

  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      // Read by handle_new_user before the migration that moves the role to
      // app_metadata. 'admin' is not reachable from here: the invite schema
      // only permits member and viewer.
      initial_role: claim.role,
    },
    // Clients cannot write app_metadata, so this marker and role are
    // trustworthy; handle_new_user rejects users that lack it.
    app_metadata: { hi_provisioned: true, initial_role: claim.role },
  }).catch(async () => {
    await markInviteRedemptionUnconfirmed(claim.inviteId)
    redirect("/auth/sign-up?error=registro")
  })

  if (error || !data.user) {
    if (error && [400, 401, 403, 404, 409, 422].includes(error.status ?? 0)) {
      await releaseInviteClaim(claim.inviteId)
    } else {
      await markInviteRedemptionUnconfirmed(claim.inviteId)
    }
    logServerError("Signup did not confirm user creation:", error?.status ?? "unknown")
    redirect("/auth/sign-up?error=registro")
  }

  await finalizeInviteRedemption(claim.inviteId, data.user.id)

  const supabase = await createClient()
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })

  if (signInError) {
    // The account exists and the invite was legitimately spent, so the claim
    // stands; only the automatic sign-in failed. They can log in by hand.
    logServerError("Post-signup sign-in error:", signInError.message)
    redirect("/auth/login")
  }

  revalidatePath("/", "layout")
  redirect("/")
}

const firstAdminSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(72),
  fullName: z.string().trim().min(1).max(120),
})

/** First profile becomes admin through handle_new_user; later invites cannot grant admin. */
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
    // First-run accounts are confirmed directly; there is no mail flow.
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { hi_provisioned: true },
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
    // Accept any valid IANA zone, not just those in the picker.
    .refine(isValidTimeZone, "Esa zona horaria no es válida"),
  accounts: boundedArray(setupAccountSchema, 10, "Demasiadas cuentas para el primer arranque"),
})

export type CompleteSetupInput = z.infer<typeof completeSetupSchema>

/** The setup_completed write closes the resumable first-run flow. */
export async function completeSetup(
  input: CompleteSetupInput,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.deleted_at) return { success: false, error: "No autenticado" }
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

    // Date opening balances in the household zone.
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

const createInviteSchema = z.object({
  role: z.enum(["member", "viewer"]),
  // No confirmation email: bind every invite to an address.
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

/** Return plaintext once; store only its SHA-256. */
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

/** Reissue an unused invite with the same role, email, and validity window. */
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
    if (!isDemoMode()) {
      const code = generateInviteCode()
      const { error } = await supabase.rpc("regenerate_audited_invite", {
        p_invite_id: id,
        p_code_hash: hashInviteCode(code),
      })
      if (error) return { success: false, error: error.message }
      revalidatePath("/admin/usuarios")
      return { success: true, code }
    }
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

    // Preserve the original validity window.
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

    // Revoke only after the replacement exists.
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
