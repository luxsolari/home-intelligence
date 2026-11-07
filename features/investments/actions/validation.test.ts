import { beforeEach, describe, expect, it, vi } from "vitest"
import { correctInvestmentHistory, moveAssetBetweenAccounts, swapAsset } from "./movements"
import { createAsset, createDualInvestment, settleDualInvestment, registerAssetExpense, registerAssetIncome } from "./positions"
import { getAssetUnitPriceDirect } from "@/features/investments/read-model"
import { addCryptoToTracked } from "@/features/market/actions"
import { completeSetup } from "@/features/people/auth"
import { INVESTMENT_CATEGORY_IDS, MAX_HISTORY_CORRECTION_ITEMS, type HistoryCorrectionInput } from "@/features/investments/rules"
import type { CompleteSetupInput } from "@/features/people/auth"
import { createInvestmentAccount, registerCashExpense } from "./portfolio"
import { executeInvestmentRequest } from "./adjustments"

const mocks = vi.hoisted(() => ({
  profile: vi.fn(), client: vi.fn(), admin: vi.fn(), rpc: vi.fn(), from: vi.fn(),
  setting: vi.fn(), saveSetting: vi.fn(), createAccount: vi.fn(), permissions: vi.fn(),
  insert: vi.fn(),
}))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile, getProfileById: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.admin }))
vi.mock("@/features/accounts/actions", () => ({ createAccount: mocks.createAccount }))
vi.mock("@/features/market/actions", () => ({ addCryptoToTracked: vi.fn() }))
vi.mock("@/features/transactions/actions", () => ({ deleteTransaction: vi.fn(), updateTransaction: vi.fn() }))
vi.mock("@/features/requests/actions", () => ({ requestDeletion: vi.fn() }))
vi.mock("@/features/investments/read-model", () => ({ getAccountCash: vi.fn(), getAssetUnitPriceDirect: vi.fn() }))
vi.mock("@/features/people/credentials", () => ({
  claimInvite: vi.fn(), finalizeInviteRedemption: vi.fn(), generateInviteCode: vi.fn(),
  hashInviteCode: vi.fn(), releaseInviteClaim: vi.fn(),
}))
vi.mock("@/features/settings/actions", () => ({
  getGlobalSetting: mocks.setting, upsertGlobalSetting: mocks.saveSetting,
  getDataScope: async () => "all", getHouseholdTimezone: async () => "Etc/UTC",
  getMemberPermissions: mocks.permissions,
}))
vi.mock("@/lib/utils", () => ({ logServerError: vi.fn() }))

const uuid = (n: number) => `10000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`
const actor = uuid(1), account = uuid(2), movement = uuid(3), stamp = "2026-10-23T00:00:00Z"
const requestKey = { id: uuid(999), actorId: actor }
type Row = Record<string, unknown>
let tables: Record<string, Row[]>
let dependencies: string[]

function expectReceiptWrite(action: string, input: unknown, command: string, args: unknown, reply: unknown = { success: true }) {
  const intent = { actorId: actor, action, input }
  expect(mocks.rpc.mock.calls).toEqual([
    ["get_investment_request", { p_request_id: requestKey.id, p_intent: intent }],
    ["apply_investment_request", { p_request_id: requestKey.id, p_intent: intent, p_command: command, p_args: args, p_reply: reply }],
  ])
}

function fixture(positionCount = 1, linkedCount = 0): HistoryCorrectionInput {
  const positions = Array.from({ length: positionCount }, (_, i) => ({
    id: uuid(100 + i), expectedUpdatedAt: stamp, quantity: null, costBasisArs: 0, costBasisUsd: 0,
    currentUnitPriceArs: null, currentUnitPriceUsd: null, statedValueArs: null, statedValueUsd: null,
    status: "open" as const,
  }))
  const linkedMovements = Array.from({ length: linkedCount }, (_, i) => ({
    id: uuid(10000 + i), expectedUpdatedAt: stamp, amountArs: 0, amountUsd: 0, quantityDelta: null,
    counterQuantityDelta: null, costBasisRemovedArs: null, costBasisRemovedUsd: null,
    contractExpectedUpdatedAt: null, principalCostBasisArs: null, principalCostBasisUsd: null, confirmed: true,
  }))
  tables.accounts = [{ id: account, type: "investment", created_by: actor }]
  tables.assets = positions.map((p) => ({ ...p, created_by: actor }))
  tables.investment_movements = [
    { id: movement, type: "buy", account_id: account, created_by: actor, asset_id: positions[0]?.id ?? null },
    ...linkedMovements.map((m, i) => ({ id: m.id, account_id: account, created_by: actor,
      asset_id: positions[i % positionCount]?.id ?? null })),
  ]
  dependencies = linkedMovements.map((m) => m.id)
  return { kind: "movement", action: "edit", id: movement, expectedUpdatedAt: stamp,
    confirmedPositions: true, positions, linkedMovements, move: null, contract: null,
    movement: { amountArs: 0, amountUsd: 0, quantityDelta: null, counterQuantityDelta: null,
      costBasisRemovedArs: null, costBasisRemovedUsd: null, categoryId: null, date: "2026-10-23", notes: null } }
}

