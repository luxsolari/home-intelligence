import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { NextRequest } from "next/server"
import { GET } from "@/app/api/export/route"
import { toCsv } from "./csv"

const mocks = vi.hoisted(() => ({ profile: vi.fn(), client: vi.fn(), from: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))

// Parse quoted fields independently of the serializer, including embedded newlines.
function parseCsv(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = "", quoted = false
  for (let i = csv.charCodeAt(0) === 0xfeff ? 1 : 0; i < csv.length; i++) {
    const char = csv[i]
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (char === ";" || char === "\n")) {
      row.push(cell); cell = ""
      if (char === "\n") { rows.push(row); row = [] }
    } else cell += char
  }
  expect(quoted).toBe(false)
  row.push(cell); rows.push(row)
  return rows
}

const risky = [
  "=1+1", "+SUM(1;2)", "-1+2", "@SUM(1;2)",
  "\t=1+1", "\r=1+1", "\n=1+1", "\tordinary text",
  "  =1+1", " \t+1", "\u0000-1+2", "\u000b@SUM(1;2)", "\u00a0=1+1", "\ufeff=1+1",
  "＝1+1", "＋1+1", "－1+1", "＠SUM(1;2)",
  '=1+1";=2+2', '=1+1\n";@SUM(1;2)', "-123.45",
]

describe("spreadsheet CSV serialization", () => {
  it.each(risky)("neutralizes risky text %j without losing its content", (value) => {
    expect(parseCsv(toCsv(["text"], [[value]]))).toEqual([["text"], [`'${value}`]])
  })
  it("preserves numeric values, including negative amounts and zero", () => {
    const values = [-1234.56, 0, 0.25, 1200, -0.000001]
    const row = parseCsv(toCsv(["amount"], values.map((value) => [value]))).slice(1).flat()
    expect(row).toEqual(values.map(String))
    expect(row.map(Number)).toEqual(values)
  })
  it("preserves ordinary text, accents, booleans, empty values and CSV boundaries", () => {
    const values = ['Café; "almacén"\nsegunda línea', "user@example.test", "ARS - USD", "'already text", true, false, null, undefined]
    expect(parseCsv(toCsv(["value"], values.map((value) => [value]))).slice(1).flat())
      .toEqual(['Café; "almacén"\nsegunda línea', "user@example.test", "ARS - USD", "'already text", "true", "false", "", ""])
  })
  it("does not add another prefix to already neutralized text", () => {
    expect(parseCsv(toCsv(["value"], [["'=1+1"]]))[1]).toEqual(["'=1+1"])
  })
})

type Row = Record<string, unknown>
let data: Record<string, Row[]>
let failure: { message: string } | null
const selections: { table: string; columns: string }[] = []
const filters: { table: string; column: string; value: unknown }[] = []
const schema = readFileSync(new URL("../supabase/migrations/20260926031155_consolidated_schema.sql", import.meta.url), "utf8")
const accountsTable = schema.match(/CREATE TABLE IF NOT EXISTS "public"\."accounts" \(([\s\S]*?)\n\);/)?.[1]
if (!accountsTable) throw new Error("Accounts schema fixture not found")
const accountColumns = new Set([...accountsTable.matchAll(/^\s+"([^"]+)" /gm)].map((match) => match[1]))

beforeEach(() => {
  vi.clearAllMocks()
  selections.length = 0; filters.length = 0; failure = null
  data = {}
  mocks.profile.mockResolvedValue({ id: "admin-1", role: "admin" })
  mocks.from.mockImplementation((table: string) => {
    const query = {
      select(columns: string) {
        if (table === "accounts") {
          for (const column of columns.split(",").map((value) => value.trim())) {
            expect(accountColumns.has(column), `Unknown accounts column: ${column}`).toBe(true)
          }
        }
        selections.push({ table, columns }); return query
      },
      eq(column: string, value: unknown) { filters.push({ table, column, value }); return query },
      order() { return query },
      then(resolve: (result: { data: Row[]; error: typeof failure }) => unknown) {
        return Promise.resolve({ data: data[table] ?? [], error: failure }).then(resolve)
      },
    }
    return query
  })
  mocks.client.mockResolvedValue({ from: mocks.from })
})

async function exportRows(type: string) {
  const response = await GET(new NextRequest(`http://localhost/api/export?type=${type}`))
  expect(response.status).toBe(200)
  expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8")
  expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="home-intelligence-.+\.csv"$/)
  const bytes = new Uint8Array(await response.arrayBuffer())
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  return parseCsv(new TextDecoder().decode(bytes))
}

