import { describe, it, expect, vi } from "vitest"
import { generateInviteCode, normalizeInviteCode, hashInviteCode } from "./credentials"

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => { throw new Error("Credential helper tests must not reach the backend") },
}))

/** The generator's alphabet: no 0/1/I/L/O/U. */
const ALLOWED = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]+$/

describe("generateInviteCode", () => {
  it("produces three dash-separated groups of five", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(generateInviteCode()).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/)
    }
  })

  it("never emits characters that are easy to misread", () => {
    for (let i = 0; i < 200; i += 1) {
      const bare = generateInviteCode().replace(/-/g, "")
      expect(bare).toMatch(ALLOWED)
      // The confusable pairs the alphabet exists to avoid.
      expect(bare).not.toMatch(/[01ILOU]/)
    }
  })

  it("does not repeat itself across a large batch", () => {
    const codes = new Set(Array.from({ length: 500 }, () => generateInviteCode()))
    expect(codes.size).toBe(500)
  })
})

describe("normalizeInviteCode", () => {
  it("accepts the code however it was pasted", () => {
    const canonical = "ABCDE-FGHJK-MNPQR"
    const bare = "ABCDEFGHJKMNPQR"

    expect(normalizeInviteCode(canonical)).toBe(bare)
    expect(normalizeInviteCode("abcde-fghjk-mnpqr")).toBe(bare)
    expect(normalizeInviteCode("  ABCDE FGHJK MNPQR  ")).toBe(bare)
    expect(normalizeInviteCode("ABCDE–FGHJK–MNPQR")).toBe(bare) // en dashes from a mail client
  })

  it("keeps distinct codes distinct", () => {
    expect(normalizeInviteCode("ABCDE-FGHJK-MNPQR")).not.toBe(
      normalizeInviteCode("ABCDE-FGHJK-MNPQS"),
    )
  })
})

describe("hashInviteCode", () => {
  it("is stable across every accepted spelling of the same code", () => {
    const expected = hashInviteCode("ABCDE-FGHJK-MNPQR")

    expect(hashInviteCode("abcde-fghjk-mnpqr")).toBe(expected)
    expect(hashInviteCode("ABCDEFGHJKMNPQR")).toBe(expected)
    expect(hashInviteCode(" ABCDE FGHJK MNPQR ")).toBe(expected)
  })

  it("returns a hex sha256 rather than anything resembling the code", () => {
    const code = generateInviteCode()
    const hash = hashInviteCode(code)

    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(normalizeInviteCode(code))
  })

  it("separates codes that differ by a single character", () => {
    expect(hashInviteCode("ABCDE-FGHJK-MNPQR")).not.toBe(hashInviteCode("ABCDE-FGHJK-MNPQS"))
  })
})
