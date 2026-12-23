import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { updateExchangeRate } from "./actions"
import { syncCryptoPricesFromAPI, syncExchangeRatesFromAPI, syncFciPricesFromAPI, syncMarketPricesFromAPI } from "./sync"
import { snapshotInvestmentValuations } from "@/features/investments/snapshots"
import { deriveHouseholdInvestmentData, deriveInvestmentData } from "@/features/investments/read-model"
import { POST } from "@/app/api/sync/all-prices/route"

const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  adminClient: vi.fn(),
  sessionClient: vi.fn(),
  scope: vi.fn(),
  rpc: vi.fn(),
  history: vi.fn(),
}))

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.adminClient }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.sessionClient }))
vi.mock("@/features/settings/actions", () => ({
  getHouseholdTimezone: vi.fn(async () => "Etc/UTC"),
  getSettingsMap: vi.fn(async () => ({})),
  upsertSetting: vi.fn(),
  getDataScope: mocks.scope,
}))
vi.mock("@/features/investments/access", () => ({
  getErrorMessage: (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback,
}))
vi.mock("@/features/market/history", () => ({ syncProviderMarketHistory: mocks.history }))
vi.mock("@/lib/utils", () => ({ logServerError: vi.fn() }))

type Row = Record<string, unknown>
type ClientKind = "session" | "admin"
type QueryResult = { data: Row[]; error: null }
const writes: { client: ClientKind; table: string; operation: string; payload: unknown }[] = []
const reads: { client: ClientKind; table: string }[] = []
let tables: Record<string, Row[]>

class Query implements PromiseLike<QueryResult> {
  private filters: ((row: Row) => boolean)[] = []
  private operation: { name: string; payload: unknown } | null = null

  constructor(private client: ClientKind, private table: string) {}
  select() { return this }
  order() { return this }
  or() { return this }
  eq(column: string, value: unknown) { this.filters.push((row) => row[column] === value); return this }
  in(column: string, values: unknown[]) { this.filters.push((row) => values.includes(row[column])); return this }
  not(column: string) { this.filters.push((row) => row[column] != null); return this }
  insert(payload: unknown) { this.operation = { name: "insert", payload }; return this }
  update(payload: unknown) { this.operation = { name: "update", payload }; return this }
  upsert(payload: unknown) { this.operation = { name: "upsert", payload }; return this }

  private result(): QueryResult {
    if (this.operation) {
      writes.push({ client: this.client, table: this.table, operation: this.operation.name, payload: this.operation.payload })
      return { data: [], error: null }
    }
    reads.push({ client: this.client, table: this.table })
    return { data: (tables[this.table] ?? []).filter((row) => this.filters.every((filter) => filter(row))), error: null }
  }

  async maybeSingle() {
    const result = this.result()
    return { data: result.data[0] ?? null, error: result.error }
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.result()).then(onfulfilled, onrejected)
  }
}

function client(kind: ClientKind) {
  return { from: (table: string) => new Query(kind, table), rpc: (name: string, args: { p_mine?: boolean; p_token?: unknown; p_rows?: unknown } = {}) => {
    if (name === "investment_valuation_token") return Promise.resolve({ data: { revision: "1", date: "2026-11-07" }, error: null })
    if (name === "write_investment_valuation_snapshots") {
      expect(args.p_token).toEqual({ revision: "1", date: "2026-11-07" })
      writes.push({ client: kind, table: "investment_valuation_snapshots", operation: name, payload: args.p_rows })
      return Promise.resolve({ data: null, error: null })
    }
    if (name !== "investment_read_snapshot") return mocks.rpc(name, args)
    reads.push({ client: kind, table: name })
    const accounts = tables.accounts.filter((account) => !args.p_mine || account.created_by === "admin")
    const totals = accounts.map((account) => ({ account_id: account.id, cash_ars: 0, cash_usd: 0, cash_ars_partial: false, cash_usd_partial: false, future_event_review: false, realized_proceeds_ars: 0, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0, unknown_realized_count: 0 }))
    return Promise.resolve({ data: { accounts, totals, assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [], exchange_rates: tables.exchange_rates }, error: null })
  } }
}

