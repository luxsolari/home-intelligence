// Requires a local Supabase stack, three provisioned test users in
// HI_LOCAL_USERS_PATH, and the local account/movement fixtures below.
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { chromium } from "playwright"

const origin = "http://localhost:3000"
const credentialsPath = process.env.HI_LOCAL_USERS_PATH
if (!credentialsPath) throw new Error("HI_LOCAL_USERS_PATH is required")
const users = JSON.parse(readFileSync(credentialsPath, "utf8"))
const memberAccount = "20000000-0000-4000-8000-000000000091"
const adminAccount = "20000000-0000-4000-8000-000000000092"
const period = "from=2026-11-01&to=2026-11-30"
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(),
  "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((path) => path && existsSync(path))
if (!chrome) throw new Error("A local Chromium executable is required")

const browser = await chromium.launch({ executablePath: chrome })
try {
  async function login(role) {
    const context = await browser.newContext({ acceptDownloads: true })
    const page = await context.newPage()
    await page.goto(`${origin}/auth/login`)
    await page.getByLabel("Email").fill(users.emails[role])
    await page.getByLabel("Contraseña").fill(users.password)
    await page.getByRole("button", { name: "Ingresar" }).click()
    try {
      await page.waitForURL((url) => url.pathname !== "/auth/login", { timeout: 20000 })
      if (role === "admin") {
        await page.goto(`${origin}/auth/setup`)
        if (new URL(page.url()).pathname === "/auth/setup") {
          await page.getByLabel("Nombre del hogar").fill("Disposable local household")
          await page.getByRole("button", { name: "Continuar" }).click()
          await page.getByRole("button", { name: "Finalizar" }).click()
          await page.waitForURL((url) => !url.pathname.startsWith("/auth/"), { timeout: 20000 })
        }
      }
    } catch (error) {
      console.error("Local login failed", role, page.url(), (await page.locator("body").innerText()).slice(-600))
      throw error
    }
    await page.goto(`${origin}/transacciones`)
    return { context, page }
  }

  const admin = await login("admin")
  if (new URL(admin.page.url()).pathname !== "/transacciones") {
    throw new Error(`Admin did not reach transactions: ${admin.page.url()}`)
  }
  assert.equal(await admin.page.getByRole("heading", { name: "Descargar estado de transacciones" }).count(), 1)
  const memberCsv = await admin.context.request.get(`${origin}/api/statement?account=${memberAccount}&format=csv&${period}`)
  const adminCsv = await admin.context.request.get(`${origin}/api/statement?account=${adminAccount}&format=csv&${period}`)
  const adminPdf = await admin.context.request.get(`${origin}/api/statement?account=${adminAccount}&format=pdf&${period}`)
  assert.equal(memberCsv.status(), 200)
  assert.equal(adminCsv.status(), 200)
  assert.equal(adminPdf.status(), 200)
  assert.match(await memberCsv.text(), /Local expense[\s\S]*Local transfer[\s\S]*Local payment/)
  assert.match(await adminCsv.text(), /Local transfer[\s\S]*Local payment/)
  assert.match(await adminCsv.text(), /"55"/)
  assert.equal((await adminPdf.body()).subarray(0, 5).toString(), "%PDF-")
  console.log("Admin login, per-account CSV and PDF: passed")

  const member = await login("member")
  if (new URL(member.page.url()).pathname !== "/transacciones") {
    throw new Error(`Member did not reach transactions: ${member.page.url()}`)
  }
  assert.equal(await member.page.getByRole("heading", { name: "Descargar estado de transacciones" }).count(), 1)
  const own = await member.context.request.get(`${origin}/api/statement?account=${memberAccount}&format=csv&${period}`)
  const other = await member.context.request.get(`${origin}/api/statement?account=${adminAccount}&format=csv&${period}`)
  assert.equal(own.status(), 200)
  assert.equal(other.status(), 404)
  await member.context.close()
  console.log("Member login and account ownership: passed")

  const viewer = await login("viewer")
  assert.equal(await viewer.page.getByRole("heading", { name: "Descargar estado de transacciones" }).count(), 0)
  const denied = await viewer.context.request.get(`${origin}/api/statement?account=${memberAccount}&format=csv&${period}`)
  assert.equal(denied.status(), 403)
  await viewer.context.close()
  console.log("Viewer UI and endpoint denial: passed")

  await admin.page.goto(`${origin}/admin/sistema`)
  await admin.page.getByRole("button", { name: "Datos", exact: true }).click()
  await admin.page.getByText("Cuentas (2)", { exact: true }).locator("..").locator("..")
    .getByRole("button", { name: "Eliminar" }).click()
  const dialog = admin.page.getByRole("dialog")
  assert.match(await dialog.textContent(), /2 registros/)
  assert.match(await dialog.textContent(), /3 movimientos vinculados/)
  assert.equal(await dialog.getByRole("button", { name: "Eliminar categoría" }).isDisabled(), true)
  await dialog.getByRole("button", { name: "Cancelar" }).click()
  await admin.page.getByText("Transacciones (5)", { exact: true }).locator("..").locator("..")
    .getByRole("button", { name: "Eliminar" }).click()
  const transactionsDialog = admin.page.getByRole("dialog")
  await transactionsDialog.getByPlaceholder("CONFIRMAR").fill("CONFIRMAR")
  await transactionsDialog.getByRole("button", { name: "Eliminar categoría" }).click()
  await transactionsDialog.waitFor({ state: "hidden" })
  const afterClear = await admin.context.request.get(`${origin}/api/statement?account=${memberAccount}&format=csv&${period}`)
  assert.equal(afterClear.status(), 200)
  assert.doesNotMatch(await afterClear.text(), /Local expense|Local transfer|Local payment/)
  console.log("Admin impact preview and confirmed transaction clear: passed")
  await admin.page.getByText("Cuentas (2)", { exact: true }).locator("..").locator("..")
    .getByRole("button", { name: "Eliminar" }).click()
  const accountsDialog = admin.page.getByRole("dialog")
  await accountsDialog.getByPlaceholder("CONFIRMAR").fill("CONFIRMAR")
  await accountsDialog.getByRole("button", { name: "Eliminar categoría" }).click()
  await accountsDialog.waitFor({ state: "hidden" })
  const missing = await admin.context.request.get(`${origin}/api/statement?account=${memberAccount}&format=csv&${period}`)
  assert.equal(missing.status(), 404)
  console.log("Admin confirmed account clear and statement revocation: passed")
  await admin.context.close()
} finally {
  await browser.close()
}