beforeEach(() => {
  vi.resetAllMocks()
  tables = {}; dependencies = []
  mocks.profile.mockResolvedValue({ id: actor, role: "admin", deleted_at: null })
  mocks.setting.mockResolvedValue("false")
  mocks.saveSetting.mockResolvedValue({ success: true })
  mocks.createAccount.mockResolvedValue({ success: true })
  mocks.permissions.mockResolvedValue({ success: true, data: [
    { resource_type: "transaction", edit_mode: "allow", user_id: null },
    { resource_type: "asset", edit_mode: "allow", user_id: null },
  ] })
  mocks.insert.mockResolvedValue({ error: null })
  mocks.rpc.mockImplementation(async (name: string, args: { p_reply?: unknown }) => {
    if (name === "get_investment_request") return { data: null, error: null }
    if (name === "apply_investment_request") return { data: { result: null, reply: args.p_reply }, error: null }
    if (name === "investment_movement_dependency_ids") return { data: dependencies, error: null }
    if (name === "correct_investment_movement") return { data: null, error: null }
    throw new Error(`Unexpected RPC: ${name}`)
  })
  mocks.from.mockImplementation((table: string) => {
    const filters: ((row: Row) => boolean)[] = []
    const result = () => ({ data: (tables[table] ?? []).filter((row) => filters.every((f) => f(row))), error: null })
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push((r) => r[key] === value); return query },
      in: (key: string, values: unknown[]) => { filters.push((r) => values.includes(r[key])); return query },
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
      insert: mocks.insert,
    }
    return query
  })
  mocks.client.mockResolvedValue({ from: mocks.from, rpc: mocks.rpc,
    auth: { getUser: async () => ({ data: { user: { id: actor } } }) } })
})

