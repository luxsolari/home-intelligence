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
  email: z
    .string()
    .trim()
    .email("El email no es válido")
    .max(255, "El email es demasiado largo")
    .nullable()
    .optional(),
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
      email: email ? email.toLowerCase() : null,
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
