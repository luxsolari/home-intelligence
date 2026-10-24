import { describe, expect, it } from "vitest"
import { contentSecurityPolicy } from "./content-security-policy"

describe("script restriction policy", () => {
  it("uses a nonce without permissive script execution in production", () => {
    const policy = contentSecurityPolicy("synthetic", "https://project.supabase.co")
    const script = policy.split("; ").find((rule) => rule.startsWith("script-src "))!
    expect(script).toContain("'nonce-synthetic' 'strict-dynamic'")
    expect(script).not.toMatch(/unsafe-inline|unsafe-eval|\*/)
    expect(policy).toContain("https://project.supabase.co wss://project.supabase.co")
    expect(policy).toContain("frame-ancestors 'none'")
  })
  it("limits eval to development and handles the local synthetic backend", () => {
    expect(contentSecurityPolicy("test", "http://127.0.0.1:55439", true)).toContain("'unsafe-eval'")
    expect(contentSecurityPolicy("test", undefined, false)).not.toContain("undefined")
  })
})