describe("correction authorization and early budget", () => {
  it.each([null, { id: actor, role: "viewer" }, { id: actor, role: "admin", deleted_at: stamp }])(
    "rejects unauthorized actors before inspecting the payload: %j", async (profile) => {
      mocks.profile.mockResolvedValue(profile)
      const read = vi.fn(() => { throw new Error("Payload visited") })
      const input = new Proxy({}, { get: read })
      expect((await correctInvestmentHistory(input as HistoryCorrectionInput)).success).toBe(false)
      expect(read).not.toHaveBeenCalled()
      expect(mocks.client).not.toHaveBeenCalled()
      expect(mocks.rpc).not.toHaveBeenCalled()
    },
  )
  it.each([[1001, 0], [0, 1001], [500, 501]])("rejects counts %s/%s whole before child parsing or database access", async (positions, linkedMovements) => {
    const input = { positions: new Array(positions), linkedMovements: new Array(linkedMovements) }
    for (const array of [input.positions, input.linkedMovements]) {
      if (array.length) Object.defineProperty(array, 0, { get: () => { throw new Error("Child visited") } })
    }
    const result = await correctInvestmentHistory(input as unknown as HistoryCorrectionInput)
    expect(result.success).toBe(false)
    expect(result.error).toContain("No se aplicó ningún cambio")
    expect(mocks.client).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
  })
  it("checks resource permissions before parsing correction elements", async () => {
    mocks.profile.mockResolvedValue({ id: actor, role: "member", deleted_at: null })
    // An explicit block, rather than the default request grant.
    mocks.permissions.mockResolvedValue({ success: true, data: [{ resource_type: "transaction", edit_mode: "block", user_id: null }] })
    const input = fixture()
    if (input.kind === "movement") Object.defineProperty(input.positions[0], "quantity", { get: () => { throw new Error("Child visited") } })
    const result = await correctInvestmentHistory(input)
    expect(result.error).toBe("No tenés permiso para corregir este movimiento")
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["investment_movement_dependency_ids"])
    expect(mocks.insert).not.toHaveBeenCalled()
  })
  it.each(["admin", "member"])("passes the entire 1000-item correction to the RPC for %s", async (role) => {
    mocks.profile.mockResolvedValue({ id: actor, role, deleted_at: null })
    const input = fixture(500, 500)
    expect(MAX_HISTORY_CORRECTION_ITEMS).toBe(1000)
    expect(await correctInvestmentHistory(input)).toEqual({ success: true })
    expect(mocks.rpc).toHaveBeenLastCalledWith("correct_investment_movement", { p_movement_id: movement, p_correction: input })
  })
  it("queues the entire correction unchanged for request mode", async () => {
    mocks.profile.mockResolvedValue({ id: actor, role: "member", deleted_at: null })
    mocks.permissions.mockResolvedValue({ success: true, data: [] })
    const input = fixture(2, 2)
    expect(await correctInvestmentHistory(input)).toEqual({ success: true, pending: true })
    expect(mocks.insert.mock.calls[0][0].proposed_data).toEqual(input)
    expect(mocks.rpc.mock.calls.some((call) => call[0] === "correct_investment_movement")).toBe(false)
  })
  it.each(Object.values(INVESTMENT_CATEGORY_IDS))("retains fixed system category ID %s", async (categoryId) => {
    const input = fixture()
    if (input.kind === "movement") input.movement.categoryId = categoryId
    expect(await correctInvestmentHistory(input)).toEqual({ success: true })
    expect(mocks.rpc).toHaveBeenLastCalledWith("correct_investment_movement", { p_movement_id: movement, p_correction: input })
  })
  it.each([null, {}, { kind: "movement", id: "invalid" }])("rejects malformed targets without a context query: %j", async (input) => {
    expect((await correctInvestmentHistory(input as HistoryCorrectionInput)).success).toBe(false)
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("retains element validation and performs no write for malformed in-budget data", async () => {
    const input = fixture()
    if (input.kind === "movement") input.positions[0].costBasisArs = -1
    expect((await correctInvestmentHistory(input)).success).toBe(false)
    expect(mocks.rpc.mock.calls.some((call) => call[0] === "correct_investment_movement")).toBe(false)
    expect(mocks.insert).not.toHaveBeenCalled()
  })
  it("rejects a foreign or missing resource before visiting correction elements", async () => {
    const input = fixture()
    input.id = uuid(99999)
    if (input.kind === "movement") Object.defineProperty(input.positions[0], "quantity", { get: () => { throw new Error("Child visited") } })
    const result = await correctInvestmentHistory(input)
    expect(result.error).toBe("Movimiento no encontrado")
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
  })
  it.each([null, undefined, {}])("retains array type validation: %j", async (positions) => {
    const input = { ...fixture(), positions } as unknown as HistoryCorrectionInput
    expect((await correctInvestmentHistory(input)).success).toBe(false)
    expect(mocks.rpc.mock.calls.some((call) => call[0] === "correct_investment_movement")).toBe(false)
    expect(mocks.insert).not.toHaveBeenCalled()
  })
})

describe("setup early account bound", () => {
  const setup = (accounts: unknown) => ({ householdName: "Synthetic", timezone: "Etc/UTC", accounts }) as CompleteSetupInput
  it("rejects 11 accounts without visiting account fields or writing settings", async () => {
    const account = Object.defineProperty({}, "name", { get: () => { throw new Error("Account visited") } })
    expect((await completeSetup(setup(new Array(11).fill(account)))).error).toContain("Demasiadas cuentas")
    expect(mocks.createAccount).not.toHaveBeenCalled()
    expect(mocks.saveSetting).not.toHaveBeenCalled()
  })
  it("preserves all 10 allowed accounts and their native balances", async () => {
    const accounts = Array.from({ length: 10 }, (_, i) => ({ name: `Account ${i}`, type: "bank", currency: i % 2 ? "USD" : "ARS", initialBalance: -i }))
    expect(await completeSetup(setup(accounts))).toEqual({ success: true })
    expect(mocks.createAccount).toHaveBeenCalledTimes(10)
    for (const [i, [account]] of mocks.createAccount.mock.calls.entries()) {
      expect(account.currency).toBe(accounts[i].currency)
      expect(account.initial_balance).toBe(accounts[i].initialBalance)
    }
  })
  it.each([null, { role: "viewer" }, { role: "member" }, { role: "admin", deleted_at: stamp }])("rejects unauthorized setup before input access: %j", async (profile) => {
    mocks.profile.mockResolvedValue(profile)
    const read = vi.fn(() => { throw new Error("Input visited") })
    const input = new Proxy({}, { get: read })
    expect((await completeSetup(input as CompleteSetupInput)).success).toBe(false)
    expect(read).not.toHaveBeenCalled()
    expect(mocks.setting).not.toHaveBeenCalled()
    expect(mocks.saveSetting).not.toHaveBeenCalled()
  })
})

describe("new purchases preserve existing edit grants", () => {
  it("records unknown existing holdings without invented purchase cash or basis", async () => {
    tables.accounts = [{ id: account, created_by: actor, type: "investment" }]
    const input = { accountId: account, type: "stock" as const, name: "Existing holding", ticker: "EXIST", quantity: 4, costCurrency: "USD" as const, costAmount: 0, costBasisKnown: false, funding: "external" as const, openedAt: "2026-11-03" }
    expect(await createAsset(input, requestKey)).toEqual({ success: true })
    expect(mocks.rpc.mock.calls).toEqual([
      ["get_investment_request", { p_request_id: requestKey.id, p_intent: { actorId: actor, action: "createAsset", input } }],
      ["apply_investment_request", { p_request_id: requestKey.id, p_intent: { actorId: actor, action: "createAsset", input }, p_command: "apply_asset_change", p_args: expect.objectContaining({ p_asset: expect.objectContaining({ quantity: 4, cost_basis_known: false, cost_basis_usd: 0 }), p_movement: null }), p_reply: { success: true } }],
    ])
  })
  it.each(["cash", "external"] as const)("rejects an invented nonzero cost for unknown %s holdings", async (funding) => {
    expect(await createAsset({ accountId: account, type: "stock", name: "Existing holding", quantity: 4, costCurrency: "USD", costAmount: 100, costBasisKnown: false, funding, openedAt: "2026-11-03" }, requestKey)).toMatchObject({ success: false, error: expect.stringContaining("costo desconocido") })
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["get_investment_request"])
  })
  it("does not write an asset after its tracking save fails", async () => {
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    vi.mocked(addCryptoToTracked).mockResolvedValue({ success: false, error: "Tracking write rejected" })
    expect(await createAsset({ accountId: account, name: "Bitcoin", type: "crypto", coinId: "bitcoin", coinSymbol: "BTC",
      quantity: 1, costCurrency: "USD", costAmount: 10, openedAt: "2026-10-23", funding: "external" }, requestKey))
      .toEqual({ success: false, error: "Tracking write rejected" })
    expect(addCryptoToTracked).toHaveBeenCalledWith("bitcoin", "BTC", "BTC")
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["get_investment_request"])
  })
  it.each(["allow", "request", "block"])("handles a matching position with %s edit mode", async (mode) => {
    mocks.profile.mockResolvedValue({ id: actor, role: "member", deleted_at: null })
    mocks.permissions.mockResolvedValue({ success: true, data: [{ resource_type: "asset", edit_mode: mode, user_id: null }] })
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    const existing = { id: uuid(500), account_id: account, type: "crypto", coin_id: "bitcoin", status: "open",
      created_by: actor, quantity: 2, cost_basis_ars: 0, cost_basis_usd: 20, current_unit_price_ars: 15000, current_unit_price_usd: null, position_version: 7 }
    tables.assets = [existing]
    const input = { accountId: account, name: "Bitcoin", type: "crypto" as const, coinId: "bitcoin",
      quantity: 1, costCurrency: "USD" as const, costAmount: 10, openedAt: "2026-10-23", funding: "external" as const }
    expect(await createAsset(input, requestKey)).toEqual({ success: true })
    expectReceiptWrite("createAsset", input, "apply_asset_change", expect.objectContaining({ p_asset: expect.any(Object), p_movement: null }))
    const payload = mocks.rpc.mock.calls[1][1].p_args.p_asset
    if (mode === "allow") {
      expect(payload).toMatchObject({ id: existing.id, expected_position_version: 7, quantity: 3, cost_basis_ars: 0, cost_basis_usd: 30, current_unit_price_ars: null })
    } else {
      expect(payload.id).toBeUndefined()
      expect(payload).toMatchObject({ account_id: account, quantity: 1, cost_basis_ars: 0, cost_basis_usd: 10 })
    }
    expect(existing.quantity).toBe(2)
    expect(existing.cost_basis_usd).toBe(20)
  })
})


