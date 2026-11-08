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
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), sourcefile: "focus-link.tsx", loader: "tsx", contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {PartialDiagnosticsDialog} from './features/dashboard/ui/partial-diagnostics-dialog';
    const row={label:'current',balance_date:'2026-11-08',currency:'ars',cause_code:'undated_reporting_movement',kind:'transaction',account_id:null,transaction_id:'12345678-1234-1234-1234-123456789abc',description:'Gasto específico',issue_date:null};
    createRoot(document.getElementById('root')).render(<PartialDiagnosticsDialog title="Saldo actual" currency="ars" label="current" date="2026-11-08" diagnostics={{status:'available',rows:[row]}}/>);
  ` }, bundle:true, write:false, platform:"browser", format:"iife", jsx:"automatic", define:{"process.env.NODE_ENV":'"test"',"process.env":"{}"} })
  server = createServer((req,res) => { if (req.url === "/bundle.js") { res.setHeader("Content-Type","text/javascript"); res.end(bundle.outputFiles[0].text) } else res.end('<div id="root"></div><script src="/bundle.js"></script>') }).listen(0,"127.0.0.1")
  await new Promise<void>(resolve => server.once("listening", resolve))
  origin = `http://127.0.0.1:${(server.address() as {port:number}).port}`
  browser = await chromium.launch({ executablePath: chrome })
}, 30000)
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>(resolve => server.close(() => resolve())) })
describe.skipIf(!chrome)("diagnostic focus link", () => {
  it("has a precise accessible name and points to the exact transaction", async () => {
    const page = await browser.newPage(); await page.goto(origin)
    await page.getByRole("button", {name:/saldo actual/i}).focus(); await page.keyboard.press("Enter")
    const link = page.getByRole("link", {name:"Ver movimiento: Gasto específico · Sin fecha"})
    expect(await link.getAttribute("href")).toBe("/transacciones?focus=12345678-1234-1234-1234-123456789abc")
    await page.close()
  })
})
