import { beforeEach, describe, expect, it, vi } from "vitest"
import { correctInvestmentHistory } from "./movements"
import { createAsset } from "./positions"
import { completeSetup } from "@/features/people/auth"
import { INVESTMENT_CATEGORY_IDS, MAX_HISTORY_CORRECTION_ITEMS, type HistoryCorrectionInput } from "@/features/investments/rules"
import type { CompleteSetupInput } from "@/features/people/auth"

const mocks = vi.hoisted(() => ({
  profile: vi.fn(), client: vi.fn(), admin: vi.fn(), rpc: vi.fn(), from: vi.fn(),
  setting: vi.fn(), saveSetting: vi.fn(), createAccount: vi.fn(), permissions: vi.fn(),
  insert: vi.fn(),
}))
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
type Row = Record<string, unknown>
let tables: Record<string, Row[]>
let dependencies: string[]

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
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "investment_movement_dependency_ids" ? dependencies : null, error: null }))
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
  it.each(["allow", "request", "block"])("handles a matching position with %s edit mode", async (mode) => {
    mocks.profile.mockResolvedValue({ id: actor, role: "member", deleted_at: null })
    mocks.permissions.mockResolvedValue({ success: true, data: [{ resource_type: "asset", edit_mode: mode, user_id: null }] })
    tables.accounts = [{ id: account, type: "investment", created_by: actor, is_active: true }]
    const existing = { id: uuid(500), account_id: account, type: "crypto", coin_id: "bitcoin", status: "open",
      created_by: actor, quantity: 2, cost_basis_ars: 0, cost_basis_usd: 20 }
    tables.assets = [existing]
    expect(await createAsset({ accountId: account, name: "Bitcoin", type: "crypto", coinId: "bitcoin",
      quantity: 1, costCurrency: "USD", costAmount: 10, openedAt: "2026-10-23", funding: "external" })).toEqual({ success: true })
    const call = mocks.rpc.mock.calls.find((call) => call[0] === "apply_asset_change")!
    const payload = call[1].p_asset
    if (mode === "allow") {
      expect(payload).toMatchObject({ id: existing.id, quantity: 3, cost_basis_ars: 0, cost_basis_usd: 30 })
    } else {
      expect(payload.id).toBeUndefined()
      expect(payload).toMatchObject({ account_id: account, quantity: 1, cost_basis_ars: 0, cost_basis_usd: 10 })
    }
    expect(existing.quantity).toBe(2)
    expect(existing.cost_basis_usd).toBe(20)
  })
})
