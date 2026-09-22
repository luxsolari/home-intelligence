/**
 * seed-demo.mjs
 *
 * Fills a LOCAL Supabase stack with a fabricated household so the app can be
 * demoed and screenshotted without touching anyone's real finances.
 *
 * ── Safety ───────────────────────────────────────────────────────────────────
 * This script writes with the service-role key and bypasses RLS, so it refuses
 * to run against anything that is not a local stack: NEXT_PUBLIC_SUPABASE_URL
 * must resolve to localhost or 127.0.0.1. There is no flag to override that.
 * It also refuses to run against a database that already has profiles, unless
 * you pass --reset, so a local instance you are actually working in is safe.
 *
 * ── Usage ────────────────────────────────────────────────────────────────────
 *   supabase start && supabase db reset     # fresh schema
 *   pnpm seed:demo                          # fill it
 *   pnpm seed:demo --reset                  # wipe demo data first, then fill
 *   pnpm seed:demo --demo                   # also create the public demo account
 *   pnpm seed:demo --demo --remote          # a hosted demo project, which must be empty
 *
 * Reads credentials from the environment, falling back to .env.local. Afterwards,
 * sign in as any of:
 *
 *   ana@ejemplo.com     admin    — sees everything, manages users and invites
 *   bruno@ejemplo.com   member   — own records, requests deletions
 *   clara@ejemplo.com   viewer   — read-only
 *
 * On a local stack all three share DEMO_PASSWORD, which is convenience: that
 * data never leaves the machine and the README publishes the password.
 *
 * Under --demo, bruno and clara keep it and become the accounts published on the
 * public demo; ana does not. There used to be a fourth, demo@ejemplo.com, a
 * viewer that owned nothing — necessary while the reset worked by deleting rows
 * the published account had created, since publishing a persona that authors
 * seeded data would have emptied the demo. supabase/demo/04-baseline-reset.sql
 * restores a captured baseline instead, so that constraint is gone and the demo
 * can publish a real member. It is not created any more.
 *
 * ana stays private under --demo, on a password that is generated, used once and
 * never printed. Not because a restore could not undo her deletions — it can —
 * but because an admin can change household `settings`, which the baseline does
 * not cover, and can mint an invite, and a code redeemed inside the hour creates
 * an auth.users row the reset reports rather than removes.
 *
 * --demo also seeds member_permissions: own records `allow`, anything belonging
 * to someone else `request`, categories `block`. That is what makes bruno useful
 * without letting a visitor touch ana's records or the shared taxonomy.
 *
 * ── Dates ────────────────────────────────────────────────────────────────────
 * Per docs/14-date-handling-contract.md, date-only values are built as
 * YYYY-MM-DD strings with integer arithmetic. Nothing here parses a date-only
 * string with new Date(). "Today" is resolved in the household's timezone via
 * Intl, not via the host's local clock.
 */

import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import crypto from "node:crypto"
import { createClient } from "@supabase/supabase-js"

const DEMO_PASSWORD = "demo-1234"

/**
 * A password nobody holds. Used for the household accounts when seeding a
 * public demo: they are privileged (admin and member) and the reset job does
 * not undo what they do, so the published password must not open them. Nothing
 * needs to log in as them afterwards — re-run the seed to get a fresh household.
 */
function unguessablePassword() {
  return crypto.randomUUID() + crypto.randomUUID()
}
const TIMEZONE = "America/Argentina/Buenos_Aires"
const HOUSEHOLD = "Casa Ejemplo"
export const MONTHS_OF_HISTORY = 12

// ─── Environment ─────────────────────────────────────────────────────────────

/**
 * Real environment variables win over `.env.local`, so a one-off run against a
 * hosted demo project does not need the file edited — and cannot silently use
 * the wrong project because the file said otherwise. `.env.local` is only
 * required when the environment does not already carry both values.
 */
function readConfig() {
  const fromEnv = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  }
  if (fromEnv.NEXT_PUBLIC_SUPABASE_URL && fromEnv.SUPABASE_SECRET_KEY) return fromEnv

  const file = path.join(process.cwd(), ".env.local")
  if (!fs.existsSync(file)) {
    fail(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, or create .env.local.\n" +
        "Both must be on the same line as the command:\n" +
        "  NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SECRET_KEY=… pnpm seed:demo --demo --remote",
    )
  }
  const fromFile = {}
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!match) continue
    fromFile[match[1]] = match[2].replace(/^["']|["']$/g, "")
  }
  return {
    NEXT_PUBLIC_SUPABASE_URL: fromEnv.NEXT_PUBLIC_SUPABASE_URL || fromFile.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY: fromEnv.SUPABASE_SECRET_KEY || fromFile.SUPABASE_SECRET_KEY,
  }
}

