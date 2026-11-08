import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"

const requireFromVitest = createRequire(require.resolve("vitest/package.json"))
const esbuild = requireFromVitest("esbuild") as { build: (options: unknown) => Promise<{ outputFiles: { text: string }[] }> }
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => Boolean(p && existsSync(p)))
let server: Server, browser: Browser, origin: string
beforeAll(async () => {
  if (!chrome) return
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), sourcefile: "diagnostic-test.tsx", loader: "tsx", contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {PartialDiagnosticsDialog} from './features/dashboard/ui/partial-diagnostics-dialog';
    const row={label:'current',balance_date:'2026-11-08',currency:'ars',cause_code:'reference_missing_fx',kind:'account_reference',account_id:'12345678-1234-1234-1234-123456789abc',transaction_id:null,description:'Cuenta privada',issue_date:null};
    const prior={...row,label:'previous',balance_date:'2026-10-31',description:'Causa octubre'};
    createRoot(document.getElementById('root')).render(<><PartialDiagnosticsDialog title="Saldo actual" currency="ars" label="current" date="2026-11-08" diagnostics={{status:'available',rows:[row,prior]}}/><PartialDiagnosticsDialog title="Cierre octubre" currency="ars" label="previous" date="2026-10-31" diagnostics={{status:'available',rows:[row,prior]}}/><PartialDiagnosticsDialog title="Cierre diciembre" currency="ars" label="previous" date="2025-12-31" diagnostics={{status:'available',rows:[row,prior]}}/></>);
  ` }, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" } })
  server = createServer((req, res) => { if (req.url === "/bundle.js") { res.setHeader("Content-Type", "text/javascript"); res.end(bundle.outputFiles[0].text) } else res.end('<div id="root"></div><script src="/bundle.js"></script>') }).listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  origin = `http://127.0.0.1:${(server.address() as {port:number}).port}`
  browser = await chromium.launch({ executablePath: chrome })
}, 30000)
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })
describe.skipIf(!chrome)("diálogo de diagnóstico en Chromium", () => {
  it("abre con teclado, muestra datos autorizados y no aplica el arrastre al cierre mensual", async () => {
    const page = await browser.newPage(); await page.goto(origin)
    await page.getByRole("button", { name: /saldo actual/i }).focus(); await page.keyboard.press("Enter")
    const dialog = page.getByRole("dialog"); await dialog.waitFor()
    expect(await dialog.innerText()).toContain("Cuenta privada")
    expect(await dialog.getByRole("link", { name: "Ir a la cuenta" }).getAttribute("href")).toBe("/cuentas/12345678-1234-1234-1234-123456789abc")
    expect(await dialog.locator("p.privacy-sensitive").innerText()).toContain("Cuenta privada")
    await page.keyboard.press("Escape"); await page.getByRole("button", { name: /cierre octubre/i }).click()
    expect(await dialog.innerText()).toContain("Causa octubre")
    expect(await dialog.innerText()).not.toContain("Cuenta privada")
    await page.keyboard.press("Escape"); await page.getByRole("button", { name: /cierre diciembre/i }).click()
    expect(await dialog.innerText()).not.toContain("Causa octubre")
    expect(await dialog.innerText()).not.toContain("Cuenta privada")
    await page.close()
  })
})
