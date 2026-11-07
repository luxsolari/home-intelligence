import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser, type Page } from "playwright"

const requireFromVitest = createRequire(require.resolve("vitest/package.json"))
type BuildHooks = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string; resolveDir?: string }) => void
}
const esbuild = requireFromVitest("esbuild") as { build: (options: unknown) => Promise<{ outputFiles: { text: string }[] }> }
const executablePath = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(),
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
  .find((path): path is string => Boolean(path && existsSync(path)))
let server: Server, browser: Browser, page: Page, origin: string

beforeAll(async () => {
  const bundle = await esbuild.build({
    stdin: { resolveDir: process.cwd(), sourcefile: "signed-account-browser.tsx", loader: "tsx", contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { AccountForm } from "./features/accounts/ui";
      import { AmountInput, MultiCurrencyAmounts } from "./components/financial/money-inputs";
      const params = new URLSearchParams(location.search);
      const currency = params.get('currency') || 'ARS';
      const account = params.has('new') ? undefined : { id:'card-1', name:'Tarjeta', type:'credit_card', currency, initial_balance:-100,
        initial_balance_date:'2025-01-15', impacts_balance:false, color:'#123456', is_active:true, notes:null };
      function App() {
        const [amount, setAmount] = React.useState('');
        return <><AccountForm account={account} currentBalance={-100} />
          <AmountInput id="unsigned" value={amount} onChange={e => setAmount(e.target.value)} />
          <div id="ordinary"><MultiCurrencyAmounts /></div></>;
      }
      createRoot(document.getElementById('root')).render(<App />);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    plugins: [{ name: "boundaries", setup(build: BuildHooks) {
      build.onResolve({ filter: /^(next\/navigation|next\/link|next\/image|@\/components\/providers\/preferences|@\/features\/accounts\/actions|@\/lib\/toast)$/ }, (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => {
        if (args.path === "next/navigation") return { contents: "export const useRouter=()=>({refresh(){}})" }
        if (args.path === "next/image") return { contents: "export default function Image(){ return null }" }
        if (args.path === "next/link") return { contents: "import React from 'react'; export default function Link({children,...props}) {return React.createElement('a',props,children)}", resolveDir: process.cwd() }
        if (args.path.endsWith("preferences")) return { contents: "export const useTimezone=()=> 'America/Argentina/Buenos_Aires'; export const useTimeFormat=()=> '24h'" }
        if (args.path.endsWith("toast")) return { contents: "export const toast=(value)=>window.toasts.push(value)" }
        return { contents: "export const updateAccount=async(id,data)=>{window.calls.push({id,data});return {success:true}}; export const createAccount=async(data)=>{window.calls.push({data});return {success:true}}; export const deleteAccount=async()=>({success:true})" }
      })
    } }],
  })
  const js = bundle.outputFiles[0].text
  server = createServer((req, res) => {
    if (req.url === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(js) }
    else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<div id="root"></div><script src="/bundle.js"></script>') }
  }).listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  browser = await chromium.launch({ executablePath })
}, 30000)
afterEach(async () => { await page?.close() })
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })
beforeEach(async () => {
  page = await browser.newPage()
  page.on("pageerror", (error) => console.error("browser error:", error))
  await page.addInitScript(() => { Object.assign(window, { calls: [], toasts: [] }) })
  await page.goto(origin)
  await page.getByRole("button", { name: "Nueva Cuenta" }).click()
})