function isLocal(url) {
  let host
  try {
    host = new URL(url).hostname
  } catch {
    fail(`NEXT_PUBLIC_SUPABASE_URL is not a URL: ${url}`)
  }
  return host === "localhost" || host === "127.0.0.1" || host === "::1"
}

/**
 * The public demo lives on a hosted project, so "localhost only" cannot be
 * absolute — but the escape hatch is narrow rather than a way to switch the
 * guard off. A remote target must be named explicitly with --remote, and must
 * be empty of real profiles; --reset, which exists to overwrite, is refused
 * outright. So the one thing this must never do — write over a household that
 * already has accounts in it — stays impossible regardless of flags.
 */
function assertTargetAllowed(url, { remote, reset }) {
  if (isLocal(url)) return
  if (!remote) {
    fail(
      `Refusing to seed ${new URL(url).hostname}.\n` +
        "This script bypasses RLS. Pass --remote to target a hosted project,\n" +
        "which is only permitted when that project has no accounts yet.",
    )
  }
  if (reset) {
    fail("--reset is refused against a remote project. It exists to overwrite, which is the one thing this guard is for.")
  }
}

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

// ─── Dates (contract-safe: integer arithmetic, no date-only parsing) ─────────

export function todayIn(timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const value = (type) => Number(parts.find((part) => part.type === type).value)
  return { year: value("year"), month: value("month"), day: value("day") }
}

export function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export function daysInMonth(year, month) {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
}

export function ymd(year, month, day) {
  const clamped = Math.min(day, daysInMonth(year, month))
  return `${year}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`
}

/** Argentina has had no DST since 2009, so a fixed -03:00 offset is exact. */
export function isoAt(dateOnly, hour, minute) {
  return `${dateOnly}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00-03:00`
}

// ─── Deterministic randomness ────────────────────────────────────────────────

