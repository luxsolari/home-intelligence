import { describe, expect, it } from "vitest"
import { MAX_SEARCH_TOKENS, normalizeSearchParam, tokenizeSearch } from "@/features/transactions/search"

describe("tokenizeSearch", () => {
  it("devuelve una lista vacía para valores ausentes o en blanco", () => {
    expect(tokenizeSearch(undefined)).toEqual([])
    expect(tokenizeSearch(null)).toEqual([])
    expect(tokenizeSearch("")).toEqual([])
    expect(tokenizeSearch("   ")).toEqual([])
  })

  it("separa por espacios y descarta los vacíos", () => {
    expect(tokenizeSearch("super  coto")).toEqual(["super", "coto"])
    expect(tokenizeSearch("\tnetflix\n")).toEqual(["netflix"])
  })

  it("conserva acentos y mayúsculas del término", () => {
    expect(tokenizeSearch("Almacén")).toEqual(["Almacén"])
  })

  it("elimina los caracteres reservados de la sintaxis or() de PostgREST", () => {
    // Una coma o un paréntesis sin limpiar rompería el filtro or(...).
    expect(tokenizeSearch("a,b")).toEqual(["ab"])
    expect(tokenizeSearch("(uno)")).toEqual(["uno"])
    expect(tokenizeSearch("id.in.(1,2)")).toEqual(["idin12"])
  })

  it("elimina los comodines de ilike para que no amplíen la búsqueda", () => {
    expect(tokenizeSearch("%")).toEqual([])
    expect(tokenizeSearch("a%b_c*d")).toEqual(["abcd"])
  })

  it("descarta términos repetidos", () => {
    expect(tokenizeSearch("luz luz agua")).toEqual(["luz", "agua"])
  })

  it("acota la cantidad de términos", () => {
    const many = Array.from({ length: MAX_SEARCH_TOKENS + 3 }, (_, i) => `t${i}`).join(" ")
    expect(tokenizeSearch(many)).toHaveLength(MAX_SEARCH_TOKENS)
  })

  it("acota el largo de cada término", () => {
    const [token] = tokenizeSearch("x".repeat(120))
    expect(token).toHaveLength(40)
  })
})

describe("normalizeSearchParam", () => {
  it("descarta valores que no dejan ningún término utilizable", () => {
    expect(normalizeSearchParam("   ")).toBeUndefined()
    expect(normalizeSearchParam("%%%")).toBeUndefined()
    expect(normalizeSearchParam(undefined)).toBeUndefined()
  })

  it("conserva el término original cuando hay algo que buscar", () => {
    expect(normalizeSearchParam("  netflix  ")).toBe("netflix")
  })
})
