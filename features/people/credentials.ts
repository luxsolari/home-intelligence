/** Credential helpers; invite claims are called only through sign-up. */
import { createHash, randomBytes } from "node:crypto"
import { createAdminClient } from "@/lib/supabase/admin"
import { logServerError } from "@/lib/utils"
import type { InviteRole } from "@/lib/types"

/** Omit easily confused characters for codes read aloud or retyped. */
export const READABLE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"

/** Draw uniformly from the readable alphabet. */
export function generateReadableSecret(groupCount: number, groupLength: number): string {
  const total = groupCount * groupLength
  const picked: string[] = []
  // Rejection sampling avoids modulo bias.
  const ceiling = Math.floor(256 / READABLE_ALPHABET.length) * READABLE_ALPHABET.length

  while (picked.length < total) {
    for (const byte of randomBytes(total * 2)) {
      if (picked.length >= total) break
      if (byte >= ceiling) continue
      picked.push(READABLE_ALPHABET[byte % READABLE_ALPHABET.length])
    }
  }

  const groups: string[] = []
  for (let i = 0; i < groupCount; i += 1) {
    groups.push(picked.slice(i * groupLength, (i + 1) * groupLength).join(""))
  }
  return groups.join("-")
}

/** About 78 bits of entropy. */
export function generateTemporaryPassword(): string {
  return generateReadableSecret(4, 4)
}

/** About 73 bits of entropy. */
export function generateInviteCode(): string {
  return generateReadableSecret(3, 5)
}


export function normalizeInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "")
}

export function hashInviteCode(raw: string): string {
  return createHash("sha256").update(normalizeInviteCode(raw)).digest("hex")
}

export type InviteClaimFailure =
  | "invalid"
  | "expired"
  | "redeemed"
  | "revoked"
  | "email_mismatch"
  | "error"

export type InviteClaim =
  | { ok: true; inviteId: string; role: InviteRole }
  | { ok: false; reason: InviteClaimFailure }

/** Claim by conditional UPDATE; only one caller wins.
 * Release an email-mismatched claim, then finalize or release after sign-up. */
export async function claimInvite(rawCode: string, email: string): Promise<InviteClaim> {
  const codeHash = hashInviteCode(rawCode)

  try {
    const admin = createAdminClient()

    const { data, error } = await admin
      .from("invites")
      .update({ redeemed_at: new Date().toISOString() })
      .eq("code_hash", codeHash)
      .is("redeemed_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("id, role, email")
      .maybeSingle()

    if (error) {
      logServerError("Error claiming invite:", error.message)
      return { ok: false, reason: "error" }
    }

    if (data) {
      // Check email after claiming to avoid interpolating it into PostgREST filters.
      const boundTo = data.email as string | null
      if (boundTo && boundTo.toLowerCase() !== email.toLowerCase()) {
        await releaseInviteClaim(data.id as string)
        return { ok: false, reason: "email_mismatch" }
      }
      return { ok: true, inviteId: data.id as string, role: data.role as InviteRole }
    }

    return { ok: false, reason: await explainFailedClaim(codeHash) }
  } catch (err) {
    logServerError("Exception claiming invite:", err)
    return { ok: false, reason: "error" }
  }
}


async function explainFailedClaim(codeHash: string): Promise<InviteClaimFailure> {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from("invites")
      .select("expires_at, redeemed_at, revoked_at")
      .eq("code_hash", codeHash)
      .maybeSingle()

    if (error || !data) return "invalid"
    if (data.revoked_at) return "revoked"
    if (data.redeemed_at) return "redeemed"
    if (new Date(data.expires_at as string) <= new Date()) return "expired"
    return "invalid"
  } catch {
    return "invalid"
  }
}

export async function finalizeInviteRedemption(inviteId: string, userId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { error } = await admin.from("invites").update({ redeemed_by: userId }).eq("id", inviteId)
    if (error) await markInviteRedemptionUnconfirmed(inviteId)
  } catch {
    await markInviteRedemptionUnconfirmed(inviteId)
  }
}

export async function markInviteRedemptionUnconfirmed(inviteId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { error } = await admin.rpc("mark_invite_redemption_unconfirmed", { p_invite_id: inviteId })
    if (error) logServerError("Could not record unconfirmed invite redemption:", error.code)
  } catch {
    logServerError("Could not record unconfirmed invite redemption:", "request_failed")
  }
}

export async function releaseInviteClaim(inviteId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from("invites")
      .update({ redeemed_at: null, redeemed_by: null })
      .eq("id", inviteId)
    if (error) logServerError("Error releasing invite claim:", error.message)
  } catch (err) {
    logServerError("Exception releasing invite claim:", err)
  }
}