describe("reviewed asset movement accounting", () => {
  function prepare() {
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    tables.assets = [{ id: uuid(500), account_id: account, type: "crypto", status: "open", created_by: actor, quantity: 200, cost_basis_ars: 3000, cost_basis_usd: 100, position_version: 11 }]
  }
  it("records the reviewed expense amount and proportional cost removal without fetching another quote", async () => {
    prepare()
    const input = { assetId: uuid(500), quantitySpent: 100, spendCurrency: "USD" as const, spendAmount: 101, categoryId: uuid(600), date: "2026-11-03" }
    expect(await registerAssetExpense(input, requestKey))
      .toMatchObject({ success: true, amount: { currency: "USD", amount: 101 } })
    expect(getAssetUnitPriceDirect).not.toHaveBeenCalled()
    expectReceiptWrite("registerAssetExpense", input, "apply_asset_change", expect.objectContaining({
      p_asset: expect.objectContaining({ expected_position_version: 11, quantity: 100, cost_basis_ars: 1500, cost_basis_usd: 50 }),
      p_movement: expect.objectContaining({ amount_usd: -101, quantity_delta: -100, cost_basis_removed_ars: 1500, cost_basis_removed_usd: 50 }),
    }), { success: true, amount: { currency: "USD", amount: 101 } })
  })
  it("sends complementary cent-rounded basis for a fractional asset expense", async () => {
    prepare()
    tables.assets[0] = { ...tables.assets[0], quantity: 100, cost_basis_ars: 100.01, cost_basis_usd: 100.01 }
    const input = { assetId: uuid(500), quantitySpent: 50, spendCurrency: "USD" as const, spendAmount: 50, categoryId: uuid(600), date: "2026-11-04" }
    expect((await registerAssetExpense(input, requestKey)).success).toBe(true)
    expectReceiptWrite("registerAssetExpense", input, "apply_asset_change", expect.objectContaining({
      p_asset: expect.objectContaining({ cost_basis_ars: 50, cost_basis_usd: 50 }),
      p_movement: expect.objectContaining({ cost_basis_removed_ars: 50.01, cost_basis_removed_usd: 50.01 }),
    }), { success: true, amount: { currency: "USD", amount: 50 } })
  })
  it("credits income units while leaving existing cost basis unchanged", async () => {
    prepare()
    const input = { assetId: uuid(500), quantityReceived: 10, valueCurrency: "USD" as const, valueAmount: 10.1, categoryId: uuid(600), date: "2026-11-03" }
    expect(await registerAssetIncome(input, requestKey))
      .toMatchObject({ success: true, amount: { currency: "USD", amount: 10.1 } })
    expectReceiptWrite("registerAssetIncome", input, "apply_asset_change", expect.objectContaining({ p_asset: expect.any(Object), p_movement: expect.any(Object) }), { success: true, amount: { currency: "USD", amount: 10.1 } })
    const payload = mocks.rpc.mock.calls[1][1].p_args
    expect(payload.p_asset).toMatchObject({ expected_position_version: 11, quantity: 210 })
    expect(payload.p_asset).not.toHaveProperty("cost_basis_ars")
    expect(payload.p_asset).not.toHaveProperty("cost_basis_usd")
    expect(payload.p_movement).toMatchObject({ type: "income", amount_usd: 10.1, quantity_delta: 10 })
    expect(getAssetUnitPriceDirect).not.toHaveBeenCalled()
  })
  it("rejects a partially specified fiat amount instead of silently using a quote", async () => {
    prepare()
    expect((await registerAssetExpense({ assetId: uuid(500), quantitySpent: 1, spendCurrency: "ARS", categoryId: uuid(600), date: "2026-11-03" }, requestKey)).success).toBe(false)
    expect((await registerAssetIncome({ assetId: uuid(500), quantityReceived: 1, valueAmount: 15, categoryId: uuid(600), date: "2026-11-03" }, requestKey)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it("keeps a SQL-shaped response uncertain without retrying the operation", async () => {
    prepare()
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "40001", message: "La posición cambió" } })
    const input = { assetId: uuid(500), quantitySpent: 10, spendCurrency: "USD" as const, spendAmount: 10, categoryId: uuid(600), date: "2026-11-03" }
    const result = await registerAssetExpense(input, requestKey)
    expectReceiptWrite("registerAssetExpense", input, "apply_asset_change", expect.objectContaining({
      p_asset: expect.objectContaining({ expected_position_version: 11, quantity: 190 }),
      p_movement: expect.objectContaining({ amount_usd: -10, quantity_delta: -10 }),
    }), { success: true, amount: { currency: "USD", amount: 10 } })
    expect(result).toEqual({ success: false, uncertain: true, error: "No pudimos confirmar el guardado. Verificá la operación pendiente antes de registrar otra." })
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
  })
})


describe("position identity and guarded target selection", () => {
  it("conserves the source basis across a move and its rounded fee", async () => {
    const destination = uuid(701)
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }, { id: destination, type: "investment", created_by: actor, is_active: true }]
    tables.assets = [
      { id: uuid(700), account_id: account, type: "crypto", name: "Tether", ticker: "USDT", coin_id: "tether", status: "open", created_by: actor, quantity: 100, cost_basis_usd: 92.65, cost_basis_ars: 0, position_version: 4 },
      { id: uuid(702), account_id: destination, type: "crypto", name: "Tether", ticker: "USDT", coin_id: "tether", status: "open", created_by: actor, quantity: 50, cost_basis_usd: 500, cost_basis_ars: 0, position_version: 5 },
    ]
    const input = { fromAssetId: uuid(700), toAccountId: destination, quantity: 10, networkFee: 1, date: "2026-11-04" }
    expect((await moveAssetBetweenAccounts(input, requestKey)).success).toBe(true)
    expectReceiptWrite("moveAssetBetweenAccounts", input, "apply_investment_operation", expect.objectContaining({
      p_operation: expect.objectContaining({ network_fee: 1,
        from: expect.objectContaining({ quantity: 90, cost_basis_usd: 83.38 }),
        to: expect.objectContaining({ quantity: 59, cost_basis_usd: 508.34 }),
      }),
    }))
  })
  it("merges FCI additions by fund name even when both funds have no ticker", async () => {
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    tables.assets = [
      { id: uuid(700), account_id: account, type: "fci", name: "Fund A", ticker: null, status: "open", created_by: actor, quantity: 20, cost_basis_usd: 200, cost_basis_ars: 0, position_version: 4 },
      { id: uuid(701), account_id: account, type: "fci", name: "Fund B", ticker: null, status: "open", created_by: actor, quantity: 30, cost_basis_usd: 300, cost_basis_ars: 0, position_version: 5 },
    ]
    const input = { accountId: account, type: "fci" as const, name: "Fund B", quantity: 10, costCurrency: "USD" as const, costAmount: 100, funding: "external" as const, openedAt: "2026-11-03" }
    expect(await createAsset(input, requestKey)).toEqual({ success: true })
    expectReceiptWrite("createAsset", input, "apply_asset_change", expect.objectContaining({ p_asset: expect.objectContaining({ id: uuid(701), expected_position_version: 5, quantity: 40, cost_basis_usd: 400 }) }))
  })
  it("merges moved FCI units into the matching destination fund and guards both revisions", async () => {
    const destination = uuid(701)
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }, { id: destination, type: "investment", created_by: actor, is_active: true }]
    tables.assets = [
      { id: uuid(700), account_id: account, type: "fci", name: "Fund A", ticker: null, status: "open", created_by: actor, quantity: 20, cost_basis_usd: 200, cost_basis_ars: 0, position_version: 4 },
      { id: uuid(702), account_id: destination, type: "fci", name: "Fund A", ticker: null, status: "open", created_by: actor, quantity: 30, cost_basis_usd: 300, cost_basis_ars: 0, position_version: 5 },
    ]
    const input = { fromAssetId: uuid(700), toAccountId: destination, quantity: 10, networkFee: 0, date: "2026-11-03" }
    expect(await moveAssetBetweenAccounts(input, requestKey)).toEqual({ success: true })
    expectReceiptWrite("moveAssetBetweenAccounts", input, "apply_asset_move", expect.objectContaining({
      p_from: expect.objectContaining({ id: uuid(700), expected_position_version: 4, quantity: 10 }),
      p_to: expect.objectContaining({ id: uuid(702), expected_position_version: 5, quantity: 40, cost_basis_usd: 400 }),
    }))
  })
  it("rejects a swap into the source position before sending any accounting RPC", async () => {
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    tables.assets = [{ id: uuid(700), account_id: account, type: "crypto", name: "Bitcoin", coin_id: "bitcoin", status: "open", created_by: actor, quantity: 20, cost_basis_usd: 200, cost_basis_ars: 0, position_version: 4 }]
    expect(await swapAsset({ fromAssetId: uuid(700), quantityFrom: 10, toType: "crypto", toName: "Bitcoin", toCoinId: "bitcoin", quantityTo: 20, date: "2026-11-03" }, requestKey)).toEqual({ success: false, error: "Elegí un activo de destino distinto al de origen" })
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["get_investment_request"])
  })
})


