import { describe, expect, it, vi } from "vitest"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { getHouseholdTimezone } from "@/features/settings/actions"

const { maybeSingle } = vi.hoisted(() => ({ maybeSingle: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) }),
}))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: vi.fn(), getCurrentUser: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

describe("household timezone catalog semantics", () => {
  it("uses the catalog fallback at a day boundary for Intl offset syntax", async () => {
    maybeSingle.mockResolvedValue({ data: { value: "+12:00" }, error: null })
    const zone = await getHouseholdTimezone()
    expect(getDateOnlyInTZ(new Date("2025-01-01T18:00:00Z"), zone)).toBe("2025-01-01")
  })
})
