import { describe, expect, it } from "vitest"
import { DEFAULT_PAGE_SIZE, buildPageHref, clampPage, normalizePageSize, parsePageSize } from "./pagination"

describe("pagination helpers", () => {
  it("accepts only configured page sizes and falls back to 25", () => {
    expect(parsePageSize("10")).toBe(10)
    expect(parsePageSize(100)).toBe(100)
    expect(parsePageSize(30)).toBeNull()
    expect(parsePageSize("")).toBeNull()
    expect(normalizePageSize("50")).toBe(50)
    expect(normalizePageSize("bad")).toBe(DEFAULT_PAGE_SIZE)
  })

  it("clamps pages and builds filter-preserving hrefs", () => {
    expect(clampPage(0, 4)).toBe(1)
    expect(clampPage(9, 4)).toBe(4)
    expect(buildPageHref("/transacciones?year=2026&q=caf%C3%A9", 1)).toBe("/transacciones?year=2026&q=caf%C3%A9")
    expect(buildPageHref("/transacciones?year=2026&q=caf%C3%A9", 3)).toBe("/transacciones?year=2026&q=caf%C3%A9&page=3")
    expect(buildPageHref("/transacciones", 1)).toBe("/transacciones")
  })
})
