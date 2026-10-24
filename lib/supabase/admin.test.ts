import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createClient } from "@supabase/supabase-js"
import { createAdminClient } from "./admin"
vi.mock("server-only", () => ({}))
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }))
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false")
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:55439")
  vi.stubEnv("SUPABASE_SECRET_KEY", "synthetic-local-secret")
})
afterEach(() => vi.unstubAllEnvs())

describe("privileged client boundary", () => {
  it("refuses demo privilege even when a key is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true")
    expect(() => createAdminClient()).toThrow("disabled in demo")
    expect(createClient).not.toHaveBeenCalled()
  })
  it.each(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"])("fails before construction when %s is absent", (name) => {
    vi.stubEnv(name, "")
    expect(() => createAdminClient()).toThrow("configuration is missing")
    expect(createClient).not.toHaveBeenCalled()
  })
  it("retains the nonpersistent server-only household client", () => {
    createAdminClient()
    expect(createClient).toHaveBeenCalledWith("http://127.0.0.1:55439", "synthetic-local-secret", {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  })
})
