import "server-only"
import { createClient } from "@supabase/supabase-js"
import { isDemoMode } from "@/lib/constants"

// Admin client using service role key - bypasses RLS
// Only use on the server side for admin operations
export function createAdminClient() {
  if (isDemoMode()) throw new Error("Privileged client is disabled in demo mode")
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error("Privileged client configuration is missing")
  return createClient(
    url,
    key,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
}

export async function applyAuthorizedMemberLedgerChange(input: {
  actorId: string
  resource: "account" | "transaction" | "category"
  action: "update" | "delete"
  recordId: string
  expectedOwner: string | null
  changes?: Record<string, unknown>
  expectedUpdatedAt?: string | null
}) {
  return createAdminClient().rpc("apply_authorized_member_ledger_change", {
    p_actor: input.actorId,
    p_resource: input.resource,
    p_action: input.action,
    p_record_id: input.recordId,
    p_expected_owner: input.expectedOwner,
    p_changes: input.changes,
    p_expected_updated_at: input.expectedUpdatedAt,
  })
}
