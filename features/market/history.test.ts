import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  fetchSync: vi.fn(),
  timezone: vi.fn(),
  logError: vi.fn(),
}))

vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.admin }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: mocks.timezone }))
vi.mock("@/lib/utils", () => ({ logServerError: mocks.logError }))
vi.mock("./provider-response", () => ({ fetchSyncResponse: mocks.fetchSync }))

import { syncProviderMarketHistory } from "./history"

type Write = { operation: string; table: string; payload?: unknown; column?: string; value?: unknown }
let writes: Write[]

function client() {
  const query = (table: string) => {
    const filters: Array<[string, unknown]> = []
    const builder = {
      select: () => builder,
      in: (_column: string, values: unknown[]) => { filters.push([_column, values]); return builder },
      eq: (column: string, value: unknown) => { filters.push([column, value]); return builder },
      upsert: (payload: unknown) => {
        writes.push({ operation: "upsert", table, payload })
        return Promise.resolve({ error: null })
      },
      delete: () => ({
        lt: (column: string, value: unknown) => {
          writes.push({ operation: "delete", table, column, value })
          return Promise.resolve({ error: null })
        },
      }),
      then: (resolve: (value: unknown) => unknown) => {
        let data: unknown[] = []
        if (table === "user_settings") {
          data = [{ key: "tracked_cryptos", value: "bitcoin,ethereum" }, { key: "custom_cryptos", value: "[]" }]
        }
        if (table === "assets") data = [{ coin_id: null, ticker: "BTC" }]
        return Promise.resolve({ data, error: null }).then(resolve)
      },
    }
    return builder
  }
  return { from: query }
}

beforeEach(() => {
  writes = []
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-23T12:00:00Z"))
  mocks.admin.mockReturnValue(client())
  mocks.timezone.mockResolvedValue("Etc/UTC")
  mocks.fetchSync.mockImplementation(async (url: string) => {
    if (url.includes("argentinadatos")) {
      return Response.json([
        { fecha: "2026-11-20", venta: 1000 },
        { fecha: "2026-12-22", venta: 1600 },
        { fecha: "2026-12-23", venta: 1610 },
      ])
    }
    if (url.includes("coingecko")) {
      return Response.json({
        prices: [
          [Date.UTC(2026, 10, 1), 40000],
          [Date.UTC(2026, 11, 22), 45000],
          [Date.UTC(2026, 11, 23), 46000],
        ],
      })
    }
    throw new Error("unexpected provider " + url)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe("provider market history sync", () => {
  it("stores bounded daily points and prunes records outside retention", async () => {
    const result = await syncProviderMarketHistory({ retentionDays: 30, coinIds: "bitcoin,ethereum" })
    expect(result).toMatchObject({ success: true, exchangeSeries: 4, cryptoSeries: 2 })
    const upserts = writes.filter((write) => write.operation === "upsert")
    expect(upserts.every((write) => write.table === "market_history_points")).toBe(true)
    const rows = upserts.flatMap((write) => write.payload as Array<Record<string, unknown>>)
    expect(rows).toContainEqual(expect.objectContaining({
      kind: "exchange_rate", series_key: "usd_oficial", point_date: "2026-12-23", value_ars: 1610,
    }))
    expect(rows).toContainEqual(expect.objectContaining({
      kind: "crypto", series_key: "bitcoin", point_date: "2026-12-23", value_usd: 46000,
    }))
    expect(rows.some((row) => row.point_date === "2026-11-20" || row.point_date === "2026-11-01")).toBe(false)
    expect(writes.find((write) => write.operation === "delete")).toEqual({
      operation: "delete", table: "market_history_points", column: "point_date", value: "2026-11-24",
    })
  })

  it("clamps retention and reports an error when no provider returns points", async () => {
    mocks.fetchSync.mockResolvedValue(Response.json([]))
    const result = await syncProviderMarketHistory({ retentionDays: 999 })
    expect(result.success).toBe(false)
    expect(writes.some((write) => write.operation === "upsert")).toBe(false)
    expect(mocks.fetchSync).toHaveBeenCalledWith(expect.stringContaining("days=365"), expect.any(Object))
  })
})
