import { randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { expect, test, type Page } from "playwright/test"
import type { Asset } from "../lib/types"

// Requires an already running, explicitly marked disposable local app/backend.
const appUrl = process.env.INVESTMENT_E2E_APP_URL ?? ""
const apiUrl = process.env.INVESTMENT_E2E_API_URL ?? ""
let admin: SupabaseClient

test.use({ channel: "chrome", locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", viewport: { width: 1440, height: 1000 }, trace: "off" })
test.setTimeout(60000)
test.beforeAll(async () => {
  for (const address of [appUrl, apiUrl]) {
    const url = new URL(address)
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(url.hostname)
    expect(url.protocol).toBe("http:")
  }
  const key = process.env.INVESTMENT_E2E_SERVICE_KEY
  const token = process.env.INVESTMENT_E2E_DISPOSABLE_TOKEN
  if (!key || !token) throw new Error("Provide the disposable local backend credentials and marker; this suite never reads .env files.")
  admin = createClient(apiUrl, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await admin.from("settings").select("value").eq("key", "investment_e2e_disposable").single()
  expect(error?.message).toBeUndefined()
  expect(data?.value).toBe(token)
})

async function fixture(page: Page, refresh = 0) {
  const suffix = randomUUID()
  const email = `investment-${suffix}@example.invalid`
  const password = `${randomUUID()}aA1!`
  const { data: user, error: userError } = await admin.auth.admin.createUser({ email, password, email_confirm: true,
    user_metadata: { full_name: "Investment regression" }, app_metadata: { hi_provisioned: true, initial_role: "admin" } })
  expect(userError?.message).toBeUndefined()
  const owner = user.user!.id
  const { error: roleError } = await admin.from("profiles").update({ role: "admin" }).eq("id", owner)
  expect(roleError?.message).toBeUndefined()
  const { error: preferenceError } = await admin.from("user_settings").upsert([
    { user_id: owner, key: "auto_refresh_interval", value: String(refresh) },
    { user_id: owner, key: "tracked_cryptos", value: "bitcoin" },
    { user_id: owner, key: "custom_cryptos", value: "[]" },
  ], { onConflict: "user_id,key" })
  expect(preferenceError?.message).toBeUndefined()
  const { error: settingError } = await admin.from("settings").upsert([
    { key: "setup_completed", value: "true" }, { key: "rates_refresh_interval", value: "1440" },
    ...["exchange_rates", "crypto_prices", "market_prices", "fci_prices"].map((name) => ({ key: `last_${name}_sync`, value: new Date().toISOString() })),
  ], { onConflict: "key" })
  expect(settingError?.message).toBeUndefined()
  const { error: rateError } = await admin.from("exchange_rates").insert([
    { rate_type: "usd_oficial", buy_rate: 1000, sell_rate: 1100, source: "manual", recorded_at: "2026-11-04" },
    { rate_type: "usd_crypto", buy_rate: 1200, sell_rate: 1300, source: "manual", recorded_at: "2026-11-04" },
    { rate_type: "usd_mep", buy_rate: 1400, sell_rate: 1500, source: "manual", recorded_at: "2026-11-04" },
  ])
  expect(rateError?.message).toBeUndefined()
  const { error: quoteError } = await admin.from("crypto_prices").insert([
    { coin_id: "tether", symbol: "USDT", name: "Tether", price_usd: 10, price_ars: 13000 },
    { coin_id: "bitcoin", symbol: "BTC", name: "Bitcoin", price_usd: 100000, price_ars: 130000000 },
  ])
  expect(quoteError?.message).toBeUndefined()
  const { data: account, error: accountError } = await admin.from("accounts").insert({ name: `UI regression ${suffix}`, type: "investment", currency: "USD", created_by: owner }).select("id").single()
  expect(accountError?.message).toBeUndefined()
  const accountId = account!.id as string
  const { data: holding, error: holdingError } = await admin.from("assets").insert({ account_id: accountId, type: "crypto", name: "Deletion holding", ticker: "USDT", coin_id: "tether", quantity: 100, cost_basis_usd: 1000, created_by: owner }).select("id").single()
  expect(holdingError?.message).toBeUndefined()
  const holdingId = holding!.id as string
  const { error: ledgerError } = await admin.from("investment_movements").insert([
    { account_id: accountId, type: "opening", amount_usd: 2000, movement_date: "2026-11-03", created_by: owner },
    { account_id: accountId, type: "buy", asset_id: holdingId, amount_usd: -1000, quantity_delta: 100, movement_date: "2026-11-03", created_by: owner },
  ])
  expect(ledgerError?.message).toBeUndefined()
  await page.goto(`${appUrl}/auth/login`)
  await page.locator("#email").fill(email)
  await page.locator("#password").fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((url) => url.pathname === "/")
  await page.goto(`${appUrl}/activos/${accountId}`)
  await expect(page.getByRole("button", { name: "Nuevo Activo", exact: true })).toBeVisible()
  return { accountId, holdingId, owner }
}

async function select(page: Page, control: ReturnType<Page["getByRole"]>, label: string) {
  await control.click()
  await page.getByRole("option", { name: label, exact: true }).click()
}

test("quantity-first acquisition estimates the paid amount and preserves reviewed cost after reload", async ({ page }) => {
  const { accountId } = await fixture(page)
  await page.getByRole("button", { name: "Nuevo Activo", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Nuevo activo", exact: true })
  await select(page, dialog.getByRole("combobox", { name: "Criptos en seguimiento", exact: true }), "BTC · Bitcoin")
  const quantity = dialog.getByLabel("Cantidad", { exact: true }), paid = dialog.getByLabel("Cuánto pagaste", { exact: true })
  await quantity.fill("0.0002")
  await expect(paid).toHaveValue("20.00")
  expect((await quantity.boundingBox())!.y).toBeLessThan((await paid.boundingBox())!.y)
  await dialog.getByRole("button", { name: "Ajustar monto y unidades por separado", exact: true }).click()
  await paid.fill("19")
  await dialog.getByRole("button", { name: "Agregar comisión", exact: true }).click()
  await dialog.getByLabel("Importe informado de la comisión 1", { exact: true }).fill("2")
  await dialog.getByRole("button", { name: "Registrar activo", exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  const { data, error } = await admin.from("assets").select("*").eq("account_id", accountId).eq("coin_id", "bitcoin").single()
  expect(error?.message).toBeUndefined()
  expect(data).toMatchObject({ quantity: 0.0002, cost_basis_usd: 21, cost_basis_known: true })
  expect(await cash(accountId)).toBe(979)
  await expect(page.locator("tr").filter({ hasText: "BTC en spot" })).toContainText("0.0002 BTC")
})

test("zero-cash existing holdings default to unknown cost and can complete it later without spending cash", async ({ page }) => {
  const { owner } = await fixture(page)
  const { data: wallet, error } = await admin.from("accounts").insert({ name: `Existing ${randomUUID()}`, type: "investment", currency: "USD", created_by: owner }).select("id").single()
  expect(error?.message).toBeUndefined()
  await page.goto(`${appUrl}/activos/${wallet!.id}`)
  await page.getByRole("button", { name: "Nuevo Activo", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Nuevo activo", exact: true })
  await expect(dialog.getByLabel("No sé cuánto pagué", { exact: true })).toBeChecked()
  await expect(dialog.getByLabel("Cuánto pagaste", { exact: true })).toHaveCount(0)
  await select(page, dialog.getByRole("combobox", { name: "Criptos en seguimiento", exact: true }), "BTC · Bitcoin")
  await dialog.getByLabel("Cantidad", { exact: true }).fill("2")
  await dialog.getByRole("button", { name: "Registrar activo", exact: true }).click()
  await expect(dialog).toBeHidden()
  const history = await admin.from("investment_valuation_snapshots").insert([
    { account_id: wallet!.id, recorded_at: "2026-11-02", value_ars: 0, value_usd: 0, cost_ars: 0, cost_usd: 0, cost_basis_known: false, valuation_complete: false },
    { account_id: wallet!.id, recorded_at: "2026-11-03", value_ars: 110000000, value_usd: 100000, cost_ars: 0, cost_usd: 0, cost_basis_known: false, valuation_complete: true },
    { account_id: wallet!.id, recorded_at: "2026-11-04", value_ars: 220000000, value_usd: 200000, cost_ars: 0, cost_usd: 0, cost_basis_known: false, valuation_complete: true },
  ])
  expect(history.error?.message).toBeUndefined()
  await page.reload()
  await expect(page.getByText("El costo no se grafica en los días con costo de adquisición desconocido.", { exact: true })).toBeVisible()
  await expect(page.getByText("Los días sin una valuación completa aparecen como cortes en el gráfico.", { exact: true })).toBeVisible()
  await expect(page.getByText("costo desplegado", { exact: true })).toHaveCount(0)
  const row = page.locator("tr").filter({ hasText: "BTC en spot" })
  await expect(row).toContainText("Costo de adquisición desconocido")
  await expect(row).toContainText("US$200.000,00")
  expect(await cash(wallet!.id)).toBe(0)
  const saved = await admin.from("assets").select("*").eq("account_id", wallet!.id).single()
  expect(saved.data).toMatchObject({ quantity: 2, cost_basis_known: false, cost_basis_usd: 0 })
  await row.getByRole("button", { name: "Acciones del activo", exact: true }).click()
  await page.getByRole("menuitem", { name: "Revaluar", exact: true }).click()
  const valuation = page.getByRole("dialog")
  await valuation.getByLabel("Ahora sé cuánto pagué por esta posición", { exact: true }).check()
  await valuation.getByLabel("Costo de adquisición USD", { exact: true }).fill("150")
  await valuation.getByLabel("Costo de adquisición ARS", { exact: true }).fill("0")
  await valuation.getByRole("button", { name: "Guardar valuación", exact: true }).click()
  await expect(valuation).toBeHidden()
  await page.reload()
  expect(await holding(saved.data!.id)).toMatchObject({ quantity: 2, cost_basis_known: true, cost_basis_usd: 150 })
  expect(await cash(wallet!.id)).toBe(0)
  await expect(row).not.toContainText("Costo de adquisición desconocido")
})

test("new credited reward with no saved quote remains unpriced after reload and acquires value when a quote arrives", async ({ page }) => {
  const { accountId } = await fixture(page)
  const cleared = await admin.from("crypto_prices").delete().eq("coin_id", "litecoin")
  expect(cleared.error?.message).toBeUndefined()
  await page.getByRole("button", { name: "Operaciones", exact: true }).click()
  await page.getByRole("menuitem", { name: "Gasto en efectivo", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Gasto en efectivo", exact: true })
  await select(page, dialog.getByRole("combobox").filter({ hasText: /^ARS$/ }), "USD")
  await dialog.getByRole("spinbutton").fill("10")
  await dialog.getByLabel("Registrar cashback ya acreditado", { exact: true }).check()
  await select(page, dialog.getByRole("combobox", { name: "Cripto del cashback", exact: true }), "LTC · Litecoin")
  await dialog.getByLabel("Unidades de cashback acreditadas", { exact: true }).fill("1")
  await dialog.getByLabel("Valor del cashback acreditado", { exact: true }).fill("5")
  await dialog.getByRole("button", { name: "Registrar gasto", exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  const row = page.locator("tr").filter({ hasText: "Litecoin" })
  await expect(row).toContainText("Sin cotización")
  await expect(row).not.toContainText("US$0,00")
  await expect(page.getByText("Total parcial", { exact: true })).toBeVisible()
  const reward = await admin.from("assets").select("*").eq("account_id", accountId).eq("coin_id", "litecoin").single()
  expect(reward.data).toMatchObject({ quantity: 1, cost_basis_usd: 0, cost_basis_known: true })
  expect(await cash(accountId)).toBe(990)
  const quote = await admin.from("crypto_prices").insert({ coin_id: "litecoin", name: "Litecoin", symbol: "LTC", price_usd: 7, price_ars: 9100 })
  expect(quote.error?.message).toBeUndefined()
  await page.reload()
  await expect(row).toContainText("US$7,00")
  await expect(row).not.toContainText("Sin cotización")
  await expect(page.getByText("Total parcial", { exact: true })).toHaveCount(0)
  expect(await holding(reward.data!.id)).toMatchObject({ quantity: 1, cost_basis_usd: 0 })
})

test("cartera dropdowns keep the summary fixed and return keyboard focus after their modals", async ({ page }) => {
  await fixture(page)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    const summary = page.getByRole("heading", { name: /01\s*—\s*Resumen/, includeHidden: true })
    const before = (await summary.boundingBox())!.y
    const operations = page.getByRole("button", { name: "Operaciones", exact: true })
    await operations.focus()
    await operations.press("Enter")
    const menu = page.getByRole("menu")
    await expect(menu).toBeVisible()
    await expect(menu).toHaveCSS("opacity", "1")
    expect(Math.abs((await summary.boundingBox())!.y - before)).toBeLessThan(2)
    const box = (await menu.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    await page.screenshot({ path: test.info().outputPath(`operations-${width}.png`) })
    await page.getByRole("menuitem", { name: "Convertir moneda", exact: true }).click()
    const conversion = page.getByRole("dialog", { name: "Convertir efectivo", exact: true })
    await expect(conversion).toBeVisible()
    await expect(menu).toBeHidden()
    await conversion.getByRole("button", { name: "Cerrar", exact: true }).click()
    await expect(conversion).toBeHidden()
    await expect(operations).toBeFocused()
    const management = page.getByRole("button", { name: "Administrar cartera", exact: true })
    await management.click()
    expect(Math.abs((await summary.boundingBox())!.y - before)).toBeLessThan(2)
    await page.getByRole("menuitem", { name: "Editar cartera", exact: true }).click()
    const edit = page.getByRole("dialog", { name: "Editar cartera", exact: true })
    await expect(edit).toBeVisible()
    await edit.getByRole("button", { name: "Cerrar", exact: true }).click()
    await expect(edit).toBeHidden()
    await expect(management).toBeFocused()
    await management.click()
    await page.getByRole("menuitem", { name: "Eliminar cartera", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toBeVisible()
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toBeHidden()
    await expect(management).toBeFocused()
  }
})
async function action(page: Page, label: string) {
  await page.locator("tr").filter({ has: page.getByText("Deletion holding", { exact: true }) }).getByRole("button", { name: "Acciones del activo", exact: true }).click()
  await page.getByRole("menuitem", { name: label, exact: true }).click()
  return page.getByRole("dialog")
}
async function holding(id: string) {
  const { data, error } = await admin.from("assets").select("*").eq("id", id).single()
  expect(error?.message).toBeUndefined()
  return data as Asset
}
async function cash(accountId: string) {
  const { data, error } = await admin.from("investment_movements").select("type,asset_id,amount_usd").eq("account_id", accountId)
  expect(error?.message).toBeUndefined()
  const { data: transfers, error: transferError } = await admin.from("transactions").select("account_id,destination_account_id,amount_usd_oficial")
    .eq("transaction_type", "transfer").eq("is_projected", false).or(`account_id.eq.${accountId},destination_account_id.eq.${accountId}`)
  expect(transferError?.message).toBeUndefined()
  const movementCash = (data ?? []).reduce((sum, row) => sum + (["income", "expense", "fee"].includes(row.type) && row.asset_id ? 0 : Number(row.amount_usd)), 0)
  const transferCash = (transfers ?? []).reduce((sum, row) => sum + (row.destination_account_id === accountId ? Number(row.amount_usd_oficial) : 0) - (row.account_id === accountId ? Number(row.amount_usd_oficial) : 0), 0)
  return Math.round((movementCash + transferCash) * 100) / 100
}
async function buy(page: Page, kind: "paid" | "free" | "received") {
  const dialog = await action(page, "Comprar más")
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("10")
  await expect(dialog.getByLabel("Cuánto pagaste", { exact: true })).toHaveValue("100.00")
  await dialog.getByRole("button", { name: "Agregar comisión", exact: true }).click()
  if (kind === "received") {
    await select(page, dialog.getByLabel("Comisión 1: medio de pago", { exact: true }), "Retenida de lo recibido")
    await dialog.getByLabel("Unidades de la comisión 1", { exact: true }).fill("1")
  } else if (kind === "free") await select(page, dialog.getByLabel("Cobro de la comisión 1", { exact: true }), "Sin cargo")
  else await dialog.getByLabel("Importe informado de la comisión 1", { exact: true }).fill("2")
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("button", { name: "Acciones de Compra", exact: true })).toHaveCount(2)
}
async function deletion(page: Page, label: string) {
  await page.getByRole("button", { name: `Acciones de ${label}`, exact: true }).first().click()
  await page.getByRole("menuitem", { name: "Eliminar", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("button", { name: "Eliminar operación", exact: true })).toBeVisible()
  for (const details of await dialog.locator("details").all()) if (await details.getAttribute("open") === null) await details.locator("summary").click()
  for (const checkbox of await dialog.getByRole("checkbox").all()) await checkbox.check()
  return dialog
}

for (const kind of ["paid", "free", "received"] as const) test(`deletion accepts the calculated defaults for a ${kind} fee family`, async ({ page }) => {
  const { accountId, holdingId } = await fixture(page)
  await buy(page, kind)
  const dialog = await deletion(page, "Compra")
  const position = dialog.getByRole("group", { name: "Posición final de Deletion holding", exact: true })
  await expect(position.getByLabel("Cantidad actual corregida", { exact: true })).toHaveValue("100")
  await expect(position.getByLabel("Costo base USD corregido", { exact: true })).toHaveValue("1000")
  await dialog.getByRole("button", { name: "Eliminar operación", exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(page.getByRole("button", { name: "Acciones de Compra", exact: true })).toHaveCount(1)
  expect(Number((await holding(holdingId)).quantity)).toBe(100)
  expect(Number((await holding(holdingId)).cost_basis_usd)).toBe(1000)
  expect(await cash(accountId)).toBe(1000)
  const { count, error } = await admin.from("investment_movements").select("id", { count: "exact", head: true }).eq("account_id", accountId).not("operation_id", "is", null)
  expect(error?.message).toBeUndefined()
  expect(count).toBe(0)
})

test("deleting a card/reward family defaults the credited position to zero", async ({ page }) => {
  const { accountId } = await fixture(page)
  await page.getByRole("button", { name: "Operaciones", exact: true }).click()
  await page.getByRole("menuitem", { name: "Gasto en efectivo", exact: true }).click()
  let dialog = page.getByRole("dialog")
  await select(page, dialog.getByRole("combobox").nth(1), "USD")
  await dialog.locator('input[type="number"]').first().fill("10")
  await dialog.getByRole("checkbox", { name: "Registrar cashback ya acreditado", exact: true }).check()
  await select(page, dialog.getByLabel("Cripto del cashback", { exact: true }), "BTC · Bitcoin")
  await dialog.getByLabel("Unidades de cashback acreditadas", { exact: true }).fill("0.00001")
  await dialog.getByRole("button", { name: "Registrar gasto", exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("button", { name: "Acciones de Gasto", exact: true })).toHaveCount(1)
  const { data: reward } = await admin.from("assets").select("id").eq("account_id", accountId).eq("coin_id", "bitcoin").single()
  dialog = await deletion(page, "Gasto")
  await expect(dialog.getByLabel("Cantidad actual corregida", { exact: true })).toHaveValue("0")
  await dialog.getByRole("button", { name: "Eliminar operación", exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(page.getByRole("button", { name: "Acciones de Gasto", exact: true })).toHaveCount(0)
  expect(Number((await holding(reward!.id)).quantity)).toBe(0)
  expect((await holding(reward!.id)).status).toBe("closed")
  expect(await cash(accountId)).toBe(1000)
  const { count, error } = await admin.from("investment_movements").select("id", { count: "exact", head: true }).eq("account_id", accountId).eq("operation_component", "cashback")
  expect(error?.message).toBeUndefined()
  expect(count).toBe(0)
})

test("real later activity requires entered final balances, not current defaults", async ({ page }) => {
  const { holdingId } = await fixture(page)
  await buy(page, "paid")
  let dialog = await action(page, "Vender")
  await dialog.getByLabel("Cantidad a vender", { exact: true }).fill("1")
  await dialog.getByRole("button", { name: "Registrar venta", exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("button", { name: "Acciones de Venta", exact: true })).toHaveCount(1)
  const before = await holding(holdingId)
  dialog = await deletion(page, "Compra")
  await expect(dialog.getByLabel("Cantidad actual corregida", { exact: true })).toHaveValue("")
  await expect(dialog.getByLabel("Costo base USD corregido", { exact: true })).toHaveValue("")
  await expect(dialog.getByRole("button", { name: "Eliminar operación", exact: true })).toBeDisabled()
  expect(await holding(holdingId)).toEqual(before)
})

test("settings retain their draft baseline through a real server refresh and concurrent append", async ({ page }) => {
  const { accountId, owner } = await fixture(page, 30000)
  await page.goto(`${appUrl}/admin/sistema`)
  await page.getByRole("button", { name: "Cotizaciones", exact: true }).click()
  await expect(page.getByRole("button", { name: "Guardar cambios", exact: true })).toBeVisible()
  // Read a clone in the browser: Chrome can discard RSC bodies before CDP reads them.
  await page.evaluate(() => {
    const state = window as Window & { investmentRefreshObserved?: boolean }
    const fetch = window.fetch.bind(window)
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const response = await fetch(...args)
      if (new URL(response.url).pathname === "/admin/sistema" && response.headers.get("content-type")?.includes("text/x-component")) {
        void response.clone().text().then((body) => {
          if (body.includes("bitcoin,tether")) state.investmentRefreshObserved = true
        }).catch(() => {})
      }
      return response
    }
  })
  const other = await page.context().newPage()
  await other.goto(`${appUrl}/activos/${accountId}`)
  const dialog = await action(other, "Comprar más")
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("1")
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await admin.from("user_settings").select("value").eq("user_id", owner).eq("key", "tracked_cryptos").single()).data?.value).toBe("bitcoin,tether")
  await page.bringToFront()
  await expect.poll(() => page.evaluate(() => (window as Window & { investmentRefreshObserved?: boolean }).investmentRefreshObserved), { timeout: 45000 }).toBe(true)
  await page.getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await expect(page.getByText(/El seguimiento cambió en otra operación/)).toBeVisible()
  const { data: tracked } = await admin.from("user_settings").select("value").eq("user_id", owner).eq("key", "tracked_cryptos").single()
  expect(tracked?.value).toBe("bitcoin,tether")
  await page.getByRole("button", { name: "Recargar configuración", exact: true }).click()
  await page.getByRole("button", { name: "Cotizaciones", exact: true }).click()
  for (let repeat = 0; repeat < 2; repeat++) {
    const reset = page.getByRole("button", { name: "Restaurar predeterminados", exact: true })
    await reset.click()
    await expect(page.getByRole("button", { name: "Predeterminados restaurados", exact: true })).toBeVisible()
    await expect(page.getByText(/El seguimiento cambió en otra operación/)).toHaveCount(0)
    await expect(reset).toBeEnabled()
  }
  await other.close()
})

test("invalid MEP data exposes the effective Oficial reference in the actual form", async ({ page }) => {
  const { accountId } = await fixture(page)
  const { error } = await admin.from("exchange_rates").insert({ rate_type: "usd_mep", buy_rate: 0, sell_rate: 0, source: "manual", recorded_at: "2026-11-04" })
  expect(error?.message).toBeUndefined()
  await page.reload()
  const dialog = await action(page, "Gasto con este activo")
  await select(page, dialog.getByLabel("Moneda", { exact: true }), "ARS")
  await select(page, dialog.getByLabel("Cotización ARS/USD de la operación", { exact: true }), "MEP · $1.100,00 por USD")
  await expect(dialog.getByRole("note").filter({ hasText: "USD Oficial (sin referencia MEP)" })).toBeVisible()
  await dialog.getByLabel("Monto de la operación", { exact: true }).fill("11000")
  await expect(dialog.getByLabel("Cantidad de USDT", { exact: true })).toHaveValue("1")
  await dialog.getByRole("button", { name: "Registrar gasto", exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  const { data: expense } = await admin.from("investment_movements").select("amount_ars,quantity_delta").eq("account_id", accountId).eq("type", "expense").single()
  expect(Number(expense?.amount_ars)).toBe(-11000)
  expect(Number(expense?.quantity_delta)).toBe(-1)
})

async function loseSaveReply(page: Page, beforeServer = false) {
  let captured: { url: string; headers: Record<string, string>; body: string } | null = null
  await page.route("**/activos**", async (route) => {
    const request = route.request()
    const body = request.postData() ?? ""
    if (captured || request.method() !== "POST" || !request.headers()["next-action"] || !body.includes('"actorId"')) return route.continue()
    captured = { url: request.url(), headers: request.headers(), body }
    test.info().annotations.push({ type: "lost-reply", description: `${beforeServer ? "before delivery" : "after real commit"}: ${new URL(request.url()).pathname}` })
    if (!beforeServer) {
      const actual = await route.fetch()
      expect(actual.status()).toBe(200)
      await actual.body()
    }
    // Fault injection drops the actual reply; it never substitutes a successful save.
    await route.abort("failed")
  })
  return async () => {
    expect(captured).not.toBeNull()
    const saved = captured!
    const headers = { ...saved.headers }
    for (const name of ["host", "content-length", "cookie", "connection"]) delete headers[name]
    return page.request.post(saved.url, { headers, data: saved.body })
  }
}

async function closeUnconfirmedDraft(page: Page) {
  await page.keyboard.press("Escape")
  const alert = page.getByRole("alertdialog")
  if (await alert.count()) await alert.getByRole("button", { name: "Descartar cambios", exact: true }).click()
  await expect(page.getByRole("dialog")).toBeHidden()
}

for (const recovery of ["verify", "cancel"] as const) test(`a lost purchase reply survives reload and ${recovery} confirms one principal/fee`, async ({ page }) => {
  const { holdingId, accountId } = await fixture(page)
  const dialog = await action(page, "Comprar más")
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("10")
  await dialog.getByRole("button", { name: "Agregar comisión", exact: true }).click()
  await dialog.getByLabel("Importe informado de la comisión 1", { exact: true }).fill("2")
  const replay = await loseSaveReply(page)
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  await expect(page.getByRole("region", { name: "Operación sin confirmar" })).toBeVisible()
  expect(Number((await holding(holdingId)).quantity)).toBe(110)
  expect(Number((await holding(holdingId)).cost_basis_usd)).toBe(1102)
  expect(await cash(accountId)).toBe(898)
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("20")
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  const saved = await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("investment:pending:")).map((key) => JSON.parse(sessionStorage.getItem(key)!).input.quantity))
  expect(saved).toEqual([10])
  expect(Number((await holding(holdingId)).quantity)).toBe(110)
  await closeUnconfirmedDraft(page)
  await page.reload()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect(notice).toBeVisible()
  const before = await holding(holdingId)
  await notice.getByRole("button", { name: recovery === "verify" ? "Verificar guardado" : "Cancelar si no se registró", exact: true }).click()
  await expect(notice).toBeHidden()
  expect(await holding(holdingId)).toEqual(before)
  await replay()
  expect(await holding(holdingId)).toEqual(before)
  expect(await cash(accountId)).toBe(898)
  await page.reload()
  await expect(page.getByRole("button", { name: "Acciones de Compra", exact: true })).toHaveCount(2)
})

test("lost card reply credits cashback and charges its commission once after browser recovery", async ({ page }) => {
  const { accountId } = await fixture(page)
  await page.getByRole("button", { name: "Operaciones", exact: true }).click()
  await page.getByRole("menuitem", { name: "Gasto en efectivo", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await select(page, dialog.getByRole("combobox").nth(1), "USD")
  await dialog.locator('input[type="number"]').first().fill("10")
  await dialog.getByRole("button", { name: "Agregar comisión", exact: true }).click()
  await dialog.getByLabel("Importe informado de la comisión 1", { exact: true }).fill("2")
  await dialog.getByRole("checkbox", { name: "Registrar cashback ya acreditado", exact: true }).check()
  await select(page, dialog.getByLabel("Cripto del cashback", { exact: true }), "BTC · Bitcoin")
  await dialog.getByLabel("Unidades de cashback acreditadas", { exact: true }).fill("0.00001")
  await loseSaveReply(page)
  await dialog.getByRole("button", { name: "Registrar gasto", exact: true }).click()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect(notice).toBeVisible()
  await closeUnconfirmedDraft(page)
  await page.reload()
  await notice.getByRole("button", { name: "Verificar guardado", exact: true }).click()
  await expect(notice).toBeHidden()
  expect(await cash(accountId)).toBe(988)
  const { data: reward } = await admin.from("assets").select("quantity,cost_basis_usd").eq("account_id", accountId).eq("coin_id", "bitcoin").single()
  expect(Number(reward?.quantity)).toBe(0.00001)
  expect(Number(reward?.cost_basis_usd)).toBe(0)
  const { count } = await admin.from("investment_movements").select("id", { count: "exact", head: true }).eq("account_id", accountId).eq("operation_component", "cashback")
  expect(count).toBe(1)
})

test("canceling a never-delivered save prevents its delayed authenticated replay", async ({ page }) => {
  const { holdingId, accountId } = await fixture(page)
  const dialog = await action(page, "Comprar más")
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("10")
  const replay = await loseSaveReply(page, true)
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect(notice).toBeVisible()
  await closeUnconfirmedDraft(page)
  await page.reload()
  await notice.getByRole("button", { name: "Cancelar si no se registró", exact: true }).click()
  await expect(notice).toBeHidden()
  await replay()
  expect(Number((await holding(holdingId)).quantity)).toBe(100)
  expect(await cash(accountId)).toBe(1000)
  await buy(page, "free")
  expect(Number((await holding(holdingId)).quantity)).toBe(110)
  expect(await cash(accountId)).toBe(900)
})

test("simultaneous authenticated retries use the same receipt and commit one purchase", async ({ page }) => {
  const { holdingId, accountId } = await fixture(page)
  const dialog = await action(page, "Comprar más")
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("10")
  const replay = await loseSaveReply(page, true)
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect(notice).toBeVisible()
  await Promise.all([replay(), replay()])
  expect(Number((await holding(holdingId)).quantity)).toBe(110)
  expect(await cash(accountId)).toBe(900)
  await closeUnconfirmedDraft(page)
  await notice.getByRole("button", { name: "Verificar guardado", exact: true }).click()
  await expect(notice).toBeHidden()
  expect(Number((await holding(holdingId)).quantity)).toBe(110)
})

test("new cartera and opening cash are one save when its reply is lost", async ({ page }) => {
  await fixture(page)
  await page.goto(`${appUrl}/activos`)
  await page.getByRole("button", { name: "Nueva Cartera", exact: true }).first().click()
  const dialog = page.getByRole("dialog")
  const name = `Lost reply cartera ${randomUUID()}`
  await dialog.locator("#cartera-name").fill(name)
  await dialog.locator("#cash-usd").fill("123")
  expect(await dialog.locator("form").evaluate((form) => (form as HTMLFormElement).checkValidity())).toBe(true)
  await loseSaveReply(page)
  await dialog.getByRole("button", { name: "Crear cartera", exact: true }).click()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).some((key) => key.startsWith("investment:pending:") && JSON.parse(sessionStorage.getItem(key)!).uncertain))).toBe(true)
  await closeUnconfirmedDraft(page)
  await expect(notice).toBeVisible()
  await page.reload()
  await notice.getByRole("button", { name: "Verificar guardado", exact: true }).click()
  await expect(notice).toBeHidden()
  const { data: accounts } = await admin.from("accounts").select("id").eq("name", name)
  expect(accounts).toHaveLength(1)
  expect(await cash(accounts![0].id)).toBe(123)
})

test("withdrawal principal and commission are not charged again after a lost reply", async ({ page }) => {
  const { accountId, owner } = await fixture(page)
  const bankName = `Retry bank ${randomUUID()}`
  const { data: bank, error } = await admin.from("accounts").insert({ name: bankName, type: "bank", currency: "USD", created_by: owner }).select("id").single()
  expect(error?.message).toBeUndefined()
  await page.reload()
  await page.getByRole("button", { name: "Operaciones", exact: true }).click()
  await page.getByRole("menuitem", { name: "Retirar", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await select(page, dialog.getByRole("combobox").nth(1), `${bankName} · USD`)
  await dialog.locator('input[type="number"]').first().fill("100")
  await dialog.getByRole("button", { name: "Agregar comisión", exact: true }).click()
  await dialog.getByLabel("Importe informado de la comisión 1", { exact: true }).fill("2")
  await loseSaveReply(page)
  await dialog.getByRole("button", { name: "Retirar", exact: true }).click()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect(notice).toBeVisible()
  await closeUnconfirmedDraft(page)
  await page.reload()
  await notice.getByRole("button", { name: "Verificar guardado", exact: true }).click()
  await expect(notice).toBeHidden()
  const { data: transfers } = await admin.from("transactions").select("amount_usd_oficial,operation_id").eq("account_id", accountId).eq("destination_account_id", bank!.id)
  expect(transfers).toHaveLength(1)
  expect(Number(transfers![0].amount_usd_oficial)).toBe(100)
  expect(await cash(accountId)).toBe(898)
  const { count } = await admin.from("investment_movements").select("id", { count: "exact", head: true }).eq("operation_id", transfers![0].operation_id).eq("type", "fee")
  expect(count).toBe(1)
})

test("a stale page completion cannot remove a newer pending request identity", async ({ page }) => {
  const { holdingId } = await fixture(page)
  const dialog = await action(page, "Comprar más")
  await dialog.getByLabel("Cantidad a comprar", { exact: true }).fill("10")
  await loseSaveReply(page)
  await dialog.getByRole("button", { name: "Registrar compra", exact: true }).click()
  const notice = page.getByRole("region", { name: "Operación sin confirmar" })
  await expect(notice).toBeVisible()
  await closeUnconfirmedDraft(page)
  const oldId = await page.evaluate(() => JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find((key) => key.startsWith("investment:pending:"))!)!).id as string)
  let responseReady!: () => void
  const ready = new Promise<void>((resolve) => { responseReady = resolve })
  let releaseResponse!: () => void
  const gate = new Promise<void>((resolve) => { releaseResponse = resolve })
  await page.route("**/activos**", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"] || !route.request().postData()?.includes(oldId)) return route.continue()
    const actual = await route.fetch()
    await actual.body()
    responseReady()
    await gate
    await route.fulfill({ response: actual })
  })
  await notice.getByRole("button", { name: "Verificar guardado", exact: true }).click()
  await ready
  // A newer page owns the slot before this original, real response is released.
  const newerId = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((key) => key.startsWith("investment:pending:"))!
    const newer = { ...JSON.parse(sessionStorage.getItem(key)!), id: crypto.randomUUID(), uncertain: true }
    sessionStorage.setItem(key, JSON.stringify(newer))
    return newer.id as string
  })
  releaseResponse()
  await expect(notice).toBeHidden()
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("investment:pending:")).map((key) => JSON.parse(sessionStorage.getItem(key)!).id))).toEqual([newerId])
  await page.reload()
  await notice.getByRole("button", { name: "Cancelar si no se registró", exact: true }).click()
  await expect(notice).toBeHidden()
  expect(Number((await holding(holdingId)).quantity)).toBe(110)
})
