import { describe, expect, it } from "vitest"
import { loadPeriodBadges } from "./partial-badges"

describe("dashboard period badges", () => {
  it("identifies only exact unredacted transactions, preserving period and currency", async () => {
    const rows = [
      { label: "current", currency: "ars", transaction_id: "t1" },
      { label: "current", currency: "ars", transaction_id: "t1" },
      { label: "previous", currency: "usd_oficial", transaction_id: "t1" },
      { label: "scheduled", currency: "usd_crypto", transaction_id: "t2" },
      { label: "year", currency: "ars", transaction_id: "t1" },
      { label: "current", currency: "ars", transaction_id: null },
      { label: "unknown", currency: "ars", transaction_id: "t3" },
    ]
    const calls: unknown[] = []
    const result = await loadPeriodBadges(async args => { calls.push(args); return {data: rows, error: null} }, true)
    expect(calls).toEqual([{p_year: null, p_month: null, p_mine: true}])
    expect(result).toEqual({success: true, badges: {t1: ["Período actual · ARS", "Período anterior · USD Oficial", "Año actual · ARS"], t2: ["Programado del período actual · USD Cripto"]}})
  })
  it("distinguishes empty diagnostics from unavailable diagnostics", async () => {
    expect(await loadPeriodBadges(async () => ({data: [], error: null}), false)).toEqual({success: true, badges: {}})
    expect(await loadPeriodBadges(async () => ({data: null, error: new Error()}), false)).toEqual({success: false})
    expect(await loadPeriodBadges(async () => { throw new Error() }, false)).toEqual({success: false})
    expect(await loadPeriodBadges(async () => ({data: [{}], error: null}), false)).toEqual({success: false})
  })
})
