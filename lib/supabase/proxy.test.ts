import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { proxy, config } from "@/proxy"
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server"

vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }))

const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

describe("Supabase session proxy", () => {
  it("covers HTML routes with image-like IDs while excluding real static assets", () => {
    for (const url of ["/auth/login", "/activos/synthetic.png", "/cuentas/synthetic.svg"]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true)
    }
    for (const url of ["/_next/static/app.js", "/images/background.webp", "/icon.svg", "/apple-icon.png"]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false)
    }
  })
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co"
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key"
    vi.mocked(createServerClient).mockReset()
  })

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalKey
  })

  it("passes refreshed cookies to the server render and browser without redirecting", async () => {
    const getClaims = vi.fn(async () => ({ data: { claims: null }, error: null }))
    vi.mocked(createServerClient).mockImplementation((_url, _key, options) => {
      const cookies = options.cookies
      if (!cookies || !("setAll" in cookies) || !cookies.setAll) {
        throw new Error("Cookie refresh bridge missing")
      }
      getClaims.mockImplementation(async () => {
        await cookies.setAll?.([{ name: "sb-session", value: "refreshed", options: { path: "/" } }])
        return { data: { claims: null }, error: null }
      })
      return { auth: { getClaims } } as unknown as ReturnType<typeof createServerClient>
    })

    const request = new NextRequest("https://example.test/")
    const response = await proxy(request)

    expect(getClaims).toHaveBeenCalledOnce()
    expect(request.cookies.get("sb-session")?.value).toBe("refreshed")
    expect(response.cookies.get("sb-session")?.value).toBe("refreshed")
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(response.status).toBe(200)
    const nonce = request.headers.get("x-nonce")
    expect(nonce).toBeTruthy()
    expect(response.headers.get("Content-Security-Policy")).toContain(`'nonce-${nonce}'`)
  })

  it("replaces forged nonces and generates a different nonce for each response", async () => {
    vi.mocked(createServerClient).mockReturnValue({ auth: { getClaims: async () => ({}) } } as unknown as ReturnType<typeof createServerClient>)
    const first = new NextRequest("https://example.test/", { headers: { "x-nonce": "forged", "Content-Security-Policy": "script-src *" } })
    const second = new NextRequest("https://example.test/")
    const a = await proxy(first), b = await proxy(second)
    expect(first.headers.get("x-nonce")).not.toBe("forged")
    expect(a.headers.get("Content-Security-Policy")).not.toBe(b.headers.get("Content-Security-Policy"))
    expect(a.headers.get("Content-Security-Policy")).toContain("script-src-attr 'none'")
  })
})