function request(body: unknown = { force: true }) {
  return new Request("http://localhost/api/sync/all-prices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

const jobs = [
  { name: "exchange-rate sync", run: () => syncExchangeRatesFromAPI() },
  { name: "market-price sync", run: () => syncMarketPricesFromAPI() },
  { name: "fund-price sync", run: () => syncFciPricesFromAPI() },
  { name: "crypto-price sync", run: () => syncCryptoPricesFromAPI() },
  { name: "valuation snapshot", run: () => snapshotInvestmentValuations() },
  { name: "manual exchange-rate write", run: () => updateExchangeRate("usd_oficial", 1000, 1200) },
]
const deniedActors = [
  { name: "anonymous", profile: null, status: 401 },
  { name: "member", profile: { id: "member", role: "member", deleted_at: null }, status: 403 },
  { name: "viewer", profile: { id: "viewer", role: "viewer", deleted_at: null }, status: 403 },
  { name: "deactivated admin", profile: { id: "admin", role: "admin", deleted_at: "2026-10-01" }, status: 401 },
]

beforeEach(() => {
  vi.clearAllMocks()
  writes.length = 0
  reads.length = 0
  mocks.profile.mockResolvedValue({ id: "admin", role: "admin", deleted_at: null })
  mocks.adminClient.mockReturnValue(client("admin"))
  mocks.sessionClient.mockResolvedValue(client("session"))
  mocks.scope.mockResolvedValue("mine")
  mocks.rpc.mockImplementation(async (name: string) => ({
    data: name === "try_start_price_sync" ? { acquired: true } : true, error: null,
  }))
  mocks.history.mockResolvedValue({ success: true, skipped: true, points: 0 })
  tables = {
    accounts: [
      { id: "own", type: "investment", name: "Own portfolio", created_by: "admin" },
      { id: "other", type: "investment", name: "Other portfolio", created_by: "member" },
    ],
    exchange_rates: [
      { rate_type: "usd_oficial", buy_rate: 1000, sell_rate: 1200 },
      { rate_type: "usd_crypto", buy_rate: 1100, sell_rate: 1500 },
    ],
    settings: [
      { id: "interval", key: "rates_refresh_interval", value: "5" },
      { id: "history", key: "last_market_history_sync", value: new Date().toISOString() },
      ...["exchange_rates", "crypto_prices", "market_prices", "fci_prices"].map((key) => ({
        id: key, key: `last_${key}_sync`, value: new Date().toISOString(),
      })),
    ],
  }
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    if (input.startsWith("https://dolarapi.com/")) {
      return Response.json([{ casa: "oficial", compra: 1000, venta: 1200 }])
    }
    if (input.startsWith("https://api.coingecko.com/")) {
      return Response.json({ bitcoin: { usd: 50000, ars: 50000000 } })
    }
    throw new Error("Unexpected synthetic upstream")
  }))
})

afterEach(() => vi.unstubAllGlobals())

it("syncs personal watchlists and held crypto with their canonical identities", async () => {
  tables.user_settings = [
    { key: "tracked_cryptos", value: "new-coin,tether" },
    { key: "custom_cryptos", value: JSON.stringify([{ id: "new-coin", symbol: "NEW", name: "New Coin" }]) },
  ]
  tables.assets = [{ type: "crypto", status: "open", coin_id: "held-coin", ticker: "HELD" }]
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ "new-coin": { usd: 2, ars: 3000 } })))
  expect(await syncCryptoPricesFromAPI("bitcoin")).toMatchObject({ success: true })
  const requested = new URL(String(vi.mocked(fetch).mock.calls[0][0])).searchParams.get("ids")!.split(",")
  expect(requested).toEqual(["bitcoin", "new-coin", "tether", "held-coin"])
  expect(writes.find((write) => write.table === "crypto_prices")?.payload)
    .toEqual([expect.objectContaining({ coin_id: "new-coin", symbol: "NEW", name: "New Coin", price_usd: 2 })])
})

