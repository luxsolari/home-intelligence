import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

export async function createClient() {
  const cookieStore = await cookies()

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    // Named rather than generic: these are not the ANON_KEY/SERVICE_ROLE_KEY
    // names Supabase's own docs use, and reaching this with the documented
    // names set is the most likely way to be here.
    throw new Error(
      "Missing Supabase environment variables. Both NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set — note the second is not " +
        "the NEXT_PUBLIC_SUPABASE_ANON_KEY name used in Supabase's documentation.",
    )
  }

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Called from Server Component - can be ignored
        }
      },
    },
  })
}

export { createClient as createServerClient }
