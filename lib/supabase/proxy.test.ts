import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { proxy } from "@/proxy"

vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }))

const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

describe("Supabase session proxy", () => {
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
  })
})
