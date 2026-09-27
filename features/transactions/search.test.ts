import { describe, expect, it } from "vitest"
import { MAX_SEARCH_TOKENS, normalizeSearchParam, tokenizeSearch } from "@/features/transactions/search"

describe("tokenizeSearch", () => {
  it("returns an empty list for missing or blank values", () => {
    expect(tokenizeSearch(undefined)).toEqual([])
    expect(tokenizeSearch(null)).toEqual([])
    expect(tokenizeSearch("")).toEqual([])
    expect(tokenizeSearch("   ")).toEqual([])
  })

  it("splits on whitespace and discards empty terms", () => {
    expect(tokenizeSearch("super  coto")).toEqual(["super", "coto"])
    expect(tokenizeSearch("\tnetflix\n")).toEqual(["netflix"])
  })

  it("preserves accents and case in a term", () => {
    expect(tokenizeSearch("Almacén")).toEqual(["Almacén"])
  })

  it("removes characters reserved by PostgREST or() syntax", () => {
    // An unescaped comma or parenthesis would break the PostgREST or(...) filter.
    expect(tokenizeSearch("a,b")).toEqual(["ab"])
    expect(tokenizeSearch("(uno)")).toEqual(["uno"])
    expect(tokenizeSearch("id.in.(1,2)")).toEqual(["idin12"])
  })

  it("removes ilike wildcards so they cannot broaden the search", () => {
    expect(tokenizeSearch("%")).toEqual([])
    expect(tokenizeSearch("a%b_c*d")).toEqual(["abcd"])
  })

  it("discards repeated terms", () => {
    expect(tokenizeSearch("luz luz agua")).toEqual(["luz", "agua"])
  })

  it("limits the number of terms", () => {
    const many = Array.from({ length: MAX_SEARCH_TOKENS + 3 }, (_, i) => `t${i}`).join(" ")
    expect(tokenizeSearch(many)).toHaveLength(MAX_SEARCH_TOKENS)
  })

  it("limits each term's length", () => {
    const [token] = tokenizeSearch("x".repeat(120))
    expect(token).toHaveLength(40)
  })
})

describe("normalizeSearchParam", () => {
  it("discards values with no usable term", () => {
    expect(normalizeSearchParam("   ")).toBeUndefined()
    expect(normalizeSearchParam("%%%")).toBeUndefined()
    expect(normalizeSearchParam(undefined)).toBeUndefined()
  })

  it("keeps the original query when it contains a usable term", () => {
    expect(normalizeSearchParam("  netflix  ")).toBe("netflix")
  })
})
