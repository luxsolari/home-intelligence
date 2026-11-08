import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"
const esbuild = createRequire(require.resolve("vitest/package.json"))("esbuild") as { build: (options: unknown) => Promise<{ outputFiles: { text: string }[] }> }
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => Boolean(p && existsSync(p)))
let server: Server, browser: Browser, origin: string
beforeAll(async () => {
 if (!chrome) return
 const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), sourcefile: "period-test.tsx", loader: "tsx", contents: `
 import React from 'react'; import {createRoot} from 'react-dom/client'; import {PeriodDiagnosticsDialog} from './features/dashboard/ui/period-diagnostics-dialog';
 const row={label:'current',start_date:'2026-11-01',end_date:'2026-12-01',currency:'ars',cause_code:'generated_transfer_missing_fx',account_id:null,transaction_id:'12345678-1234-1234-1234-123456789abc',description:'Visible',issue_date:'2026-11-08'};
 createRoot(document.getElementById('root')).render(<><PeriodDiagnosticsDialog title="Mes actual" label="current" currency="ars" year={2026} month={11} diagnostics={{status:'available',rows:[row,{...row,label:'previous',description:'Incorrecto'}]}}/><PeriodDiagnosticsDialog title="Año" label="year" currency="ars" year={2026} month={11} diagnostics={{status:'available',rows:[]}}/><PeriodDiagnosticsDialog title="Programado" label="scheduled" currency="ars" year={2026} month={11} diagnostics={{status:'available',rows:[{...row,label:'scheduled',transaction_id:null,description:null}]}}/><PeriodDiagnosticsDialog title="Mes anterior" label="previous" currency="ars" year={2026} month={11} diagnostics={{status:'unavailable'}}/></>);
 ` }, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" } })
 server = createServer((req,res) => { if(req.url === "/bundle.js") { res.setHeader("Content-Type","text/javascript"); res.end(bundle.outputFiles[0].text) } else res.end('<div id="root"></div><script src="/bundle.js"></script>') }).listen(0,"127.0.0.1")
 await new Promise<void>(resolve => server.once("listening", resolve)); origin = `http://127.0.0.1:${(server.address() as {port:number}).port}`; browser = await chromium.launch({executablePath:chrome})
}, 30000)
afterAll(async () => { await browser?.close(); if(server) await new Promise<void>(resolve => server.close(() => resolve())) })
describe.skipIf(!chrome)("period detail dialog", () => {
 it("opens by keyboard, shows only matching causes and links to the exact transaction; empty warns", async () => {
  const page = await browser.newPage(); await page.goto(origin); await page.getByRole('button',{name:/mes actual/i}).focus(); await page.keyboard.press('Enter')
  const dialog=page.getByRole('dialog'); await dialog.waitFor(); expect(await dialog.innerText()).toContain('Visible'); expect(await dialog.innerText()).not.toContain('Incorrecto')
  expect(await dialog.getByRole('link',{name:/visible/i}).getAttribute('href')).toBe('/transacciones?focus=12345678-1234-1234-1234-123456789abc')
  await page.keyboard.press('Escape'); await page.getByRole('button',{name:/año/i}).click(); expect(await dialog.innerText()).toMatch(/cambiado|cambios/i)
  await page.keyboard.press('Escape'); await page.getByRole('button',{name:/programado/i}).click(); expect(await dialog.innerText()).toContain('sin detalles visibles'); expect(await dialog.getByRole('link').count()).toBe(0)
  await page.keyboard.press('Escape'); await page.getByRole('button',{name:/mes anterior/i}).click(); expect(await dialog.innerText()).toContain('no está disponible'); await page.close()
 })
})