describe.each(jobs)("$name authorization", ({ run }) => {
  it.each(deniedActors)("rejects $name before clients, reads, writes or upstream calls", async ({ profile }) => {
    mocks.profile.mockResolvedValue(profile)
    expect(await run()).toMatchObject({ success: false })
    expect(mocks.adminClient).not.toHaveBeenCalled()
    expect(mocks.sessionClient).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    expect(reads).toEqual([])
    expect(writes).toEqual([])
  })
})

describe("household valuation read authorization", () => {
  it.each(deniedActors)("rejects $name without creating a privileged client", async ({ profile }) => {
    mocks.profile.mockResolvedValue(profile)
    expect(await deriveHouseholdInvestmentData()).toHaveProperty("error")
    expect(mocks.adminClient).not.toHaveBeenCalled()
    expect(mocks.sessionClient).not.toHaveBeenCalled()
    expect(reads).toEqual([])
  })

  it("preserves session RLS and mine scope on ordinary investment reads", async () => {
    const result = await deriveInvestmentData()
    if ("error" in result) throw new Error(result.error)
    expect(result.accounts.map((account) => account.id)).toEqual(["own"])
    expect(mocks.adminClient).not.toHaveBeenCalled()
    expect(reads.every((read) => read.client === "session")).toBe(true)
  })

  it("snapshots all portfolios only after admin authorization, regardless of mine scope", async () => {
    expect(await snapshotInvestmentValuations()).toEqual({ success: true })
    const snapshot = writes.find((write) => write.table === "investment_valuation_snapshots")
    expect(snapshot?.client).toBe("admin")
    expect(snapshot?.payload).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: "own" }),
      expect.objectContaining({ account_id: "other" }),
    ]))
    expect(mocks.scope).not.toHaveBeenCalled()
    expect(reads.every((read) => read.client === "admin")).toBe(true)
  })
})

