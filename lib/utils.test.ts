import { describe, expect, it } from "vitest"
import { getAssetTypeBadgeStyle } from "./utils"

describe("getAssetTypeBadgeStyle", () => {
  it("returns blue classes for crypto", () => {
    expect(getAssetTypeBadgeStyle("crypto")).toBe(
      "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    )
  })

  it("returns purple classes for stocks", () => {
    expect(getAssetTypeBadgeStyle("stocks")).toBe(
      "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
    )
  })

  it("returns green classes for savings", () => {
    expect(getAssetTypeBadgeStyle("savings")).toBe(
      "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    )
  })

  it("returns orange classes for other", () => {
    expect(getAssetTypeBadgeStyle("other")).toBe(
      "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300"
    )
  })

  it("returns muted classes for null", () => {
    expect(getAssetTypeBadgeStyle(null)).toBe(
      "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
    )
  })

  it("returns muted classes for unknown type", () => {
    expect(getAssetTypeBadgeStyle("unknown")).toBe(
      "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
    )
  })
})
