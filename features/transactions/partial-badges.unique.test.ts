import { describe, expect, it } from "vitest"

async function helper() {
  return import("./partial-badges").catch(() => null)
}

describe("current dashboard partial badges", () => {
  it("only attributes explicitly identified current transaction causes, deduplicated by currency", async () => {
    const badgesHelper = await helper()
    expect(badgesHelper?.partialBadgesByTransaction).toBeTypeOf("function")
    const rows = [
      { label: "current", currency: "ars", kind: "transaction", transaction_id: "t1" },
      { label: "current", currency: "ars", kind: "transaction", transaction_id: "t1" },
      { label: "current", currency: "usd_crypto", kind: "transaction", transaction_id: "t1" },
      { label: "carry", currency: "usd_oficial", kind: "transaction", transaction_id: "t1" },
      { label: "current", currency: "usd_oficial", kind: "account_reference", transaction_id: null },
    ]
    expect(badgesHelper!.partialBadgesByTransaction(rows)).toEqual({ t1: ["ARS", "USD Cripto"] })
  })
  it("uses current dashboard scope and distinguishes RPC failure from an empty result", async () => {
    const { loadPartialBadges } = (await helper())!
    const args: unknown[] = []
    expect(await loadPartialBadges(async (value) => { args.push(value); return { data: [], error: null } }, true)).toEqual({ success: true, badges: {} })
    expect(args).toEqual([{ p_year: null, p_month: null, p_mine: true }])
    expect(await loadPartialBadges(async () => ({ data: null, error: new Error("failed") }), false)).toEqual({ success: false })
    expect(await loadPartialBadges(async () => { throw new Error("offline") }, false)).toEqual({ success: false })
    expect(await loadPartialBadges(async () => ({ data: null, error: null }), false)).toEqual({ success: false })
  })
})
