/**
 * Invite helpers.
 *
 * Deliberately NOT a "use server" module: every export of a server-action file
 * becomes a callable endpoint, and redemption must not be reachable on its own.
 * It is reached only through the sign-up action, which imports from here.
 */

import { createHash, randomBytes } from "node:crypto"
import { createAdminClient } from "@/lib/supabase/admin"
import { logServerError } from "@/lib/server-error-utils"
import type { InviteRole } from "@/lib/types"

/**
 * No 0/1/I/L/O/U: a code read aloud, written down or retyped should not be
 * able to turn into a different valid code.
 */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
const GROUP_COUNT = 3
const GROUP_LENGTH = 5

/** 15 characters over a 30-symbol alphabet — about 73 bits. */
export function generateInviteCode(): string {
  const total = GROUP_COUNT * GROUP_LENGTH
  const picked: string[] = []
  // Reject bytes past the last whole multiple of the alphabet, so every symbol
  // stays equally likely rather than the first few being slightly favoured.
  const ceiling = Math.floor(256 / CODE_ALPHABET.length) * CODE_ALPHABET.length

  while (picked.length < total) {
    for (const byte of randomBytes(total * 2)) {
      if (picked.length >= total) break
      if (byte >= ceiling) continue
      picked.push(CODE_ALPHABET[byte % CODE_ALPHABET.length])
    }
  }

  const groups: string[] = []
  for (let i = 0; i < GROUP_COUNT; i += 1) {
    groups.push(picked.slice(i * GROUP_LENGTH, (i + 1) * GROUP_LENGTH).join(""))
  }
  return groups.join("-")
}

/** Accepts the code however it was pasted: lowercase, spaced, with or without dashes. */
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

/**
 * Claims an invite for `email`, atomically.
 *
 * The claim is the UPDATE itself: only a row that is still unredeemed,
 * unrevoked and unexpired can be taken, so two people racing the same code
 * cannot both win. An invite bound to a different address is released again
 * immediately. The caller
 * finalises with `finalizeInviteRedemption` once the user exists, or gives the
 * invite back with `releaseInviteClaim` if account creation fails.
 */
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
      // The binding is checked after the claim rather than inside it: folding
      // the address into a PostgREST filter string would mean interpolating
      // user input into a filter DSL. Claim first, then hand it straight back
      // if it was bound to somebody else.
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

/** Only ever runs on the failure path, to say *why* rather than just "no". */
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
    if (error) logServerError("Error finalizing invite redemption:", error.message)
  } catch (err) {
    logServerError("Exception finalizing invite redemption:", err)
  }
}

/** Hands a claimed invite back when the account it was claimed for never got created. */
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
