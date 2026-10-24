import { describe, expect, it } from "vitest"
import { z } from "zod"
import { boundedArray, exceedsArrayBudget } from "./validation"

describe("early collection limits", () => {
  it("rejects oversize arrays before visiting any child", () => {
    let visits = 0
    const element = z.preprocess((value) => { visits++; return value }, z.object({ id: z.string() }))
    const schema = boundedArray(element, 10, "Too many")
    const result = schema.safeParse(Array.from({ length: 1000 }, () => ({})))
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues).toHaveLength(1)
    expect(visits).toBe(0)
  })
  it.each([0, 9, 10])("preserves every element of an allowed array of length %s", (count) => {
    const input = Array.from({ length: count }, (_, i) => ({ id: String(i) }))
    expect(boundedArray(z.object({ id: z.string() }), 10, "Too many").parse(input)).toEqual(input)
  })
  it.each([null, undefined, {}, "text", 1])("rejects a non-array: %j", (input) => {
    expect(boundedArray(z.string(), 10, "Too many").safeParse(input).success).toBe(false)
  })
  it("retains item validation below the limit", () => {
    const result = boundedArray(z.string(), 10, "Too many").safeParse(["ok", 2])
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0].path).toEqual([1])
  })
  it("rejects combined counts without reading elements or modifying the arrays", () => {
    const positions = new Array(5), linked = new Array(6)
    Object.defineProperty(positions, 0, { get: () => { throw new Error("Child visited") } })
    expect(exceedsArrayBudget({ positions, linked }, ["positions", "linked"], 10)).toBe(true)
    expect(positions.length).toBe(5)
    expect(linked.length).toBe(6)
    expect(exceedsArrayBudget({ positions: new Array(5), linked: new Array(5) }, ["positions", "linked"], 10)).toBe(false)
  })
  it("leaves malformed collections to the schema", () => {
    expect(exceedsArrayBudget(null, ["positions"], 10)).toBe(false)
    expect(exceedsArrayBudget({ positions: "text" }, ["positions"], 10)).toBe(false)
  })
})