describe("atomic card fees and credited cashback", () => {
  const source = uuid(900)
  const cardExpense = { assetId: source, quantitySpent: 1, spendCurrency: "USD" as const, spendAmount: 10, categoryId: uuid(901), date: "2026-11-04" }
  const cashback = { accountId: account, coinId: "bitcoin", symbol: "BTC", name: "Bitcoin", quantity: 0.00001, currency: "USD" as const, amount: 1, date: "2026-11-04" }
  beforeEach(() => {
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    tables.assets = [{ id: source, account_id: account, type: "crypto", name: "USDT", coin_id: "tether", ticker: "USDT", status: "open", quantity: 10, cost_basis_ars: 0, cost_basis_usd: 100, created_by: actor, position_version: 7 }]
    vi.mocked(addCryptoToTracked).mockResolvedValue({ success: true })
  })
  it("submits spending, fee, credited BTC and all original revisions to one financial RPC", async () => {
    const input = { ...cardExpense, extras: { fees: [{ mode: "cash" as const, currency: "USD" as const, amount: 2, quantity: 0 }], cashback } }
    const result = await registerAssetExpense(input, requestKey)
    expect(result.success).toBe(true)
    expectReceiptWrite("registerAssetExpense", input, "apply_investment_operation", expect.objectContaining({
      p_operation: expect.objectContaining({ kind: "change", asset: expect.objectContaining({ id: source, quantity: 9, expected_position_version: 7 }) }),
      p_fees: [expect.objectContaining({ mode: "cash", currency: "USD", amount: 2 })],
      p_cashback: expect.objectContaining({ coin_id: "bitcoin", quantity: 0.00001, amount: 1, date: "2026-11-04" }),
      p_positions: [{ id: source, expected_position_version: 7 }],
    }), { success: true, amount: { currency: "USD", amount: 10 } })
    expect(addCryptoToTracked).toHaveBeenCalledWith("bitcoin", "BTC", "Bitcoin")
    expect(getAssetUnitPriceDirect).not.toHaveBeenCalled()
  })
  it("does not silently omit an enabled reward whose crypto has not been selected", async () => {
    expect((await registerAssetExpense({ ...cardExpense, extras: { cashback: { ...cashback, coinId: "" } } }, requestKey)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(addCryptoToTracked).not.toHaveBeenCalled()
  })
  it("does not save the card purchase if tracking the reward fails", async () => {
    vi.mocked(addCryptoToTracked).mockResolvedValue({ success: false, error: "Reward tracking rejected" })
    expect(await registerAssetExpense({ ...cardExpense, extras: { cashback } }, requestKey)).toMatchObject({ success: false, error: "Reward tracking rejected" })
    expect(addCryptoToTracked).toHaveBeenCalledWith("bitcoin", "BTC", "Bitcoin")
    expect(mocks.rpc.mock.calls.map((call) => call[0])).toEqual(["get_investment_request"])
  })
  it("keeps a free commission explicit without creating cashback or reward tracking", async () => {
    const input = { ...cardExpense, extras: { fees: [{ mode: "cash" as const, currency: "USD" as const, amount: 0, quantity: 0,
      terms: { coverage: "free" as const, reported: 0, covered: 0, denomination: "USD", mode: "cash" as const } }] } }
    expect((await registerAssetExpense(input, requestKey)).success).toBe(true)
    expectReceiptWrite("registerAssetExpense", input, "apply_investment_operation", expect.objectContaining({ p_cashback: null, p_fees: [expect.objectContaining({ amount: 0, terms: expect.objectContaining({ coverage: "free" }) })] }), { success: true, amount: { currency: "USD", amount: 10 } })
    expect(addCryptoToTracked).not.toHaveBeenCalled()
  })
  it("rejects a subsidy that does not agree with the actual charge before any financial write", async () => {
    expect((await registerAssetExpense({ ...cardExpense, extras: { fees: [{ mode: "cash", currency: "USD", amount: 1, quantity: 0,
      terms: { coverage: "subsidized", reported: 2, covered: 2, denomination: "USD", mode: "cash" } }] } }, requestKey)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(addCryptoToTracked).not.toHaveBeenCalled()
  })
  it("rejects fee precision that would be silently rounded in storage", async () => {
    expect((await registerAssetExpense({ ...cardExpense, extras: { fees: [{ mode: "cash", currency: "USD", amount: 2.001, quantity: 0 }] } }, requestKey)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})


describe("unsupported dual operation adjustments", () => {
  const fee = { fees: [{ mode: "cash" as const, currency: "USD" as const, amount: 1, quantity: 0 }] }
  const freeFee = { fees: [{ mode: "cash" as const, currency: "USD" as const, amount: 0, quantity: 0, terms: { coverage: "free" as const, reported: 0, covered: 0, denomination: "USD" } }] }
  const opening = { accountId: account, sourceAssetId: uuid(500), direction: "sell_high" as const, principalQuantity: 1, strikePrice: 100, apy: 10, subscribedAt: "2026-11-04", settlementDate: "2026-12-01" }
  const settlement = { dualInvestmentId: uuid(501), exercised: false, settledQuantity: 1, settledAt: "2026-11-04" }
  it.each([fee, freeFee])("rejects supplied opening fees, including explicit fee-free records", async (extras) => {
    expect(await createDualInvestment({ ...opening, extras }, requestKey)).toMatchObject({ success: false, error: expect.stringContaining("no admiten comisiones ni cashback") })
    expect(mocks.client).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(addCryptoToTracked).not.toHaveBeenCalled()
  })
  it("rejects settlement and nested compounding adjustments instead of dropping them", async () => {
    const rejected = { success: false, error: expect.stringContaining("no admiten comisiones ni cashback") }
    expect(await settleDualInvestment({ ...settlement, extras: fee }, requestKey)).toMatchObject(rejected)
    expect(await settleDualInvestment({ ...settlement, autoCompound: { strikePrice: 100, apy: 10, settlementDate: "2026-12-01", extras: fee } }, requestKey)).toMatchObject(rejected)
    expect(mocks.client).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it("rejects credited cashback on dual opening before any preference or financial write", async () => {
    expect(await createDualInvestment({ ...opening, extras: { cashback: { accountId: account, coinId: "bitcoin", symbol: "BTC", name: "Bitcoin", quantity: 0.00001, currency: "USD", amount: 1, date: "2026-11-04" } } }, requestKey)).toMatchObject({ success: false, error: expect.stringContaining("no admiten comisiones ni cashback") })
    expect(mocks.client).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(addCryptoToTracked).not.toHaveBeenCalled()
  })
})

describe("lost-response request recovery", () => {
  const key = { id: uuid(990), actorId: actor }
  const purchase = { accountId: account, type: "crypto" as const, name: "Bitcoin", quantity: 1, costCurrency: "USD" as const, costAmount: 10, funding: "cash" as const, openedAt: "2026-11-04" }
  const cashExpense = { accountId: account, currency: "USD" as const, amount: 10, categoryId: uuid(991), date: "2026-11-04" }
  it("returns a committed purchase before re-reading balances or recalculating quantities", async () => {
    mocks.rpc.mockResolvedValue({ error: null, data: { result: uuid(992), reply: { success: true } } })
    expect(await createAsset(purchase, key)).toEqual({ success: true })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(addCryptoToTracked).not.toHaveBeenCalled()
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("get_investment_request", { p_request_id: key.id, p_intent: { actorId: actor, action: "createAsset", input: purchase } })
  })
  it("returns the same credited amount even if the original position has since closed", async () => {
    const reply = { success: true, amount: { currency: "USD", amount: 10 } }
    mocks.rpc.mockResolvedValue({ error: null, data: { reply } })
    expect(await registerAssetExpense({ assetId: uuid(993), quantitySpent: 1, spendCurrency: "USD", spendAmount: 10, categoryId: uuid(991), date: "2026-11-04" }, key)).toEqual(reply)
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("recognizes a cash retry before an insufficient-balance check", async () => {
    mocks.rpc.mockResolvedValue({ error: null, data: { reply: { success: true } } })
    expect(await registerCashExpense(cashExpense, key)).toEqual({ success: true })
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("returns uncertainty after a coded gateway failure and replays the original account request", async () => {
    const input = { name: "Original", currency: "USD" as const, color: "#123456", notes: null, amountArs: 0, amountUsd: 10, date: "2026-11-04" }
    const intent = { actorId: actor, action: "createInvestmentAccount", input }
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null, status: 200 })
      .mockResolvedValueOnce({ data: null, error: { code: "UPSTREAM_ERROR", message: "gateway failed" }, status: 502 })
      .mockResolvedValueOnce({ data: { reply: { success: true, data: { id: account } } }, error: null, status: 200 })
    expect(await createInvestmentAccount(input, key)).toMatchObject({ success: false, uncertain: true })
    expect(await createInvestmentAccount(input, key)).toEqual({ success: true, data: { id: account } })
    expect(mocks.rpc.mock.calls).toEqual([
      ["get_investment_request", { p_request_id: key.id, p_intent: intent }],
      ["apply_investment_request", { p_request_id: key.id, p_intent: intent, p_command: "create_cartera", p_args: input, p_reply: { success: true } }],
      ["get_investment_request", { p_request_id: key.id, p_intent: intent }],
    ])
  })
  it("does not treat a canceled receipt as a successful financial save", async () => {
    const reply = { success: false, canceled: true, error: "Cancelada" }
    mocks.rpc.mockResolvedValue({ error: null, data: { reply } })
    expect(await createAsset(purchase, key)).toEqual(reply)
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("rejects invalid request identities before any backend call", async () => {
    expect((await createAsset(purchase, { ...key, id: "invalid" })).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it.each(["23514", "42501"])("does not continue after a request mismatch/access error: %s", async (code) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code, message: "Request rejected" } })
    expect(await createAsset(purchase, key)).toMatchObject({ success: false, error: "Request rejected" })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })
  it.each(["returned", "thrown", "empty"])("preserves uncertainty when a database reply is lost: %s", async (mode) => {
    if (mode === "returned") mocks.rpc.mockResolvedValue({ data: null, error: { code: "", message: "fetch failed" } })
    else if (mode === "empty") mocks.rpc.mockResolvedValue({ data: null, error: null })
    else mocks.rpc.mockRejectedValue(new Error("fetch failed"))
    const client = await mocks.client()
    expect(await executeInvestmentRequest(client, { id: key.id, intent: { actorId: actor, action: "createAsset", input: purchase } }, "apply_asset_change", {}))
      .toMatchObject({ error: { code: "HI_UNKNOWN" } })
  })
})
