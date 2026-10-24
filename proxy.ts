import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { contentSecurityPolicy } from "@/lib/content-security-policy"

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64")
  const csp = contentSecurityPolicy(nonce, url, process.env.NODE_ENV === "development")
  // Overwrite client headers: only this request's generated nonce is trusted.
  request.headers.set("x-nonce", nonce)
  request.headers.set("Content-Security-Policy", csp)
  const nextResponse = () => {
    const result = NextResponse.next({ request: { headers: request.headers } })
    result.headers.set("Content-Security-Policy", csp)
    result.headers.set("Cache-Control", "private, no-store")
    return result
  }
  let response = nextResponse()
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return response

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = nextResponse()
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        )
        response.headers.set("Cache-Control", "private, no-store")
      },
    },
  })

  // Server Components cannot persist refreshed cookies. Authorization remains
  // in the dashboard layouts; this only gives them one fresh session to read.
  await supabase.auth.getClaims()
  return response
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|images/|favicon\\.ico$|icon(?:-light-32x32|-dark-32x32)?\\.(?:png|svg)$|apple-icon\\.png$).*)",
  ],
}