describe("export route with isolated synthetic records", () => {
  it.each(risky)("neutralizes transaction text and related names for %j", async (value) => {
    data.transactions = [{
      description: value, notes: value, amount_ars: -123.45, amount_usd_oficial: 0, amount_usd_crypto: 2.5,
      transaction_type: "expense", transaction_date: "2026-10-23", transaction_occurred_at: null,
      categories: [{ name: value }], account: { name: value, type: "bank", currency: "ARS" },
      destination_account: [{ name: value, type: "bank", currency: "USD" }],
      is_balance_deducting: true, is_projected: false,
    }]
    const [headers, row] = await exportRows("transactions")
    const record = Object.fromEntries(headers.map((header, i) => [header, row[i]]))
    expect(row).toHaveLength(18)
    for (const field of ["description", "notes", "category_name", "account_name", "destination_account_name"]) {
      expect(record[field]).toBe(`'${value}`)
    }
    expect([record.amount_ars, record.amount_usd_oficial, record.amount_usd_crypto]).toEqual(["-123.45", "0", "2.5"])
    expect(filters).toContainEqual({ table: "transactions", column: "is_account_opening_balance", value: false })
  })
  it("neutralizes account response text and preserves numeric response cells", async () => {
    data.accounts = [{ name: "=1+1", type: "bank", currency: "ARS", impacts_balance: true, is_active: true,
      initial_balance: -150.25, created_at: "2026-10-23T00:00:00Z" }]
    const [headers, row] = await exportRows("accounts")
    expect(headers[0]).toBe("name")
    expect(row).toEqual(["'=1+1", "bank", "ARS", "true", "true", "-150.25", "0", "2026-10-23T00:00:00Z"])
  })
  it.each([
    ["ARS", -150.25], ["ARS", 0], ["ARS", 2345.67],
    ["USD", -150.25], ["USD", 0], ["USD", 2345.67],
  ] as const)("exports a %s initial balance of %s in its native currency only", async (currency, amount) => {
    data.accounts = [{ name: "Savings", type: "savings", currency, impacts_balance: false, is_active: false,
      initial_balance: amount, created_at: "2026-10-23T00:00:00Z" }]
    const [headers, row] = await exportRows("accounts")
    expect(headers).toEqual(["name", "type", "currency", "impacts_balance", "is_active", "opening_balance_ars", "opening_balance_usd", "created_at"])
    expect(row).toEqual(["Savings", "savings", currency, "false", "false",
      currency === "ARS" ? String(amount) : "0", currency === "USD" ? String(amount) : "0", "2026-10-23T00:00:00Z"])
    expect(selections).toEqual([{ table: "accounts", columns: "name, type, currency, impacts_balance, is_active, initial_balance, created_at" }])
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("accounts")
  })
  it("keeps ARS and USD amounts separate in a mixed account export without conversions", async () => {
    data.accounts = [
      { name: "Pesos", type: "bank", currency: "ARS", initial_balance: 900.5 },
      { name: "Dollars", type: "investment", currency: "USD", initial_balance: 42.25 },
    ]
    const [, ars, usd] = await exportRows("accounts")
    expect(ars.slice(5, 7)).toEqual(["900.5", "0"])
    expect(usd.slice(5, 7)).toEqual(["0", "42.25"])
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("accounts")
  })
  it("neutralizes category text and preserves numeric sort order", async () => {
    data.categories = [{ name: "@SUM(1;2)", type: "expense", color: "=1+1", icon: "+1", sort_order: -2, is_active: true, is_system: false }]
    const [, row] = await exportRows("categories")
    expect(row).toEqual(["'@SUM(1;2)", "expense", "'=1+1", "'+1", "-2", "true", "false"])
  })
  it.each(["transactions", "accounts", "categories"])("keeps an empty %s export valid", async (type) => {
    expect(await exportRows(type)).toHaveLength(1)
  })
  it.each([null, { role: "member" }, { role: "viewer" }])("rejects a non-admin actor before data access: %j", async (profile) => {
    mocks.profile.mockResolvedValue(profile)
    expect((await GET(new NextRequest("http://localhost/api/export"))).status).toBe(403)
    expect(mocks.client).not.toHaveBeenCalled()
  })
  it("returns a query error rather than a misleading CSV download", async () => {
    failure = { message: "Synthetic query failure" }
    const response = await GET(new NextRequest("http://localhost/api/export?type=accounts"))
    expect(response.status).toBe(500)
    expect(response.headers.get("content-disposition")).toBeNull()
  })
})