function mulberry32(seed) {
  return function next() {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = mulberry32(0x5eed)
const jitter = (base, spread) => Math.round(base * (1 + (random() - 0.5) * spread))
const pick = (list) => list[Math.floor(random() * list.length)]
const round2 = (value) => Math.round(value * 100) / 100

// ─── Fabricated household ────────────────────────────────────────────────────

export /** The published demo account. Kept out of USERS so it authors nothing. */

const USERS = [
  { key: "admin", email: "ana@ejemplo.com", name: "Ana Duarte", role: "admin" },
  { key: "member", email: "bruno@ejemplo.com", name: "Bruno Ferrari", role: "member" },
  { key: "viewer", email: "clara@ejemplo.com", name: "Clara Medina", role: "viewer" },
]

export const ACCOUNTS = [
  { key: "efectivo", name: "Efectivo", type: "cash", currency: "ARS", initial_balance: 120000, color: "#22c55e", icon: "wallet" },
  { key: "sueldo", name: "Cuenta Sueldo", type: "bank", currency: "ARS", initial_balance: 850000, color: "#3b82f6", icon: "landmark" },
  { key: "mp", name: "Mercado Pago", type: "digital_wallet", currency: "ARS", initial_balance: 210000, color: "#06b6d4", icon: "smartphone" },
  { key: "visa", name: "Visa Santander", type: "credit_card", currency: "ARS", initial_balance: 0, color: "#ec4899", icon: "credit-card", impacts_balance: false },
  { key: "ahorro", name: "Ahorro en dólares", type: "savings", currency: "USD", initial_balance: 3200, color: "#f59e0b", icon: "piggy-bank" },
  { key: "cartera", name: "Cartera IOL", type: "investment", currency: "ARS", initial_balance: 0, color: "#8b5cf6", icon: "trending-up" },
]

/** Monthly shape of the household. Amounts are "current month" ARS; older
 *  months are deflated below so the annual charts show a real trend. */
const MONTHLY_EXPENSES = [
  { category: "Vivienda", description: "Alquiler", amount: 520000, day: 3, account: "sueldo", spread: 0 },
  { category: "Vivienda", description: "Expensas", amount: 98000, day: 8, account: "sueldo", spread: 0.08 },
  { category: "Luz", description: "Edenor", amount: 42000, day: 12, account: "mp", spread: 0.3 },
  { category: "Gas", description: "Metrogas", amount: 28000, day: 14, account: "mp", spread: 0.45 },
  { category: "Agua", description: "AySA", amount: 16500, day: 14, account: "mp", spread: 0.1 },
  { category: "Internet y Telefonía", description: "Fibertel + celulares", amount: 63000, day: 10, account: "visa", spread: 0.05 },
  { category: "Impuestos y Tasas", description: "ABL", amount: 21000, day: 16, account: "mp", spread: 0.05 },
]

const GROCERY_RUNS = 4
const OUTINGS = 3

const OCCASIONAL = [
  { category: "Salud y Farmacia", descriptions: ["Farmacia", "Consulta médica", "Estudios"], amount: 45000, spread: 0.5, chance: 0.7, account: "visa" },
  { category: "Ropa y Accesorios", descriptions: ["Zapatillas", "Campera", "Ropa de trabajo"], amount: 95000, spread: 0.6, chance: 0.35, account: "visa" },
  { category: "Gastos del Hogar", descriptions: ["Ferretería", "Bazar", "Arreglo eléctrico"], amount: 58000, spread: 0.7, chance: 0.4, account: "efectivo" },
  { category: "Transporte", descriptions: ["Service del auto", "Cubiertas", "Patente"], amount: 120000, spread: 0.5, chance: 0.25, account: "visa" },
  { category: "Viajes y Vacaciones", descriptions: ["Fin de semana en la costa", "Pasajes"], amount: 340000, spread: 0.4, chance: 0.12, account: "visa" },
  { category: "Educación", descriptions: ["Curso de inglés", "Materiales de estudio"], amount: 72000, spread: 0.3, chance: 0.3, account: "sueldo" },
]

const SUBSCRIPTIONS = [
  { service_name: "Netflix", category: "Streaming", cost_ars: 12400, period: "monthly", status: "activo", payment_method: "Visa Santander", day: 7 },
  { service_name: "Spotify Familiar", category: "Música", cost_ars: 9800, period: "monthly", status: "activo", payment_method: "Visa Santander", day: 15 },
  { service_name: "iCloud 200 GB", category: "Storage / AI", cost_usd: 2.99, period: "monthly", status: "activo", payment_method: "Visa Santander", day: 2 },
  { service_name: "GitHub Pro", category: "Programación", cost_usd: 4, period: "monthly", status: "activo", payment_method: "Visa Santander", day: 20 },
  { service_name: "Disney+", category: "Streaming", cost_ars: 8600, period: "monthly", status: "inactivo", payment_method: "Visa Santander", day: 11, is_active: false },
  { service_name: "Notion Plus", category: "Productividad", cost_usd: 10, period: "annual", status: "en_prueba", payment_method: "Visa Santander", day: 26, is_trial: true },
]

/**
 * Positions are USD-denominated end to end. That is not cosmetic: the app's
 * buckets are single-currency by design — `createAsset` writes
 * `cost_basis_ars = costCurrency === "ARS" ? amount : 0` and the mirror for
 * USD, and `deriveInvestmentData` adds both legs into one cost. Filling both
 * for the same purchase counts it twice and reports a loss that never happened.
 *
 * `unit_usd` is the price per unit *as held*: for a CEDEAR that is the price of
 * one CEDEAR, not of the underlying share — `computeAssetCurrentValue` does
 * quantity × unit price and never divides by `cedear_ratio`.
 */
export const ASSETS = [
  { key: "aapl", type: "cedear", name: "Apple Inc.", ticker: "AAPL", quantity: 40, cost_basis_usd: 980, cedear_ratio: 20, unit_usd: 28.4 },
  { key: "al30", type: "bond", name: "Bonar 2030", ticker: "AL30", quantity: 1500, cost_basis_usd: 840, unit_usd: 0.62 },
  { key: "btc", type: "crypto", name: "Bitcoin", ticker: "BTC", coin_id: "bitcoin", quantity: 0.018, cost_basis_usd: 960, unit_usd: 59500 },
]

/** Opening USD funding of the cartera. Above the deployed cost, so some sits idle. */
export const CARTERA_OPENING_USD = 3400

/** Rate path, oldest → newest, ending at values close to the app's defaults. */
export function rateForMonthsAgo(monthsAgo) {
  const drift = Math.pow(1.035, -monthsAgo)
  return {
    usd_oficial: Math.round(1430 * drift),
    usd_crypto: Math.round(1499 * drift),
    usd_mep: Math.round(1460 * drift),
    usd_tarjeta: Math.round(1885 * drift),
  }
}

/** Older months carry smaller nominal ARS amounts: ~3.5% monthly drift. */
const inflate = (amount, monthsAgo) => Math.round(amount * Math.pow(1.035, -monthsAgo))

// ─── Row builders ────────────────────────────────────────────────────────────

export function buildTransactions({ categoryIds, accountIds, authorIds, today }) {
  const rows = []
  const push = (row) => rows.push(row)

  // The loop runs one month past today: /proyecciones opens on next month, and
  // with nothing there the whole screen is an empty state. Projected rows are
  // ordinary transactions carrying is_projected — only the commitments a
  // household would actually plan ahead, not its impulse purchases.
  for (let monthsAgo = MONTHS_OF_HISTORY; monthsAgo >= -1; monthsAgo--) {
    const projected = monthsAgo < 0
    const { year, month } = shiftMonth(today.year, today.month, -monthsAgo)
    const rates = rateForMonthsAgo(monthsAgo)
    const lastDay = monthsAgo === 0 ? today.day : daysInMonth(year, month)

    const add = ({ category, description, amount, day, account, destination, type, direction, author, singleCurrency }) => {
      if (day > lastDay) return
      const categoryId = categoryIds.get(category)
      if (!categoryId) fail(`Category not found: ${category}`)
      const date = ymd(year, month, day)
      push({
        category_id: categoryId,
        description,
        amount_ars: amount,
        // Transfers touching an investment account must move exactly one
        // currency — validate_transaction_account_semantics() enforces it.
        amount_usd_oficial: singleCurrency ? 0 : round2(amount / rates.usd_oficial),
        amount_usd_crypto: singleCurrency ? 0 : round2(amount / rates.usd_crypto),
        transaction_type: type,
        is_balance_deducting: type === "transfer",
        transfer_direction: direction ?? null,
        is_recurring: false,
        payment_method: null,
        transaction_date: date,
        transaction_occurred_at: isoAt(date, 9 + Math.floor(random() * 11), Math.floor(random() * 60)),
        month,
        year,
        account_id: accountIds.get(account) ?? null,
        destination_account_id: destination ? (accountIds.get(destination) ?? null) : null,
        created_by: author,
        updated_by: author,
        is_projected: projected,
      })
    }

    // Income: two salaries, plus the June and December aguinaldo.
    add({ category: "Sueldo", description: "Sueldo Ana", amount: inflate(1_450_000, monthsAgo), day: 4, account: "sueldo", type: "income", author: authorIds.admin })
    add({ category: "Sueldo", description: "Sueldo Bruno", amount: inflate(1_180_000, monthsAgo), day: 5, account: "sueldo", type: "income", author: authorIds.member })
    if (month === 6 || month === 12) {
      add({ category: "Aguinaldo", description: "Medio aguinaldo", amount: inflate(1_315_000, monthsAgo), day: 18, account: "sueldo", type: "income", author: authorIds.admin })
    }
    if (!projected && random() < 0.4) {
      add({ category: "Honorarios", description: pick(["Proyecto freelance", "Consultoría", "Trabajo por fuera"]), amount: inflate(jitter(420_000, 0.5), monthsAgo), day: 1 + Math.floor(random() * 25), account: "mp", type: "income", author: authorIds.member })
    }

    // Fixed monthly expenses.
    for (const expense of MONTHLY_EXPENSES) {
      add({
        category: expense.category,
        description: expense.description,
        amount: inflate(jitter(expense.amount, expense.spread), monthsAgo),
        day: expense.day,
        account: expense.account,
        type: "expense",
        author: random() < 0.6 ? authorIds.admin : authorIds.member,
      })
    }

    // Everything from here down is what actually happened, so a projected month
    // stops at the fixed commitments above.
    if (projected) continue

    // Groceries and outings, spread through the month.
    for (let i = 0; i < GROCERY_RUNS; i++) {
      add({ category: "Supermercado", description: pick(["Coto", "Carrefour", "Día", "Verdulería del barrio", "Chino"]), amount: inflate(jitter(118_000, 0.45), monthsAgo), day: 2 + i * 7 + Math.floor(random() * 4), account: pick(["visa", "mp", "efectivo"]), type: "expense", author: random() < 0.5 ? authorIds.admin : authorIds.member })
    }
    for (let i = 0; i < OUTINGS; i++) {
      add({ category: "Salidas y Ocio", description: pick(["Cena con amigos", "Cine", "Bar", "Café", "Delivery"]), amount: inflate(jitter(52_000, 0.6), monthsAgo), day: 5 + i * 9 + Math.floor(random() * 5), account: pick(["visa", "efectivo"]), type: "expense", author: random() < 0.5 ? authorIds.admin : authorIds.member })
    }
    add({ category: "Transporte", description: pick(["SUBE", "Nafta", "Peajes"]), amount: inflate(jitter(74_000, 0.35), monthsAgo), day: 9, account: "mp", type: "expense", author: authorIds.member })

    for (const item of OCCASIONAL) {
      if (random() > item.chance) continue
      add({ category: item.category, description: pick(item.descriptions), amount: inflate(jitter(item.amount, item.spread), monthsAgo), day: 1 + Math.floor(random() * 27), account: item.account, type: "expense", author: random() < 0.5 ? authorIds.admin : authorIds.member })
    }

    // Monthly dollar saving: a transfer leaving the balance.
    add({ category: "Transf. a Reservas", description: "Compra de dólares del mes", amount: inflate(380_000, monthsAgo), day: 22, account: "sueldo", destination: "ahorro", type: "transfer", direction: "salida", author: authorIds.admin })

    // Every other month, some of it goes into the brokerage account instead.
    if (monthsAgo % 2 === 0) {
      add({ category: "Transf. a Cta. Inversión", description: "Aporte a la cartera", amount: inflate(240_000, monthsAgo), day: 24, account: "sueldo", destination: "cartera", type: "transfer", direction: "salida", author: authorIds.admin, singleCurrency: true })
    }
  }

  return rows
}

export function buildExchangeRates({ today }) {
  const rows = []
  for (let monthsAgo = MONTHS_OF_HISTORY; monthsAgo >= 0; monthsAgo--) {
    const { year, month } = shiftMonth(today.year, today.month, -monthsAgo)
    const rates = rateForMonthsAgo(monthsAgo)
    const day = monthsAgo === 0 ? today.day : daysInMonth(year, month)
    for (const [rateType, sell] of Object.entries(rates)) {
      const buy = Math.round(sell * 0.975)
      rows.push({
        rate_type: rateType,
        buy_rate: buy,
        sell_rate: sell,
        spread: sell - buy,
        source: "manual",
        recorded_at: ymd(year, month, day),
      })
    }
  }
  return rows
}

export function buildSubscriptions({ today, authorId }) {
  const { year, month } = shiftMonth(today.year, today.month, 1)
  return SUBSCRIPTIONS.map((subscription) => {
    const renewal = ymd(year, month, subscription.day)
    return {
      service_name: subscription.service_name,
      category: subscription.category,
      description: null,
      cost_ars: subscription.cost_ars ?? 0,
      cost_usd: subscription.cost_usd ?? 0,
      period: subscription.period,
      payment_method: subscription.payment_method,
      renewal_date: renewal,
      renewal_at: isoAt(renewal, 9, 0),
      status: subscription.status,
      is_active: subscription.is_active ?? true,
      is_trial: subscription.is_trial ?? false,
      is_shared: true,
      trial_end_date: subscription.is_trial ? renewal : null,
      created_by: authorId,
      updated_by: authorId,
    }
  })
}

export function buildPortfolio({ accountId, authorId, today }) {
  const opened = shiftMonth(today.year, today.month, -MONTHS_OF_HISTORY)
  const openedOn = ymd(opened.year, opened.month, 15)

  const assets = ASSETS.map((asset) => ({
    key: asset.key,
    row: {
      account_id: accountId,
      type: asset.type,
      name: asset.name,
      ticker: asset.ticker,
      coin_id: asset.coin_id ?? null,
      quantity: asset.quantity,
      cost_basis_usd: asset.cost_basis_usd,
      cost_basis_ars: 0,
      current_unit_price_usd: asset.unit_usd,
      cedear_ratio: asset.cedear_ratio ?? null,
      status: "open",
      opened_at: openedOn,
      created_by: authorId,
      updated_by: authorId,
    },
  }))

  const opening = {
    account_id: accountId,
    type: "opening",
    amount_usd: CARTERA_OPENING_USD,
    amount_ars: 0,
    movement_date: openedOn,
    occurred_at: isoAt(openedOn, 11, 0),
    notes: "Fondeo inicial de la cartera",
    created_by: authorId,
  }

  return { assets, opening }
}

/**
 * The valuation series has to land on the same number the app's own
 * `snapshotInvestmentValuations` would write today — cartera cash plus position
 * value, not deployed cost — or the first live snapshot draws a cliff where the
 * fabricated history meets reality. `startUsd` is what the cartera was worth on
 * day one (all cash, before the buys); `endUsd` is what it is worth now.
 *
 * Like the app's writer, `value_ars`/`value_usd` are the same total expressed in
 * both currencies rather than two independent legs.
 */
export function buildSnapshots({ accountId, today, costUsd, startUsd, endUsd }) {
  const rows = []
  for (let monthsAgo = MONTHS_OF_HISTORY; monthsAgo >= 0; monthsAgo--) {
    const { year, month } = shiftMonth(today.year, today.month, -monthsAgo)
    const day = monthsAgo === 0 ? today.day : daysInMonth(year, month)
    const elapsed = MONTHS_OF_HISTORY - monthsAgo
    const progress = elapsed / MONTHS_OF_HISTORY
    // Interpolate start → end, with a visible wobble so the chart is not a line.
    // The wobble is damped at both ends so the series still hits `endUsd` exactly.
    const wobble = Math.sin(elapsed / 1.7) * 0.035 * Math.sin(Math.PI * progress)
    const valueUsd = round2(startUsd + (endUsd - startUsd) * progress + endUsd * wobble)
    const rate = rateForMonthsAgo(monthsAgo).usd_oficial
    rows.push({
      account_id: accountId,
      recorded_at: ymd(year, month, day),
      value_usd: valueUsd,
      value_ars: Math.round(valueUsd * rate),
      cost_usd: costUsd,
      cost_ars: Math.round(costUsd * rate),
    })
  }
  return rows
}

// ─── Insertion ───────────────────────────────────────────────────────────────

async function insert(supabase, table, rows, { chunk = 500 } = {}) {
  for (let i = 0; i < rows.length; i += chunk) {
    const { error } = await supabase.from(table).insert(rows.slice(i, i + chunk))
    if (error) fail(`Insert into ${table} failed: ${error.message}`)
  }
  console.log(`  ${table.padEnd(32)} ${rows.length}`)
}

async function main() {
  const reset = process.argv.includes("--reset")
  const env = readConfig()
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.SUPABASE_SECRET_KEY
  if (!url || !key) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must both be set (environment or .env.local).")
  const remote = process.argv.includes("--remote")
  const demo = process.argv.includes("--demo")
  assertTargetAllowed(url, { remote, reset })

  // A script that bypasses RLS says what it is about to write to, every time,
  // before it does anything. Silence here is how the wrong database gets seeded.
  const host = new URL(url).hostname
  console.log(`\nTarget: ${url}${isLocal(url) ? "  (local stack)" : "  (REMOTE)"}`)

  const supabase = createClient(url, key, { auth: { persistSession: false } })
  const today = todayIn(TIMEZONE)

  // Guard: never clobber a local instance someone is working in.
  const { data: existing, error: profilesError } = await supabase.from("profiles").select("id")
  if (profilesError) {
    const unreachable = /fetch failed|ECONNREFUSED|ENOTFOUND/i.test(profilesError.message)
    fail(
      `Could not reach ${url}\n` +
        `  ${profilesError.message}\n\n` +
        (unreachable && isLocal(url)
          ? "Nothing is listening there. Either start the local stack with `supabase start`,\n" +
            "or — if you meant a hosted project — pass both variables on the SAME line:\n" +
            "  NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SECRET_KEY=… pnpm seed:demo --demo --remote\n" +
            `(with nothing on the line, the script falls back to .env.local, which points at ${host}.)`
          : unreachable
            ? "The host did not answer. Check the project reference and that the project is not paused."
            : "Check that SUPABASE_SECRET_KEY belongs to this project."),
    )
  }
  // DELETED_USER_PLACEHOLDER_ID from lib/constants.ts, duplicated because this
  // is a .mjs script and cannot import the TypeScript module. It is the
  // "Usuario Eliminado" account that inherits records whose creator was
  // deleted, created by 20230101000038_deleted_user_placeholder.sql — which
  // inserts an auth.users row too, not only a profile. So it must be excluded
  // both here (it is not a real account) and from the user deletion below (it
  // is not ours to delete).
  const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001"
  const realProfiles = existing.filter((profile) => profile.id !== SYSTEM_USER_ID)
  if (realProfiles.length > 0 && remote) {
    fail(
      `Refusing: ${new URL(url).hostname} already has ${realProfiles.length} account(s).\n` +
        "A remote target must be an empty project. This is the guard that stops a\n" +
        "household database being seeded over; there is no flag that lifts it.",
    )
  }
  if (realProfiles.length > 0 && !reset) {
    fail(`This database already has ${realProfiles.length} profile(s). Re-run with --reset to wipe and reseed.`)
  }

  if (reset) {
    console.log("\nClearing existing data…")
    // `accounts` is cleared before `transactions` on purpose. An account's
    // "Conciliación inicial" row is owned by the account: deleting it directly
    // raises from protect_account_opening_balance_transaction(), which only
    // allows the mutation at pg_trigger_depth() >= 2 — that is, as a cascade
    // from the accounts trigger. Dropping the account sweeps the row first.
    for (const table of ["investment_valuation_snapshots", "investment_movements", "assets", "accounts", "transactions", "subscriptions", "exchange_rates", "invites"]) {
      const { error } = await supabase.from(table).delete().not("id", "is", null)
      if (error) fail(`Could not clear ${table}: ${error.message}`)
    }
    const { data: users } = await supabase.auth.admin.listUsers()
    for (const user of users?.users ?? []) {
      // Deleting the placeholder cascades its profile away, and nothing
      // recreates it short of replaying the migrations.
      if (user.id === SYSTEM_USER_ID) continue
      await supabase.auth.admin.deleteUser(user.id)
    }
  }

  console.log(`\nSeeding "${HOUSEHOLD}" — ${MONTHS_OF_HISTORY} months of history\n`)

  // 1. Users. handle_new_user creates the profile and makes the first one admin.
  // Under --demo the admin alone gets an unguessable password; bruno and clara
  // are the published accounts. See the header for why the admin is the only one
  // held back.
  const adminPassword = demo ? unguessablePassword() : DEMO_PASSWORD
  const authorIds = {}
  for (const user of USERS) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: user.email,
      password: user.role === "admin" ? adminPassword : DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: user.name },
    })
    if (error) fail(`Could not create ${user.email}: ${error.message}`)
    authorIds[user.key] = data.user.id
    const { error: roleError } = await supabase.from("profiles").update({ role: user.role, full_name: user.name }).eq("id", data.user.id)
    if (roleError) fail(`Could not set role for ${user.email}: ${roleError.message}`)
    console.log(`  ${user.email.padEnd(32)} ${user.role}`)
  }

  // 2. Household settings, including the ones the first-run wizard writes.
  for (const [key, value, description] of [
    ["household_name", HOUSEHOLD, "Nombre del hogar"],
    ["user_timezone", TIMEZONE, "Zona horaria del hogar"],
    ["setup_completed", "true", "Primer arranque completado"],
    ["current_year", String(today.year), "Año activo para visualización"],
  ]) {
    const { error } = await supabase.from("settings").upsert({ key, value, description }, { onConflict: "key" })
    if (error) fail(`Could not write setting ${key}: ${error.message}`)
  }
  console.log(`  ${"settings".padEnd(32)} 4`)

  // 3. Accounts.
  const opened = shiftMonth(today.year, today.month, -MONTHS_OF_HISTORY)
  const accountRows = ACCOUNTS.map((account) => ({
    name: account.name,
    type: account.type,
    currency: account.currency,
    initial_balance: account.initial_balance,
    initial_balance_date: ymd(opened.year, opened.month, 1),
    impacts_balance: account.impacts_balance ?? true,
    color: account.color,
    icon: account.icon,
    is_active: true,
    created_by: authorIds.admin,
    updated_by: authorIds.admin,
  }))
  const { data: insertedAccounts, error: accountError } = await supabase.from("accounts").insert(accountRows).select("id, name")
  if (accountError) fail(`Insert into accounts failed: ${accountError.message}`)
  const accountIds = new Map()
  for (const account of ACCOUNTS) {
    accountIds.set(account.key, insertedAccounts.find((row) => row.name === account.name).id)
  }
  console.log(`  ${"accounts".padEnd(32)} ${insertedAccounts.length}`)

  // 4. Categories already ship with the migrations; map them by name.
  const { data: categories, error: categoryError } = await supabase.from("categories").select("id, name")
  if (categoryError) fail(`Cannot read categories: ${categoryError.message}`)
  const categoryIds = new Map(categories.map((category) => [category.name, category.id]))

  // 5. The rest.
  await insert(supabase, "exchange_rates", buildExchangeRates({ today }))
  const transactions = buildTransactions({ categoryIds, accountIds, authorIds, today })
  await insert(supabase, "transactions", transactions)
  await insert(supabase, "subscriptions", buildSubscriptions({ today, authorId: authorIds.admin }))

  const carteraId = accountIds.get("cartera")
  const { assets, opening } = buildPortfolio({ accountId: carteraId, authorId: authorIds.admin, today })
  const { data: insertedAssets, error: assetError } = await supabase.from("assets").insert(assets.map((asset) => asset.row)).select("id, ticker")
  if (assetError) fail(`Insert into assets failed: ${assetError.message}`)
  console.log(`  ${"assets".padEnd(32)} ${insertedAssets.length}`)

  const movements = [opening]
  for (const asset of ASSETS) {
    const assetId = insertedAssets.find((row) => row.ticker === asset.ticker).id
    const openedOn = opening.movement_date
    movements.push({
      account_id: carteraId,
      type: "buy",
      asset_id: assetId,
      // Negative and USD-only, exactly as createAsset writes a cash-funded buy:
      // a purchase takes money out of the cartera's cash in one currency.
      amount_usd: -asset.cost_basis_usd,
      amount_ars: 0,
      quantity_delta: asset.quantity,
      movement_date: openedOn,
      occurred_at: isoAt(openedOn, 12, 30),
      notes: `Compra inicial de ${asset.ticker}`,
      created_by: authorIds.admin,
    })
  }
  await insert(supabase, "investment_movements", movements)

  // Mirror deriveInvestmentData: cash is the opening funding less the buys plus
  // the pesos transferred in over the period; value is quantity x unit price,
  // which for every position here resolves in USD.
  const costUsd = ASSETS.reduce((total, asset) => total + asset.cost_basis_usd, 0)
  const positionsUsd = ASSETS.reduce((total, asset) => total + asset.quantity * asset.unit_usd, 0)
  const carteraCashArs = transactions
    .filter((row) => row.destination_account_id === carteraId)
    .reduce((total, row) => total + Number(row.amount_ars ?? 0), 0)
  const oficialToday = rateForMonthsAgo(0).usd_oficial
  const cashUsd = CARTERA_OPENING_USD - costUsd + carteraCashArs / oficialToday
  await insert(
    supabase,
    "investment_valuation_snapshots",
    buildSnapshots({
      accountId: carteraId,
      today,
      costUsd,
      startUsd: CARTERA_OPENING_USD,
      endUsd: round2(cashUsd + positionsUsd),
    }),
  )

  // The demo's permission defaults. Global rows (user_id null) so they apply to
  // whoever is signed in, and so a re-seed cannot leave a stale per-user grant
  // behind. Categories are blocked rather than allowed: they are admin-managed
  // taxonomy, lib/actions/categories.ts still routes deletions through the admin
  // client (which a demo deployment has no key for), and a visitor clearing the
  // taxonomy would spoil the demo until the next reset.
  if (demo) {
    const { error } = await supabase.from("member_permissions").insert(
      [
        { resource_type: "transaction", edit_mode: "allow" },
        { resource_type: "subscription", edit_mode: "allow" },
        { resource_type: "account", edit_mode: "allow" },
        { resource_type: "asset", edit_mode: "allow" },
        { resource_type: "category", edit_mode: "block", others_member_edit_mode: "block" },
      ].map((row) => ({
        user_id: null,
        others_member_edit_mode: "request",
        others_admin_edit_mode: "block",
        ...row,
      })),
    )
    if (error) fail(`Could not seed member_permissions: ${error.message}`)
    console.log("  member_permissions            own=allow, others=request, categories=block")
  }

  if (demo) {
    const published = USERS.filter((user) => user.role !== "admin")
    console.log("\n✔ Done. Publishable accounts:\n")
    for (const user of published) {
      console.log(`    ${user.email.padEnd(22)} ${DEMO_PASSWORD}   (${user.role})`)
    }
    const admin = USERS.find((user) => user.role === "admin")
    console.log(`\n    ${admin.email} got a random password that was not recorded — re-seed if you need it.`)
    console.log("    Then capture the reset baseline: SELECT demo.capture_baseline();\n")
  } else {
    console.log(`\n✔ Done. Sign in at http://localhost:3000/auth/login\n`)
    for (const user of USERS) {
      console.log(`    ${user.email.padEnd(22)} ${DEMO_PASSWORD}   (${user.role})`)
    }
    console.log("")
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (invokedDirectly) main().catch((error) => fail(error.stack ?? String(error)))
