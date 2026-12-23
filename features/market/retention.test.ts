import { describe, expect, it } from "vitest"
import {
  DEFAULT_MARKET_HISTORY_RETENTION_DAYS,
  normalizeMarketHistoryRetentionDays,
} from "./retention"

describe("market history retention", () => {
  it("defaults invalid and missing values and clamps to the supported range", () => {
    expect(normalizeMarketHistoryRetentionDays(null)).toBe(DEFAULT_MARKET_HISTORY_RETENTION_DAYS)
    expect(normalizeMarketHistoryRetentionDays("not-a-number")).toBe(DEFAULT_MARKET_HISTORY_RETENTION_DAYS)
    expect(normalizeMarketHistoryRetentionDays("1")).toBe(7)
    expect(normalizeMarketHistoryRetentionDays("90")).toBe(90)
    expect(normalizeMarketHistoryRetentionDays("999")).toBe(365)
  })
})
