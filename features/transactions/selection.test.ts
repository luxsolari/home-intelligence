import { describe, expect, it } from "vitest"
import { visibleSelection } from "./selection"

describe("visible transaction selection", () => {
  it("removes IDs from previous pages or no longer selectable rows", () => {
    expect([...visibleSelection(new Set(["old", "visible", "locked"]), new Set(["visible", "other"]))]).toEqual(["visible"])
  })

  it("returns no targets when none of the selection is visible", () => {
    expect(visibleSelection(new Set(["old"]), new Set(["new"])).size).toBe(0)
  })
})