describe.skipIf(!executablePath)("account reference balance signed browser behavior", () => {
  it("preserves a negative card reference when editing the real amount input and submitting", async () => {
    const dialog = page.getByRole("dialog")
    expect(await dialog.getByText("En tarjetas, un saldo negativo representa deuda y uno positivo representa crédito a favor.").count()).toBe(1)
    const amount = dialog.locator("#currency-ars")
    expect(await amount.inputValue()).toBe("-100")
    await amount.press("End")
    await amount.pressSequentially(".25")
    expect(await amount.inputValue()).toBe("-100.25")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: { data: { initial_balance: number } }[] }).calls)).toMatchObject([{ id: "card-1", data: { initial_balance: -100.25 } }])
  })
  it("creates a credit-card account with a negative reference", async () => {
    await page.goto(`${origin}/?new=1`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.locator("#name").fill("Tarjeta nueva")
    await dialog.locator("#type").click()
    await page.getByRole("option", { name: /Tarjeta de Crédito/i }).click()
    await dialog.locator("#currency-ars").pressSequentially("-32,75")
    expect(await dialog.getByText("En tarjetas, un saldo negativo representa deuda y uno positivo representa crédito a favor.").count()).toBe(1)
    await dialog.getByRole("button", { name: "Crear Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { name: "Tarjeta nueva", type: "credit_card", initial_balance: -32.75 } }])
  })
  it("preserves an untouched negative reference when another account field is edited", async () => {
    const dialog = page.getByRole("dialog")
    await dialog.locator("#name").fill("Tarjeta editada")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ id: "card-1", data: { name: "Tarjeta editada", initial_balance: -100, initial_balance_date: "2025-01-15" } }])
  })
  it("can turn a negative reference into a positive decimal", async () => {
    const dialog = page.getByRole("dialog")
    const amount = dialog.locator("#currency-ars")
    await amount.fill("17,25")
    expect(await amount.inputValue()).toBe("17.25")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { initial_balance: 17.25 } }])
  })
  it("types a new negative decimal, retaining the intermediate minus and comma normalization", async () => {
    const dialog = page.getByRole("dialog")
    const amount = dialog.locator("#currency-ars")
    await amount.fill("")
    await amount.pressSequentially("-")
    expect(await amount.inputValue()).toBe("-")
    await amount.pressSequentially("12,50")
    expect(await amount.inputValue()).toBe("-12.50")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { initial_balance: -12.5, initial_balance_date: "2025-01-15" } }])
    await expect.poll(() => page.evaluate(() => (window as unknown as { toasts: { title: string; description: string }[] }).toasts)).toMatchObject([{ title: "Cuenta actualizada", description: "La cuenta se actualizó correctamente" }])
  })
  it.each(["-", ".", "-."])("rejects incomplete reference draft %s without updating", async (draft) => {
    const dialog = page.getByRole("dialog")
    const amount = dialog.locator("#currency-ars")
    await amount.fill(draft)
    expect(await amount.inputValue()).toBe(draft)
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    expect(await page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toEqual([])
    await expect.poll(() => page.evaluate(() => (window as unknown as { toasts: { description: string }[] }).toasts)).toMatchObject([{ description: "Ingresá un monto válido para el saldo de referencia." }])
    expect(await dialog.count()).toBe(1)
  })
  it.each(["usdOficial", "usdCrypto"])("rejects an incomplete %s draft on a USD account", async (field) => {
    await page.goto(`${origin}/?currency=USD`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.locator(`#currency-${field}`).fill("-")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    expect(await page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toEqual([])
    await expect.poll(() => page.evaluate(() => (window as unknown as { toasts: { description: string }[] }).toasts)).toMatchObject([{ description: "Ingresá un monto válido para el saldo de referencia." }])
  })
  it("rejects an incomplete draft on create, then accepts a corrected negative amount", async () => {
    await page.goto(`${origin}/?new=1`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.locator("#name").fill("Tarjeta nueva")
    await dialog.locator("#type").click()
    await page.getByRole("option", { name: /Tarjeta de Crédito/i }).click()
    const amount = dialog.locator("#currency-ars")
    await amount.fill(".")
    await dialog.getByRole("button", { name: "Crear Cuenta" }).click()
    expect(await page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toEqual([])
    await expect.poll(() => page.evaluate(() => (window as unknown as { toasts: { description: string }[] }).toasts)).toMatchObject([{ description: "Ingresá un monto válido para el saldo de referencia." }])
    await amount.fill("-12.50")
    await dialog.getByRole("button", { name: "Crear Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { initial_balance: -12.5 } }])
  })
  it("saves zero from a negative reference", async () => {
    const dialog = page.getByRole("dialog")
    const amount = dialog.locator("#currency-ars")
    await amount.fill("0")
    expect(await amount.inputValue()).toBe("0")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { initial_balance: 0 } }])
  })
  it("preserves an untouched negative USD reference when another field is edited", async () => {
    await page.goto(`${origin}/?currency=USD`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.locator("#name").fill("Tarjeta editada")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { name: "Tarjeta editada", currency: "USD", initial_balance: -100 } }])
  })
  it("retains a negative USD reference through editing and submission", async () => {
    await page.goto(`${origin}/?currency=USD`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    const amount = dialog.locator("#currency-usdOficial")
    expect(await amount.inputValue()).toBe("-100")
    await amount.press("End")
    await amount.pressSequentially(",5")
    expect(await amount.inputValue()).toBe("-100.5")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { currency: "USD", initial_balance: -100.5 } }])
  })
  it("saves zero for an existing negative USD reference", async () => {
    await page.goto(`${origin}/?currency=USD`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.locator("#currency-usdOficial").fill("0")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { currency: "USD", initial_balance: 0 } }])
  })
  it("uses an explicitly entered USD official zero even when crypto is pinned", async () => {
    await page.goto(`${origin}/?currency=USD`)
    await page.getByRole("button", { name: "Nueva Cuenta" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.locator("#currency-usdCrypto").fill("-55")
    await dialog.locator("#currency-usdOficial").fill("0")
    await dialog.getByRole("button", { name: "Actualizar Cuenta" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toMatchObject([{ data: { currency: "USD", initial_balance: 0 } }])
  })
  it("keeps normal shared amount and multi-currency inputs unsigned", async () => {
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click()
    const amount = page.locator("#unsigned")
    await amount.fill("-12,3")
    expect(await amount.inputValue()).toBe("12.3")
    const ordinary = page.locator("#ordinary #currency-ars")
    await ordinary.fill("-45,6")
    expect(await ordinary.inputValue()).toBe("45.6")
  })
  it("accepts only a leading minus and keeps the caret after sanitization", async () => {
    const amount = page.getByRole("dialog").locator("#currency-ars")
    await amount.fill("-12,34")
    expect(await amount.inputValue()).toBe("-12.34")
    await amount.evaluate((input: HTMLInputElement) => input.setSelectionRange(2, 2))
    await amount.pressSequentially("x")
    expect(await amount.inputValue()).toBe("-12.34")
    expect(await amount.evaluate((input: HTMLInputElement) => input.selectionStart)).toBe(2)
    await amount.fill("--1-2..3")
    expect(await amount.inputValue()).toBe("-12.3")
  })
})