describe("HTTP sync authorization", () => {
  it.each(deniedActors)("rejects $name despite forged privilege fields", async ({ profile, status }) => {
    mocks.profile.mockResolvedValue(profile)
    const response = await POST(request({ force: true, useAdmin: true, role: "admin" }))
    expect(response.status).toBe(status)
    expect(await response.json()).toMatchObject({ success: false })
    expect(mocks.adminClient).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    expect(writes).toEqual([])
  })

  it("keeps the cooldown for authorized automatic synchronization", async () => {
    const response = await POST(request({ force: false }))
    expect(await response.json()).toMatchObject({ success: false, error: "Too soon to sync prices" })
    expect(fetch).not.toHaveBeenCalled()
    expect(writes).toEqual([])
  })

  it("denies demo sync before privileged clients or upstream calls", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true")
    try {
      expect((await POST(request())).status).toBe(403)
      expect(mocks.adminClient).not.toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
    } finally { vi.unstubAllEnvs() }
  })

  it.each([
    { body: "x".repeat(1025), status: 413 }, { body: "{", status: 400 },
    { body: JSON.stringify({ force: "true" }), status: 400 },
  ])("bounds and validates sync requests before backend access ($status)", async ({ body, status }) => {
    const response = await POST(new Request("http://localhost/api/sync/all-prices", { method: "POST", body }))
    expect(response.status).toBe(status)
    expect(mocks.adminClient).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("allows admin manual sync through the guarded server-only workers", async () => {
    const response = await POST(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true, valuationSnapshot: "ok" })
    expect(writes.map((write) => write.table)).toEqual(expect.arrayContaining([
      "exchange_rates", "crypto_prices", "settings", "investment_valuation_snapshots",
    ]))
    expect(writes.every((write) => write.client === "admin")).toBe(true)
    expect(mocks.rpc).toHaveBeenLastCalledWith("finish_price_sync", { p_token: expect.any(String) })
  })

  it("records successful provider history sync without changing core price status", async () => {
    mocks.history.mockResolvedValue({ success: true, points: 12, exchangeSeries: 4, cryptoSeries: 2 })
    const response = await POST(request({ force: true }))
    const payload = await response.json()
    expect(response.status).toBe(200)
    expect(payload).toMatchObject({
      success: true,
      marketHistory: { success: true, points: 12, exchangeSeries: 4, cryptoSeries: 2 },
    })
    expect(mocks.history).toHaveBeenCalledWith({ retentionDays: 90, coinIds: undefined })
    const settingsWrite = writes.find((write) => write.table === "settings")
    expect(settingsWrite?.payload).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "last_market_history_sync" }),
    ]))
  })

  it("keeps core sync successful when best-effort provider history fails", async () => {
    mocks.history.mockResolvedValue({ success: false, error: "history unavailable" })
    const response = await POST(request({ force: true }))
    const payload = await response.json()
    expect(response.status).toBe(200)
    expect(payload).toMatchObject({ success: true, marketHistory: { success: false, error: "history unavailable" } })
    const settingsWrite = writes.find((write) => write.table === "settings")
    expect(settingsWrite?.payload).toEqual(expect.not.arrayContaining([
      expect.objectContaining({ key: "last_market_history_sync" }),
    ]))
  })

  it.each([
    { reason: "busy", status: 409 }, { reason: "cooldown", status: 429 },
  ])("force cannot bypass $reason", async ({ reason, status }) => {
    mocks.rpc.mockResolvedValue({ data: { acquired: false, reason, retry_after: 60 }, error: null })
    const response = await POST(request({ force: true }))
    expect(response.status).toBe(status)
    expect(response.headers.get("Retry-After")).toBe("60")
    expect(fetch).not.toHaveBeenCalled()
    expect(writes).toEqual([])
    expect(mocks.rpc).toHaveBeenCalledOnce()
  })

  it("fails closed when the sync-control migration is unavailable", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "missing function" } })
    expect((await POST(request())).status).toBe(503)
    expect(fetch).not.toHaveBeenCalled()
    expect(writes).toEqual([])
  })

  it("reports a lock-release failure without exposing backend errors or undoing completed work", async () => {
    const logger = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      mocks.rpc.mockImplementation(async (name: string) => name === "try_start_price_sync"
        ? { data: { acquired: true }, error: null }
        : { data: null, error: { message: "synthetic-private-backend-detail" } })
      const response = await POST(request())
      expect((await response.json()).success).toBe(true)
      expect(logger).toHaveBeenCalledWith(expect.stringContaining('"event":"sync_release_failed"'))
      expect(JSON.stringify(logger.mock.calls)).not.toContain("synthetic-private-backend-detail")
    } finally { logger.mockRestore() }
  })

  it("releases the mutex after a post-acquisition failure without exposing backend details", async () => {
    const logger = vi.spyOn(console, "error").mockImplementation(() => {})
    let acquired = false
    try {
      mocks.rpc.mockImplementation(async (name: string) => {
        if (name === "try_start_price_sync") acquired = true
        return { data: name === "try_start_price_sync" ? { acquired: true } : true, error: null }
      })
      mocks.adminClient.mockImplementation(() => ({ rpc: mocks.rpc, from: (table: string) => {
        if (acquired && table === "settings") throw new Error("synthetic-private-detail")
        return new Query("admin", table)
      } }))
      const response = await POST(request())
      expect(response.status).toBe(500)
      expect(JSON.stringify(await response.json())).not.toContain("synthetic-private-detail")
      expect(mocks.rpc).toHaveBeenLastCalledWith("finish_price_sync", { p_token: expect.any(String) })
      expect(writes).toEqual([])
    } finally { logger.mockRestore() }
  })

  it("keeps authorized manual exchange-rate writes on the RLS client", async () => {
    expect(await updateExchangeRate("usd_oficial", 1000, 1200)).toEqual({ success: true })
    expect(mocks.adminClient).not.toHaveBeenCalled()
    expect(writes).toEqual([expect.objectContaining({ client: "session", table: "exchange_rates" })])
  })
})
