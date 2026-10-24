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
