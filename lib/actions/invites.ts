"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { generateInviteCode, hashInviteCode } from "@/lib/invites"
import { logServerError } from "@/lib/server-error-utils"
import type { Invite, InviteStatus } from "@/lib/types"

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

/**
 * Permanently removes a revoked invite.
 *
 * The repository's default is to archive rather than hard-delete, and that
 * still holds for a redeemed invite: it records which account came from whose
 * invitation, which is worth keeping. A revoked one records nothing — the code
 * never worked and nobody used it — and revoked rows accumulate every time an
 * invite is regenerated, so those are removable.
 */
export async function deleteInvite(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden eliminar invitaciones" }
    }

    const supabase = await createClient()
    const { data: invite, error: readError } = await supabase
      .from("invites")
      .select("id, redeemed_at, revoked_at")
      .eq("id", id)
      .maybeSingle()

    if (readError || !invite) {
      logServerError("Error reading invite to delete:", readError?.message ?? "not found")
      return { success: false, error: "No se encontró la invitación" }
    }

    if (invite.redeemed_at) {
      return {
        success: false,
        error: "Esa invitación fue usada; se conserva para saber de dónde salió la cuenta",
      }
    }

    if (!invite.revoked_at) {
      return { success: false, error: "Sólo se pueden eliminar invitaciones revocadas" }
    }

    const { error } = await supabase.from("invites").delete().eq("id", id).is("redeemed_at", null)

    if (error) {
      logServerError("Error deleting invite:", error.message)
      return { success: false, error: "No se pudo eliminar la invitación" }
    }

    revalidatePath("/admin/usuarios")
    return { success: true }
  } catch (err) {
    logServerError("Exception deleting invite:", err)
    return { success: false, error: "No se pudo eliminar la invitación" }
  }
}
